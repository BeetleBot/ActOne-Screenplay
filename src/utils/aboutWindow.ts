const label = "about";
const route = "/?modal=about";

let pending: Promise<void> | undefined;
let browserWindow: Window | null = null;

async function openDesktopAboutWindow() {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    if (await existing.isMinimized()) await existing.unminimize();
    await existing.setFocus();
    return;
  }

  const child = new WebviewWindow(label, {
    url: route,
    title: "About ActOne",
    width: 500,
    height: 470,
    resizable: false,
    center: true,
    decorations: false,
  });

  await new Promise<void>((resolve, reject) => {
    void child.once("tauri://created", () => resolve()).catch(reject);
    void child.once("tauri://error", event => reject(new Error(String(event.payload)))).catch(reject);
  });
}

export function openAboutWindow(): Promise<void> {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    pending ??= openDesktopAboutWindow().finally(() => { pending = undefined; });
    return pending;
  }

  if (browserWindow && !browserWindow.closed) {
    browserWindow.focus();
    return Promise.resolve();
  }

  browserWindow = window.open(route, label, "popup,width=500,height=470");
  return browserWindow
    ? Promise.resolve()
    : Promise.reject(new Error("Allow pop-ups to open the About window."));
}
