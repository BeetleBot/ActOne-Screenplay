import { useState } from "react";
import { Box, Button, MenuItem, Popover, Select, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { CheckIcon, Dashboard2AddIcon, DescriptionIcon } from "./Icons";
import { PdfPaneAccordion, PdfPaneCheckbox, PdfPaneSection, pdfPaneBodySx, pdfPaneFieldLabelSx, pdfPaneRowLabelSx, pdfPaneRowSx, pdfPaneSelectSx } from "./PdfPaneSections";
import type { PdfHighlightElement } from "../utils/pdfSourceNavigation";

export type PreviewGridSize = "small" | "medium" | "large";
export type PreviewPageFit = "page" | "width" | "custom";

export const HIGHLIGHT_ELEMENTS: Record<PdfHighlightElement, string> = {
  sceneHeading: "Scene Headers",
  action: "Action",
  dialogue: "All Dialogue",
  lyrics: "Lyrics",
  shot: "Shot",
};
export type PreviewHighlightColors = Partial<Record<PdfHighlightElement, string>>;
export type CharacterHighlightColors = Record<string, string | undefined>;

const PASTEL_COLORS = [
  { name: "Sky", value: "#C8DEF8" },
  { name: "Lime", value: "#D6EDAA" },
  { name: "Rose", value: "#F6C5CC" },
  { name: "Peach", value: "#F8D4B5" },
  { name: "Mint", value: "#BCE8D4" },
  { name: "Yellow", value: "#FAE8A0" },
  { name: "Lavender", value: "#DFC9F5" },
  { name: "Gray", value: "#D9D9D9" },
  { name: "Aqua", value: "#C5EEF2" },
  { name: "Pink", value: "#F7D6E8" },
  { name: "Periwinkle", value: "#C6CBF2" },
  { name: "Sage", value: "#CAD9BA" },
  { name: "Coral", value: "#F5BFB1" },
  { name: "Apricot", value: "#F9DC9E" },
  { name: "Seafoam", value: "#B4DFDF" },
  { name: "Buttercream", value: "#FAF1C6" },
  { name: "Orchid", value: "#EBC5F0" },
  { name: "Sand", value: "#E7D4B9" },
  { name: "Powder Blue", value: "#AFCDE6" },
  { name: "Mauve", value: "#E4BCCF" },
];

export interface PreviewOverviewOptions {
  paperSize: "letter" | "a4";
  onPaperSizeChange: (paperSize: "letter" | "a4") => void;
  fontFamily: string;
  onFontFamilyChange: (fontFamily: string) => void;
  detectedScripts: string[];
  scriptFontOptions: Record<string, string[]>;
  scriptFonts: Record<string, string>;
  onScriptFontChange: (script: string, font: string) => void;
  onOpenSystemFontPicker: (script: string) => void;
  includeSections: boolean;
  onIncludeSectionsChange: (value: boolean) => void;
  includeSynopses: boolean;
  onIncludeSynopsesChange: (value: boolean) => void;
  sceneColors: boolean;
  onSceneColorsChange: (value: boolean) => void;
  isProse: boolean;
}

interface PreviewOverviewProps {
  gridView: boolean;
  onViewModeChange: (mode: "page" | "grid") => void;
  gridSize: PreviewGridSize;
  onGridSizeChange: (size: PreviewGridSize) => void;
  fit: PreviewPageFit;
  onFitChange: (fit: "page" | "width") => void;
  colors: PreviewHighlightColors;
  onColorChange: (element: PdfHighlightElement, color?: string) => void;
  characters?: readonly string[];
  characterColors?: CharacterHighlightColors;
  onCharacterColorChange?: (character: string, color?: string) => void;
  overviewOptions?: PreviewOverviewOptions;
}

type PickerTarget =
  | { kind: "element"; element: PdfHighlightElement; anchor: HTMLElement; expanded: boolean }
  | { kind: "character"; character: string; anchor: HTMLElement; expanded: boolean };

export function PreviewOverview({
  gridView,
  onViewModeChange,
  gridSize,
  onGridSizeChange,
  fit,
  onFitChange,
  colors,
  onColorChange,
  characters,
  characterColors,
  onCharacterColorChange,
  overviewOptions,
}: PreviewOverviewProps) {
  const [picker, setPicker] = useState<PickerTarget | null>(null);

  const pickerLabel = picker
    ? picker.kind === "element"
      ? HIGHLIGHT_ELEMENTS[picker.element]
      : picker.character
    : undefined;
  const pickerColor = picker
    ? picker.kind === "element"
      ? colors[picker.element]
      : characterColors?.[picker.character]
    : undefined;

  const applyColor = (color?: string) => {
    if (!picker) return;
    if (picker.kind === "element") onColorChange(picker.element, color);
    else onCharacterColorChange?.(picker.character, color);
  };

  const chooseColor = (color?: string) => {
    applyColor(color);
    setPicker(null);
  };

  return (
    <Box sx={pdfPaneBodySx}>
      <PdfPaneSection title="Overview" action={
          <ToggleButtonGroup
            exclusive
            size="small"
            aria-label="Preview view"
            value={gridView ? "grid" : "page"}
            onChange={(_, value: "page" | "grid" | null) => {
              if (value) onViewModeChange(value);
            }}
            sx={{
              p: 0.25,
              gap: 0.25,
              bgcolor: theme => alpha(theme.palette.text.primary, 0.05),
              borderRadius: "var(--radius-sm)",
              "& .MuiToggleButtonGroup-grouped": {
                m: 0,
                px: 0.85,
                py: 0.35,
                minHeight: 24,
                border: "none",
                borderRadius: "var(--radius-xs) !important",
                color: "text.secondary",
                "&.Mui-selected": {
                  color: "primary.main",
                  bgcolor: theme => alpha(theme.palette.primary.main, 0.12),
                  "&:hover": { bgcolor: theme => alpha(theme.palette.primary.main, 0.18) },
                },
              },
            }}
          >
            <ToggleButton value="page" aria-label="Page" title="Page view"><DescriptionIcon sx={{ fontSize: 16 }} /></ToggleButton>
            <ToggleButton value="grid" aria-label="Grid" title="Grid view"><Dashboard2AddIcon sx={{ fontSize: 16 }} /></ToggleButton>
          </ToggleButtonGroup>
        }>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          aria-label={gridView ? "Grid size" : "Page fit"}
          value={gridView ? gridSize : fit === "custom" ? null : fit}
          onChange={(_, value) => {
            if (value === null) return;
            if (gridView) onGridSizeChange(value);
            else onFitChange(value);
          }}
          sx={{
            display: "flex", p: 0.25, gap: 0.25,
            bgcolor: theme => alpha(theme.palette.text.primary, 0.06), borderRadius: "var(--radius-sm)",
            "& .MuiToggleButtonGroup-grouped": {
              flex: 1, m: 0, py: 0.35, px: 0.5, border: 0, borderRadius: "var(--radius-xs) !important",
              fontSize: 12, fontWeight: 500, textTransform: "none", whiteSpace: "nowrap", color: "text.secondary",
              "&.Mui-selected": { bgcolor: "background.paper", color: "text.primary", boxShadow: "var(--shadow-sm)" },
              "&.Mui-selected:hover": { bgcolor: "background.paper" },
            },
          }}
        >
          {gridView ? [
            <ToggleButton key="small" value="small">Small</ToggleButton>,
            <ToggleButton key="medium" value="medium">Medium</ToggleButton>,
            <ToggleButton key="large" value="large">Large</ToggleButton>,
          ] : [
            <ToggleButton key="width" value="width">Fit Width</ToggleButton>,
            <ToggleButton key="page" value="page">Fit Page</ToggleButton>,
          ]}
        </ToggleButtonGroup>
        {overviewOptions && (
          <Box sx={{ mt: 1.5, display: "flex", flexDirection: "column", gap: 1 }}>
            {!overviewOptions.isProse && (
              <Box sx={{ display: "flex", flexDirection: "column" }}>
                <PdfPaneCheckbox label="Include Sections" checked={overviewOptions.includeSections} onChange={overviewOptions.onIncludeSectionsChange} />
                <PdfPaneCheckbox label="Include Synopses" checked={overviewOptions.includeSynopses} onChange={overviewOptions.onIncludeSynopsesChange} />
                <PdfPaneCheckbox label="Scene Colors" checked={overviewOptions.sceneColors} onChange={overviewOptions.onSceneColorsChange} />
              </Box>
            )}
            <Box sx={{ display: "grid", gridTemplateColumns: overviewOptions.isProse ? "1fr" : "repeat(2, minmax(0, 1fr))", gap: 1.5 }}>
              <Box>
                <Typography sx={pdfPaneFieldLabelSx}>Paper Size</Typography>
                <Select
                  size="small"
                  fullWidth
                  aria-label="Paper size"
                  value={overviewOptions.paperSize}
                  onChange={e => overviewOptions.onPaperSizeChange(e.target.value as "letter" | "a4")}
                  sx={pdfPaneSelectSx}
                >
                  <MenuItem value="letter" sx={{ fontSize: 12.5 }}>US Letter</MenuItem>
                  <MenuItem value="a4" sx={{ fontSize: 12.5 }}>A4</MenuItem>
                </Select>
              </Box>
              {!overviewOptions.isProse && (
                <Box>
                  <Typography sx={pdfPaneFieldLabelSx}>Font</Typography>
                  <Select
                    size="small"
                    fullWidth
                    aria-label="Font"
                    value={overviewOptions.fontFamily}
                    onChange={e => overviewOptions.onFontFamilyChange(e.target.value)}
                    sx={pdfPaneSelectSx}
                  >
                    <MenuItem value="courier-prime" sx={{ fontSize: 12.5 }}>Courier Prime</MenuItem>
                    <MenuItem value="courier-prime-sans" sx={{ fontSize: 12.5 }}>Courier Prime Sans</MenuItem>
                  </Select>
                </Box>
              )}
            </Box>
            {overviewOptions.detectedScripts.map(script => {
              const options = overviewOptions.scriptFontOptions[script] ?? [];
              const current = overviewOptions.scriptFonts[script] ?? options[0] ?? "";
              return (
                <Box key={script}>
                  <Typography sx={pdfPaneFieldLabelSx}>{script} Font</Typography>
                  <Select
                    size="small"
                    fullWidth
                    aria-label={`${script} Font`}
                    value={current}
                    onChange={e => {
                      if (e.target.value === "__system__") {
                        overviewOptions.onOpenSystemFontPicker(script);
                      } else {
                        overviewOptions.onScriptFontChange(script, e.target.value);
                      }
                    }}
                    sx={pdfPaneSelectSx}
                  >
                    {options.map(font => (
                      <MenuItem key={font} value={font} sx={{ fontSize: 12 }}>{font}</MenuItem>
                    ))}
                    {current && !options.includes(current) && (
                      <MenuItem value={current} sx={{ fontSize: 12 }}>{current}</MenuItem>
                    )}
                    <MenuItem value="__system__" sx={{ fontSize: 12, fontStyle: "italic" }}>System Font...</MenuItem>
                  </Select>
                </Box>
              );
            })}
          </Box>
        )}
      </PdfPaneSection>
      <PdfPaneAccordion title="Element Highlighting" summary={Object.values(colors).filter(Boolean).length > 0 ? `${Object.values(colors).filter(Boolean).length} active` : "None"}>
          <Box>
            {(Object.keys(HIGHLIGHT_ELEMENTS) as PdfHighlightElement[]).map(element => (
              <Box key={element} sx={pdfPaneRowSx}>
                <Typography sx={pdfPaneRowLabelSx}>{HIGHLIGHT_ELEMENTS[element]}</Typography>
                <Box
                  component="button"
                  type="button"
                  aria-label={`${HIGHLIGHT_ELEMENTS[element]} color${colors[element] ? `: ${PASTEL_COLORS.find(color => color.value.toLowerCase() === colors[element]?.toLowerCase())?.name ?? colors[element]}` : ""}`}
                  aria-haspopup="dialog"
                  onClick={event => setPicker({ kind: "element", element, anchor: event.currentTarget, expanded: false })}
                  sx={{ width: 18, height: 18, borderRadius: "50%", border: "1px solid", borderColor: "divider", bgcolor: colors[element] || "transparent", cursor: "pointer", p: 0, flexShrink: 0, "&:hover": { borderColor: "text.secondary" } }}
                />
              </Box>
            ))}
          </Box>
      </PdfPaneAccordion>
      {characters && characters.length > 0 && (
        <PdfPaneAccordion title="Character Highlighting" summary={Object.values(characterColors ?? {}).filter(Boolean).length > 0 ? `${Object.values(characterColors ?? {}).filter(Boolean).length} active` : "None"}>
            <Box>
              {characters.map(character => {
                const color = characterColors?.[character];
                return (
                  <Box key={character} sx={pdfPaneRowSx}>
                    <Typography sx={{ ...pdfPaneRowLabelSx, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{character}</Typography>
                    <Box
                      component="button"
                      type="button"
                      aria-label={`${character} color${color ? `: ${PASTEL_COLORS.find(c => c.value.toLowerCase() === color.toLowerCase())?.name ?? color}` : ""}`}
                      aria-haspopup="dialog"
                      onClick={event => setPicker({ kind: "character", character, anchor: event.currentTarget, expanded: false })}
                      sx={{ width: 18, height: 18, borderRadius: "50%", border: "1px solid", borderColor: "divider", bgcolor: color || "transparent", cursor: "pointer", p: 0, flexShrink: 0, "&:hover": { borderColor: "text.secondary" } }}
                    />
                  </Box>
                );
              })}
            </Box>
        </PdfPaneAccordion>
      )}
      <Popover
        open={!!picker}
        anchorEl={picker?.anchor}
        onClose={() => setPicker(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { role: "dialog", "aria-label": pickerLabel ? `${pickerLabel} highlight color` : undefined, sx: { p: 1.25 } } }}
      >
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(5, 26px)", gap: 1 }}>
          {(picker?.expanded ? PASTEL_COLORS : PASTEL_COLORS.slice(0, 10)).map(color => (
            <Box
              key={color.value}
              component="button"
              type="button"
              title={color.name}
              aria-label={color.name}
              aria-pressed={!!picker && pickerColor?.toLowerCase() === color.value.toLowerCase()}
              onClick={() => chooseColor(color.value)}
              sx={{ width: 26, height: 26, p: 0, display: "grid", placeItems: "center", borderRadius: "50%", border: "1px solid rgba(0,0,0,0.15)", bgcolor: color.value, color: "#484848", cursor: "pointer" }}
            >
              {picker && pickerColor?.toLowerCase() === color.value.toLowerCase() && <CheckIcon sx={{ fontSize: 16 }} />}
            </Box>
          ))}
        </Box>
        <Button
          fullWidth
          size="small"
          aria-expanded={!!picker?.expanded}
          onClick={() => setPicker(current => current && { ...current, expanded: !current.expanded })}
          sx={{ mt: 1, fontSize: 11, textTransform: "none" }}
        >
          {picker?.expanded ? "Less" : "More"}
        </Button>
        <Box component="label" sx={{ display: "flex", alignItems: "center", gap: 1, px: 0.5, py: 0.5, cursor: "pointer" }}>
          <Typography sx={{ flex: 1, fontSize: 12 }}>Custom color</Typography>
          <Box
            component="input"
            type="color"
            aria-label="Custom color picker"
            value={pickerColor ?? "#F6E9A9"}
            onChange={event => applyColor(event.target.value)}
            sx={{ width: 32, height: 26, p: 0, border: 0, bgcolor: "transparent", cursor: "pointer", flexShrink: 0, "&::-webkit-color-swatch": { borderRadius: "var(--radius-xs)", border: "1px solid rgba(0,0,0,0.15)" } }}
          />
        </Box>
        <Button fullWidth size="small" onClick={() => chooseColor()} sx={{ mt: 1, fontSize: 11, textTransform: "none" }}>Remove Highlighting</Button>
      </Popover>
    </Box>
  );
}
