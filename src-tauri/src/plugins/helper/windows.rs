// No fallback to an ordinary desktop process. Each worker gets an AppContainer
// SID without capabilities and only the two IPC handles.
use std::{
    io::{self, PipeReader, PipeWriter},
    mem::{size_of, size_of_val},
    os::windows::{
        ffi::OsStrExt,
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
    },
    ptr::{null, null_mut},
};
use windows_sys::Win32::{
    Foundation::*,
    Security::{Isolation::DeriveAppContainerSidFromAppContainerName, *},
    System::Threading::*,
};

pub struct Child(OwnedHandle);
impl Child {
    pub fn kill(&mut self) -> io::Result<()> {
        // SAFETY: self owns the live process handle.
        check(unsafe { TerminateProcess(self.0.as_raw_handle(), 1) })
    }
    pub fn wait(&mut self) -> io::Result<()> {
        // SAFETY: the handle remains open throughout the wait.
        if unsafe { WaitForSingleObject(self.0.as_raw_handle(), 5000) } == WAIT_OBJECT_0 {
            Ok(())
        } else {
            Err(io::Error::last_os_error())
        }
    }
}
fn check(value: i32) -> io::Result<()> {
    if value == 0 {
        Err(io::Error::last_os_error())
    } else {
        Ok(())
    }
}
struct Sid(PSID);
impl Drop for Sid {
    fn drop(&mut self) {
        // SAFETY: the SID was allocated by DeriveAppContainerSidFromAppContainerName.
        unsafe {
            FreeSid(self.0);
        }
    }
}
struct Attributes(Vec<usize>);
impl Drop for Attributes {
    fn drop(&mut self) {
        // SAFETY: the vector backs a successfully initialized attribute list.
        unsafe {
            DeleteProcThreadAttributeList(self.0.as_mut_ptr().cast());
        }
    }
}

pub fn launch(args: &[&str]) -> io::Result<(Child, PipeReader, PipeWriter)> {
    let exe = std::env::current_exe()?;
    let path: Vec<u16> = exe.as_os_str().encode_wide().chain([0]).collect();
    let mut command: Vec<u16> = format!("actone.exe {}\0", args.join(" "))
        .encode_utf16()
        .collect();
    let (input, writer) = io::pipe()?;
    let (reader, output) = io::pipe()?;
    let handles = [input.as_raw_handle(), output.as_raw_handle()];
    let name: Vec<u16> = "ActOne.Plugin.Worker\0".encode_utf16().collect();
    let mut sid = null_mut();
    // SAFETY: all backing buffers, handles and the SID outlive CreateProcessW.
    // The command contains only fixed host arguments. Owned handles close on error.
    unsafe {
        let hr = DeriveAppContainerSidFromAppContainerName(name.as_ptr(), &mut sid);
        if hr < 0 {
            return Err(io::Error::other(format!(
                "AppContainer SID failure {hr:#x}"
            )));
        }
        let sid = Sid(sid);
        let caps = SECURITY_CAPABILITIES {
            AppContainerSid: sid.0,
            ..Default::default()
        };
        let mut bytes = 0;
        InitializeProcThreadAttributeList(null_mut(), 2, 0, &mut bytes);
        if bytes == 0 {
            return Err(io::Error::last_os_error());
        }
        let mut backing = vec![0usize; bytes.div_ceil(size_of::<usize>())];
        let list = backing.as_mut_ptr().cast();
        check(InitializeProcThreadAttributeList(list, 2, 0, &mut bytes))?;
        let _attributes = Attributes(backing);
        check(UpdateProcThreadAttribute(
            list,
            0,
            PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES as usize,
            (&raw const caps).cast(),
            size_of_val(&caps),
            null_mut(),
            null(),
        ))?;
        for handle in handles {
            check(SetHandleInformation(
                handle,
                HANDLE_FLAG_INHERIT,
                HANDLE_FLAG_INHERIT,
            ))?;
        }
        check(UpdateProcThreadAttribute(
            list,
            0,
            PROC_THREAD_ATTRIBUTE_HANDLE_LIST as usize,
            handles.as_ptr().cast(),
            size_of_val(&handles),
            null_mut(),
            null(),
        ))?;
        let mut start = STARTUPINFOEXW::default();
        start.lpAttributeList = list;
        start.StartupInfo.cb = size_of::<STARTUPINFOEXW>() as u32;
        start.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
        start.StartupInfo.hStdInput = handles[0];
        start.StartupInfo.hStdOutput = handles[1];
        start.StartupInfo.hStdError = handles[1];
        let mut info = PROCESS_INFORMATION::default();
        let env = [0u16; 2];
        check(CreateProcessW(
            path.as_ptr(),
            command.as_mut_ptr(),
            null(),
            null(),
            1,
            EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT | CREATE_NO_WINDOW,
            env.as_ptr().cast(),
            null(),
            &start.StartupInfo,
            &mut info,
        ))?;
        CloseHandle(info.hThread);
        Ok((
            Child(OwnedHandle::from_raw_handle(info.hProcess)),
            reader,
            writer,
        ))
    }
}
