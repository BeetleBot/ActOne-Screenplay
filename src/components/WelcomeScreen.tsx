import { BROWSER_SCREENPLAY_ACCEPT } from "../utils/importFormats";
import { openWiki } from "../utils/openWiki";
import React, { useEffect } from "react";
import { useFile, useTheme as useAppTheme } from "../context";
import type { RecentFile } from "../context/FileContext";
import { themes, THEME_CATEGORIES, ADAPTIVE_THEME_META } from "../theme";
import { invoke } from "@tauri-apps/api/core";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useModalWindows, useStoreUpdateCheck } from "../hooks";
import { Box, Typography, useTheme, alpha, IconButton, Tooltip, Popover } from "@mui/material";
import { logger } from "../utils/logger";
import { parseScriptFileToFountain } from "../utils/text";
import { ThemeLogo } from "./ThemeLogo";
import "./welcome.css";
import {
  HelpOutlinedIcon,
  DeleteIcon,
  DiscordIcon,
  MenuBookIcon,
  DescriptionIcon,
  AddIcon,
  FolderOpenIcon,
  UploadIcon,
  SupportHeartIcon,
  ColorLensIcon,
  SettingsIcon,
} from "./Icons";

interface WelcomeScreenWindowProps {
  standalone?: boolean;
  onOpenTutorials?: () => void;
}

function getRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function getFileTypeIcon(name: string): "actone" | "fountain" | "file" {
  const lower = name.toLowerCase();
  if (lower.endsWith(".actone")) return "actone";
  if (lower.endsWith(".fountain") || lower.endsWith(".txt")) return "fountain";
  return "file";
}

function getDirectory(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).at(-2) ?? "On device";
}

function RecentThumbnail({ src, fileType }: { src?: string; fileType: ReturnType<typeof getFileTypeIcon> }) {
  const [failed, setFailed] = React.useState(false);
  return src && !failed
    ? <img className="welcome-project-thumbnail" src={src} alt="" onError={() => setFailed(true)} />
    : fileType === "actone" ? <MenuBookIcon sx={{ fontSize: 14 }} /> : <DescriptionIcon sx={{ fontSize: 14 }} />;
}

export const WelcomeScreenWindow: React.FC<WelcomeScreenWindowProps> = ({ standalone = false, onOpenTutorials }) => {
  const { newFile, openFile, recentFiles, openFilePath, removeFromRecent, importAsActoneProject } = useFile();
  const { openTutorialsWindow, openSettingsWindow } = useModalWindows();
  const { theme: currentThemeId, setTheme, customThemes } = useAppTheme();
  const [themeAnchorEl, setThemeAnchorEl] = React.useState<HTMLElement | null>(null);
  const appVersion = __APP_VERSION__;
  const appChannel = __APP_CHANNEL__;

  const theme = useTheme();
  const { updateAvailable, installUpdate } = useStoreUpdateCheck();

  useEffect(() => {
    invoke<string[]>("get_cli_args")
      .then((paths) => {
        if (paths && paths.length > 0) {
          const filePath = paths[0];
          localStorage.setItem("pending-open-path", filePath);
          localStorage.setItem("pending-action", "open");
          createEditorWindow("open").then((created) => {
            if (created) closeWelcome();
          });
        }
      })
      .catch((e) => logger.error("welcome", "get_cli_args failed", e));
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    const setup = async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlisten = await listen<string[]>("file-opened", (event) => {
          const paths = event.payload;
          if (!paths || paths.length === 0) return;
          const filePath = paths[0];
          localStorage.setItem("pending-open-path", filePath);
          localStorage.setItem("pending-action", "open");
          createEditorWindow("open").then((created) => {
            if (created) closeWelcome();
          });
        });
      } catch (e) {
        logger.error("welcome", "Failed to listen for file-opened events", e);
      }
    };
    setup();
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!standalone) return;
    const handleKeyDown = async (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key === "n") {
        e.stopPropagation();
        e.preventDefault();
        localStorage.setItem("pending-action", "new");
        const created = await createEditorWindow("new");
        if (created) {
          const { listen } = await import("@tauri-apps/api/event");
          const unlisten = await listen("editor:ready", () => {
            unlisten();
            closeWelcome();
          });
          setTimeout(() => {
            unlisten();
          }, 10000);
        }
      } else if (ctrl && e.key === "o") {
        e.stopPropagation();
        e.preventDefault();
        try {
          const result = await invoke<{ path: string; content: string } | null>("open_file_dialog");
          if (result && result.path) {
            localStorage.setItem("pending-open-path", result.path);
            localStorage.setItem("pending-action", "open");
            const created = await createEditorWindow("open");
            if (created) {
              const { listen } = await import("@tauri-apps/api/event");
              const unlisten = await listen("editor:ready", () => {
                unlisten();
                closeWelcome();
              });
              setTimeout(() => {
                unlisten();
              }, 10000);
            }
          }
        } catch (err) {
          logger.error("welcome", "Ctrl+O failed", err);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [standalone]);

  const createEditorWindow = async (action: string): Promise<boolean> => {
    try {
      const webview = new WebviewWindow("main", {
        url: `/?action=${action}`,
        title: "ActOne",
        width: 1000,
        height: 700,
        decorations: false,
        visible: false,
      });
      await Promise.race([
        new Promise<void>((resolve) => webview.once("tauri://created", () => resolve())),
        new Promise<void>((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000)),
      ]);
      return true;
    } catch (e) {
      logger.error("welcome", "Failed to create editor window", e);
      return false;
    }
  };

  const closeWelcome = async () => {
    try {
      await getCurrentWindow().close();
    } catch (e) {
      logger.error("welcome", "closeWelcome failed", e);
    }
  };

  const handleMinimize = async () => {
    try {
      await getCurrentWindow().minimize();
    } catch (e) {
      logger.error("welcome", "minimize failed", e);
    }
  };

  const handleStartDrag = async (e: React.MouseEvent) => {
    if (e.button === 0) {
      const target = e.target as HTMLElement;
      const isInteractive = target.closest("button") || target.tagName === "BUTTON" || target.closest("[role='button']") || target.closest(".clickable");
      if (!isInteractive) {
        try {
          await getCurrentWindow().startDragging();
        } catch (e) {
          logger.error("welcome", "startDragging failed", e);
        }
      }
    }
  };

  const handleNew = async () => {
    if (standalone) {
      try {
        localStorage.setItem("pending-action", "new");
        const created = await createEditorWindow("new");
        if (created) {
          const { listen } = await import("@tauri-apps/api/event");
          const unlisten = await listen("editor:ready", () => {
            unlisten();
            closeWelcome();
          });
          setTimeout(() => {
            unlisten();
          }, 10000);
          return;
        }
      } catch (e) {
        logger.error("welcome", "handleNew failed", e);
      }
      return;
    }
    newFile();
  };

  const handleOpen = async () => {
    if (useDesktopImport) {
      try {
        const result = await invoke<{ path: string; content: string } | null>("open_file_dialog");
        if (result && result.path) {
          localStorage.setItem("pending-open-path", result.path);
          localStorage.setItem("pending-action", "open");
          const created = await createEditorWindow("open");
          if (created) {
            const { listen } = await import("@tauri-apps/api/event");
            const unlisten = await listen("editor:ready", () => {
              unlisten();
              closeWelcome();
            });
            setTimeout(() => {
              unlisten();
            }, 10000);
            return;
          }
        }
      } catch (e) {
        logger.error("welcome", "handleOpen failed", e);
      }
      return;
    }
    await openFile();
  };

  const useDesktopImport = standalone && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

  const handleImport = async () => {
    if (useDesktopImport) {
      try {
        const result = await invoke<{ path: string; name: string; extension: string } | null>("import_script_dialog");
        if (result && result.path) {
          let fountainText = "";
          if (result.path.toLowerCase().endsWith(".pdf")) {
            fountainText = await invoke<string>("parse_pdf_to_fountain", { path: result.path });
          } else if (result.path.toLowerCase().endsWith(".docx")) {
            fountainText = await invoke<string>("import_script_content", { path: result.path });
          } else if (result.path.toLowerCase().endsWith(".fadein") || result.path.toLowerCase().endsWith(".scrite")) {
            const bytes = await invoke<number[]>("read_file_binary", { path: result.path });
            fountainText = parseScriptFileToFountain(result.path, new Uint8Array(bytes));
          } else {
            const raw = await invoke<string>("read_file_content", { path: result.path });
            fountainText = parseScriptFileToFountain(result.path, raw);
          }
          const scriptName =
            result.name ||
            result.path
              .split(/[/\\]/)
              .pop()
              ?.replace(/\.(fountain|txt|fdx|fadein|scrite|docx|pdf)$/i, "") ||
            "Untitled";

          localStorage.setItem("pending-import-name", scriptName);
          localStorage.setItem("pending-import-content", fountainText);
          localStorage.setItem("pending-import-format", result.path.toLowerCase().split(".").pop() ?? "");
          localStorage.setItem("pending-action", "import");
          const created = await createEditorWindow("import");
          if (created) {
            const { listen } = await import("@tauri-apps/api/event");
            const unlisten = await listen("editor:ready", () => {
              unlisten();
              closeWelcome();
            });
            setTimeout(() => {
              unlisten();
            }, 10000);
            return;
          }
        }
      } catch (e) {
        logger.error("welcome", "handleImport failed", e);
      }
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = BROWSER_SCREENPLAY_ACCEPT;
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const name = f.name.replace(/\.(fountain|txt|fdx|fadein|scrite)$/i, "");
      let fountainText: string;
      if (f.name.toLowerCase().endsWith(".fadein") || f.name.toLowerCase().endsWith(".scrite")) {
        const buf = await f.arrayBuffer();
        fountainText = parseScriptFileToFountain(f.name, new Uint8Array(buf));
      } else {
        const text = await f.text();
        fountainText = parseScriptFileToFountain(f.name, text);
      }
      await importAsActoneProject(fountainText, name, false);
    };
    input.click();
  };

  const handleTemplates = async () => {
    if (standalone) {
      try {
        localStorage.setItem("pending-action", "template");
        const created = await createEditorWindow("template");
        if (created) {
          const { listen } = await import("@tauri-apps/api/event");
          const unlisten = await listen("editor:ready", () => {
            unlisten();
            closeWelcome();
          });
          setTimeout(() => {
            unlisten();
          }, 10000);
          return;
        }
      } catch (e) {
        logger.error("welcome", "handleTemplates failed", e);
      }
      return;
    }
    newFile();
  };

  const handleOpenRecent = async (path: string) => {
    if (standalone) {
      try {
        localStorage.setItem("pending-open-path", path);
        localStorage.setItem("pending-action", "open");
        const created = await createEditorWindow("open");
        if (created) {
          closeWelcome();
          return;
        }
      } catch (e) {
        logger.error("welcome", "handleOpenRecent failed", e);
      }
      return;
    }
    openFilePath(path);
  };

  return (
    <Box
      onMouseDown={handleStartDrag}
      sx={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        bgcolor: theme.palette.background.default,
        color: theme.palette.text.primary,
        overflow: "hidden",
        boxSizing: "border-box",
        userSelect: "none",
        position: "relative",
      }}
    >
      <Box
        sx={{
          position: "absolute",
          top: 10,
          right: 10,
          zIndex: 30,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          userSelect: "none",
        }}
      >
        {updateAvailable && installUpdate && (
          <Box
            onClick={(e) => { e.stopPropagation(); installUpdate(); }}
            onMouseDown={(e) => e.stopPropagation()}
            title="Click to install update from Microsoft Store"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              height: 22,
              px: 1,
              mr: 0.5,
              borderRadius: "6px",
              cursor: "pointer",
              bgcolor: (t) => alpha(t.palette.primary.main, 0.15),
              color: "primary.main",
              fontSize: 10.5,
              fontWeight: 700,
              whiteSpace: "nowrap",
              flexShrink: 0,
              transition: "var(--motion-interactive)",
              "&:hover": {
                bgcolor: (t) => alpha(t.palette.primary.main, 0.25),
              },
            }}
          >
            Update
          </Box>
        )}
        <IconButton
          onClick={handleMinimize}
          title="Minimize"
          size="small"
          sx={{
            width: 26,
            height: 26,
            borderRadius: "6px",
            color: "text.secondary",
            "&:hover": { bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: "text.primary" },
            transition: "var(--motion-interactive)",
          }}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ pointerEvents: "none" }}>
            <path d="M2 6H10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </IconButton>
        <IconButton
          onClick={closeWelcome}
          title="Close"
          size="small"
          sx={{
            width: 26,
            height: 26,
            borderRadius: "6px",
            color: "text.secondary",
            "&:hover": { bgcolor: (t) => alpha(t.palette.error.main, 0.15), color: (t) => t.palette.error.main },
            transition: "var(--motion-interactive)",
          }}
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none" style={{ pointerEvents: "none" }}>
            <path d="M2 2L10 10M10 2L2 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </IconButton>
      </Box>

      <div className="welcome-panes">
        <section className="welcome-actions-pane" aria-labelledby="welcome-brand-title">
          <header className="welcome-brand">
            <span className="welcome-logo-badge" aria-hidden="true">
              <ThemeLogo variant="solid" sx={{ width: 26, height: 26 }} />
            </span>
            <h1 id="welcome-brand-title">ActOne <span>Screenplay</span></h1>
          </header>

          <nav className="welcome-action-band" aria-label="Project actions">
            <div className="welcome-action-group">
              <button
                type="button"
                className="welcome-action-primary"
                title={standalone ? "New Project (Ctrl+N)" : undefined}
                aria-keyshortcuts={standalone ? "Control+N Meta+N" : undefined}
                onClick={handleNew}
              ><AddIcon />New Project</button>
              <button
                type="button"
                title={standalone ? "Open Project (Ctrl+O)" : undefined}
                aria-keyshortcuts={standalone ? "Control+O Meta+O" : undefined}
                onClick={handleOpen}
              ><FolderOpenIcon />Open Project</button>
              <button type="button" onClick={handleImport}><UploadIcon />Import Script</button>
            </div>
            <div className="welcome-action-group welcome-action-group--resources">
              <button type="button" onClick={handleTemplates}><MenuBookIcon />Templates</button>
              <button type="button" onClick={() => onOpenTutorials ? onOpenTutorials() : openTutorialsWindow()}><HelpOutlinedIcon />Tutorials</button>
            </div>
          </nav>
        </section>

        <Box
          component="section"
          aria-labelledby="welcome-recent-heading"
          className="welcome-recents-pane"
          sx={{
            borderRadius: "14px",
            border: (t) => t.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.07)" : "1px solid rgba(0,0,0,0.06)",
            bgcolor: "background.paper",
            boxShadow: (t) => t.palette.mode === "dark"
              ? "0 10px 30px -4px rgba(0,0,0,0.5), 0 2px 8px -2px rgba(0,0,0,0.3)"
              : "0 8px 24px -2px rgba(0,0,0,0.06), 0 2px 6px -1px rgba(0,0,0,0.03)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Box sx={{ p: 2, pb: 1.25, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Typography id="welcome-recent-heading" component="h2" sx={{ fontSize: 11, lineHeight: "16px", fontWeight: 700, color: theme.palette.text.disabled, letterSpacing: "0.06em", textTransform: "uppercase" }}>
              Recent files
            </Typography>
          </Box>

          <Box
            sx={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              overflowY: "auto",
              px: 1.5,
              pb: 1.5,
            }}
          >
            {recentFiles.length > 0 ? (
              <ul className="welcome-recent-list">
                {recentFiles.slice(0, 6).map((item: RecentFile, index) => {
                  const latest = index === 0;
                  return (
                    <li className={latest ? "welcome-recent is-latest" : "welcome-recent"} key={item.path}>
                      <button type="button" className="welcome-recent-open"
                        aria-label={`${latest ? "Continue Writing" : "Open"} ${item.name}`}
                        title={item.path} onClick={() => void handleOpenRecent(item.path)}>
                        <span className="welcome-recent-thumb" aria-hidden="true">
                          <RecentThumbnail key={item.thumbnailSrc} src={item.thumbnailSrc} fileType={getFileTypeIcon(item.name)} />
                        </span>
                        <span className="welcome-recent-copy">
                          {latest && <span className="welcome-continue-label">Continue Writing</span>}
                          <strong>{item.name}</strong>
                          {item.genre && <span className="welcome-project-genre">{item.genre}</span>}
                          {item.logline && <span className="welcome-project-logline">{item.logline}</span>}
                          <span className="welcome-recent-meta">
                            <span>{getDirectory(item.path)}</span>
                            <span aria-hidden="true">&middot;</span>
                            <span>{getRelativeTime(item.lastOpened)}</span>
                          </span>
                        </span>
                      </button>
                      <button type="button" className="welcome-recent-remove"
                        aria-label={`Remove ${item.name} from recent files`}
                        onClick={() => removeFromRecent(item.path)}>
                        <DeleteIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Box sx={{ display: "flex", height: "100%", minHeight: 140, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0.75, p: 2, opacity: 0.7 }}>
                <MenuBookIcon sx={{ fontSize: 28, color: theme.palette.text.disabled, mb: 0.5 }} />
                <Typography sx={{ fontSize: 11.5, color: theme.palette.text.secondary, textAlign: "center" }}>
                  No recent projects
                </Typography>
              </Box>
            )}
          </Box>
        </Box>

      </div>

      {/* StatusBar-Style Footer Bar */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: 28,
          minHeight: 28,
          borderTop: "none",
          bgcolor: "transparent",
          px: 1.75,
          pb: 0.25,
          flexShrink: 0,
          userSelect: "none",
        }}
      >
        {/* Left: Version */}
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <Typography sx={{ fontSize: 11, color: "text.secondary", fontWeight: 500, fontFamily: "monospace" }}>
            {appVersion ? `v${appVersion} [${appChannel}]` : "v0.4.3"}
          </Typography>
        </Box>

        {/* Center: Copyright */}
        <Box
          className="clickable"
          onClick={(e) => {
            e.stopPropagation();
            try {
              import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl("https://iyal.ink"));
            } catch {
              window.open("https://iyal.ink", "_blank");
            }
          }}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            cursor: "pointer",
            "&:hover .corp-name": {
              color: "primary.main",
              textDecoration: "underline",
            },
          }}
        >
          <Typography variant="caption" sx={{ fontSize: 11, fontWeight: 400, color: "text.secondary" }}>
            © 2026
          </Typography>
          <Typography
            className="corp-name"
            variant="caption"
            sx={{
              fontSize: 11,
              fontWeight: 600,
              color: "text.secondary",
              transition: "color var(--duration-fast) var(--ease-glide)",
            }}
          >
            iyal.ink
          </Typography>
        </Box>

        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Box
            className="clickable"
            onClick={() => {
              import("@tauri-apps/plugin-opener")
                .then(({ openUrl }) => openUrl("https://discord.gg/zpFPpdAxnW"))
                .catch(() => window.open("https://discord.gg/zpFPpdAxnW", "_blank"));
            }}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.6,
              px: 1,
              py: 0.35,
              borderRadius: "5px",
              cursor: "pointer",
              transition: "var(--motion-interactive)",
              color: "text.secondary",
              "&:hover": {
                color: "text.primary",
                bgcolor: (t) => alpha(t.palette.text.primary, 0.06),
              },
            }}
          >
            <DiscordIcon sx={{ fontSize: 13 }} />
            <Typography sx={{ fontSize: 11, fontWeight: 500 }}>Discord</Typography>
          </Box>

          <Box
            component="button"
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                void import("@tauri-apps/plugin-opener").then(({ openUrl }) => openUrl("https://www.iyal.ink/support"));
              } else {
                window.open("https://www.iyal.ink/support", "_blank", "noopener,noreferrer");
              }
            }}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              px: 1.1,
              py: 0.4,
              borderRadius: "6px",
              border: "none",
              background: (t) => `linear-gradient(135deg, ${t.palette.primary.main}, color-mix(in srgb, ${t.palette.primary.main} 72%, #ff4d6d))`,
              boxShadow: (t) => `0 2px 10px ${alpha(t.palette.primary.main, 0.28)}`,
              cursor: "pointer",
              transition: "transform var(--duration-fast) var(--ease-glide), box-shadow var(--duration-fast) var(--ease-glide)",
              color: "primary.contrastText",
              "&:hover": {
                transform: "translateY(-1px)",
                boxShadow: (t) => `0 4px 14px ${alpha(t.palette.primary.main, 0.38)}`,
              },
            }}
          >
            <SupportHeartIcon sx={{ fontSize: 13 }} />
            <Typography sx={{ fontSize: 11, fontWeight: 500 }}>Support Us</Typography>
          </Box>

          <Tooltip title="Wiki">
            <IconButton
              onClick={() => void openWiki()}
              aria-label="Wiki"
              size="small"
              sx={{
                p: 0.4,
                color: "text.secondary",
                borderRadius: "5px",
                "&:hover": { color: "text.primary", bgcolor: (t) => alpha(t.palette.text.primary, 0.06) },
              }}
            >
              <HelpOutlinedIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Tooltip>

          <Tooltip title="Theme">
            <IconButton
              onClick={(e) => setThemeAnchorEl(e.currentTarget)}
              aria-label="Theme"
              size="small"
              sx={{
                p: 0.4,
                color: "text.secondary",
                borderRadius: "5px",
                "&:hover": { color: "text.primary", bgcolor: (t) => alpha(t.palette.text.primary, 0.06) },
              }}
            >
              <ColorLensIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Tooltip>

          <Tooltip title="Settings">
            <IconButton
              onClick={() => openSettingsWindow()}
              aria-label="Settings"
              size="small"
              sx={{
                p: 0.4,
                color: "text.secondary",
                borderRadius: "5px",
                "&:hover": { color: "text.primary", bgcolor: (t) => alpha(t.palette.text.primary, 0.06) },
              }}
            >
              <SettingsIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Tooltip>

          <Popover
            open={Boolean(themeAnchorEl)}
            anchorEl={themeAnchorEl}
            onClose={() => setThemeAnchorEl(null)}
            anchorOrigin={{ vertical: "top", horizontal: "right" }}
            transformOrigin={{ vertical: "bottom", horizontal: "right" }}
            slotProps={{
              paper: {
                sx: {
                  p: 1.5,
                  width: 240,
                  bgcolor: "background.paper",
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: "10px",
                  backgroundImage: "none",
                },
              },
            }}
          >
            {THEME_CATEGORIES.map((cat) => {
              const catThemes = themes.filter((t) => t.category === cat.category);
              return (
                <Box key={cat.label}>
                  <Typography variant="caption" sx={{ display: "block", color: "text.disabled", fontSize: "0.6rem", mb: 0.5, fontWeight: 600 }}>
                    {cat.label}
                  </Typography>
                  <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mb: 1 }}>
                    {cat.adaptiveId && (() => {
                      const meta = ADAPTIVE_THEME_META[cat.adaptiveId!];
                      const isActive = currentThemeId === cat.adaptiveId;
                      return (
                        <Tooltip key={cat.adaptiveId} title={meta.label + " (follows system)"} placement="top">
                          <Box
                            onClick={() => {
                              setTheme(cat.adaptiveId!);
                              setThemeAnchorEl(null);
                            }}
                            sx={{
                              width: 28, height: 28, borderRadius: "6px", cursor: "pointer",
                              border: "2px solid", borderColor: isActive ? "primary.main" : "transparent",
                              display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                              "&:hover": { borderColor: isActive ? "primary.main" : "divider", transform: "scale(1.05)" },
                              transition: "background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), opacity var(--duration-fast) var(--ease-glide)",
                            }}
                          >
                            <Box sx={{ bgcolor: meta.swatchColors[0] }} />
                            <Box sx={{ bgcolor: meta.swatchColors[1] }} />
                            <Box sx={{ bgcolor: meta.swatchColors[2] }} />
                            <Box sx={{ bgcolor: meta.swatchColors[3] }} />
                          </Box>
                        </Tooltip>
                      );
                    })()}
                    {catThemes.map((t) => {
                      const isActive = currentThemeId === t.id;
                      return (
                        <Tooltip key={t.id} title={t.name} placement="top">
                          <Box
                            onClick={() => {
                              setTheme(t.id);
                              setThemeAnchorEl(null);
                            }}
                            sx={{
                              width: 28, height: 28, borderRadius: "6px", cursor: "pointer",
                              border: "2px solid", borderColor: isActive ? "primary.main" : "transparent",
                              display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                              "&:hover": { borderColor: isActive ? "primary.main" : "divider", transform: "scale(1.05)" },
                              transition: "background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), opacity var(--duration-fast) var(--ease-glide)",
                            }}
                          >
                            <Box sx={{ bgcolor: t.colors.editor }} />
                            <Box sx={{ bgcolor: t.colors.sidebar }} />
                            <Box sx={{ bgcolor: t.colors.accent }} />
                            <Box sx={{ bgcolor: t.colors.dropdown }} />
                          </Box>
                        </Tooltip>
                      );
                    })}
                  </Box>
                </Box>
              );
            })}

            {customThemes.some(t => t.id !== "live") && (
              <>
                <Typography variant="caption" sx={{ display: "block", color: "text.disabled", fontSize: "0.6rem", mb: 0.5, fontWeight: 600 }}>
                  Custom
                </Typography>
                <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                  {customThemes.filter(t => t.id !== "live").map((t) => {
                    const isActive = currentThemeId === t.id;
                    return (
                      <Tooltip key={t.id} title={t.name} placement="top">
                        <Box
                          onClick={() => {
                            setTheme(t.id);
                            setThemeAnchorEl(null);
                          }}
                          sx={{
                            width: 28, height: 28, borderRadius: "6px", cursor: "pointer",
                            border: "2px solid", borderColor: isActive ? "primary.main" : "transparent",
                            display: "grid", gridTemplateColumns: "1fr 1fr", overflow: "hidden",
                            boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                            "&:hover": { borderColor: isActive ? "primary.main" : "divider", transform: "scale(1.05)" },
                            transition: "background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), opacity var(--duration-fast) var(--ease-glide)",
                          }}
                        >
                          <Box sx={{ bgcolor: t.colors.editor }} />
                          <Box sx={{ bgcolor: t.colors.sidebar }} />
                          <Box sx={{ bgcolor: t.colors.accent }} />
                          <Box sx={{ bgcolor: t.colors.dropdown }} />
                        </Box>
                      </Tooltip>
                    );
                  })}
                </Box>
              </>
            )}
          </Popover>
        </Box>
      </Box>
    </Box>
  );
};
