import { Box } from "@mui/material";
import { desktopMetrics } from "../../theme/desktopMetrics";

interface SplitterProps {
  side: "left" | "right";
  open: boolean;
  width: number;
  resize: (width: number) => void;
  onDrag: (active: boolean) => void;
}

export function Splitter({ side, open, width, resize, onDrag }: SplitterProps) {
  const { min, max, initial } = desktopMetrics[side];
  const left = side === "left";
  return (
    <Box
      className={left ? "sidebar-resizer" : "right-pane-resizer"}
      role="separator"
      aria-orientation="vertical"
      aria-hidden={!open}
      aria-label={left ? "Sidebar width" : "Right pane width"}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={open ? 0 : -1}
      title="Drag or use arrow keys to resize. Double-click to reset."
      onDoubleClick={() => resize(initial)}
      onKeyDown={(event) => {
        const step = left ? 10 : -10;
        const next = { ArrowLeft: width - step, ArrowRight: width + step, Home: min, End: max, Enter: initial };
        if (!Object.prototype.hasOwnProperty.call(next, event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        resize(Math.max(min, Math.min(max, next[event.key as keyof typeof next])));
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        onDrag(true);
      }}
      onLostPointerCapture={() => onDrag(false)}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const rect = event.currentTarget.parentElement!.getBoundingClientRect();
        const pixels = left ? event.clientX - rect.left : rect.right - event.clientX;
        resize(Math.max(min, Math.min(max, Math.round(pixels))));
      }}
      sx={{
        display: open ? "block" : "none",
        position: "relative",
        zIndex: 2,
        flex: "0 0 1px",
        cursor: "col-resize",
        touchAction: "none",
        bgcolor: "var(--separator-strong)",
        "&::before": { content: '""', position: "absolute", inset: "0 -3px" },
        "&:hover, &:focus-visible, &:active": { bgcolor: "primary.main", outline: "1px solid var(--accent-color)" },
      }}
    />
  );
}
