import { desktopMetrics as size } from "./desktopMetrics";
import { desktopSurfaces as surface } from "./desktopSurfaces";

export const desktopControls = {
  popup: {
    backgroundColor: "var(--bg-dropdown)",
    color: "var(--dropdown-text)",
    border: "1px solid var(--menu-border)",
    borderRadius: 0,
    boxShadow: "var(--shadow-sm)",
    backgroundImage: "none",
  },
  option: {
    minHeight: size.row,
    padding: "4px 12px",
    fontSize: 13,
    lineHeight: 1.45,
    cursor: "default",
    transition: "none",
    borderRadius: 0,
    "&:hover, &.Mui-focusVisible, &.Mui-focused": { backgroundColor: "var(--menu-hover)" },
    "&.Mui-selected, &.Mui-selected:hover, &[aria-selected=true]": { backgroundColor: "var(--menu-selected)" },
  },
  row: {
    minHeight: size.row,
    cursor: "default",
    transition: "none",
    "&.Mui-selected": { backgroundColor: "color-mix(in srgb, var(--text-main) 10%, transparent)" },
    ":focus-within &.Mui-selected": { backgroundColor: "color-mix(in srgb, var(--accent-color) 16%, transparent)" },
  },
  bar: {
    display: "flex",
    alignItems: "center",
    flexShrink: 0,
    gap: 4,
    minHeight: size.panel,
    paddingInline: 12,
    backgroundColor: surface.header,
    borderBottom: surface.divider,
  },
  button: {
    width: size.control,
    height: size.control,
    cursor: "default",
    borderRadius: 0,
    "& svg": { width: 16, height: 16 },
  },
} as const;
