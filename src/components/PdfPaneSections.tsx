import type { ReactNode } from "react";
import { Accordion, AccordionDetails, AccordionSummary, Box, Checkbox, Divider, Typography } from "@mui/material";
import { KeyboardArrowDownIcon } from "./Icons";

export const pdfPaneBodySx = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
  overscrollBehavior: "contain",
  p: 2,
  display: "flex",
  flexDirection: "column",
  gap: 1.5,
  "& > *": { flexShrink: 0 },
} as const;

const sectionSx = {
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: "var(--radius-md)",
} as const;

export const pdfPaneTitleSx = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
  color: "text.secondary",
} as const;

export const pdfPaneFieldLabelSx = {
  fontSize: 12,
  fontWeight: 600,
  color: "text.primary",
  mb: 0.75,
} as const;

export const pdfPaneSelectSx = {
  fontSize: 12.5,
  borderRadius: "var(--radius-sm)",
  bgcolor: "background.default",
} as const;

export const pdfPaneRowLabelSx = { fontSize: 12, fontWeight: 500, color: "text.primary" } as const;

export const pdfPaneRowSx = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 1,
  minHeight: 30,
  px: 0.5,
} as const;

interface PdfPaneSectionProps {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

export function PdfPaneSection({ title, children, action }: PdfPaneSectionProps) {
  return (
    <Box sx={{ ...sectionSx, p: 1.75 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, minHeight: 16, mb: 1.25 }}>
        <Typography component="h3" sx={pdfPaneTitleSx}>{title}</Typography>
        {action}
      </Box>
      {children}
    </Box>
  );
}

interface PdfPaneAccordionProps {
  title: string;
  summary: string;
  children: ReactNode;
}

export function PdfPaneAccordion({ title, summary, children }: PdfPaneAccordionProps) {
  return (
    <Accordion
      disableGutters
      elevation={0}
      sx={{ ...sectionSx, borderRadius: "var(--radius-md) !important", "&:before": { display: "none" } }}
    >
      <AccordionSummary
        expandIcon={<KeyboardArrowDownIcon sx={{ fontSize: 15, color: "text.secondary" }} />}
        sx={{ px: 1.75, minHeight: 44, "& .MuiAccordionSummary-content": { my: 1 } }}
      >
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, flex: 1, minWidth: 0, mr: 0.75 }}>
          <Typography component="span" sx={pdfPaneTitleSx}>{title}</Typography>
          <Typography component="span" sx={{ fontSize: 11, color: "text.secondary", flexShrink: 0 }}>{summary}</Typography>
        </Box>
      </AccordionSummary>
      <AccordionDetails sx={{ px: 1.75, pt: 0, pb: 1.75 }}>
        <Divider sx={{ mb: 1 }} />
        {children}
      </AccordionDetails>
    </Accordion>
  );
}

interface PdfPaneCheckboxProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function PdfPaneCheckbox({ label, checked, onChange }: PdfPaneCheckboxProps) {
  return (
    <Box component="label" sx={{ ...pdfPaneRowSx, cursor: "pointer", borderRadius: "var(--radius-xs)", "&:hover": { bgcolor: "action.hover" } }}>
      <Typography component="span" sx={pdfPaneRowLabelSx}>{label}</Typography>
      <Checkbox size="small" checked={checked} onChange={event => onChange(event.target.checked)} sx={{ p: 0.25, "& .MuiSvgIcon-root": { fontSize: 18 } }} />
    </Box>
  );
}
