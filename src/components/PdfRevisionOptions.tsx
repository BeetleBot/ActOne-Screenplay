import { DesktopSelect } from "./ui/DesktopSelect";
import { useEffect, useState } from "react";
import { Alert, Box, Button, Checkbox, MenuItem, Stack, Typography } from "@mui/material";
import { loadCatalog } from "../editor/revisions/display";
import type { ScriptRevisions } from "../utils/bundleMetadata";
import type { RevisionGeneration } from "../utils/revisionCore";
import { printSettings, usedPasses, type RevisionPrintSettings } from "../utils/pdfRevisions";
import { PassLabel } from "./editor/PassLabel";
import { PdfPaneAccordion, PdfPaneCheckbox, pdfPaneFieldLabelSx, pdfPaneRowSx, pdfPaneSelectSx } from "./PdfPaneSections";

interface Props {
  record: ScriptRevisions;
  onChange: (settings: RevisionPrintSettings) => void;
}

export function PdfRevisionOptions({ record, onChange }: Props) {
  const [catalog, setCatalog] = useState<RevisionGeneration[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    void loadCatalog().then(list => { if (mounted) setCatalog(list); })
      .catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, []);
  const ids = usedPasses(record);
  if (!ids.length) return null;
  const passes = catalog.filter(pass => ids.includes(pass.id));
  const options = printSettings(record);
  const { include, selected, removal } = options;
  function change(patch: Partial<RevisionPrintSettings>) {
    const next = { ...options, ...patch };
    if (next.header && !next.selected.includes(next.header)) next.header = null;
    onChange(next);
  }
  const selectedPasses = passes.filter(pass => selected.includes(pass.id));
  return <PdfPaneAccordion title="Revisions" summary={include ? selected.length + " of " + ids.length : "Clean"}>
    <PdfPaneCheckbox label="Include revision marks" checked={include}
      onChange={enabled => change({ include: enabled, removal: enabled ? "strike" : "keep" })} />
    <Typography sx={{ fontSize: 12, color: "text.secondary", my: 1 }}>
      Passes filter marks on your current screenplay. They don’t restore earlier drafts.
    </Typography>
    {error && <Alert severity="error">Couldn’t load revision passes. Reopen Preview to retry.</Alert>}
    <Stack direction="row" sx={{ gap: 1 }}>
      <Button size="small" disabled={!include} onClick={() => change({ selected: ids })}>Select All</Button>
      <Button size="small" disabled={!include} onClick={() => change({ selected: ids.slice(-1) })}>Latest Only</Button>
    </Stack>
    {passes.map(pass => <Box component="label" key={pass.id} sx={{ ...pdfPaneRowSx, fontSize: 13, cursor: include ? "pointer" : "default", opacity: include ? 1 : .6 }}>
      <PassLabel pass={pass} />
      <Checkbox size="small" disabled={!include} checked={selected.includes(pass.id)} sx={{ p: .25 }}
        onChange={event => change({ selected: event.target.checked ? [...selected, pass.id].sort((a,b) => a-b) : selected.filter(n => n !== pass.id) })} />
    </Box>)}
    <Typography sx={{ ...pdfPaneFieldLabelSx, mt: 1 }}>Highlighting</Typography>
    <DesktopSelect fullWidth size="small" disabled={!include} value={options.highlight} sx={pdfPaneSelectSx}
      inputProps={{ "aria-label": "Revision highlighting" }}
      onChange={e => change({ highlight: e.target.value as RevisionPrintSettings["highlight"] })}>
      <MenuItem value="none">None</MenuItem>
      <MenuItem value="text">Text color</MenuItem>
      <MenuItem value="background">Background color</MenuItem>
    </DesktopSelect>
    {!!record.removals.length && <>
      <Typography sx={{ ...pdfPaneFieldLabelSx, mt: 1.5 }}>Suggested cuts</Typography>
      <DesktopSelect fullWidth size="small" value={removal} sx={pdfPaneSelectSx} inputProps={{ "aria-label": "Suggested cuts" }}
        onChange={e => change({ removal: e.target.value as RevisionPrintSettings["removal"] })}>
        {include && <MenuItem value="strike">Show strikethrough</MenuItem>}
        <MenuItem value="keep">Keep text</MenuItem>
        <MenuItem value="omit">Omit suggested text</MenuItem>
      </DesktopSelect>
      {removal === "omit" && <Typography sx={{ mt: .75, fontSize: 12 }}>
        The PDF omits {include ? "cuts in selected passes" : "all suggested cuts"} and repaginates. Your script keeps the words.
      </Typography>}
    </>}
    <Typography sx={{ ...pdfPaneFieldLabelSx, mt: 1.5 }}>Revision header</Typography>
    <DesktopSelect fullWidth size="small" disabled={!include} value={options.header ?? 0} sx={pdfPaneSelectSx}
      inputProps={{ "aria-label": "Revision header" }}
      onChange={e => change({ header: Number(e.target.value) || null })}>
      <MenuItem value={0}>Off</MenuItem>
      {selectedPasses.map(pass => <MenuItem key={pass.id} value={pass.id} disabled={!record.dates?.[pass.id]}>
        {pass.name} · {record.dates?.[pass.id] ?? "No date"}
      </MenuItem>)}
    </DesktopSelect>
    {include && !selectedPasses.some(p => record.dates?.[p.id]) && <Typography sx={{ mt: .75, fontSize: 12, color: "text.secondary" }}>
      Set a pass date in Revision Options to print a dated header.
    </Typography>}
  </PdfPaneAccordion>;
}
