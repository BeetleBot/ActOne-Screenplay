import { useMotionPresence } from "../hooks/useMotionPresence";
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { Box, Paper, IconButton } from "@mui/material";
import { useUI } from "../context";
import { CloseIcon } from "./Icons";
import { ErrorBoundary } from "./ErrorBoundary";
import { paneHandleTransition, paneTransition, reducedPaneMotion } from "./paneMotion";

interface RightPaneProps {
  type: string;
  isOpen?: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  errorBoundaryName?: string;
  ariaLabel?: string;
}

export const RightPane: React.FC<RightPaneProps> = ({
  type,
  isOpen = true,
  onClose,
  children,
  errorBoundaryName = "right-pane",
  ariaLabel = "Find and Replace",
}) => {
  const { rightPaneWidth, setRightPaneWidth } = useUI();
  const [isDragging, setIsDragging] = useState(false);
  const effectiveWidth = isOpen ? rightPaneWidth : 0;
  const present = useMotionPresence(isOpen);
  const lastContent = useRef({ type, children, errorBoundaryName });
  useLayoutEffect(() => {
    if (isOpen) lastContent.current = { type, children, errorBoundaryName };
  }, [isOpen, type, children, errorBoundaryName]);
  // Preview portals must be released immediately when their host is removed.
  const keepClosingContent = present && ["search", "prompt", "rename-character"].includes(lastContent.current.type);
  const content = isOpen ? { type, children, errorBoundaryName } : keepClosingContent ? lastContent.current : null;

  useEffect(() => {
    if (!isDragging) return;
    const handleUp = () => {
      setIsDragging(false);
    };
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    window.addEventListener("blur", handleUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const iframes = Array.from(document.querySelectorAll("iframe"));
    for (const frame of iframes) frame.style.pointerEvents = "none";
    return () => {
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      window.removeEventListener("blur", handleUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      for (const frame of iframes) frame.style.pointerEvents = "";
    };
  }, [isDragging]);

  return (
    <>
      <Box
        className="right-pane-resizer"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsDragging(true);
        }}
        onPointerMove={(e) => {
          if (!isDragging) return;
          const newWidth = Math.max(240, Math.min(700, window.innerWidth - e.clientX));
          setRightPaneWidth(newWidth);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setIsDragging(false);
        }}
        onPointerCancel={() => setIsDragging(false)}
        sx={{
          width: isOpen ? 4 : 0,
          cursor: "col-resize",
          flexShrink: 0,
          my: 1,
          borderRadius: '0px',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          "&:hover": { bgcolor: "primary.main", opacity: 0.5 },
          transition: isDragging ? "none" : paneHandleTransition,
          "--pane-duration": isOpen ? "var(--duration-smooth)" : "var(--duration-normal)",
          ...reducedPaneMotion,
        }}
      />
      <Paper
        className="right-pane"
        elevation={0}
        data-pane-type={type}
        aria-label={isOpen ? ariaLabel : undefined}
        aria-hidden={!isOpen}
        inert={!isOpen}
        sx={{
          width: effectiveWidth,
          minWidth: effectiveWidth,
          maxWidth: effectiveWidth,
          flexShrink: 0,
          flexGrow: 0,
          m: 0,
          borderRadius: 0,
          border: "none",
          boxShadow: "none",
          bgcolor: 'background.paper',
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          position: "relative",
          pointerEvents: isOpen ? 'auto' : 'none',
          opacity: isOpen ? 1 : 0,
          transition: isDragging ? "none" : paneTransition,
          ...reducedPaneMotion,
          "--pane-duration": isOpen ? "var(--duration-smooth)" : "var(--duration-normal)",
        }}
      >
        {onClose && <IconButton
          size="small"
          aria-label="Close pane"
          onClick={onClose}
          sx={{
            position: "absolute",
            top: 6,
            right: 6,
            zIndex: 2,
            opacity: 0.6,
            "&:hover": { opacity: 1 },
          }}
        >
          <CloseIcon sx={{ fontSize: 16 }} />
        </IconButton>}
        {content && <ErrorBoundary key={content.type} name={content.errorBoundaryName}>
          <Box sx={{ width: rightPaneWidth, height: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
            {content.children}
          </Box>
        </ErrorBoundary>}
      </Paper>
    </>
  );
};


