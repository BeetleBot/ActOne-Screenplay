import { Box, ButtonBase, Typography } from "@mui/material";
import { Dashboard2AddIcon, DescriptionIcon, MenuBookIcon, UploadIcon } from "../Icons";
import { desktopSurfaces } from "../../theme/desktopSurfaces";

import { ThemeLogo } from "../ThemeLogo";
import { desktopControls } from "../../theme/desktopControls";

const documents = [
  {
    type: "fountain",
    title: "New Screenplay",
    hint: "Fountain format with automatic screenplay pagination",
    badge: ".fountain",
    Icon: DescriptionIcon,
  },
  {
    type: "markdown",
    title: "New Prose Document",
    hint: "Markdown format for treatments, chapters, and notes",
    badge: ".md",
    Icon: MenuBookIcon,
  },
  {
    type: "canvas",
    title: "New Canvas File",
    hint: "Plan your story with notes, shapes, and pictures",
    badge: ".excalidraw",
    Icon: Dashboard2AddIcon,
  },
  {
    type: "import",
    title: "Import File...",
    hint: "Import .fountain, .pdf, .fdx, .fadein, .scrite, .docx, or .md",
    badge: "Import",
    Icon: UploadIcon,
  },
] as const;

interface LandingPadProps {
  create: (type: Exclude<(typeof documents)[number]["type"], "import">) => void;
  importFile: () => void;
  showTemplates: () => void;
}

export function LandingPad({ create, importFile, showTemplates }: LandingPadProps) {
  return (
    <Box
      id="landing-pad"
      component="section"
      aria-labelledby="landing-title"
      sx={{
        display: "flex",
        flex: 1,
        minHeight: 0,
        overflowY: "auto",
        p: 2,
        userSelect: "none",
        bgcolor: "background.default",
        color: "text.primary",
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: 448,
          minWidth: 0,
          m: "auto",

          textAlign: "center",
          containerType: "inline-size",
          "& button": {
            ...desktopControls.row,
            "&:hover": { bgcolor: "action.hover" },
            "&:active": { bgcolor: "action.selected" },
            "&.Mui-focusVisible": { outline: "2px solid var(--accent-color)", outlineOffset: -2 },
          },
        }}
      >
        <ThemeLogo variant="solid" sx={{ width: 32, height: 32, margin: "0 auto 6px" }} />
        <Typography id="landing-title" component="h1" sx={{ fontSize: 18, fontWeight: 600 }}>
          ActOne Screenplay
        </Typography>
        <Typography sx={{ fontSize: 13, color: "text.secondary", mt: 0.5, mb: 1.5 }}>
          Create or import documents for this project
        </Typography>
        <Box
          sx={{ borderBlock: desktopSurfaces.boundary, "& > button + button": { borderTop: desktopSurfaces.divider } }}
        >
          {documents.map(({ type, title, hint, badge, Icon }) => (
            <ButtonBase
              key={type}
              onClick={() => (type === "import" ? importFile() : create(type))}
              sx={{ width: "100%", textAlign: "left", gap: 1.5, p: 1.5 }}
            >
              <Box
                component="span"
                sx={{
                  display: "grid",
                  placeItems: "center",
                  width: 32,
                  height: 32,
                  flexShrink: 0,
                  bgcolor: "action.hover",
                  color: "text.secondary",
                }}
              >
                <Icon sx={{ fontSize: 18 }} />
              </Box>
              <Box component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <Typography component="span" sx={{ display: "block", fontSize: 14, fontWeight: 600 }}>
                  {title}
                </Typography>
                <Typography
                  component="span"
                  sx={{ display: "block", fontSize: 12, lineHeight: 1.4, color: "text.secondary", mt: 0.25 }}
                >
                  {hint}
                </Typography>
              </Box>
              <Box
                component="span"
                aria-hidden
                sx={{
                  border: desktopSurfaces.divider,
                  bgcolor: "action.hover",
                  color: "text.secondary",
                  fontSize: 11,
                  px: 0.75,
                  py: 0.25,
                  fontFamily: badge.startsWith(".") ? "monospace" : "inherit",
                  "@container (max-width: 340px)": { display: "none" },
                }}
              >
                {badge}
              </Box>
            </ButtonBase>
          ))}
        </Box>
        <ButtonBase
          onClick={showTemplates}
          sx={{ mt: 1, px: 1.5, py: 1, fontSize: 13, fontWeight: 600, color: "text.secondary" }}
        >
          Screenplay Structure Template...
        </ButtonBase>
      </Box>
    </Box>
  );
}
