import { desktopMetrics } from "../theme/desktopMetrics";
import React, { useState, useEffect, useRef } from "react";
import { Box, Typography, IconButton } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { getTauriWindow } from "../utils";
import { DownloadIcon, MinimizeIcon, MaximizeWindowIcon, RestoreWindowIcon, CloseIcon } from "./Icons";

interface TitleBarProps {
  title: string;
  onClose: () => void;
  updateAvailable?: boolean;
  installUpdate?: () => void;
  isModal?: boolean;
  hideCloseBtn?: boolean;
  hideMaximize?: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({ 
  title, 
  onClose, 
  updateAvailable = false,
  installUpdate,
  isModal = false,
  hideCloseBtn = false,
  hideMaximize = false
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isResizable, setIsResizable] = useState(true);
  const lastClickTimeRef = useRef<number>(0);

  useEffect(() => {
    const win = getTauriWindow();
    if (!win) return;

    const checkWindow = async () => {
      try {
        setIsMaximized(await win.isMaximized());
        setIsResizable(await win.isResizable());
      } catch (e) {
        console.error("TitleBar window check failed", e);
      }
    };
    checkWindow();

    let unlisten: (() => void) | undefined;
    const setupListener = async () => {
      try {
        unlisten = await win.onResized(() => checkWindow());
      } catch (e) {
        console.error("TitleBar resize listener setup failed", e);
      }
    };
    setupListener();
    return () => { if (unlisten) unlisten(); };
  }, []);

  const handleMinimize = () => {
    try {
      getTauriWindow()?.minimize();
    } catch (e) {
      console.error("TitleBar minimize failed", e);
    }
  };

  const handleMaximize = async () => {
    try {
      const win = getTauriWindow();
      if (win && isResizable) {
        if (await win.isMaximized()) {
          await win.unmaximize();
          setIsMaximized(false);
        } else {
          await win.maximize();
          setIsMaximized(true);
        }
      }
    } catch (e) {
      console.error("TitleBar maximize failed", e);
    }
  };

  const handleStartDrag = async (e: React.MouseEvent) => {
    if (e.button === 0) {
      const target = e.target as HTMLElement;
      // Do not drag if clicking any button or child of a button
      const isIconButton = target.closest("button") || target.tagName === "BUTTON" || target.closest("[role='button']");
      if (!isIconButton) {
        const now = Date.now();
        if (now - lastClickTimeRef.current < 400 && isResizable) {
          handleMaximize();
          lastClickTimeRef.current = 0;
          return;
        }
        lastClickTimeRef.current = now;
        try {
          const win = getTauriWindow();
          if (win) await win.startDragging();
        } catch (e) {
          console.error("TitleBar startDragging failed", e);
        }
      }
    }
  };

  const showMaximize = isResizable && !hideMaximize;

  return (
    <Box
      data-tauri-drag-region
      onMouseDown={handleStartDrag}
      sx={{
        height: desktopMetrics.title,
        display: "flex",
        alignItems: "center",
        px: 0,
        justifyContent: "space-between",
        userSelect: "none",
        flexShrink: 0,
        borderBottom: "1px solid var(--separator-strong)",
        bgcolor: "var(--surface-titlebar)",
        position: 'relative',
        pr: 0,
        cursor: "default",
      }}
    >
      <Box 
        data-tauri-drag-region
        sx={{ 
          display: "flex", 
          alignItems: "center", 
          height: "100%",
          gap: 1.25, 
          minWidth: 0,
          pl: 2,
        }}
      >
        <Typography 
          data-tauri-drag-region
          title={title}
          variant="caption" 
          sx={{ 
            fontWeight: 600,
            fontSize: 13,
            color: "text.primary", 
            letterSpacing: 0, lineHeight: 1.15, overflowWrap: "anywhere",
            maxHeight: "100%", overflow: "auto",
          }}
        >
          {title}
        </Typography>
      </Box>

      <Box 
        sx={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: 0,
          flexShrink: 0,
          position: 'relative',
          height: '100%',
          bgcolor: 'inherit',
          zIndex: 11,
        }} 
        onMouseDown={(e) => e.stopPropagation()}
      >
        {updateAvailable && installUpdate && (
          <Box
            onClick={(e) => { e.stopPropagation(); installUpdate(); }}
            onMouseDown={(e) => e.stopPropagation()}
            title="Click to install update from Microsoft Store"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              height: 26,
              px: 1.25,
              cursor: 'default',
              bgcolor: (t) => alpha(t.palette.primary.main, 0.15),
              color: 'primary.main',
              fontSize: 11,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              flexShrink: 0,
              transition: 'var(--motion-interactive)',
              '&:hover': {
                bgcolor: (t) => alpha(t.palette.primary.main, 0.25),
              },
            }}
          >
            <DownloadIcon sx={{ fontSize: 12 }} />
            Update
          </Box>
        )}

        {!isModal && (
          <IconButton
            onClick={handleMinimize}
            title="Minimize"
            size="small"
            sx={{
              width: 40,
              height: "100%",
              color: 'text.secondary',
              '&:hover': { bgcolor: (t) => alpha(t.palette.text.primary, 0.08), color: 'text.primary' },
              transition: 'var(--motion-interactive)',
            }}
          >
            <MinimizeIcon sx={{ fontSize: 14 }} aria-hidden="true" />
          </IconButton>
        )}

        {!isModal && showMaximize && (
          <IconButton
            onClick={handleMaximize}
            title={isMaximized ? "Restore" : "Maximize"}
            size="small"
            sx={{
              width: 40,
              height: "100%",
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
        )}

        {!hideCloseBtn && (
          <IconButton
            onClick={onClose}
            title="Close"
            size="small"
            sx={{
              width: 40,
              height: "100%",
              color: 'text.secondary',
              '&:hover': { bgcolor: (theme) => alpha(theme.palette.error.main, 0.15), color: (theme) => theme.palette.error.main },
              transition: 'var(--motion-interactive)',
            }}
          >
            <CloseIcon sx={{ fontSize: 14 }} aria-hidden="true" />
          </IconButton>
        )}
      </Box>
    </Box>
  );
};
