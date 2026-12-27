import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Chip, Collapse, IconButton, InputAdornment, List, ListItemButton,
  ListItemText, MenuItem, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { BreakdownWindowData } from "../document/breakdownWindowBridge";
import { buildBreakdowns, type BreakdownReport } from "../utils/breakdowns";
import { exportBreakdown } from "../utils/exportBreakdown";
import { BreakdownsIcon, CloseIcon, DownloadIcon, InfoOutlinedIcon, SearchIcon } from "./Icons";
import { TitleBar } from "./TitleBar";
import { WindowLoading } from "./WindowLoading";
import { WindowResizeHandles } from "./WindowResizeHandles";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

const OVERVIEW_IDS = new Set(["scenes", "cast", "locations", "settings", "times"]);

interface CategoryGroup {
  label: string;
  items: BreakdownReport[];
}

function getEntryCountLabel(report: BreakdownReport, visibleCount: number, isFiltered: boolean): string {
  const total = report.rows.length;
  const noun = report.id === "scenes"
    ? (total === 1 ? "scene" : "scenes")
    : (total === 1 ? "entry" : "entries");
  return isFiltered ? `${visibleCount} of ${total} ${noun}` : `${total} ${noun}`;
}

function renderBreakdownCell(reportId: string, column: string, value: string, colIndex: number) {
  if (!value) {
    return (
      <Typography component="span" variant="body2" sx={{ color: "text.disabled" }}>
        —
      </Typography>
    );
  }

  if (column === "Scene") {
    return (
      <Box
        component="span"
        sx={theme => ({
          display: "inline-block",
          px: 0.9,
          py: 0.2,
          borderRadius: 1,
          fontSize: "12px",
          fontWeight: 600,
          fontVariantNumeric: "tabular-nums",
          bgcolor: alpha(theme.palette.text.primary, 0.06),
          color: "text.secondary",
        })}
      >
        {value}
      </Box>
    );
  }

  if (reportId === "scenes" && column === "Cast") {
    const names = value.split(",").map(name => name.trim()).filter(Boolean);
    return (
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
        {names.map(name => (
          <Chip
            key={name}
            label={name}
            size="small"
            variant="outlined"
            sx={{
              height: 22,
              fontSize: "11.5px",
              fontWeight: 500,
              borderRadius: 1,
              borderColor: "divider",
              "& .MuiChip-label": { px: 0.9 },
            }}
          />
        ))}
      </Box>
    );
  }

  if (reportId === "scenes" && column === "Production elements") {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.4 }}>
        {value.split("\n").map((line, lineIndex) => {
          const colonIndex = line.indexOf(":");
          if (colonIndex === -1) return <span key={lineIndex}>{line}</span>;
          const category = line.slice(0, colonIndex + 1);
          const items = line.slice(colonIndex + 1).trim();
          return (
            <Box key={lineIndex} sx={{ fontSize: "12.5px", lineHeight: 1.45 }}>
              <Box component="span" sx={{ fontWeight: 600, color: "text.secondary", mr: 0.75 }}>
                {category}
              </Box>
              <span>{items}</span>
            </Box>
          );
        })}
      </Box>
    );
  }

  const isPrimary = (reportId === "scenes" && column === "Heading") || (reportId !== "scenes" && colIndex === 0);
  if (isPrimary) {
    return (
      <Box component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
        {value}
      </Box>
    );
  }

  return value;
}

export function BreakdownsWindow() {
  const [data, setData] = useState<BreakdownWindowData | null>(null);
  const [selection, setSelection] = useState("scenes");
  const [query, setQuery] = useState("");
  const [showTagHint, setShowTagHint] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ severity: "success" | "error"; message: string }>();
  const [waiting, setWaiting] = useState(true);

  const reports = useMemo(() => (data ? buildBreakdowns(data.lines, data.legacyTags) : []), [data]);
  const report = reports.find(item => item.id === selection) ?? reports[0];

  const groups = useMemo<CategoryGroup[]>(() => {
    const overview = reports.filter(item => OVERVIEW_IDS.has(item.id));
    const production = reports.filter(item => !OVERVIEW_IDS.has(item.id));
    return [
      ...(overview.length > 0 ? [{ label: "Overview", items: overview }] : []),
      ...(production.length > 0 ? [{ label: "Production Elements", items: production }] : []),
    ];
  }, [reports]);

  const summaryStats = useMemo(() => {
    if (reports.length === 0) return [];
    const scenesCount = reports.find(r => r.id === "scenes")?.rows.length ?? 0;
    const castRows = reports.find(r => r.id === "cast")?.rows ?? [];
    const uniqueCast = new Set(castRows.map(row => row[0])).size;
    const locationRows = reports.find(r => r.id === "locations")?.rows ?? [];
    const uniqueLocations = new Set(locationRows.map(row => row[0]).filter(v => v && v !== "Unspecified")).size;
    const taggedElements = reports
      .filter(r => r.id.startsWith("production-"))
      .reduce((sum, r) => sum + r.rows.length, 0);

    return [
      { id: "scenes", label: "Scenes", value: scenesCount, targetId: "scenes" },
      { id: "cast", label: "Cast", value: uniqueCast, targetId: "cast" },
      { id: "locations", label: "Locations", value: uniqueLocations, targetId: "locations" },
      { id: "elements", label: "Tagged elements", value: taggedElements, targetId: null },
    ];
  }, [reports]);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    if (!report) return [];
    if (!normalizedQuery) return report.rows;
    return report.rows.filter(row =>
      row.some(cell => cell.toLowerCase().includes(normalizedQuery)),
    );
  }, [report, normalizedQuery]);

  const close = useCallback(async () => {
    if (!isTauri()) return;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().close();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        void close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close]);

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

  const selectCategory = (id: string) => {
    setSelection(id);
    setQuery("");
    setNotice(undefined);
  };

  const saveReport = async () => {
    if (!report || exporting) return;
    setExporting(true);
    setNotice(undefined);
    try {
      if (await exportBreakdown(report, data?.title ?? "")) {
        setNotice({ severity: "success", message: `${report.label} CSV saved.` });
      }
    } catch (error) {
      setNotice({ severity: "error", message: `Could not export CSV. ${String(error)}` });
    } finally {
      setExporting(false);
    }
  };

  const hasTagHint = Boolean(report && (report.id === "scenes" || report.id === "cast" || report.tagExample));

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100vh", bgcolor: "background.default", overflow: "hidden" }}>
      <WindowResizeHandles />
      <TitleBar title="Breakdowns" onClose={() => void close()} />

      {waiting && !report ? (
        <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <WindowLoading embedded label="Loading screenplay breakdowns" />
        </Box>
      ) : !report ? (
        <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 3 }}>
          <Box sx={{
            maxWidth: 380, textAlign: "center", p: 3, borderRadius: 2,
            border: 1, borderColor: "divider", bgcolor: "background.paper",
          }}>
            <Box sx={{
              width: 40, height: 40, mx: "auto", mb: 1.5, borderRadius: 2,
              display: "flex", alignItems: "center", justifyContent: "center",
              bgcolor: "action.selected", color: "primary.main",
            }}>
              <BreakdownsIcon aria-hidden="true" />
            </Box>
            <Typography role="status" variant="body2" color="text.secondary">
              Open a screenplay in the editor to view its breakdowns.
            </Typography>
          </Box>
        </Box>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          {/* Header & Summary Strip */}
          <Box sx={{
            px: { xs: 2, sm: 3 }, pt: 1.5, pb: 1.5,
            borderBottom: 1, borderColor: "divider",
            display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 2,
          }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
              <Box sx={{
                p: 1, display: "flex", borderRadius: 2,
                bgcolor: "action.selected", color: "primary.main", flexShrink: 0,
              }}>
                <BreakdownsIcon aria-hidden="true" />
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="h6" component="h1" noWrap title={data?.title} sx={{ fontWeight: 700, lineHeight: 1.25 }}>
                  {data?.title || "Untitled screenplay"}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                  For best accuracy, check this breakdown against your screenplay.
                </Typography>
              </Box>
            </Box>

            <Box
              aria-label="Screenplay summary"
              sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
            >
              {summaryStats.map(stat => {
                const interactive = stat.targetId !== null;
                const isActive = stat.targetId === report.id;
                return (
                  <Box
                    key={stat.id}
                    component={interactive ? "button" : "div"}
                    type={interactive ? "button" : undefined}
                    onClick={stat.targetId ? () => selectCategory(stat.targetId!) : undefined}
                    sx={{
                      display: "flex", alignItems: "baseline", gap: 0.75,
                      px: 1.25, py: 0.65, borderRadius: 1.5,
                      border: 1, borderColor: isActive ? "primary.main" : "divider",
                      bgcolor: isActive ? "action.selected" : "background.paper",
                      color: "text.primary",
                      cursor: interactive ? "pointer" : "default",
                      fontFamily: "inherit",
                      transition: "background-color 0.12s ease, border-color 0.12s ease",
                      "&:hover": interactive ? { bgcolor: "action.hover" } : undefined,
                    }}
                  >
                    <Typography variant="subtitle2" component="span" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                      {stat.value}
                    </Typography>
                    <Typography variant="caption" component="span" color="text.secondary">
                      {stat.label}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>

          {/* Master-Detail Split */}
          <Box sx={{
            flex: 1, minHeight: 0, display: "flex", flexDirection: { xs: "column", sm: "row" },
            gap: 2, px: { xs: 2, sm: 3 }, pt: 2, pb: 2.5,
          }}>
            {/* Narrow viewport category selector */}
            <Box sx={{ display: { xs: "block", sm: "none" } }}>
              <TextField
                select
                fullWidth
                label="Breakdown"
                size="small"
                value={report.id}
                onChange={event => selectCategory(event.target.value)}
              >
                {reports.map(item => (
                  <MenuItem key={item.id} value={item.id}>
                    {item.label} ({item.rows.length})
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            {/* Desktop Left Category Sidebar */}
            <Box
              component="nav"
              aria-label="Breakdown categories"
              sx={{
                display: { xs: "none", sm: "flex" },
                flexDirection: "column",
                width: 224,
                flexShrink: 0,
                minHeight: 0,
                overflowY: "auto",
                pr: 1.5,
                borderRight: 1,
                borderColor: "divider",
              }}
            >
              {groups.map((group, groupIndex) => (
                <Box key={group.label} sx={{ mt: groupIndex === 0 ? 0 : 1.5 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      px: 1.25, py: 0.5, display: "block",
                      fontSize: "11px", fontWeight: 700, letterSpacing: "0.05em",
                      textTransform: "uppercase", color: "text.secondary",
                    }}
                  >
                    {group.label}
                  </Typography>
                  <List dense disablePadding sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
                    {group.items.map(item => {
                      const selected = item.id === report.id;
                      return (
                        <ListItemButton
                          key={item.id}
                          selected={selected}
                          onClick={() => selectCategory(item.id)}
                          sx={{
                            borderRadius: 1.5,
                            px: 1.25,
                            py: 0.6,
                            minHeight: 32,
                            "&.Mui-selected": {
                              bgcolor: "action.selected",
                              fontWeight: 600,
                              "&:hover": { bgcolor: "action.selected" },
                            },
                          }}
                        >
                          <ListItemText
                            primary={item.label}
                            slotProps={{
                              primary: {
                                variant: "body2",
                                noWrap: true,
                                sx: { fontWeight: selected ? 600 : 500, fontSize: "12.5px" },
                              },
                            }}
                          />
                          <Typography
                            variant="caption"
                            sx={{
                              ml: 1,
                              fontSize: "11px",
                              fontVariantNumeric: "tabular-nums",
                              color: item.rows.length > 0 ? "text.secondary" : "text.disabled",
                              fontWeight: selected ? 600 : 400,
                            }}
                          >
                            {item.rows.length}
                          </Typography>
                        </ListItemButton>
                      );
                    })}
                  </List>
                </Box>
              ))}
            </Box>

            {/* Main Content Area */}
            <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", gap: 1.25 }}>
              {/* Toolbar */}
              <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1.25 }}>
                <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, minWidth: 0 }}>
                  <Typography variant="subtitle1" component="h2" noWrap sx={{ fontWeight: 700 }}>
                    {report.label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
                    {getEntryCountLabel(report, filteredRows.length, Boolean(normalizedQuery))}
                  </Typography>
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                  <TextField
                    size="small"
                    placeholder={`Filter ${report.label.toLowerCase()}…`}
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    sx={{ width: { xs: 180, md: 220 } }}
                    slotProps={{
                      htmlInput: { "aria-label": "Filter entries" },
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon style={{ fontSize: 15, opacity: 0.7 }} aria-hidden="true" />
                          </InputAdornment>
                        ),
                        endAdornment: query ? (
                          <InputAdornment position="end">
                            <IconButton
                              size="small"
                              aria-label="Clear filter"
                              onClick={() => setQuery("")}
                              edge="end"
                              sx={{ p: 0.25 }}
                            >
                              <CloseIcon style={{ fontSize: 14 }} />
                            </IconButton>
                          </InputAdornment>
                        ) : undefined,
                      },
                    }}
                  />

                  {hasTagHint && (
                    <Button
                      size="small"
                      variant={showTagHint ? "contained" : "outlined"}
                      startIcon={<InfoOutlinedIcon />}
                      aria-expanded={showTagHint}
                      onClick={() => setShowTagHint(prev => !prev)}
                    >
                      Tag syntax
                    </Button>
                  )}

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
              </Box>

              {/* Collapsible Tag Syntax Hint */}
              {hasTagHint && (
                <Collapse in={showTagHint}>
                  <Box sx={{
                    px: 1.75, py: 1.25, borderRadius: 2,
                    border: 1, borderColor: "divider", bgcolor: "background.paper",
                    display: "flex", flexDirection: "column", gap: 0.5,
                  }}>
                    {(report.id === "scenes" || report.id === "cast") && (
                      <Typography variant="body2" color="text.secondary">
                        Only characters with dialogue are added automatically. Confirm that each detected character
                        belongs in the scene, or add anyone else with a tag such as <code>[[cast: Arun, Nithila]]</code>.
                      </Typography>
                    )}
                    {report.tagExample && (
                      <Typography variant="body2" color="text.secondary">
                        Add items to a scene using a screenplay tag such as <code>{report.tagExample}</code>.
                      </Typography>
                    )}
                  </Box>
                </Collapse>
              )}

              {notice && (
                <Alert severity={notice.severity} onClose={() => setNotice(undefined)}>
                  {notice.message}
                </Alert>
              )}

              {/* Breakdown Table */}
              <TableContainer sx={{
                overflow: "auto", minHeight: 0, flex: 1,
                border: 1, borderColor: "divider", borderRadius: "12px", bgcolor: "background.paper",
              }}>
                <Table
                  stickyHeader
                  size="small"
                  aria-label={`${report.label} breakdown`}
                  sx={theme => ({
                    borderCollapse: "separate",
                    borderSpacing: 0,
                    "& thead th": {
                      px: 2,
                      py: 1.25,
                      fontSize: "11px",
                      fontWeight: 700,
                      letterSpacing: "0.05em",
                      textTransform: "uppercase",
                      color: "text.secondary",
                      whiteSpace: "nowrap",
                      bgcolor: "background.paper",
                      backgroundImage: `linear-gradient(${alpha(theme.palette.text.primary, 0.03)}, ${alpha(theme.palette.text.primary, 0.03)})`,
                      borderBottom: 1,
                      borderRight: 1,
                      borderColor: "divider",
                      "&:last-of-type": { borderRight: 0 },
                    },
                    "& tbody td": {
                      px: 2,
                      py: 1.25,
                      verticalAlign: "top",
                      fontSize: "13px",
                      lineHeight: 1.5,
                      borderBottom: 1,
                      borderRight: 1,
                      borderColor: "divider",
                      "&:last-of-type": { borderRight: 0 },
                    },
                    "& tbody tr:nth-of-type(even)": {
                      bgcolor: alpha(theme.palette.text.primary, 0.018),
                    },
                    "& tbody tr:hover": {
                      bgcolor: alpha(theme.palette.primary.main, 0.06),
                    },
                    "& tbody tr:last-child td": { borderBottom: 0 },
                  })}
                >
                  <TableHead>
                    <TableRow>
                      {report.columns.map(column => (
                        <TableCell
                          key={column}
                          sx={column === "Scene" ? { width: 72 } : undefined}
                        >
                          {column}
                        </TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRows.map((row, rowIndex) => (
                      <TableRow key={`${report.id}-${rowIndex}`}>
                        {row.map((cell, index) => (
                          <TableCell
                            key={report.columns[index]}
                            sx={{
                              whiteSpace: report.columns[index] === "Production elements" ? "normal" : "pre-line",
                              width: report.columns[index] === "Scene" ? 72 : undefined,
                            }}
                          >
                            {renderBreakdownCell(report.id, report.columns[index], cell, index)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                    {filteredRows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={report.columns.length} sx={{ py: 4, textAlign: "center", color: "text.secondary" }}>
                          {normalizedQuery ? (
                            <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
                              <span>No matching entries.</span>
                              <Button size="small" variant="text" onClick={() => setQuery("")}>
                                Clear filter
                              </Button>
                            </Box>
                          ) : (
                            "No entries in this breakdown."
                          )}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
}
