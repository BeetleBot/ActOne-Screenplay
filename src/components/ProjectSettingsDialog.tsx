import { useEffect, useState } from "react";
import { Alert, Box, Button, Typography, Stack, TextField, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { TitleBar } from "./TitleBar";
import { WindowLoading } from "./WindowLoading";
import { pickProjectThumbnail, type ProjectDetails, type ThumbnailQuality } from "../utils/projectThumbnail";

interface ProjectSettingsData {
  name: string;
  initial: ProjectDetails;
}

interface ProjectSettingsDialogProps {
  name: string;
  initial: ProjectDetails;
  onClose: () => void;
  onSave: (details: ProjectDetails) => Promise<void>;
}

const sectionStyles = { border: "1px solid", borderColor: "divider", borderRadius: '0px', p: 1.5 };
const sectionTitleStyles = {
  display: "block", mb: 1.25, color: "text.secondary", fontSize: 10,
  fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase",
};
const buttonStyles = { fontSize: 11, textTransform: "none", borderRadius: '0px' };

export function ProjectSettingsDialog({ name, initial, onClose, onSave }: ProjectSettingsDialogProps) {
  const [details, setDetails] = useState(initial);
  const [imageQuality, setImageQuality] = useState<ThumbnailQuality>("compressed");
  const [error, setError] = useState("");
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function chooseImage() {
    setError("");
    try {
      const image = await pickProjectThumbnail(imageQuality);
      if (image) {
        setApplied(false);
        setDetails(previous => ({ ...previous, projectThumbnail: image }));
      }
    } catch {
      setError("Could not open this image. Choose a PNG, JPEG, or WebP file.");
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    setApplied(false);
    try {
      await onSave({ ...details, projectGenre: details.projectGenre.trim(), projectLogline: details.projectLogline.trim() });
      setApplied(true);
    } catch {
      setError("Could not save the project settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", bgcolor: "background.default" }}>
      <TitleBar title="Project Settings" onClose={busy ? () => {} : onClose} />
      <Stack component="main" spacing={1.5} sx={{ flex: 1, overflowY: "auto", px: 2, py: 1.5 }}>
        <Box component="section" aria-labelledby="project-details-heading" sx={sectionStyles}>
          <Typography id="project-details-heading" component="h2" variant="caption" sx={sectionTitleStyles}>
            Project details
          </Typography>
          <Stack spacing={1.5}>
            <TextField label="Project name" value={name} slotProps={{ input: { readOnly: true } }} size="small" />
            <TextField label="Genre" value={details.projectGenre} disabled={busy} size="small"
              onChange={event => { setApplied(false); setDetails({ ...details, projectGenre: event.target.value }); }}
              slotProps={{ htmlInput: { maxLength: 100 } }} />
            <TextField label="Logline" value={details.projectLogline} disabled={busy} size="small" multiline minRows={2} maxRows={4}
              onChange={event => { setApplied(false); setDetails({ ...details, projectLogline: event.target.value }); }}
              slotProps={{ htmlInput: { maxLength: 500 } }} />
          </Stack>
        </Box>
        <Box component="section" aria-labelledby="project-image-heading" sx={sectionStyles}>
          <Typography id="project-image-heading" component="h2" variant="caption" sx={sectionTitleStyles}>
            Project image
          </Typography>
          <Stack spacing={1.25}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: "center" }}>
              {details.projectThumbnail && (
                <Box component="img" src={details.projectThumbnail} alt="Project image"
                  sx={{ width: 48, height: 64, objectFit: "cover", flexShrink: 0 }} />
              )}
              <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
                <Button variant="outlined" size="small" sx={buttonStyles} onClick={() => void chooseImage()} disabled={busy}>
                  {details.projectThumbnail ? "Change image" : "Add image"}
                </Button>
                {details.projectThumbnail && (
                  <Button variant="text" size="small" sx={buttonStyles} disabled={busy}
                    onClick={() => { setApplied(false); setDetails({ ...details, projectThumbnail: null }); }}>
                    Remove image
                  </Button>
                )}
              </Stack>
            </Stack>
            <Stack spacing={0.5}>
              <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                  Image quality
                </Typography>
                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={imageQuality}
                  disabled={busy}
                  aria-label="Image quality"
                  onChange={(_, value: ThumbnailQuality | null) => {
                    if (value) setImageQuality(value);
                  }}
                >
                  <ToggleButton value="compressed" sx={{ ...buttonStyles, py: 0.35, px: 1 }}>
                    Compressed
                  </ToggleButton>
                  <ToggleButton value="high" sx={{ ...buttonStyles, py: 0.35, px: 1 }}>
                    High quality
                  </ToggleButton>
                </ToggleButtonGroup>
              </Stack>
              <Typography variant="caption" color={imageQuality === "high" ? "warning.main" : "text.secondary"} sx={{ fontSize: 10.5 }}>
                {imageQuality === "high"
                  ? "Saving in high quality will increase the .actone file size. Re-select an image to apply."
                  : "Compressed keeps your .actone file size small."}
              </Typography>
            </Stack>
          </Stack>
        </Box>
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap", flexShrink: 0, px: 2, py: 1.25, borderTop: "1px solid", borderColor: "divider", justifyContent: "flex-end", alignItems: "center" }}>
        {applied && <Typography role="status" variant="caption" sx={{ mr: "auto", color: "text.secondary" }}>Applied</Typography>}
        <Button size="small" sx={buttonStyles} onClick={onClose} disabled={busy}>Close</Button>
        <Button variant="contained" size="small" sx={buttonStyles} onClick={() => void save()} disabled={busy}>Apply</Button>
      </Stack>
    </Box>
  );
}

export async function openProjectSettingsWindow(data: ProjectSettingsData, apply: (details: ProjectDetails) => Promise<void>) {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  const { WebviewWindow, getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const { emitTo } = await import("@tauri-apps/api/event");
  const owner = getCurrentWebviewWindow();
  const label = `project-settings-${owner.label}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) {
    await existing.setFocus();
    return;
  }
  const stopReady = await owner.listen(`${label}:ready`, () => void emitTo(label, `${label}:init`, data));
  let stopApply: (() => void) | undefined;
  const cleanup = () => { stopReady(); stopApply?.(); };
  try {
    stopApply = await owner.listen<ProjectDetails>(`${label}:apply`, async ({ payload }) => {
      let success: boolean;
      try {
        await apply(payload);
        success = true;
      } catch {
        success = false;
      }
      await emitTo(label, `${label}:applied`, success).catch(() => {});
    });
    const url = new URL(window.location.href);
    url.search = "?modal=project-settings";
    url.searchParams.set("owner", owner.label);
    const child = new WebviewWindow(label, {
      url: url.href,
      title: "ActOne – Project Settings",
      parent: owner.label,
      width: 460,
      height: 480,
      minWidth: 340,
      minHeight: 320,
      resizable: true,
      decorations: false,
      visible: false,
    });
    void child.once("tauri://destroyed", cleanup);
    void child.once("tauri://error", cleanup);
  } catch (error) {
    cleanup();
    throw error;
  }
}

export function ProjectSettingsWindow() {
  const [data, setData] = useState<ProjectSettingsData>();
  const [actions, setActions] = useState<{ apply: (details: ProjectDetails) => Promise<void>; close: () => void }>();

  useEffect(() => {
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
      const { emitTo } = await import("@tauri-apps/api/event");
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const child = getCurrentWebviewWindow();
      const owner = new URLSearchParams(window.location.search).get("owner");
      if (!owner || disposed) return;
      unlisten = await child.listen<ProjectSettingsData>(`${child.label}:init`, ({ payload }) => setData(payload));
      if (disposed) { unlisten(); return; }
      setActions({
        close: () => { void child.close(); },
        apply: async details => {
          let stop: (() => void) | undefined;
          try {
            await new Promise<void>((resolve, reject) => {
              void child.once<boolean>(`${child.label}:applied`, ({ payload }) => {
                if (payload) resolve();
                else reject(new Error("Project settings could not be saved."));
              }).then(unsubscribe => {
                stop = unsubscribe;
                return emitTo(owner, `${child.label}:apply`, details);
              }).catch(reject);
            });
          } finally {
            stop?.();
          }
        },
      });
      const nativeWindow = getCurrentWindow();
      await nativeWindow.setDecorations(false);
      if (disposed) return;
      await emitTo(owner, `${child.label}:ready`);
      if (!disposed) await nativeWindow.show();
    })().catch(() => {});
    return () => { disposed = true; unlisten?.(); };
  }, []);

  return data && actions
    ? <ProjectSettingsDialog name={data.name} initial={data.initial} onClose={actions.close} onSave={actions.apply} />
    : <WindowLoading label="Opening Project Settings" />;
}
