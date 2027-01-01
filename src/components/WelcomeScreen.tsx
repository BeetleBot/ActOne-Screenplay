import { Toolbar } from "./ui/Toolbar";
import { EmptyState } from "./ui/EmptyState";
import { SearchField } from "./ui/SearchField";
import { ContextMenu } from "./ContextMenu";
import { MinimizeIcon, CloseIcon, Dashboard2AddIcon } from "./Icons";
import { BROWSER_SCREENPLAY_ACCEPT } from "../utils/importFormats";
import { openWiki } from "../utils/openWiki";
import React, { useCallback, useEffect } from "react";
import { useTheme as useAppTheme } from "../context/ThemeContext";
import type { RecentFile } from "../hooks/useRecentFiles";
import type { FileContextProps } from "../context/FileContext";
import { themes, THEME_CATEGORIES } from "../theme";
import { invoke } from "@tauri-apps/api/core";
import { useWelcomeHandoff } from "../hooks/useWelcomeHandoff";
import { DropOverlay } from "./DropOverlay";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useModalWindows } from "../hooks/useModalWindows";
import { useStoreUpdateCheck } from "../hooks/useStoreUpdateCheck";
import { Box, Typography, useTheme, alpha, IconButton, Popover } from "@mui/material";
import { logger } from "../utils/logger";
import { ThemeLogo } from "./ThemeLogo";
import { ThemeSwatchButton } from "./ThemeSwatch";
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
} from "./WelcomeIcons";

interface WelcomeScreenWindowProps {
  files: Pick<FileContextProps, "recentFiles" | "removeFromRecent">;
  editor?: Pick<FileContextProps, "newFile" | "openFile" | "openFilePath" | "importAsActoneProject">;
  standalone?: boolean;
  onOpenTutorials?: () => void;
}

async function openWelcomeLink(url: string) {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
      return;
    } catch (error) {
      logger.warn("welcome", "Unable to open external link", error);
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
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
  return src && !failed ? (
    <img
      decoding="async"
      loading="lazy"
      className="welcome-project-thumbnail"
      src={src}
      alt=""
      onError={() => setFailed(true)}
    />
  ) : fileType === "actone" ? (
    <MenuBookIcon sx={{ fontSize: 14 }} />
  ) : (
    <DescriptionIcon sx={{ fontSize: 14 }} />
  );
}

export const WelcomeScreenWindow: React.FC<WelcomeScreenWindowProps> = ({
  standalone = false,
  onOpenTutorials,
  files,
  editor,
}) => {
  const { recentFiles, removeFromRecent } = files;
  const [filter, setFilter] = React.useState("");
  const [context, setContext] = React.useState<{ x: number; y: number; path: string } | null>(null);
  const visibleFiles = recentFiles.filter((file) =>
    [file.name, file.path, file.genre, file.logline].some((value) =>
      value?.toLowerCase().includes(filter.trim().toLowerCase()),
    ),
  );
  const { openTutorialsWindow, openSettingsWindow, openPluginsWindow } = useModalWindows();
  const { theme: currentThemeId, setTheme, customThemes } = useAppTheme();
  const [themeAnchorEl, setThemeAnchorEl] = React.useState<HTMLElement | null>(null);
  const appVersion = __APP_VERSION__;
  const appChannel = __APP_CHANNEL__;

  const theme = useTheme();
  const { updateAvailable, installUpdate } = useStoreUpdateCheck();

  const { dragging, launchEditor } = useWelcomeHandoff(standalone);

  const openProject = useCallback(async () => {
    try {
      const result = await invoke<{ path: string; content: string } | null>("open_file_dialog");
      if (result && result.path) {
        await launchEditor("open", result.path);
      }
    } catch (e) {
      logger.error("welcome", "handleOpen failed", e);
    }
  }, [launchEditor]);

  useEffect(() => {
    if (!standalone) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key !== "n" && key !== "o") return;
      event.stopPropagation();
      event.preventDefault();
      if (key === "n") void launchEditor("new");
      else void openProject();
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [standalone, launchEditor, openProject]);

  const closeWelcome = async () => {
    try {
      await getCurrentWindow().close();
    } catch (error) {
      logger.error("welcome", "closeWelcome failed", error);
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
      // Portaled popovers bubble React events through this window despite
      // living outside its DOM. Native dragging would swallow their clicks.
      if (!e.currentTarget.contains(target) || themeAnchorEl) return;
      const isInteractive =
        target.closest("button, input, .MuiInputBase-root") ||
        target.tagName === "BUTTON" ||
        target.closest("[role='button']") ||
        target.closest(".clickable");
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
    if (standalone) await launchEditor("new");
    else editor?.newFile();
  };

  const handleOpen = async () => {
    if (useDesktopImport) {
      await openProject();
      return;
    }
    await editor?.openFile();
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
            fountainText = (await import("../utils/text")).parseScriptFileToFountain(
              result.path,
              new Uint8Array(bytes),
            );
          } else {
            const raw = await invoke<string>("read_file_content", { path: result.path });
            fountainText = (await import("../utils/text")).parseScriptFileToFountain(result.path, raw);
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
          await launchEditor("import");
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
        fountainText = (await import("../utils/text")).parseScriptFileToFountain(f.name, new Uint8Array(buf));
      } else {
        const text = await f.text();
        fountainText = (await import("../utils/text")).parseScriptFileToFountain(f.name, text);
      }
      await editor?.importAsActoneProject(fountainText, name, false);
    };
    input.click();
  };

  const handleTemplates = async () => {
    if (standalone) await launchEditor("template");
    else editor?.newFile();
  };

  const handleOpenRecent = async (path: string) => {
    if (standalone) await launchEditor("open", path);
    else editor?.openFilePath(path);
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
      {dragging && <DropOverlay />}
      <Box
        sx={{
          flexShrink: 0,
          height: 38,
          justifyContent: "flex-end",
          bgcolor: "var(--surface-titlebar)",
          borderBottom: "1px solid var(--separator-strong)",
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          userSelect: "none",
        }}
      >
        <header className="welcome-brand">
          <span className="welcome-logo-badge" aria-hidden="true">
            <ThemeLogo variant="solid" sx={{ width: 20, height: 20 }} />
          </span>
          <h1 id="welcome-brand-title">
            ActOne <span>Screenplay</span>
          </h1>
        </header>
        {updateAvailable && installUpdate && (
          <Box
            onClick={(e) => {
              e.stopPropagation();
              installUpdate();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            title="Click to install update from Microsoft Store"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              height: 22,
              px: 1,
              mr: 0.5,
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
            width: 40,
            height: "100%",
            color: "text.secondary",
            "&:hover": { bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: "text.primary" },
            transition: "var(--motion-interactive)",
          }}
        >
          <MinimizeIcon sx={{ fontSize: 14 }} aria-hidden="true" />
        </IconButton>
        <IconButton
          onClick={closeWelcome}
          title="Close"
          size="small"
          sx={{
            width: 40,
            height: "100%",
            color: "text.secondary",
            "&:hover": { bgcolor: (t) => alpha(t.palette.error.main, 0.15), color: (t) => t.palette.error.main },
            transition: "var(--motion-interactive)",
          }}
        >
          <CloseIcon sx={{ fontSize: 14 }} aria-hidden="true" />
        </IconButton>
      </Box>

      <div className="welcome-panes">
        <section className="welcome-actions-pane" aria-labelledby="welcome-brand-title">
          <nav className="welcome-action-band" aria-label="Project actions">
            <div className="welcome-action-group">
              <button
                type="button"
                className="welcome-action-primary"
                title={standalone ? "New Project (Ctrl+N)" : undefined}
                aria-keyshortcuts={standalone ? "Control+N Meta+N" : undefined}
                onClick={handleNew}
              >
                <AddIcon />
                New Project
              </button>
              <button
                type="button"
                title={standalone ? "Open Project (Ctrl+O)" : undefined}
                aria-keyshortcuts={standalone ? "Control+O Meta+O" : undefined}
                onClick={handleOpen}
              >
                <FolderOpenIcon />
                Open Project
              </button>
              <button type="button" onClick={handleImport}>
                <UploadIcon />
                Import Script
              </button>
            </div>
            <div className="welcome-action-group welcome-action-group--resources">
              <button type="button" onClick={handleTemplates}>
                <MenuBookIcon />
                Templates
              </button>
              <button type="button" onClick={() => (onOpenTutorials ? onOpenTutorials() : openTutorialsWindow())}>
                <HelpOutlinedIcon />
                Tutorials
              </button>
            </div>
          </nav>
          <nav className="welcome-action-band welcome-utilities" aria-label="Resources and preferences">
            <div className="welcome-action-group">
              <button type="button" onClick={() => void openWiki()}>
                <HelpOutlinedIcon />
                Wiki
              </button>
              <button type="button" onClick={() => void openWelcomeLink("https://discord.gg/zpFPpdAxnW")}>
                <DiscordIcon />
                Discord
              </button>
              <button type="button" onClick={() => void openWelcomeLink("https://www.iyal.ink/support")}>
                <SupportHeartIcon />
                Support Us
              </button>
            </div>
            <div className="welcome-action-group">
              {standalone && typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && (
                <button
                  type="button"
                  onClick={() =>
                    void Promise.resolve(openPluginsWindow()).catch((error) =>
                      logger.error("welcome", "Plugin Manager failed", error),
                    )
                  }
                >
                  <Dashboard2AddIcon />
                  Plugin Manager
                </button>
              )}
              <button
                type="button"
                aria-expanded={!!themeAnchorEl}
                onClick={(event) => setThemeAnchorEl(event.currentTarget)}
              >
                <ColorLensIcon />
                Theme
              </button>
              <button type="button" onClick={() => openSettingsWindow()}>
                <SettingsIcon />
                Settings
              </button>
            </div>
          </nav>
          <div className="welcome-about">
            <span>{appVersion ? `v${appVersion} [${appChannel}]` : "ActOne"}</span>
            <button type="button" onClick={() => void openWelcomeLink("https://iyal.ink")}>
              © 2026 iyal.ink
            </button>
          </div>
        </section>

        <Box
          component="section"
          aria-labelledby="welcome-recent-heading"
          className="welcome-recents-pane"
          sx={{
            bgcolor: "background.paper",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <Toolbar sx={{ flexWrap: "wrap", py: 0.5, gap: 1 }}>
            <Typography id="welcome-recent-heading" component="h2" sx={{ fontSize: 13, fontWeight: 600, mr: "auto" }}>
              Recent files
            </Typography>
            <SearchField
              type="search"
              size="small"
              placeholder="Find projects"
              value={filter}
              slotProps={{ htmlInput: { "aria-label": "Find projects" } }}
              onChange={(event) => setFilter(event.target.value)}
              sx={{ width: 150 }}
            />
          </Toolbar>

          <Box
            sx={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
              overflowY: "auto",
              p: 1.5,
            }}
          >
            {visibleFiles.length > 0 ? (
              <ul
                className="welcome-recent-list"
                onKeyDown={(event) => {
                  const rows = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>(".welcome-recent-open"),
                  );
                  const index = rows.indexOf(event.target as HTMLButtonElement);
                  if (index < 0) return;
                  const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
                  const next = {
                    ArrowRight: index + 1,
                    ArrowLeft: index - 1,
                    ArrowDown: index + columns,
                    ArrowUp: index - columns,
                    Home: 0,
                    End: rows.length - 1,
                  };
                  if (!Object.prototype.hasOwnProperty.call(next, event.key)) return;
                  event.preventDefault();
                  rows[next[event.key as keyof typeof next]]?.focus();
                }}
              >
                {visibleFiles.map((item: RecentFile) => {
                  const latest = item === recentFiles[0];
                  return (
                    <li className={latest ? "welcome-recent is-latest" : "welcome-recent"} key={item.path}>
                      <button
                        type="button"
                        className="welcome-recent-open"
                        aria-label={`${latest ? "Continue Writing" : "Open"} ${item.name}`}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          setContext({ path: item.path, x: event.clientX, y: event.clientY });
                        }}
                        title={item.path}
                        onClick={() => void handleOpenRecent(item.path)}
                      >
                        <span className="welcome-recent-thumb" aria-hidden="true">
                          <RecentThumbnail
                            key={item.thumbnailSrc}
                            src={item.thumbnailSrc}
                            fileType={getFileTypeIcon(item.name)}
                          />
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
                      <button
                        type="button"
                        className="welcome-recent-remove"
                        aria-label={`Remove ${item.name} from recent files`}
                        onClick={() => removeFromRecent(item.path)}
                      >
                        <DeleteIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState sx={{ flex: 1 }}>
                <MenuBookIcon sx={{ fontSize: 28, color: theme.palette.text.disabled, mb: 0.5 }} />
                <Typography sx={{ fontSize: 11.5, color: theme.palette.text.secondary, textAlign: "center" }}>
                  {filter ? "No matching projects" : "No recent projects"}
                </Typography>
              </EmptyState>
            )}
          </Box>
        </Box>
      </div>

      {context && (
        <ContextMenu
          open
          x={context.x}
          y={context.y}
          onClose={() => setContext(null)}
          items={[
            { label: "Open", action: () => void handleOpenRecent(context.path) },
            { label: "Remove from recent files", action: () => removeFromRecent(context.path) },
          ]}
        />
      )}
      <Popover
        open={Boolean(themeAnchorEl)}
        anchorEl={themeAnchorEl}
        onClose={() => setThemeAnchorEl(null)}
        onMouseDown={(e) => e.stopPropagation()}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              p: 1.5,
              width: 240,
            },
          },
        }}
      >
        {THEME_CATEGORIES.map((cat) => {
          const catThemes = themes.filter((t) => t.category === cat.category);
          return (
            <Box key={cat.label}>
              <Typography
                variant="caption"
                sx={{ display: "block", color: "text.disabled", fontSize: "0.6rem", mb: 0.5, fontWeight: 600 }}
              >
                {cat.label}
              </Typography>
              <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", mb: 1 }}>
                {catThemes.map((t) => {
                  const isActive = currentThemeId === t.id;
                  return (
                    <ThemeSwatchButton
                      key={t.id}
                      themeId={t.id}
                      name={t.name}
                      colors={t.colors}
                      selected={isActive}
                      onSelect={() => {
                        setTheme(t.id);
                        setThemeAnchorEl(null);
                      }}
                    />
                  );
                })}
              </Box>
            </Box>
          );
        })}

        {customThemes.some((t) => t.id !== "live") && (
          <>
            <Typography
              variant="caption"
              sx={{ display: "block", color: "text.disabled", fontSize: "0.6rem", mb: 0.5, fontWeight: 600 }}
            >
              Custom
            </Typography>
            <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
              {customThemes
                .filter((t) => t.id !== "live")
                .map((t) => {
                  const isActive = currentThemeId === t.id;
                  return (
                    <ThemeSwatchButton
                      key={t.id}
                      themeId={t.id}
                      name={t.name}
                      colors={t.colors}
                      selected={isActive}
                      onSelect={() => {
                        setTheme(t.id);
                        setThemeAnchorEl(null);
                      }}
                    />
                  );
                })}
            </Box>
          </>
        )}
      </Popover>
    </Box>
  );
};
