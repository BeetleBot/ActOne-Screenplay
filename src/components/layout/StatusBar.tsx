import { openRevisions } from "../../editor/revisions/management";
import { PassDot } from "../editor/PassLabel";
import { focusTransition } from "../../theme/motion";
import { getLineFacts } from "../../document/lineFacts";
import { EditorView } from "@codemirror/view";
import React, { useMemo, useState, useEffect } from "react";
import { useWorkspaceMetadata, useParsedScreenplay, useDocumentText, usePageBreaks, useFileSaveStatus, useFileActions, useUI, useSprint } from "../../context";
import { LineType, parseSceneHeading } from "../../parser";
import { countWords } from "../../utils/text";
import { getTextStatistics } from "../../document/textStatistics";
import { Box, ButtonBase, Typography, Menu, MenuItem, ListItemText, InputBase, Divider, Popover } from "@mui/material";
import { alpha } from "@mui/material/styles";

import { useEditor, useCursor } from "../../context";
import { DownloadIcon, PauseIcon, PlayArrowIcon, CheckIcon, ViewAgendaIcon, KeyboardArrowDownIcon } from "../Icons";
import { useProsePagination } from "../../hooks/useDocumentPagination";
import { useStoreUpdateCheck } from "../../hooks";
import { useModalWindows } from "../../hooks/useModalWindows";

export const StatusBar = React.memo(({ previewOpen = false }: { previewOpen?: boolean }) => {
  const rawText = useDocumentText();
  const parsedScreenplay = useParsedScreenplay();
  const pageBreaks = usePageBreaks();
  const parsedDoc = useMemo(() => ({ ...parsedScreenplay, pageBreaks }), [parsedScreenplay, pageBreaks]);
  const { isBundle, scripts, activeScriptIndex, activeScriptId: documentId, activeRevisions, filePath, activeScriptName, activeFileId, hasNoScripts, isProse: isMarkdown, isDocumentLoading } = useWorkspaceMetadata();
  const { setActiveScript } = useFileActions();
  const saveStatus = useFileSaveStatus();
  const [statsAnchor, setStatsAnchor] = useState<HTMLElement | null>(null);
  const tracking = activeRevisions?.tracking;
  const showTracking = !hasNoScripts && !isMarkdown && !isDocumentLoading && !!documentId &&
    (tracking || !!activeRevisions?.firstActivatedAt);
  useEffect(() => { setStatsAnchor(null); }, [activeFileId, documentId]);
  const {
    activeTab, paperSize, isZenMode, aiStatus, translationState, setTranslationState, cancelTranslation,
    spellcheckEnabled, setSpellcheckEnabled, spellcheckLanguage, setSpellcheckLanguage,
    showTimeline, timelineFilter, setTimelineFilter,
    timelineShowSections, setTimelineShowSections,
    timelineShowSceneNumbers, setTimelineShowSceneNumbers,
    timelineShowSceneColors, setTimelineShowSceneColors,
  } = useUI();
  const proseBreaks = useProsePagination(rawText, paperSize === "letter" ? "letter" : "a4", `${activeFileId}:${activeScriptIndex}`, isMarkdown && !isDocumentLoading, parsedDoc.settings);
  const { activeLineNumber } = useCursor();
  const { activeSprints } = useSprint();
  const { updateAvailable, installUpdate } = useStoreUpdateCheck();
  const { openSettingsWindow } = useModalWindows();
  const pageHintId = React.useId();
  const [pageAnchor, setPageAnchor] = useState<HTMLElement | null>(null);
  const isTourActive = typeof window !== "undefined" && localStorage.getItem("actone-active-tour") === "ui";
  const isPreview = previewOpen || activeTab === "preview";
  const isTimelineActive = (showTimeline || isTourActive) && !isMarkdown && !isPreview;
  const [pageInput, setPageInput] = useState("");
  const [pageError, setPageError] = useState(false);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [spellMenuAnchorEl, setSpellMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [installedLangs, setInstalledLangs] = useState<{ code: string; name: string; native_name: string }[]>([]);
  const [tick, setTick] = useState(0);

  const [timelineMenuAnchor, setTimelineMenuAnchor] = useState<null | HTMLElement>(null);
  const [menuView, setMenuView] = useState<'main' | 'characters' | 'locations' | 'times' | 'settings'>('main');
  const [charSearchQuery, setCharSearchQuery] = useState("");
  const [locSearchQuery, setLocSearchQuery] = useState("");

  const parsedTokens = useMemo(() => {
    if (!timelineMenuAnchor) return { characters: [], locations: [], times: [] };
    const characters = new Set<string>();
    const locations = new Set<string>();
    const times = new Set<string>();

    if (parsedDoc?.lines) {
      for (const line of parsedDoc.lines) {
        if (line.type === LineType.character || line.type === LineType.dualDialogueCharacter) {
          const charName = line.text
            .replace(/\(.*\)/g, "")
            .replace(/\[\[.*\]\]/g, "")
            .replace(/#.*#/g, "")
            .trim()
            .toUpperCase();
          if (charName) {
            characters.add(charName);
          }
        } else if (line.type === LineType.heading) {
          const parsed = parseSceneHeading(line.text);
          const loc = (line.location || parsed.location || "").trim().toUpperCase();
          const tod = (line.timeOfDay || parsed.timeOfDay || "").trim().toUpperCase();
          if (loc) locations.add(loc);
          if (tod) times.add(tod);
        }
      }
    }

    return {
      characters: Array.from(characters).sort(),
      locations: Array.from(locations).sort(),
      times: Array.from(times).sort(),
    };
  }, [parsedDoc, timelineMenuAnchor]);

  const filteredCharacters = useMemo(() => {
    const query = charSearchQuery.trim().toUpperCase();
    if (!query) return parsedTokens.characters;
    return parsedTokens.characters.filter(char => char.includes(query));
  }, [parsedTokens.characters, charSearchQuery]);

  const filteredLocations = useMemo(() => {
    const query = locSearchQuery.trim().toUpperCase();
    if (!query) return parsedTokens.locations;
    return parsedTokens.locations.filter(loc => loc.includes(query));
  }, [parsedTokens.locations, locSearchQuery]);

  const handleTimelineMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setTimelineMenuAnchor(event.currentTarget);
    setMenuView('main');
  };

  const handleTimelineMenuClose = () => {
    setTimelineMenuAnchor(null);
    setCharSearchQuery("");
    setLocSearchQuery("");
  };

  const selectFilter = (type: 'default' | 'character' | 'location' | 'time' | 'setting' | 'marker', value?: string) => {
    setTimelineFilter({ type, values: value ? [value] : [] });
    handleTimelineMenuClose();
  };

  const toggleFilterValue = (type: 'character' | 'location' | 'time' | 'setting', val: string) => {
    if (timelineFilter.type !== type) {
      setTimelineFilter({ type, values: [val] });
      return;
    }
    const exists = timelineFilter.values.includes(val);
    const newValues = exists
      ? timelineFilter.values.filter(v => v !== val)
      : [...timelineFilter.values, val];
    if (newValues.length === 0) {
      setTimelineFilter({ type: 'default', values: [] });
    } else {
      setTimelineFilter({ type, values: newValues });
    }
  };

  const getFilterLabel = () => {
    if (timelineFilter.type === "default" || !timelineFilter.values || (timelineFilter.type !== "marker" && timelineFilter.values.length === 0)) {
      return "Timeline Options";
    }
    if (timelineFilter.type === "marker") {
      return "Timeline: MARKERS";
    }
    const typeLabel = timelineFilter.type === "character" ? "CHARACTER"
                    : timelineFilter.type === "location" ? "LOCATION"
                    : timelineFilter.type === "time" ? "TIME"
                    : "SETTING";

    if (timelineFilter.values.length > 1) {
      return `Timeline: ${typeLabel}S (${timelineFilter.values.length})`;
    } else {
      return `Timeline: ${typeLabel} (${timelineFilter.values[0]})`;
    }
  };

  const loadInstalledLangs = async () => {
    try {
      if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        const { invoke } = await import("@tauri-apps/api/core");
        const langs = await invoke<{ code: string; name: string; native_name: string }[]>("spellcheck_get_installed");
        setInstalledLangs(langs);
      }
    } catch { void 0; }
  };

  useEffect(() => {
    loadInstalledLangs();
    const handler = () => { loadInstalledLangs(); };
    window.addEventListener("dictionary-changed", handler);
    return () => window.removeEventListener("dictionary-changed", handler);
  }, []);

  const currentSprint = activeSprints[activeFileId];

  useEffect(() => {
    if (currentSprint) {
      const timer = setInterval(() => {
        setTick(t => t + 1);
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [currentSprint]);

  const { editorView } = useEditor();

  const selectionStats = useMemo(() => {
    if (!editorView) return null;
    const sel = editorView.state.selection.main;
    if (sel.empty) return null;
    const text = editorView.state.sliceDoc(sel.from, sel.to);
    const words = countWords(text);
    const chars = text.length;
    return { words, chars };
  }, [editorView, editorView?.state.selection.main.from, editorView?.state.selection.main.to, rawText]);

  const textStats = useMemo(() => getTextStatistics(rawText || ""), [rawText]);

  const docStats = useMemo(() => {
    if (isDocumentLoading) return {
      words: "…", chars: "…", pages: "…", rawPages: 1, hasBreaks: false,
      hasTitlePage: false, breaks: [] as number[], sceneCount: "…",
    };
    const { words, characters: chars, lines: docLinesCount } = textStats;

    const hasTitlePage = !isMarkdown && (parsedDoc?.lines ? getLineFacts(parsedDoc.lines).hasTitlePage : false);

    const breaks = isMarkdown ? proseBreaks ?? [] : parsedDoc?.pageBreaks || [];
    const hasBreaks = breaks.length > 0;

    let pages: number;
    if (isMarkdown) {
      pages = breaks.length + 1;
    } else if (hasBreaks) {
      if (hasTitlePage) {
        pages = Math.max(1, breaks.length);
      } else {
        pages = breaks.length + 1;
      }
    } else {
      pages = Array.isArray(parsedDoc?.pageBreaks) ? 1 : Math.max(1, Math.ceil(docLinesCount / 54));
    }

    const sceneCount = parsedDoc?.lines ? getLineFacts(parsedDoc.lines).headings.length : 0;

    return {
      words: words.toLocaleString(),
      chars: chars.toLocaleString(),
      pages: isMarkdown && proseBreaks === null ? "..." : pages.toLocaleString(),
      rawPages: pages,
      hasBreaks,
      hasTitlePage,
      breaks,
      sceneCount: sceneCount.toLocaleString()
    };
  }, [textStats, parsedDoc, isMarkdown, isDocumentLoading, proseBreaks]);

  const currentPage = useMemo(() => {
    const currentLineNumber = Math.max(1, activeLineNumber + 1);
    if (isMarkdown) {
      return Math.min(docStats.rawPages, docStats.breaks.filter(b => b <= currentLineNumber).length + 1);
    }
    if (docStats.hasBreaks) {
      if (docStats.hasTitlePage) {
        const contentBreaks = docStats.breaks.filter(b => b <= currentLineNumber);
        return Math.min(docStats.rawPages, Math.max(1, contentBreaks.length));
      } else {
        const passedBreaks = docStats.breaks.filter(b => b <= currentLineNumber);
        return Math.min(docStats.rawPages, passedBreaks.length + 1);
      }
    }
    return Math.min(docStats.rawPages, Math.max(1, Math.ceil(currentLineNumber / 54)));
  }, [activeLineNumber, isMarkdown, docStats]);

  const stats = useMemo(() => ({
    words: docStats.words,
    chars: docStats.chars,
    pages: docStats.pages,
    currentPage: currentPage.toLocaleString(),
    sceneCount: docStats.sceneCount
  }), [docStats, currentPage]);

  const jumpToPage = (event: React.FormEvent) => {
    event.preventDefault();
    const page = Number(pageInput);
    if (!/^\d+$/.test(pageInput.trim()) || !Number.isInteger(page) || page < 1 || page > docStats.rawPages) {
      setPageError(true);
      return;
    }
    if (!editorView) return;
    const lineIndex = docStats.hasBreaks
        ? (docStats.hasTitlePage ? docStats.breaks[page - 1] - 1 : page === 1 ? 0 : docStats.breaks[page - 2] - 1)
        : (page - 1) * 54;
    const line = editorView.state.doc.line(Math.max(1, Math.min(editorView.state.doc.lines, lineIndex + 1)));
    setPageAnchor(null);
    editorView.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "start" }),
    });
    editorView.focus();
  };

  const sprintDetails = useMemo(() => {
    if (!currentSprint) return null;
    const totalSec = currentSprint.durationMinutes * 60;
    const elapsed = Math.floor((Date.now() - currentSprint.startTime) / 1000);
    const remaining = Math.max(0, totalSec - elapsed);
    const m = Math.floor(remaining / 60);
    const s = remaining % 60;
    const timeStr = `${m}:${s.toString().padStart(2, "0")}`;

    const currentWords = textStats.words;
    const diffWords = Math.max(0, currentWords - currentSprint.startWordCount);
    const elapsedMins = Math.max(0.1, elapsed / 60);
    const wpm = Math.round(diffWords / elapsedMins);

    return { timeStr, total: currentSprint.durationMinutes, wpm };
  }, [currentSprint, textStats, tick]);

  const handleScriptClick = (event: React.MouseEvent<HTMLElement>) => {
    if (isBundle && scripts.length > 0) {
      setAnchorEl(event.currentTarget);
    }
  };
  const revisionAction = tracking ? "Pause tracking" : "Resume tracking";
  const language = installedLangs.find(lang => lang.code === spellcheckLanguage)?.name || spellcheckLanguage.toUpperCase();
  const wordCount = selectionStats ? selectionStats.words.toLocaleString() : stats.words;
  const filterLabel = getFilterLabel();

  const handleScriptSelect = (index: number) => {
    setActiveScript(index);
    setAnchorEl(null);
  };

  if (scripts[activeScriptIndex]?.type === "canvas") return <Box id="status-bar" inert={isZenMode} sx={{ transition: focusTransition, opacity: isZenMode ? 0 : 1, overflow: "hidden", height: isZenMode ? 0 : 30, px: 2, display: "flex", alignItems: "center", gap: 2, fontSize: 11, color: "text.secondary" }}><span>{activeScriptName} / Canvas</span><span>{saveStatus === "saving" ? "Saving..." : saveStatus === "saved" ? "Saved" : ""}</span></Box>;
  const fileName = filePath ? filePath.split(/[/\\]/).pop() || "Untitled" : "Untitled";
  const scriptLabel = isBundle && !hasNoScripts ? activeScriptName : fileName;

  return (
    <Box
      id="status-bar"
      inert={isZenMode}
      sx={{
        height: isZenMode ? 0 : 30,
        bgcolor: 'transparent',
        color: 'var(--status-ink)',
        borderTop: '1px solid color-mix(in srgb, var(--status-ink) 14%, transparent)',
        boxShadow: 'inset 0 1px color-mix(in srgb, var(--status-ink) 4%, transparent)',
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        containerType: "inline-size",
        gap: 1,
        whiteSpace: "nowrap",
        fontVariantNumeric: "tabular-nums",
        "& .status-control": {
          borderRadius: 0,
          border: "1px solid color-mix(in srgb, var(--status-ink) 18%, transparent)",
          backgroundColor: "color-mix(in srgb, var(--status-ink) 5%, transparent)",
          boxShadow: "inset 0 1px color-mix(in srgb, var(--status-ink) 7%, transparent), 0 1px 1px color-mix(in srgb, var(--status-ink) 10%, transparent)",
          transition: "background-color var(--duration-fast), border-color var(--duration-fast), box-shadow var(--duration-fast)",
          "&:hover, &.Mui-focusVisible, &:focus-visible": {
            backgroundColor: "color-mix(in srgb, var(--status-ink) 11%, transparent)",
            borderColor: "color-mix(in srgb, var(--status-ink) 35%, transparent)",
          },
          "&:active": {
            boxShadow: "inset 0 1px 3px color-mix(in srgb, var(--status-ink) 20%, transparent)",
          },
        },
        "& .status-control.status-filtered": {
          borderColor: "var(--status-accent)",
          backgroundColor: "color-mix(in srgb, var(--status-accent) 12%, transparent)",
        },
        "& .status-detail": { display: "none" },
        "@container (min-width: 850px)": {
          "& .status-detail": { display: "inline" },
        },
        "@container (max-width: 700px)": {
          "& .status-label": { display: "none" },
          "& .status-group": { gap: 0.5 },
        },
        pl: 1.5,
        pr: 0.5,
        userSelect: "none",
        flexShrink: isZenMode ? 1 : 0,
        pointerEvents: isZenMode ? 'none' : 'auto',
        transition: focusTransition,
        opacity: isZenMode ? 0 : 1,
        overflow: 'hidden',
      }}


    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0, flex: 1 }}>
        <ButtonBase
          id="status-file-name"
          className="status-control"
          disabled={!isBundle || hasNoScripts || !scripts.length}
          title={isBundle && !hasNoScripts ? scriptLabel + " (" + fileName + ")" : fileName}
          onClick={handleScriptClick}
          sx={{
            fontSize: 11, fontWeight: 600, minWidth: 0, maxWidth: "28cqw",
            gap: 0.5, px: 1, height: 22, borderRadius: '0px',
            bgcolor: (t) => alpha(t.palette.text.primary, 0.06),
            "&:hover, &.Mui-focusVisible": { bgcolor: "action.selected" },
            "&.Mui-disabled": { pointerEvents: "auto" },
          }}
        >
          <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>{scriptLabel}</Box>
          {isBundle && !hasNoScripts && <KeyboardArrowDownIcon sx={{ fontSize: 12, flexShrink: 0 }} />}
        </ButtonBase>

        {showTracking && activeRevisions && (
          <ButtonBase
            className="status-control"
            aria-label={revisionAction}
            title={tracking ? "Tracking revisions — Pause tracking" : "Revision tracking paused — Resume tracking"}
            onClick={() => openRevisions(activeFileId, documentId, tracking ? "pause" : "resume")}
            sx={{ gap: 0.5, flexShrink: 0, px: 0.75, height: 24, borderRadius: '0px',
              color: "var(--status-ink)", "&:hover, &.Mui-focusVisible": { bgcolor: "action.selected" } }}
          >
            <PassDot id={activeRevisions.activeGeneration} size={9} />
            {tracking ? <PauseIcon sx={{ fontSize: 15 }} /> : <PlayArrowIcon sx={{ fontSize: 15 }} />}
          </ButtonBase>
        )}
        {saveStatus !== "idle" && (
          <Box
            id="status-save-status"
            title={saveStatus === "saving" ? "Saving..." : "Saved"}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              opacity: 1,
              transition: "opacity var(--duration-fast) var(--ease-flow)",
              flexShrink: 0
            }}
          >
            {saveStatus === "saving" && (
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  border: "1.5px solid",
                  borderColor: "var(--status-accent)",
                  borderTopColor: "transparent",
                  borderRadius: 0,
                  animation: "spin var(--duration-spin) linear infinite",
                }}
              />
            )}
            {saveStatus === "saved" && (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M2 5L4.5 7.5L8.5 2.5" stroke="var(--status-success)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <Typography className="status-detail" variant="caption" sx={{ fontSize: 10, color: saveStatus === "saved" ? "var(--status-success)" : "var(--status-ink)", fontWeight: 500 }}>
              {saveStatus === "saving" ? "Saving..." : "Saved"}
            </Typography>
          </Box>
        )}
        {aiStatus && (() => {
          const isAiActive = !/error|fail|credits|completed|cancelled/i.test(aiStatus);
          return (
            <Box
              id="status-ai-status"
              title={aiStatus}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                minWidth: 0, maxWidth: "40cqw",
                px: 1,
                py: 0.2,
                borderRadius: '0px',
                bgcolor: (t) =>
                  /error|fail|credits/i.test(aiStatus)
                    ? alpha(t.palette.error.main, 0.1)
                    : alpha(t.palette.primary.main, 0.1),
              }}
            >
              {isAiActive && translationState !== "paused" && (
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    bgcolor: "primary.main",
                    borderRadius: '0px',
                    animation: "actone-pulse var(--duration-breathe) var(--ease-flow) infinite",
                  }}
                />
              )}
              <Typography
                variant="caption"
                sx={{
                  overflow: "hidden", textOverflow: "ellipsis", fontSize: 10,
                  fontWeight: 600,
                  color: /error|fail|credits/i.test(aiStatus) ? "var(--status-error)" : "var(--status-accent)",
                }}
              >
                {aiStatus}
              </Typography>

              {isAiActive && (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexShrink: 0 }}>
                  {/* Pause/Resume buttons only for Translation */}
                  {/Translating|Preparing|Paused/i.test(aiStatus) && (
                    <>
                      {translationState !== "paused" ? (
                        <Box
                          component="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTranslationState("paused");
                          }}
                          sx={{
                            cursor: "pointer",
                            fontSize: 10,
                            fontWeight: 700,
                            px: 0.8,
                            py: 0.1,
                            border: "none",
                            borderRadius: '0px',
                            bgcolor: "primary.main",
                            color: "primary.contrastText",
                            lineHeight: 1.4,
                            "&:hover": { opacity: 0.85 }
                          }}
                          title="Pause Translation"
                        >
                          ⏸ Pause
                        </Box>
                      ) : (
                        <Box
                          component="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTranslationState("running");
                          }}
                          sx={{
                            cursor: "pointer",
                            fontSize: 10,
                            fontWeight: 700,
                            px: 0.8,
                            py: 0.1,
                            border: "none",
                            borderRadius: '0px',
                            bgcolor: "success.main",
                            color: "success.contrastText",
                            lineHeight: 1.4,
                            "&:hover": { opacity: 0.85 }
                          }}
                          title="Resume Translation"
                        >
                          ▶ Resume
                        </Box>
                      )}
                    </>
                  )}

                  {/* Stop button for any active AI process */}
                  <Box
                    component="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      cancelTranslation();
                    }}
                    sx={{
                      cursor: "pointer",
                      fontSize: 10,
                      fontWeight: 700,
                      px: 0.8,
                      py: 0.1,
                      border: "none",
                      borderRadius: '0px',
                      bgcolor: "error.main",
                      color: "error.contrastText",
                      lineHeight: 1.4,
                      display: "flex",
                      alignItems: "center",
                      gap: 0.5,
                      "&:hover": { opacity: 0.85 }
                    }}
                    title="Stop AI Process"
                  >
                    <Box
                      sx={{
                        width: 6,
                        height: 6,
                        bgcolor: "#fff",
                        borderRadius: '0px',
                        animation: "actone-pulse var(--duration-breathe) var(--ease-flow) infinite",
                      }}
                    />
                    Stop
                  </Box>
                </Box>
              )}
            </Box>
          );
        })()}

        {isBundle && scripts.length > 0 && (
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={() => setAnchorEl(null)}
            slotProps={{ paper: { sx: { maxHeight: 200, width: 220 } } }}
          >
            {scripts.map((script, idx) => {
              const ext = script.type === "markdown" || script.fileName.toLowerCase().endsWith(".md") ? "md" : "fountain";
              const displayName = script.fileName?.split("/").pop() || `${script.name}.${ext}`;
              return (
                <MenuItem
                  key={script.fileName}
                  selected={idx === activeScriptIndex}
                  onClick={() => handleScriptSelect(idx)}
                >
                  <ListItemText
                    primary={displayName}
                    slotProps={{
                      primary: { sx: { fontWeight: idx === activeScriptIndex ? 700 : 400, fontSize: 13 } },
                    }}
                  />
                </MenuItem>
              );
            })}
          </Menu>
        )}
      </Box>

        <Box className="status-group" sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
            {sprintDetails && (
              <Typography
                id="status-sprint"
                title={`Sprint: ${sprintDetails.timeStr} / ${sprintDetails.total}m (${sprintDetails.wpm} WPM)`}
                variant="caption"
                sx={{
                  fontSize: 11,
                  color: "var(--status-accent)",
                  fontWeight: 500,
                  display: "flex",
                  alignItems: "center",
                  mr: 1,
                  whiteSpace: "nowrap",
                  flexShrink: 0
                }}
              >
                <span style={{
                  display: "inline-block",
                  width: 6,
                  height: 6,
                  borderRadius: 0,
                  backgroundColor: "var(--status-accent)",
                  marginRight: 6,
                  flexShrink: 0
                }}></span>
                <strong>{sprintDetails.timeStr}</strong><span className="status-detail">&nbsp;/ {sprintDetails.total}m ({sprintDetails.wpm} WPM)</span>
              </Typography>
            )}

              {updateAvailable && (
                <Box
                  onClick={() => installUpdate()}
                  title="Click to install update from Microsoft Store"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    mr: 1,
                    pr: 1.5,
                    pl: 0.5,
                    cursor: 'pointer',
                    color: "var(--status-accent)",
                    fontSize: 11,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    borderRight: 1,
                    borderColor: 'divider',
                    flexShrink: 0,
                    transition: 'opacity var(--duration-normal) var(--ease-glide)',
                    '&:hover': { opacity: 1 }
                  }}
                >
                  <DownloadIcon sx={{ fontSize: 14 }} />
                  <span className="status-label">Update</span>
                </Box>
              )}
              {!isPreview && (
                <>
              <ButtonBase
                id="status-spellcheck"
                className="status-control"
                aria-haspopup="menu"
                aria-expanded={!!spellMenuAnchorEl}
                onClick={(e) => setSpellMenuAnchorEl(e.currentTarget)}
                sx={{ fontSize: 11, color: "var(--status-ink)", opacity: 1, height: 24, px: 0.5,
                  borderRadius: '0px', "&:hover, &.Mui-focusVisible": { bgcolor: "action.selected" } }}
                title={`Spellcheck: ${language} (${spellcheckEnabled ? "On" : "Off"})`}
              >
                {spellcheckLanguage.toUpperCase()}
                <KeyboardArrowDownIcon sx={{ fontSize: 12 }} />
              </ButtonBase>
              <Menu
                anchorEl={spellMenuAnchorEl}
                open={Boolean(spellMenuAnchorEl)}
                onClose={() => setSpellMenuAnchorEl(null)}
                anchorOrigin={{ vertical: "top", horizontal: "left" }}
                transformOrigin={{ vertical: "bottom", horizontal: "left" }}
                slotProps={{ paper: { sx: { minWidth: 180, boxShadow: 3 } } }}
              >
                <MenuItem
                  dense
                  onClick={() => {
                    setSpellcheckEnabled(!spellcheckEnabled);
                    setSpellMenuAnchorEl(null);
                  }}
                >
                  <ListItemText
                    primary={spellcheckEnabled ? "Disable Spellcheck" : "Enable Spellcheck"}
                    slotProps={{ primary: { sx: { fontSize: 12, fontWeight: 600 } } }}
                  />
                </MenuItem>
                <Box sx={{ borderBottom: 1, borderColor: "divider", my: 0.5 }} />
                {(installedLangs.length > 0 ? installedLangs : [{ code: "en", name: "English (US)", native_name: "English (US)" }]).map((lang) => (
                  <MenuItem
                    key={lang.code}
                    dense
                    selected={lang.code === spellcheckLanguage}
                    onClick={async () => {
                      setSpellcheckLanguage(lang.code);
                      try {
                        if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
                          const { invoke } = await import("@tauri-apps/api/core");
                          await invoke("spellcheck_set_language", { lang: lang.code });
                          window.dispatchEvent(new CustomEvent("dictionary-changed"));
                        }
                      } catch { void 0; }
                      setSpellMenuAnchorEl(null);
                    }}
                  >
                    <ListItemText
                      primary={`${lang.name} ${lang.code === spellcheckLanguage ? "✓" : ""}`}
                      slotProps={{
                        primary: {
                          sx: {
                            fontSize: 12,
                            fontWeight: lang.code === spellcheckLanguage ? 700 : 400,
                          },
                        },
                      }}
                    />
                  </MenuItem>
                ))}
                <Box sx={{ borderBottom: 1, borderColor: "divider", my: 0.5 }} />
                <MenuItem
                  dense
                  onClick={() => {
                    setSpellMenuAnchorEl(null);
                    openSettingsWindow("spellcheck");
                  }}
                >
                  <ListItemText
                    primary="Spellcheck Settings…"
                    slotProps={{ primary: { sx: { fontSize: 12 } } }}
                  />
                </MenuItem>
              </Menu>
                </>
              )}
              {isTimelineActive && (
                <ButtonBase
                  id="status-timeline-options"
                  className={timelineFilter.type === "default" ? "status-control" : "status-control status-filtered"}
                  aria-haspopup="menu" aria-expanded={!!timelineMenuAnchor} aria-label={filterLabel}
                  onClick={handleTimelineMenuOpen}
                  sx={(t) => {
                    const isFiltered = timelineFilter.type !== "default";
                    return {
                      display: "flex",
                      alignItems: "center",
                      gap: 0.6,
                      cursor: "pointer",
                      color: isFiltered ? "var(--status-accent)" : "var(--status-ink)",
                      fontSize: 11,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      px: 1,
                      py: 0.25,
                      borderRadius: '0px',
                      bgcolor: isFiltered
                        ? alpha(t.palette.primary.main, 0.12)
                        : "transparent",
                      border: "1px solid",
                      borderColor: isFiltered
                        ? alpha(t.palette.primary.main, 0.3)
                        : "transparent",
                      transition: "var(--motion-interactive)",
                      "&:hover": {
                        color: "var(--status-accent)",
                        bgcolor: alpha(t.palette.primary.main, 0.08),
                        borderColor: alpha(t.palette.primary.main, 0.2),
                      },
                      "&:active": {
                        transform: "scale(0.97)",
                      },
                    };
                  }}
                  title={filterLabel}
                >
                  <ViewAgendaIcon sx={{ fontSize: 13, opacity: 1 }} />
                  <Typography className="status-label" noWrap variant="caption" sx={{ maxWidth: "14cqw", fontSize: 11, fontWeight: 600, color: "inherit", lineHeight: 1.3 }}>
                    {filterLabel}
                  </Typography>
                  <KeyboardArrowDownIcon sx={{ fontSize: 12, opacity: 1, ml: -0.2 }} />
                </ButtonBase>
              )}
              {isTimelineActive && (
                <Menu
                  anchorEl={timelineMenuAnchor}
                  open={Boolean(timelineMenuAnchor)}
                  onClose={handleTimelineMenuClose}
                  anchorOrigin={{ vertical: "top", horizontal: "left" }}
                  transformOrigin={{ vertical: "bottom", horizontal: "left" }}
                  slotProps={{
                    paper: {
                      sx: (theme) => ({
                        borderRadius: '0px',
                        boxShadow: `0px 4px 16px ${alpha(theme.palette.common.black, 0.15)}`,
                        border: "1px solid",
                        borderColor: "divider",
                        minWidth: 180,
                        py: 0.25,
                        maxHeight: 400,
                        width: 230,
                      })
                    }
                  }}
                >
                  {menuView === 'main' && [
                    <Box key="display-options-header" sx={{ px: 2, pt: 1, pb: 0.5 }}>
                      <Typography variant="caption" sx={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary' }}>
                        Display Options
                      </Typography>
                    </Box>,
                    <MenuItem key="toggle-sections" onClick={(e) => { e.stopPropagation(); setTimelineShowSections(!timelineShowSections); }}>
                      <ListItemText primary="Section Lines" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineShowSections && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>,
                    <MenuItem key="toggle-scene-numbers" onClick={(e) => { e.stopPropagation(); setTimelineShowSceneNumbers(!timelineShowSceneNumbers); }}>
                      <ListItemText primary="Scene Numbers" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineShowSceneNumbers && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>,
                    <MenuItem key="toggle-scene-colors" onClick={(e) => { e.stopPropagation(); setTimelineShowSceneColors(!timelineShowSceneColors); }}>
                      <ListItemText primary="Scene Colors" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineShowSceneColors && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>,
                    <Divider key="options-divider" sx={{ my: 0.5 }} />,
                    <Box key="filters-header" sx={{ px: 2, pt: 0.5, pb: 0.5 }}>
                      <Typography variant="caption" sx={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'text.secondary' }}>
                        Highlight Filter
                      </Typography>
                    </Box>,
                    <MenuItem key="default" onClick={() => selectFilter('default')}>
                      <ListItemText primary="Default (All Scenes)" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineFilter.type === 'default' && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>,
                    <MenuItem key="characters" onClick={() => setMenuView('characters')}>
                      <ListItemText primary="Characters" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>▶</Typography>
                    </MenuItem>,
                    <MenuItem key="locations" onClick={() => setMenuView('locations')}>
                      <ListItemText primary="Locations" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>▶</Typography>
                    </MenuItem>,
                    <MenuItem key="times" onClick={() => setMenuView('times')}>
                      <ListItemText primary="Time of Day" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>▶</Typography>
                    </MenuItem>,
                    <MenuItem key="settings" onClick={() => setMenuView('settings')}>
                      <ListItemText primary="Setting (INT/EXT)" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto' }}>▶</Typography>
                    </MenuItem>,
                    <MenuItem key="markers" onClick={() => selectFilter('marker')}>
                      <ListItemText primary="Markers" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineFilter.type === 'marker' && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>
                  ]}

                  {menuView === 'characters' && [
                    <MenuItem key="back" onClick={() => { setMenuView('main'); setCharSearchQuery(""); }} sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
                      <ListItemText primary="◀ Back" slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 12 } } }} />
                    </MenuItem>,
                    <Box key="search-char-box" sx={{ px: 1.5, py: 1, borderBottom: "1px solid", borderColor: "divider", display: "flex", alignItems: "center" }}>
                      <InputBase
                        autoFocus
                        placeholder="Search characters..."
                        value={charSearchQuery}
                        onChange={(e) => setCharSearchQuery(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        sx={{
                          fontSize: 12,
                          width: "100%",
                          bgcolor: "action.hover",
                          px: 1,
                          py: 0.5,
                          borderRadius: '0px',
                          border: "1px solid",
                          borderColor: "divider",
                          "& input": { p: 0 }
                        }}
                      />
                    </Box>,
                    filteredCharacters.length === 0 ? (
                      <MenuItem key="empty" disabled><ListItemText primary="No characters found" slotProps={{ primary: { sx: { fontSize: 12 } } }} /></MenuItem>
                    ) : (
                      filteredCharacters.map(char => {
                        const isSel = timelineFilter.type === 'character' && timelineFilter.values.includes(char);
                        return (
                          <MenuItem key={char} onClick={() => toggleFilterValue('character', char)} selected={isSel}>
                            <ListItemText primary={char} slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                            {isSel && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                          </MenuItem>
                        );
                      })
                    )
                  ]}

                  {menuView === 'locations' && [
                    <MenuItem key="back" onClick={() => { setMenuView('main'); setLocSearchQuery(""); }} sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
                      <ListItemText primary="◀ Back" slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 12 } } }} />
                    </MenuItem>,
                    <Box key="search-loc-box" sx={{ px: 1.5, py: 1, borderBottom: "1px solid", borderColor: "divider", display: "flex", alignItems: "center" }}>
                      <InputBase
                        autoFocus
                        placeholder="Search locations..."
                        value={locSearchQuery}
                        onChange={(e) => setLocSearchQuery(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        sx={{
                          fontSize: 12,
                          width: "100%",
                          bgcolor: "action.hover",
                          px: 1,
                          py: 0.5,
                          borderRadius: '0px',
                          border: "1px solid",
                          borderColor: "divider",
                          "& input": { p: 0 }
                        }}
                      />
                    </Box>,
                    filteredLocations.length === 0 ? (
                      <MenuItem key="empty" disabled><ListItemText primary="No locations found" slotProps={{ primary: { sx: { fontSize: 12 } } }} /></MenuItem>
                    ) : (
                      filteredLocations.map(loc => {
                        const isSel = timelineFilter.type === 'location' && timelineFilter.values.includes(loc);
                        return (
                          <MenuItem key={loc} onClick={() => toggleFilterValue('location', loc)} selected={isSel}>
                            <ListItemText primary={loc} slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                            {isSel && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                          </MenuItem>
                        );
                      })
                    )
                  ]}

                  {menuView === 'times' && [
                    <MenuItem key="back" onClick={() => setMenuView('main')} sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
                      <ListItemText primary="◀ Back" slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 12 } } }} />
                    </MenuItem>,
                    parsedTokens.times.length === 0 ? (
                      <MenuItem key="empty" disabled><ListItemText primary="No times found" slotProps={{ primary: { sx: { fontSize: 12 } } }} /></MenuItem>
                    ) : (
                      parsedTokens.times.map(t => {
                        const isSel = timelineFilter.type === 'time' && timelineFilter.values.includes(t);
                        return (
                          <MenuItem key={t} onClick={() => toggleFilterValue('time', t)} selected={isSel}>
                            <ListItemText primary={t} slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                            {isSel && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                          </MenuItem>
                        );
                      })
                    )
                  ]}

                  {menuView === 'settings' && [
                    <MenuItem key="back" onClick={() => setMenuView('main')} sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
                      <ListItemText primary="◀ Back" slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 12 } } }} />
                    </MenuItem>,
                    <MenuItem key="int" onClick={() => toggleFilterValue('setting', 'INT')} selected={timelineFilter.type === 'setting' && timelineFilter.values.includes('INT')}>
                      <ListItemText primary="INT (Interior)" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineFilter.type === 'setting' && timelineFilter.values.includes('INT') && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>,
                    <MenuItem key="ext" onClick={() => toggleFilterValue('setting', 'EXT')} selected={timelineFilter.type === 'setting' && timelineFilter.values.includes('EXT')}>
                      <ListItemText primary="EXT (Exterior)" slotProps={{ primary: { sx: { fontSize: 12 } } }} />
                      {timelineFilter.type === 'setting' && timelineFilter.values.includes('EXT') && <CheckIcon sx={{ fontSize: 14, ml: 'auto', color: 'primary.main' }} />}
                    </MenuItem>
                  ]}
                </Menu>
              )}
              {hasNoScripts ? (
                <Typography id="status-no-script" variant="caption" sx={{ fontSize: 11, color: "var(--status-ink)", fontStyle: "italic", whiteSpace: "nowrap" }}>
                  No active script
                </Typography>
              ) : (
                <>
                  <ButtonBase
                    id="status-words"
                    className="status-control"
                    aria-label={`Document statistics, ${wordCount} ${selectionStats ? "selected " : ""}words`}
                    aria-haspopup="dialog"
                    aria-expanded={!!statsAnchor}
                    onClick={event => setStatsAnchor(event.currentTarget)}
                    sx={{ fontSize: 11, height: 24, px: 0.75, gap: 0.5, borderRadius: '0px',
                      color: selectionStats ? "var(--status-accent)" : "var(--status-ink)",
                      "&:hover, &.Mui-focusVisible": { bgcolor: "action.selected" } }}
                  >
                    <strong>{wordCount}</strong>
                    {selectionStats ? "selected" : wordCount === "1" ? "word" : "words"}
                    <KeyboardArrowDownIcon sx={{ fontSize: 12 }} />
                  </ButtonBase>
                  <Popover open={!!statsAnchor} anchorEl={statsAnchor} onClose={() => setStatsAnchor(null)}
                    anchorOrigin={{ vertical: "top", horizontal: "right" }}
                    transformOrigin={{ vertical: "bottom", horizontal: "right" }}>
                    <Box role="dialog" aria-label="Document statistics" sx={{ p: 1.5, minWidth: 210, fontSize: 12 }}>
                      <Typography id="status-mode" sx={{ fontSize: 12, color: "var(--status-accent)", fontWeight: 600 }}>
                        {isMarkdown ? "Prose" : "Script"}
                      </Typography>
                      <Box component="dl" sx={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 0.75, mb: 0,
                        "& dd": { m: 0, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" } }}>
                        <dt>Words</dt><dd>{stats.words}</dd>
                        <dt>Characters</dt><dd>{stats.chars}</dd>
                        {!isMarkdown && <><dt>Scenes</dt><dd>{stats.sceneCount}</dd></>}
                        <dt>Pages</dt><dd>{stats.pages}</dd>
                        {selectionStats && <>
                          <dt>Selected words</dt><dd>{selectionStats.words.toLocaleString()}</dd>
                          <dt>Selected characters</dt><dd>{selectionStats.chars.toLocaleString()}</dd>
                        </>}
                      </Box>
                    </Box>
                  </Popover>
                  {!isPreview && (
                    <>
                      <Typography
                        id="status-page" className="status-control" component="button" type="button" variant="caption"
                    title="Jump to page" aria-label={`Jump to page, current page ${stats.currentPage} of ${stats.pages}`}
                    disabled={!editorView}
                    onClick={event => { setPageInput(String(currentPage)); setPageError(false); setPageAnchor(event.currentTarget); }}
                    sx={{ fontSize: 11, color: "var(--status-ink)", whiteSpace: "nowrap", height: 24, px: 0.75, display: "inline-flex", alignItems: "center",
                      cursor: "pointer", "&:hover": { color: "text.primary" }, "&:focus-visible": { outline: "2px solid", outlineColor: "var(--status-accent)" } }}
                  >
                    <span className="status-label">Page </span><strong>{stats.currentPage} / {stats.pages}</strong>
                  </Typography>
                  <Popover open={Boolean(pageAnchor)} anchorEl={pageAnchor} onClose={() => setPageAnchor(null)}
                    disableRestoreFocus anchorOrigin={{ vertical: "top", horizontal: "right" }}
                    transformOrigin={{ vertical: "bottom", horizontal: "right" }}
                    slotProps={{ paper: { sx: { mt: -1, borderRadius: '0px', border: "1px solid", borderColor: "divider" } } }}>
                    <Box component="form" onSubmit={jumpToPage} sx={{ p: 1.25, width: 190 }}>
                      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                        <Typography component="label" htmlFor={pageHintId + "-input"} sx={{ fontSize: 12, fontWeight: 600 }}>Go to page</Typography>
                        <Typography sx={{ fontSize: 11, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>1–{docStats.rawPages}</Typography>
                      </Box>
                      <InputBase autoFocus id={pageHintId + "-input"} value={pageInput}
                        onFocus={event => event.target.select()}
                        onChange={event => { setPageInput(event.target.value); setPageError(false); }}
                        onKeyDown={event => { if (event.key === "Enter") jumpToPage(event); }}
                        slotProps={{ input: { inputMode: "numeric", 'aria-label': "Page number", 'aria-invalid': pageError,
                          'aria-describedby': pageError || isMarkdown ? pageHintId : undefined } }}
                        endAdornment={<Typography component="kbd" aria-hidden="true" sx={{ fontFamily: "inherit", fontSize: 10,
                          color: "text.secondary", border: "1px solid", borderColor: "divider", borderRadius: '0px', px: 0.6, lineHeight: "18px", whiteSpace: "nowrap" }}>Enter ↵</Typography>}
                        sx={{ width: "100%", height: 34, px: 1, fontSize: 13, fontVariantNumeric: "tabular-nums", bgcolor: "background.default",
                          border: "1px solid", borderColor: pageError ? "error.main" : "divider", borderRadius: '0px',
                          '&.Mui-focused': { borderColor: pageError ? "error.main" : "primary.main" },
                          '& input': { minWidth: 0, py: 0.75 } }} />
                      {(pageError || isMarkdown) && <Typography id={pageHintId} role={pageError ? "alert" : undefined}
                        sx={{ mt: 0.75, fontSize: 11, color: pageError ? "error.main" : "text.secondary" }}>
                        {pageError ? `Enter a whole number from 1 to ${docStats.rawPages}` : "Pages use the Classic PDF style. Page jumps go to the source block containing that page."}
                      </Typography>}
                    </Box>
                  </Popover>
                    </>
                  )}
                </>
              )}
        </Box>
      </Box>
  );
});
