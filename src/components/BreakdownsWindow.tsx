import { useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, MenuItem, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import type { BreakdownWindowData } from "../document/breakdownWindowBridge";
import { buildBreakdowns } from "../utils/breakdowns";
import { exportBreakdown } from "../utils/exportBreakdown";
import { BarChartIcon, DownloadIcon } from "./Icons";
import { TitleBar } from "./TitleBar";
import { WindowResizeHandles } from "./WindowResizeHandles";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function BreakdownsWindow() {
  const [data, setData] = useState<BreakdownWindowData | null>(null);
  const [selection, setSelection] = useState("scenes");
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ severity: "success" | "error"; message: string }>();
  const [waiting, setWaiting] = useState(true);
  const reports = useMemo(() => data ? buildBreakdowns(data.lines, data.legacyTags) : [], [data]);
  const report = reports.find(item => item.id === selection) ?? reports[0];

  useEffect(() => {
    if (!isTauri()) {
      setWaiting(false);
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const timeout = window.setTimeout(() => setWaiting(false), 8000);
    void (async () => {
      const { emitTo, listen } = await import("@tauri-apps/api/event");
      const stop = await listen<BreakdownWindowData | null>("breakdowns:document", ({ payload }) => {
        if (disposed) return;
        window.clearTimeout(timeout);
        setData(payload);
        setWaiting(false);
      });
      if (disposed) {
        stop();
        return;
      }
      unlisten = stop;
      await emitTo("main", "breakdowns:ready");
    })().catch(() => {
      if (!disposed) setWaiting(false);
    });
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      unlisten?.();
    };
  }, []);

  const close = async () => {
    if (!isTauri()) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().close();
  };

  const saveReport = async () => {
    if (!report || exporting) return;
    setExporting(true);
    setNotice(undefined);
    try {
      if (await exportBreakdown(report, data?.title ?? "")) setNotice({ severity: "success", message: `${report.label} CSV saved.` });
    } catch (error) {
      setNotice({ severity: "error", message: `Could not export CSV. ${String(error)}` });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", bgcolor: "background.default", overflow: "hidden" }}>
      <WindowResizeHandles />
      <TitleBar title="Breakdowns" onClose={() => void close()} />
      {!report ? (
        <Typography role="status" sx={{ p: 3 }}>
          {waiting ? "Loading screenplay…" : "Open a screenplay in the editor to view its breakdowns."}
        </Typography>
      ) : (
        <>
          <Box sx={{ px: { xs: 2, sm: 3 }, py: 2.5, display: "flex", flexDirection: "column", gap: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
              <Box sx={{ p: 1, display: "flex", borderRadius: 2, bgcolor: "action.selected", color: "primary.main" }}>
                <BarChartIcon aria-hidden="true" />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h5" component="h1" noWrap title={data?.title}>
                  {data?.title || "Untitled screenplay"}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {report.rows.length} {report.id === "scenes"
                    ? (report.rows.length === 1 ? "scene" : "scenes")
                    : (report.rows.length === 1 ? "entry" : "entries")}
                </Typography>
              </Box>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
              <TextField
                select
                label="Breakdown"
                size="small"
                value={report.id}
                sx={{ flex: "1 1 200px", maxWidth: 320 }}
                onChange={event => {
                  setSelection(event.target.value);
                  setNotice(undefined);
                }}
              >
                {reports.map(item => <MenuItem key={item.id} value={item.id}>{item.label}</MenuItem>)}
              </TextField>
              <Button
                startIcon={<DownloadIcon />}
                size="small"
                variant="contained"
                disabled={exporting}
                onClick={() => void saveReport()}
              >
                {exporting ? "Exporting…" : "Export CSV"}
              </Button>
            </Box>
            {(report.id === "scenes" || report.id === "cast") && (
              <Alert severity="info">
                Only characters with dialogue are added automatically. Confirm that each detected character
                belongs in the scene. Add anyone else with a screenplay tag such as <code>[[cast: Arun, Nithila]]</code>.
              </Alert>
            )}
            {report.tagExample && (
              <Typography variant="body2" color="text.secondary">
                Add items to a scene using a tag such as <code>{report.tagExample}</code>.
              </Typography>
            )}
            {notice && <Alert severity={notice.severity} onClose={() => setNotice(undefined)}>{notice.message}</Alert>}
            <Typography variant="caption" color="text.secondary">
              For best accuracy, check this breakdown against your screenplay.
            </Typography>
          </Box>
          <TableContainer sx={{
            overflow: "auto", minHeight: 0, flex: 1, mx: { xs: 2, sm: 3 }, mb: 2.5,
            width: "auto", border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "background.paper",
          }}>
            <Table stickyHeader size="small" aria-label={`${report.label} breakdown`} sx={{
              "& th": { py: 1.25, fontWeight: 700, whiteSpace: "nowrap", bgcolor: "background.paper" },
              "& td": { py: 1.1, verticalAlign: "top" },
              "& tbody tr:last-child td": { borderBottom: 0 },
            }}>
              <TableHead>
                <TableRow>
                  {report.columns.map(column => <TableCell key={column}>{column}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {report.rows.map((row, rowIndex) => (
                  <TableRow hover key={rowIndex}>
                    {row.map((cell, index) => (
                      <TableCell key={report.columns[index]} sx={{ whiteSpace: "pre-line" }}>{cell}</TableCell>
                    ))}
                  </TableRow>
                ))}
                {report.rows.length === 0 && (
                  <TableRow><TableCell colSpan={report.columns.length}>No entries in this breakdown.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Box>
  );
}
