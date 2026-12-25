import { Box } from "@mui/material";
import type { RevisionGeneration } from "../../utils/revisionCore";

// Keep swatches saturated, independent of the writer's screenplay ink color.
// Yellow, Goldenrod and Buff use lemon, amber and tan respectively.
export const lightSwatches = ["#ffffff", "#075fd7", "#da2088", "#f8da00", "#008444", "#d87400", "#bf9d77", "#fa6b61", "#ac0028"];
export const darkSwatches = ["#ffffff", "#56adff", "#ff82c4", "#ffea59", "#54d88b", "#ffac28", "#e2bd94", "#ff897a", "#ff395a"];

export function PassDot({ id, size = 10 }: { id: number; size?: number }) {
  return <Box aria-hidden="true" component="span" data-pass-dot={id} sx={theme => ({
      width: size, height: size, flexShrink: 0, borderRadius: "50%", boxSizing: "border-box",
      backgroundColor: (theme.palette.mode === "light" ? lightSwatches : darkSwatches)[id],
      boxShadow: "inset 0 0 0 1px " + (theme.palette.mode === "light" ? "rgba(0,0,0,.42)" : "rgba(255,255,255,.32)"),
    })} />;
}

export function PassLabel({ pass }: { pass: RevisionGeneration }) {
  return <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 1, whiteSpace: "nowrap", verticalAlign: "middle" }}>
    <PassDot id={pass.id} />
    {pass.name} {pass.symbol}
  </Box>;
}
