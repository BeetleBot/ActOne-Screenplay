import { DocumentTab } from "../ui/DocumentTab";
import { desktopMetrics } from "../../theme/desktopMetrics";
import {useContextActions} from "../../plugins/menuActions";
import { motionScrollBehavior } from "../../theme/motion";
import { focusTransition } from "../../theme/motion";
import React, { useState, useEffect, useRef } from "react";
import { useFileActions, useWorkspaceMetadata, useUI } from "../../context";
import { getTauriWindow } from "../../utils";
import { alpha } from "@mui/material/styles";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import { CloseIcon, AddIcon, MinimizeIcon, MaximizeWindowIcon, RestoreWindowIcon } from "../Icons";
import { logger } from "../../utils/logger";
import { ContextMenu, type ContextMenuItem } from "../ContextMenu";

export const HeaderBar = React.memo(() => {
  const { files, activeFileId } = useWorkspaceMetadata();
  const { selectFile, newFile, closeFile, closeOthers, closeAll } = useFileActions();
  const { isZenMode } = useUI();
  const [isMaximized, setIsMaximized] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; fileId: string } | null>(null);
  const pluginItems=useContextActions("projectFile",!!contextMenu&&contextMenu.fileId===activeFileId);
  const tabsContainerRef = useRef<HTMLDivElement>(null);

  const handleContextMenu = (e: React.MouseEvent, fileId: string) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, fileId });
  };

  useEffect(() => {
    const checkMaximized = async () => {
      const win = getTauriWindow();
      if (win) setIsMaximized(await win.isMaximized());
    };
    checkMaximized();

    let unlisten: (() => void) | undefined;
    const setupListener = async () => {
      const win = getTauriWindow();
      if (win) unlisten = await win.onResized(() => checkMaximized());
    };
    setupListener();
    return () => { if (unlisten) unlisten(); };
  }, []);

  useEffect(() => {
    const activeTab = tabsContainerRef.current?.querySelector(".header-tab.active");
    if (activeTab) activeTab.scrollIntoView({ behavior: motionScrollBehavior(), block: 'nearest', inline: 'center' });
  }, [activeFileId]);

  useEffect(() => {
    const container = tabsContainerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        container.scrollLeft += e.deltaY;
      }
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, []);

  const handleClose = () => { try { getTauriWindow()?.close(); } catch (e) { logger.error("header", String(e)); } };
  const handleMinimize = () => { try { getTauriWindow()?.minimize(); } catch (e) { logger.error("header", String(e)); } };
  const handleMaximize = async () => {
    try {
      const win = getTauriWindow();
      if (win) {
        if (await win.isMaximized()) { await win.unmaximize(); setIsMaximized(false); }
        else { await win.maximize(); setIsMaximized(true); }
      }
    } catch (e) { logger.error("header", String(e)); }
  };

  const lastClickTimeRef = useRef<number>(0);
  const handleStartDrag = async (e: React.MouseEvent) => {
    if (e.button === 0) {
      const target = e.target as HTMLElement;
      const isTab = target.closest(".header-tab");
      const isIconButton = target.closest("button") || target.tagName === "BUTTON";
      const isInput = target.closest("input") || target.tagName === "INPUT";
      const isClickable = target.closest(".clickable") || target.closest(".MuiMenuItem-root") || target.closest(".MuiMenu-root") || target.closest(".context-menu") || target.closest(".MuiBackdrop-root") || target.tagName === "LI";

      if (!isTab && !isIconButton && !isInput && !isClickable) {
        const now = Date.now();
        if (now - lastClickTimeRef.current < 400) { handleMaximize(); lastClickTimeRef.current = 0; return; }
        lastClickTimeRef.current = now;
        try { const win = getTauriWindow(); if (win) await win.startDragging(); } catch (e) { logger.error("header", String(e)); }
      }
    }
  };

  return (
    <AppBar
      id="header-bar"
      inert={isZenMode}
      position="static"
      elevation={0}
      onMouseDown={handleStartDrag}
      sx={{
        bgcolor: 'var(--surface-titlebar)',
        boxShadow: 'inset 0 -1px var(--separator-strong)',
        color: (theme) => theme.palette.text.secondary,
        boxSizing: 'border-box',
        height: isZenMode ? 0 : desktopMetrics.title,
        minHeight: isZenMode ? 0 : desktopMetrics.title,
        zIndex: 10,
        pointerEvents: isZenMode ? 'none' : 'auto',
        transition: focusTransition,
        opacity: isZenMode ? 0 : 1,
        overflow: 'hidden',
      }}


    >
      <Box sx={{ display: 'flex', alignItems: 'center', height: desktopMetrics.title, minHeight: desktopMetrics.title, pl: 0, pr: '120px', position: 'relative' }}>
        {/* Tab Track */}
        <Box
          ref={tabsContainerRef}
          className="header-tabs-container"
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none',
            pl: 0,
            pr: 0.5,
            gap: 0,
          }}
        >

          {files.map((file) => {
            const display = file.filePath ? file.filePath.split(/[/\\]/).pop() : "Untitled";
            const isActive = file.id === activeFileId;
            return (
              <DocumentTab
                key={file.id}
                tabIndex={isActive ? 0 : -1}
                role="group" aria-label={display}
                onKeyDown={event => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter") selectFile(file.id);
                }}
                className={`header-tab ${isActive ? "active" : ""} ${file.isDirty ? "dirty" : ""}`}
                onClick={() => selectFile(file.id)}
                onContextMenu={(e) => handleContextMenu(e, file.id)}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (e.button === 1) { e.preventDefault(); closeFile(file.id); }
                }}
                onMouseUp={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
              >
                <span className="tab-name" style={{ fontFamily: 'var(--font-ui, "Inter", sans-serif)', fontWeight: isActive ? 600 : 500, letterSpacing: "0.005em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{display}</span>
                {file.isDirty && (
                  <Box
                    sx={{
                      width: 6, height: 6,
                      bgcolor: '#f59e0b',
                      flexShrink: 0,
                    }}
                  />
                )}
                <IconButton
                  size="small"
                  className="tab-close" aria-label={`Close ${display}`}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();

                  }}
                  onClick={(e) => {
                    closeFile(file.id);
                    e.stopPropagation();
                    e.preventDefault();
                  }}
                  sx={{
                    p: '3px',
                    opacity: 0.6,
                    color: 'inherit',
                    '&:hover': {
                      opacity: 1,
                      bgcolor: (t) => alpha(t.palette.error.main, 0.12),
                      color: 'error.main'
                    },
                    ml: 0.25
                  }}
                >
                  <CloseIcon sx={{ fontSize: 13 }} />
                </IconButton>
              </DocumentTab>
            );
          })}
            <IconButton
              size="small"
              aria-label="New project" title="New project (Ctrl+N)"
              onClick={(e) => { e.stopPropagation(); newFile(); }}
              onMouseDown={(e) => e.stopPropagation()}
              sx={{
                width: 32,
                height: 32,
                color: 'text.secondary',
                bgcolor: 'transparent',
                border: 'none',
                '&:hover': {
                  color: 'primary.main',
                  bgcolor: (t) => alpha(t.palette.primary.main, 0.15),
                },
                transition: 'var(--motion-interactive)',
              }}
            >
              <AddIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>

          <ContextMenu
            open={contextMenu !== null}
            x={contextMenu?.x ?? 0}
            y={contextMenu?.y ?? 0}
            items={contextMenu ? [
              { label: "Close", action: () => closeFile(contextMenu.fileId) },
              { label: "Close Others", action: () => closeOthers(contextMenu.fileId) },
              { label: "Close All", action: closeAll },
              ...(pluginItems.length?[{label:"Plugins",children:pluginItems}]:[]),
            ] satisfies ContextMenuItem[] : []}
            onClose={() => setContextMenu(null)}
          />

          {/* Window Controls */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0,
              flexShrink: 0,
              position: 'absolute',
              right: 0,
              top: 0,
              height: '100%',
              bgcolor: 'inherit',
              zIndex: 11,
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <IconButton
              onClick={handleMinimize}
              title="Minimize"
              size="small"
              sx={{
                width: 40,
                height: '100%',
                color: 'text.secondary',
                '&:hover': { bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: 'text.primary' },
                transition: 'var(--motion-interactive)',
              }}
            >
              <MinimizeIcon sx={{ fontSize: 14 }} aria-hidden="true" />
            </IconButton>
            <IconButton
              onClick={handleMaximize}
              title={isMaximized ? "Restore" : "Maximize"}
              size="small"
              sx={{
                width: 40,
                height: '100%',
                color: 'text.secondary',
                '&:hover': { bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: 'text.primary' },
                transition: 'var(--motion-interactive)',
              }}
            >
              {isMaximized ? (
                <RestoreWindowIcon sx={{ fontSize: 14 }} aria-hidden="true" />
              ) : (
                <MaximizeWindowIcon sx={{ fontSize: 14 }} aria-hidden="true" />
              )}
            </IconButton>
            <IconButton
              onClick={handleClose}
              title="Close"
              size="small"
              sx={{
                width: 40,
                height: '100%',
                color: 'text.secondary',
                '&:hover': { bgcolor: (theme) => alpha(theme.palette.error.main, 0.15), color: (theme) => theme.palette.error.main },
                transition: 'var(--motion-interactive)',
              }}
            >
              <CloseIcon sx={{ fontSize: 14 }} aria-hidden="true" />
            </IconButton>
          </Box>
        </Box>
    </AppBar>
  );
});
