import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  IconButton,
  ListItemButton,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Compartment, StateEffect, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import { List as VirtualList, useDynamicRowHeight, type ListImperativeAPI, type RowComponentProps } from "react-window";
import { useEditor, useFile, useUI } from "../context";
import type { CharacterRenameRequest } from "../context/UIContext";
import {
  characterReplacement,
  createCharacterRenameIndex,
  findCharacterOccurrencesAsync,
  validCharacterName,
  type CharacterOccurrence,
} from "../document/characterRename";
import { characterRenameMetadataEffect, createCharacterRenameMetadata } from "../editor/characterRenameHistory";
import { getPerScriptSettingObject } from "../utils/perScriptSettings";
import { ArrowDownwardIcon, ArrowUpwardIcon, DoneAllIcon, InfoOutlinedIcon, PersonIcon } from "./Icons";
import { revealVirtualRow } from "./revealVirtualRow";

interface ResultSnapshot {
  doc: Text;
  name: string;
  occurrences: CharacterOccurrence[];
}
const keyFor = (occurrence: CharacterOccurrence) => `${occurrence.from}:${occurrence.to}`;
const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ").toUpperCase();
const inputSx = {
  bgcolor: "background.paper",
  fontSize: "0.8rem",
  borderRadius: "20px",
  "& fieldset": { border: "none" },
};

// Route wheel input directly to the scroll viewport in the desktop webview.
function attachRenameWheelScroll(viewport: HTMLElement | null) {
  if (!viewport) return;
  const handleWheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey || !event.deltaY || !event.cancelable) return;
    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    if (maxScroll <= 0) return;
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    event.preventDefault();
    event.stopPropagation();
    viewport.scrollTop = Math.max(0, Math.min(maxScroll, viewport.scrollTop + event.deltaY * scale));
  };
  viewport.addEventListener("wheel", handleWheel, { passive: false });
  return () => viewport.removeEventListener("wheel", handleWheel);
}

export function CharacterRenamePane({ request }: { request: CharacterRenameRequest }) {
  const { editorView } = useEditor();
  const { parsedDoc, activeFileId, scriptFileName } = useFile();
  const { activeRightPane, setActiveRightPane, timelineFilter } = useUI();
  const [name, setName] = useState(request.name);
  const [newName, setNewName] = useState("");
  const [doc, setDoc] = useState<Text | null>(editorView?.state.doc ?? null);
  const [snapshot, setSnapshot] = useState<ResultSnapshot | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [activeIndex, setActiveIndex] = useState(-1);
  const [allowMerge, setAllowMerge] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [resultsWidth, setResultsWidth] = useState(0);
  const nameInput = useRef<HTMLInputElement>(null);
  const newNameInput = useRef<HTMLInputElement>(null);
  const listRef = useRef<ListImperativeAPI>(null);
  const bindResultsList = useCallback((list: ListImperativeAPI | null) => {
    listRef.current = list;
    const detach = attachRenameWheelScroll(list?.element ?? null);
    return () => {
      detach?.();
      if (listRef.current === list) listRef.current = null;
    };
  }, []);
  const rowHeight = useDynamicRowHeight({ defaultRowHeight: 81, key: resultsWidth });
  const index = useMemo(() => (doc ? createCharacterRenameIndex(doc) : null), [doc]);
  const settings = parsedDoc?.settings ?? {};
  const knownNames = useMemo(
    () =>
      [
        ...new Set([
          ...(index?.names ?? []),
          ...Object.keys(getPerScriptSettingObject("characterProfiles", settings, scriptFileName, {})).map(
            normalizeName,
          ),
          ...Object.keys(getPerScriptSettingObject("genders", settings, scriptFileName, {})).map(normalizeName),
        ]),
      ].sort((a, b) => a.localeCompare(b)),
    [index, settings, scriptFileName],
  );

  useEffect(() => {
    if (!editorView) {
      setDoc(null);
      return;
    }
    const compartment = new Compartment();
    setDoc(editorView.state.doc);
    editorView.dispatch({
      effects: StateEffect.appendConfig.of(
        compartment.of(
          EditorView.updateListener.of((update) => {
            if (update.docChanged) setDoc(update.state.doc);
          }),
        ),
      ),
    });
    return () => editorView.dispatch({ effects: compartment.reconfigure([]) });
  }, [editorView]);

  useEffect(() => {
    const timer = setTimeout(() => (request.name ? newNameInput : nameInput).current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [request]);

  useEffect(() => {
    setExcluded(new Set());
    setActiveIndex(-1);
    setAllowMerge(false);
    setError("");
    if (!index || !validCharacterName(name)) {
      setSnapshot(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void findCharacterOccurrencesAsync(index, name)
        .then((occurrences) => {
          if (!cancelled) setSnapshot({ doc: index.doc, name, occurrences });
        })
        .catch(() => {
          if (!cancelled) setError("Could not find character mentions. Try again by changing the character name.");
        });
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [index, name]);

  useEffect(() => {
    setAllowMerge(false);
  }, [newName]);

  const current = snapshot?.doc === doc && snapshot?.name === name && doc === editorView?.state.doc;
  const occurrences = current ? snapshot.occurrences : [];
  const selected = occurrences.filter((occurrence) => !excluded.has(keyFor(occurrence)));
  const validNewName = validCharacterName(newName);
  const collision =
    validNewName && normalizeName(name) !== normalizeName(newName) && knownNames.includes(normalizeName(newName));
  const partialIdentity = occurrences.some(
    (occurrence) => occurrence.group === "Character cues" && excluded.has(keyFor(occurrence)),
  );
  const changes = validNewName
    ? selected
        .map((occurrence) => ({
          from: occurrence.from,
          to: occurrence.to,
          insert: characterReplacement(occurrence, newName),
          original: occurrence.text,
        }))
        .filter((change) => change.insert !== change.original)
    : [];
  const targetCurrent =
    activeFileId === request.fileId &&
    scriptFileName === request.scriptFileName &&
    activeRightPane === "rename-character";
  const canRename =
    current && targetCurrent && !editorView?.state.readOnly && changes.length > 0 && (!collision || allowMerge);
  const sceneCount = new Set(
    occurrences.filter((occurrence) => occurrence.sceneIndex >= 0).map((occurrence) => occurrence.sceneIndex),
  ).size;

  useEffect(() => {
    if (activeIndex < 0 || activeIndex >= occurrences.length) return;
    const occurrence = occurrences[activeIndex];
    return revealVirtualRow(
      () => listRef.current,
      activeIndex,
      (element) => element.querySelector(`[data-rename-id="${occurrence.from}-${occurrence.to}"]`),
    );
  }, [activeIndex, occurrences]);

  function navigate(index: number) {
    if (!editorView || !current || !targetCurrent || !occurrences[index]) return;
    const occurrence = occurrences[index];
    setActiveIndex(index);
    editorView.dispatch({
      selection: { anchor: occurrence.from, head: occurrence.to },
      effects: EditorView.scrollIntoView(occurrence.from, { y: "center" }),
    });
  }

  function toggle(occurrence: CharacterOccurrence, checked: boolean) {
    setExcluded((previous) => {
      const next = new Set(previous);
      if (checked) next.delete(keyFor(occurrence));
      else next.add(keyFor(occurrence));
      return next;
    });
  }

  function applyRename() {
    if (!canRename || !editorView || editorView.state.readOnly || editorView.state.doc !== snapshot?.doc) return;
    const changeSet = editorView.state.changes(changes.map(({ from, to, insert }) => ({ from, to, insert })));
    const metadata = createCharacterRenameMetadata(
      settings,
      request.fileId,
      request.scriptFileName,
      name,
      newName,
      changeSet,
      timelineFilter,
      !partialIdentity,
    );
    editorView.dispatch({
      changes: changeSet,
      effects: characterRenameMetadataEffect.of(metadata),
      annotations: isolateHistory.of("full"),
      userEvent: "input.rename-character",
    });
    setStatus(`Renamed ${changes.length} occurrence${changes.length === 1 ? "" : "s"}. Undo with Ctrl+Z.`);
    setName(newName.trim());
    setNewName("");
    editorView.focus();
  }

  const renderResult = (i: number) => {
    const occurrence = occurrences[i];
    const column = occurrence.from - doc!.line(occurrence.line).from;
    const before = occurrence.lineText.slice(0, column);
    const after = occurrence.lineText.slice(column + occurrence.text.length);
    const replacement = validNewName ? characterReplacement(occurrence, newName) : "";
    return (
      <ListItemButton
        data-rename-id={`${occurrence.from}-${occurrence.to}`}
        selected={activeIndex === i}
        onClick={() => navigate(i)}
        sx={{
          pl: 0.8,
          pr: 1,
          py: 0.6,
          borderRadius: "8px",
          mb: 0.3,
          alignItems: "flex-start",
          transition: "var(--motion-interactive)",
        }}
      >
        <Checkbox
          size="small"
          checked={!excluded.has(keyFor(occurrence))}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => toggle(occurrence, event.target.checked)}
          slotProps={{ input: { "aria-label": `Include occurrence on line ${occurrence.line}` } }}
          sx={{ p: 0.4, mr: 0.6, "& .MuiSvgIcon-root": { fontSize: 16 } }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.6, flexWrap: "wrap" }}>
            <Typography
              variant="caption"
              sx={{ bgcolor: "action.selected", borderRadius: "6px", px: 0.6, fontSize: "9px", fontWeight: 700 }}
            >
              Line {occurrence.line}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>
              {occurrence.group}
            </Typography>
            {occurrence.scene && (
              <Typography
                title={occurrence.scene}
                variant="caption"
                color="text.secondary"
                sx={{
                  fontSize: 9,
                  overflow: "hidden",
                  whiteSpace: "nowrap",
                  textOverflow: "ellipsis",
                  maxWidth: "100%",
                }}
              >
                {occurrence.scene}
              </Typography>
            )}
          </Box>
          <Typography
            title={occurrence.lineText}
            sx={{
              fontSize: 12,
              lineHeight: 1.45,
              mt: 0.3,
              overflowWrap: "anywhere",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {before}
            <Box
              component="span"
              sx={{ bgcolor: "warning.main", color: "warning.contrastText", borderRadius: "3px", px: 0.3 }}
            >
              {occurrence.text}
            </Box>
            {after}
          </Typography>
          {replacement && replacement !== occurrence.text && (
            <Typography
              component="div"
              title={`${before}${replacement}${after}`}
              sx={{
                fontSize: 12,
                lineHeight: 1.45,
                mt: 0.75,
                overflowWrap: "anywhere",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {before}
              <Box
                component="span"
                sx={{
                  bgcolor: "action.selected",
                  color: "primary.main",
                  borderRadius: "3px",
                  fontWeight: 700,
                  px: 0.3,
                }}
              >
                {replacement}
              </Box>
              {after}
            </Typography>
          )}
        </Box>
      </ListItemButton>
    );
  };

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", height: "100%" }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          setActiveRightPane(null);
          editorView?.focus();
        }
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          pl: 2,
          pr: 5,
          height: 40,
          minHeight: 40,
          gap: 1,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Typography
          variant="subtitle2"
          sx={{
            fontWeight: 700,
            opacity: 0.8,
            fontSize: "0.7rem",
            letterSpacing: "0.05em",
            textTransform: "uppercase",
          }}
        >
          Rename Character
        </Typography>
        <Tooltip title="Rename a character throughout this screenplay. Review or uncheck mentions before applying.">
          <InfoOutlinedIcon sx={{ fontSize: 14, opacity: 0.6 }} />
        </Tooltip>
      </Box>
      <Box
        sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", p: 1.5, gap: 1.25, overflow: "hidden" }}
      >
        <Autocomplete
          freeSolo
          forcePopupIcon
          options={knownNames}
          inputValue={name}
          onInputChange={(_, value) => {
            setName(value);
            setStatus("");
          }}
          onChange={(_, value) => {
            setName(value ?? "");
            setStatus("");
          }}
          size="small"
          fullWidth
          slotProps={{ listbox: { ref: attachRenameWheelScroll } }}
          renderInput={(params) => (
            <TextField
              {...params}
              inputRef={nameInput}
              placeholder="Find character…"
              slotProps={{
                ...params.slotProps,
                input: { ...params.slotProps.input, sx: inputSx },
                htmlInput: { ...params.slotProps.htmlInput, "aria-label": "Character" },
              }}
            />
          )}
        />
        <TextField
          inputRef={newNameInput}
          placeholder="Rename to…"
          size="small"
          fullWidth
          value={newName}
          onChange={(event) => {
            setNewName(event.target.value);
            setStatus("");
          }}
          error={!!newName && !validNewName}
          helperText={newName && !validNewName ? "Enter a valid character name." : undefined}
          slotProps={{ input: { sx: inputSx }, htmlInput: { "aria-label": "New name" } }}
        />
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
            {occurrences.length} occurrence{occurrences.length === 1 ? "" : "s"} · {sceneCount} scene
            {sceneCount === 1 ? "" : "s"}
          </Typography>
          <Box sx={{ flex: 1 }} />
          {occurrences.length > 0 && (
            <Chip
              size="small"
              label={`${activeIndex < 0 ? 1 : activeIndex + 1} of ${occurrences.length}`}
              sx={{ height: 22, fontSize: 10, fontWeight: 600, borderRadius: "20px" }}
            />
          )}
          <Tooltip title="Previous occurrence">
            <span>
              <IconButton
                size="small"
                disabled={!occurrences.length}
                onClick={() => navigate((activeIndex <= 0 ? occurrences.length : activeIndex) - 1)}
              >
                <ArrowUpwardIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Next occurrence">
            <span>
              <IconButton
                size="small"
                disabled={!occurrences.length}
                onClick={() => navigate((activeIndex + 1) % occurrences.length)}
              >
                <ArrowDownwardIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
        {collision && (
          <Box
            component="label"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.5,
              color: "warning.main",
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            <Checkbox
              size="small"
              checked={allowMerge}
              onChange={(event) => setAllowMerge(event.target.checked)}
              sx={{ p: 0.4 }}
            />
            Merge with existing character {normalizeName(newName)}. Existing profile details take precedence.
          </Box>
        )}
        {partialIdentity && (
          <Typography variant="caption" color="text.secondary">
            Some character cues are excluded. The original character profile will be kept.
          </Typography>
        )}
        <Divider />
        <Box sx={{ flex: 1, minHeight: 0, overflow: "hidden", mx: -1.5 }}>
          {occurrences.length ? (
            <VirtualList
              listRef={bindResultsList}
              rowCount={occurrences.length}
              rowHeight={rowHeight}
              rowComponent={RenameVirtualRow}
              rowProps={{ renderResult }}
              overscanCount={5}
              defaultHeight={400}
              onResize={({ width }) => setResultsWidth(width)}
              style={{ height: "100%", width: "100%" }}
            />
          ) : (
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                color: "text.secondary",
                gap: 1,
                p: 3,
                textAlign: "center",
              }}
            >
              <PersonIcon sx={{ fontSize: 28, opacity: 0.4 }} />
              <Typography variant="body2" sx={{ fontSize: 12 }}>
                {error ||
                  (!name.trim()
                    ? "Choose or enter a character name"
                    : !validCharacterName(name)
                      ? "Enter a valid character name"
                      : !current
                        ? "Finding character mentions…"
                        : "No mentions found")}
              </Typography>
            </Box>
          )}
        </Box>
        {status && (
          <Typography role="status" variant="caption" color="text.secondary">
            {status}
          </Typography>
        )}
        <Button
          size="small"
          variant="contained"
          startIcon={<DoneAllIcon sx={{ fontSize: 13 }} />}
          disabled={!canRename}
          onClick={applyRename}
          sx={{
            alignSelf: "flex-start",
            fontSize: 11,
            textTransform: "none",
            py: 0.35,
            px: 1.25,
            borderRadius: "20px",
            fontWeight: 600,
          }}
        >
          Rename {changes.length ? `(${changes.length})` : "Character"}
        </Button>
      </Box>
    </Box>
  );
}

function RenameVirtualRow({
  index,
  style,
  ariaAttributes,
  renderResult,
}: RowComponentProps<{ renderResult: (index: number) => React.ReactNode }>) {
  return (
    <div {...ariaAttributes} style={{ ...style, padding: "0 4px", boxSizing: "border-box", display: "flow-root" }}>
      {renderResult(index)}
    </div>
  );
}
