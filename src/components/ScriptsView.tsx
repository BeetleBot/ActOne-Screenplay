import { PanelHeader } from "./ui/PanelHeader";
import { ListRow } from "./ui/ListRow";
import {translationActive,translationPercent} from "../utils/translationProgress";
import {useContextActions} from "../plugins/menuActions";
import { openRevisions } from "../editor/revisions/management";
import { isNonScreenplay } from "../utils/scriptMode";
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useFile, useUI } from "../context";
import { alpha } from "@mui/material/styles";
import {
  AddIcon,
  DownloadIcon,
  DragHandleIcon,
  InfoOutlinedIcon,
  SearchIcon,
  CloseIcon,
  MoreVertIcon,

} from "./Icons";

import {
  Box,
  Typography,
  IconButton,
  List,
  Menu,
  MenuItem,
  Divider,
  TextField,
  Tooltip,
  Button,
  CircularProgress,
  LinearProgress,
} from "@mui/material";

import { OutlineTag } from "./OutlineView";
import { isCanvasScript, isProseScript } from "../utils/scriptMode";

export const ScriptsView = React.memo(() => {
  const {
    scripts,
    activeScriptIndex,
    activeFileId,
    filePath,
    isBundle,
    setActiveScript,
    addScript,
    importScript,
    importScriptFromPath,
    renameScript,
    duplicateScript,
    deleteScript,
    moveScript,
    importingScriptName,
  } = useFile();

  const {
    translationJob,
    setTranslationJob,
    setIsTranslationWindowOpen,
    setTranslationSetupTarget,
  } = useUI();

  const [searchQuery, setSearchQuery] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [menuState, setMenuState] = useState<{ anchorEl: HTMLElement; index: number } | null>(null);
  const pluginItems=useContextActions("scriptTab",!!menuState&&menuState.index===activeScriptIndex&&!isNonScreenplay(scripts[menuState.index]));
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [addMenuAnchor, setAddMenuAnchor] = useState<HTMLElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const listRef = useRef<HTMLUListElement>(null);
  const mouseDragRef = useRef<number | null>(null);
  const mouseOverRef = useRef<number | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    const handleCustomDrag = (e: Event) => {
      const customEvent = e as CustomEvent<{ target: string | null }>;
      if (customEvent.detail?.target === "scripts") {
        setIsDragOver(true);
      } else {
        setIsDragOver(false);
      }
    };
    window.addEventListener("actone-drag-pane", handleCustomDrag);
    return () => window.removeEventListener("actone-drag-pane", handleCustomDrag);
  }, []);

  const handlePanelDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
    setIsDragOver(true);
  };

  const handlePanelDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handlePanelDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragOver(false);
    }
  };

  const handlePanelDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragOver(false);

    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      for (let i = 0; i < e.dataTransfer.files.length; i++) {
        const file = e.dataTransfer.files[i];
        const path = (file as unknown as { path?: string }).path;
        if (path) {
          importScriptFromPath(path);
        }
      }
    }
  };

  const filteredScripts = useMemo(() => {
    if (!searchQuery.trim()) {
      return scripts.map((s, index) => ({ script: s, originalIndex: index }));
    }
    const q = searchQuery.toLowerCase();
    return scripts
      .map((s, index) => ({ script: s, originalIndex: index }))
      .filter(({ script }) => script.name.toLowerCase().includes(q));
  }, [scripts, searchQuery]);

  const handleAddClick = (e: React.MouseEvent<HTMLElement>) => {
    setAddMenuAnchor(e.currentTarget);
  };

  const handleAddClose = () => {
    setAddMenuAnchor(null);
  };

  const handleAddScriptType = async (type: "fountain" | "markdown" | "canvas") => {
    handleAddClose();
    const newIndex = scripts.length;
    const newName = await addScript(undefined, type);
    if (newName) {
      setEditingIndex(newIndex);
      setEditingValue(newName);
    }
  };

  const handleImportClick = () => {
    void importScript();
  };

  const handleRenameOpen = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!menuState) return;
    const targetIdx = menuState.index;
    const currentName = scripts[targetIdx]?.name || "";
    setMenuState(null);
    setTimeout(() => {
      setEditingIndex(targetIdx);
      setEditingValue(currentName);
    }, 50);
  };

  const handleRenameSave = async (index: number) => {
    if (editingValue.trim()) {
      await renameScript(index, editingValue.trim());
    }
    setEditingIndex(null);
    setEditingValue("");
  };

  const handleDelete = async () => {
    if (!menuState) return;
    await deleteScript(menuState.index);
    setMenuState(null);
  };

  const handleDuplicate = async () => {
    if (!menuState) return;
    const newName = await duplicateScript(menuState.index);
    if (newName) {
      setEditingIndex(menuState.index + 1);
      setEditingValue(newName);
    }
    setMenuState(null);
  };

  const handleMoveUp = () => {
    if (!menuState || menuState.index <= 0) return;
    moveScript(menuState.index, menuState.index - 1);
    setMenuState(null);
  };

  const handleMoveDown = () => {
    if (!menuState || menuState.index >= scripts.length - 1) return;
    moveScript(menuState.index, menuState.index + 1);
    setMenuState(null);
  };

  const handleHandleMouseDown = useCallback((e: React.MouseEvent, index: number) => {
    e.preventDefault();
    if (!listRef.current) return;

    mouseDragRef.current = index;
    setDragIndex(index);

    const ghost = document.createElement("div");
    ghost.textContent = scripts[index].name;
    Object.assign(ghost.style, {
      position: "fixed",
      pointerEvents: "none",
      zIndex: "10000",
      opacity: "0.9",
      padding: "5px 12px",
      background: "var(--button-color, rgb(25, 118, 210))",
      color: "white",
      borderRadius: '0px',
      fontSize: "12px",
      fontWeight: "600",
      fontFamily: "var(--font-ui)",
      left: e.clientX + "px",
      top: e.clientY + "px",
      transform: "translate(-50%, -50%)",
      whiteSpace: "nowrap",
      boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
    });
    document.body.appendChild(ghost);
    ghostRef.current = ghost;

    const getTargetIndex = (clientY: number): number | null => {
      if (!listRef.current) return null;
      const items = listRef.current.querySelectorAll("[data-script-index]");
      for (const item of items) {
        const rect = item.getBoundingClientRect();
        const idx = parseInt(item.getAttribute("data-script-index") || "", 10);
        if (idx === mouseDragRef.current) continue;
        if (clientY <= rect.bottom) return clientY < rect.top + rect.height / 2 ? idx : idx + 1;
      }
      return scripts.length;
    };

    const onMove = (ev: MouseEvent) => {
      if (ghostRef.current) {
        ghostRef.current.style.left = ev.clientX + "px";
        ghostRef.current.style.top = ev.clientY + "px";
      }
      const target = getTargetIndex(ev.clientY);
      if (target !== mouseOverRef.current) {
        mouseOverRef.current = target;
        setOverIndex(target);
      }
    };

    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (ghostRef.current) {
        document.body.removeChild(ghostRef.current);
        ghostRef.current = null;
      }
      const fromIdx = mouseDragRef.current;
      const toIdx = mouseOverRef.current;
      mouseDragRef.current = null;
      mouseOverRef.current = null;
      setDragIndex(null);
      setOverIndex(null);
      if (fromIdx !== null && toIdx !== null && fromIdx !== toIdx) {
        const clampedTo = Math.min(toIdx, scripts.length - 1);
        moveScript(fromIdx, clampedTo);
      }
    };

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [scripts, moveScript]);


  const handleTranslateWholeScript = async (targetIndex: number) => {
    if (!activeFileId) return;
    setTranslationSetupTarget({ fileId: activeFileId, scriptIndex: targetIndex });
    setIsTranslationWindowOpen(true);
  };

  if (!isBundle) return null;

  return (
    <Box
      id="scripts-view-panel"
      data-testid="scripts-view"
      onDragEnter={handlePanelDragEnter}
      onDragOver={handlePanelDragOver}
      onDragLeave={handlePanelDragLeave}
      onDrop={handlePanelDrop}
      sx={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}
    >
      {isDragOver && (
        <Box
          sx={{
            position: "absolute",
            inset: 6,
            zIndex: 1000,
            border: "2px dashed",
            borderColor: "primary.main",
            bgcolor: (t) => alpha(t.palette.background.paper, 0.94),
            backdropFilter: "blur(4px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            p: 2,
            textAlign: "center",
            pointerEvents: "none",
            boxShadow: "none",
          }}
        >
          <Box
            sx={{
              width: 52,
              height: 52,
              bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
              color: "primary.main",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              mb: 1.5,
              border: "1.5px solid",
              borderColor: "primary.main",
            }}
          >
            <DownloadIcon sx={{ fontSize: 26 }} />
          </Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, fontSize: "0.85rem", color: "text.primary", mb: 0.5 }}>
            Drop files to add to project
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary", fontSize: "0.72rem", maxWidth: 210, lineHeight: 1.4 }}>
            Import .fountain, .pdf, .fdx, .fadein, .scrite, .docx, or .md as a new script
          </Typography>
        </Box>
      )}

      {/* Header */}
      <PanelHeader>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, opacity: 0.8, fontSize: "0.7rem", letterSpacing: "0.05em", textTransform: "uppercase" }}>
            Project
          </Typography>
          {importingScriptName && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.6,
                bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
                color: "primary.main",
                px: 0.8,
                py: 0.2,
                fontSize: "0.62rem",
                fontWeight: 600,
                animation: "actone-pulse var(--duration-breathe) infinite var(--ease-flow)",
              }}
            >
              <CircularProgress size={8} thickness={6} color="inherit" />
              Importing...
            </Box>
          )}
        </Box>
        <Box sx={{ display: "flex", gap: 0.25, alignItems: "center" }}>
          <Tooltip title="Project displays the list of files in the current bundle. Drag to reorder, add new files, or import files.">
            <span>
              <InfoOutlinedIcon sx={{ fontSize: 14, opacity: 0.6, cursor: "help", mr: 0.5 }} />
            </span>
          </Tooltip>
          <IconButton size="small" onClick={handleImportClick} title="Import File" sx={{ opacity: 0.6, "&:hover": { opacity: 1 } }}>
            <DownloadIcon sx={{ fontSize: 14 }} />
          </IconButton>
          <IconButton size="small" onClick={handleAddClick} title="Add New File" sx={{ opacity: 0.6, "&:hover": { opacity: 1 } }}>
            <AddIcon sx={{ fontSize: 14 }} />
          </IconButton>
        </Box>
      </PanelHeader>

      {/* Main Content Area */}
      <Box sx={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Search Bar */}
        {scripts.length > 3 && (
          <Box sx={{ p: 1.5, pb: 0.8 }}>
            <TextField
              placeholder="Search files..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              size="small"
              fullWidth
              slotProps={{
                input: {
                  sx: {
                    bgcolor: "background.paper",
                    fontSize: "0.75rem",
                    borderRadius: '0px',
                    "& fieldset": { border: "none" },
                  },
                  startAdornment: (
                    <Box sx={{ display: "flex", color: "text.secondary", mr: 0.8 }}>
                      <SearchIcon />
                    </Box>
                  ),
                  endAdornment: searchQuery && (
                    <IconButton size="small" onClick={() => setSearchQuery("")}>
                      <CloseIcon />
                    </IconButton>
                  ),
                },
              }}
            />
          </Box>
        )}

        {/* File List */}
        <Box
          sx={{
            flex: 1,
            overflowY: "auto",
            outline: "none",
            fontSize: "12.5px",
            fontFamily: "var(--font-ui)",
            "&::-webkit-scrollbar": {
              width: 6,
            },
            "&::-webkit-scrollbar-track": {
              bgcolor: "transparent",
            },
            "&::-webkit-scrollbar-thumb": {
              bgcolor: "var(--button-color, rgba(120, 120, 120, 0.25))",
              borderRadius: '0px',
              border: "none",
              "&:hover": {
                bgcolor: "primary.main",
              },
            },
          }}
        >
          {scripts.length === 0 && !importingScriptName ? (
            <Box
              onClick={handleImportClick}
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                p: 3,
                m: 2,
                border: "2px dashed",
                borderColor: "divider",
                bgcolor: (t) => alpha(t.palette.text.primary, 0.02),
                textAlign: "center",
                cursor: "pointer",
                transition: "var(--motion-interactive)",
                "&:hover": {
                  borderColor: "primary.main",
                  bgcolor: (t) => alpha(t.palette.primary.main, 0.05),
                },
              }}
            >
              <Box sx={{ color: "primary.main", mb: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <DownloadIcon sx={{ fontSize: 30, opacity: 0.8 }} />
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, fontSize: "0.8rem", color: "text.primary" }}>
                No files yet
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: "0.72rem", maxWidth: 190, lineHeight: 1.4, mb: 0.5 }}>
                Click + above to add a screenplay or prose document.
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: "0.7rem", opacity: 0.8, mb: 1.5 }}>
                Or drag & drop files here (.fountain, .pdf, .fdx, .fadein, .scrite, .docx, .md)
              </Typography>
              <Button
                size="small"
                variant="outlined"
                sx={{
                  fontSize: "0.7rem",
                  textTransform: "none",
                  py: 0.25,
                  px: 1.5,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleImportClick();
                }}
              >
                Browse Files
              </Button>
            </Box>
          ) : filteredScripts.length === 0 ? (
            <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", p: 3, textAlign: "center", height: "60%", opacity: 0.6 }}>
              <InfoOutlinedIcon sx={{ fontSize: 24, mb: 1, opacity: 0.5 }} />
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5, fontSize: "0.75rem" }}>
                No matching files
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: "0.7rem" }}>
                Try a different search query.
              </Typography>
            </Box>
          ) : (
            <List disablePadding ref={listRef} sx={{ display: "flex", flexDirection: "column", px: 1.2, py: 0.8 }}>
              {filteredScripts.map(({ script, originalIndex }) => {
                const isActive = originalIndex === activeScriptIndex;
                const isDragging = dragIndex === originalIndex;
                const isOver = overIndex === originalIndex && !isDragging;
                const isMarkdown = isProseScript(script);

                const hasJob = translationJob && translationJob.scriptName === script.name &&
                  (translationJob.projectPath ? translationJob.projectPath === filePath : translationJob.fileId === activeFileId || (!translationActive(translationJob) && scripts.some(s=>s.name===translationJob.sourceScriptName)));
                const isTranslating = !!hasJob && translationActive(translationJob);

                return (
                  <Box key={script.fileName} sx={{ mb: 0.6 }}>
                    <ListRow
                      dense
                      selected={isActive}
                      onKeyDown={event => {
                        if (event.key !== "F2" || event.target !== event.currentTarget || isTranslating) return;
                        event.preventDefault();
                        setEditingIndex(originalIndex);
                        setEditingValue(script.name);
                      }}
                      disabled={isTranslating}
                      disableRipple={dragIndex !== null || isTranslating}
                      onClick={() => {
                        if (dragIndex === null && !isTranslating) setActiveScript(originalIndex);
                      }}
                      onDoubleClick={() => {
                        if (!isTranslating) {
                          setEditingIndex(originalIndex);
                          setEditingValue(script.name);
                        }
                      }}
                      onContextMenu={(e) => {
                        if (isTranslating) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setMenuState({ anchorEl: e.currentTarget, index: originalIndex });
                      }}
                      data-script-index={originalIndex}
                      sx={{
                        px: 1.25,
                        py: 0.85,
                        minHeight: 40,
                        opacity: isDragging ? 0.4 : 1,
                        cursor: isTranslating ? "default" : "pointer",
                        border: "1px solid",
                        borderColor: isOver
                          ? "var(--button-color, primary.main)"
                          : isActive
                          ? "var(--button-color, primary.main)"
                          : isTranslating
                          ? "color-mix(in srgb, var(--button-color, #2EAADC) 40%, transparent)"
                          : "color-mix(in srgb, var(--text-main) 8%, transparent)",
                        bgcolor: isActive
                          ? "action.selected"
                          : isTranslating
                          ? "color-mix(in srgb, var(--button-color, #2EAADC) 6%, background.paper)"
                          : "background.paper",
                        boxShadow: isActive ? "0 1px 4px rgba(0,0,0,0.08)" : "0 1px 2px rgba(0,0,0,0.02)",
                        transition: "var(--motion-interactive)",
                        "&:hover": {
                          bgcolor: isTranslating ? undefined : "action.hover",
                          borderColor: isTranslating ? undefined : "color-mix(in srgb, var(--button-color) 40%, transparent)",
                          boxShadow: isTranslating ? undefined : "0 2px 6px rgba(0,0,0,0.06)",
                        },
                      }}
                    >
                      {/* 1. Drag Handle on Left */}
                      {!isTranslating && (
                        <Box
                          onMouseDown={(e) => handleHandleMouseDown(e, originalIndex)}
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            cursor: "grab",
                            color: "text.disabled",
                            mr: 1,
                            flexShrink: 0,
                            "&:hover": { color: "text.secondary" },
                            "&:active": { cursor: "grabbing" },
                          }}
                          title="Drag to reorder"
                        >
                          <DragHandleIcon sx={{ fontSize: 14 }} />
                        </Box>
                      )}

                      {/* 2. File Name or Edit Input */}
                      {editingIndex === originalIndex ? (
                        <TextField
                          autoFocus
                          size="small"
                          value={editingValue}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => setEditingValue(e.target.value)}
                          onBlur={() => handleRenameSave(originalIndex)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              e.stopPropagation();
                              handleRenameSave(originalIndex);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditingIndex(null);
                              setEditingValue("");
                            }
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onContextMenu={(e) => e.stopPropagation()}
                          slotProps={{
                            input: {
                              sx: { fontSize: "0.85rem", py: 0.3, height: 26 },
                            },
                          }}
                          sx={{ flex: 1, mr: 0.5 }}
                        />
                      ) : (
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight: isActive || isTranslating ? 700 : 500,
                            color: isTranslating ? "var(--button-color, primary.main)" : "text.primary",
                            fontSize: "0.84rem",
                            fontFamily: "var(--font-ui)",
                            letterSpacing: "0.01em",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                            minWidth: 0,
                            ...(isTranslating && {
                              color: "var(--button-color, primary.main)",
                              animation: "actone-pulse var(--duration-breathe) var(--ease-flow) infinite",
                            }),
                          }}
                        >
                          {script.name}
                        </Typography>
                      )}

                      {/* 3. Document Type Badge on Right */}
                      <OutlineTag
                        label={isCanvasScript(script) ? "CANVAS" : isMarkdown ? "PROSE" : "SCRIPT"}
                        variant={isMarkdown ? "accent" : "default"}
                        size="0.72rem"
                        sx={{ ml: 1, mr: isTranslating ? 0 : 0.5, py: 0.2, px: 0.8, borderRadius: '0px' }}
                      />

                      {/* 4. More Options Context Menu Button */}
                      {!isTranslating && (
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuState({ anchorEl: e.currentTarget, index: originalIndex });
                          }}
                          sx={{
                            p: 0.3,
                            opacity: 1,
                            "&:hover": { opacity: 1 },
                            flexShrink: 0,
                          }}
                        >
                          <MoreVertIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      )}
                    </ListRow>

                    {hasJob && translationJob && (isTranslating || !translationJob.statusDismissed) && (
                      <Box sx={{px:1,py:.5}}>
                        {isTranslating && <LinearProgress aria-label="Translation progress"
                          variant={translationJob.translatedLines || translationJob.failures?.length ? "determinate":"indeterminate"}
                          value={translationPercent(translationJob)} sx={{height:3,mb:.5}}/>}
                        <Box sx={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:.5}}>
                          <Typography variant="caption" color="text.secondary">
                            {isTranslating ? translationJob.state==="paused"?"Paused":translationJob.translatedLines && !translationPercent(translationJob)?"<1%":translationPercent(translationJob)+"%" :
                              translationJob.state==="completed"&&!translationJob.failedScenes?"Translated":
                              translationJob.keptLines?.length && translationJob.keptLines.length === translationJob.failures?.length ? "Originals kept" : "Incomplete"}
                          </Typography>
                          <Button size="small" onClick={(event)=>{
                            event.stopPropagation();
                            setTranslationSetupTarget(null);
                            setIsTranslationWindowOpen(true);
                          }} sx={{fontSize:11,minHeight:22,py:0,ml:"auto",px:.5}}>
                            {isTranslating?"Show Progress":"Translation details"}
                          </Button>
                          {!isTranslating && (
                            <Button size="small" sx={{ fontSize: 11, minWidth: 0, minHeight: 22, py: 0, px: .5 }}
                              onClick={(event) => {
                                event.stopPropagation();
                                setTranslationJob(prev => prev === translationJob ? { ...prev, statusDismissed: true } : prev);
                              }}>
                              Dismiss
                            </Button>
                          )}
                        </Box>
                      </Box>
                    )}
                  </Box>
                );
              })}
              {importingScriptName && (
                <Box
                  data-testid="importing-card"
                  sx={{
                    mb: 1,
                    p: 1.2,
                    border: "1.5px solid",
                    borderColor: "primary.main",
                    bgcolor: (t) => alpha(t.palette.primary.main, 0.08),
                    boxShadow: "none",
                    position: "relative",
                    overflow: "hidden",
                    animation: "actone-rise var(--duration-smooth) var(--ease-glide)",
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.8 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                      <CircularProgress size={14} thickness={5} sx={{ color: "primary.main", flexShrink: 0 }} />
                      <Typography
                        noWrap
                        sx={{
                          fontWeight: 600,
                          fontSize: "0.8rem",
                          color: "text.primary",
                          letterSpacing: "-0.01em",
                        }}
                      >
                        {importingScriptName}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        px: 0.8,
                        py: 0.2,
                        bgcolor: "primary.main",
                        color: "primary.contrastText",
                        fontSize: "0.62rem",
                        fontWeight: 700,
                        letterSpacing: "0.04em",
                        textTransform: "uppercase",
                        animation: "actone-pulse var(--duration-breathe) infinite var(--ease-flow)",
                      }}
                    >
                      IMPORTING
                    </Box>
                  </Box>

                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      fontSize: "0.68rem",
                      display: "block",
                      mb: 0.8,
                      fontStyle: "italic",
                    }}
                  >
                    Importing & formatting screenplay...
                  </Typography>

                  <LinearProgress
                    sx={{
                      height: 3,
                      borderRadius: '0px',
                      bgcolor: (t) => alpha(t.palette.primary.main, 0.15),
                      "& .MuiLinearProgress-bar": {
                        borderRadius: '0px',
                      },
                    }}
                  />
                </Box>
              )}
              <Box
                onClick={handleImportClick}
                sx={{
                  mt: 1,
                  mb: 1.5,
                  mx: 0.5,
                  p: 1.2,
                  border: "1.5px dashed",
                  borderColor: "divider",
                  bgcolor: (t) => alpha(t.palette.text.primary, 0.02),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 1,
                  cursor: "pointer",
                  transition: "var(--motion-interactive)",
                  "&:hover": {
                    borderColor: "primary.main",
                    bgcolor: (t) => alpha(t.palette.primary.main, 0.05),
                  },
                }}
              >
                <DownloadIcon sx={{ fontSize: 15, color: "text.secondary", opacity: 0.7 }} />
                <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 600, fontSize: "0.72rem" }}>
                  Drop files here to add to project
                </Typography>
              </Box>
            </List>
          )}
        </Box>
      </Box>

      {/* Item Context Menu */}
      <Menu
        anchorEl={menuState?.anchorEl}
        open={!!menuState}
        onClose={() => {
          setMenuState(null);
        }}
        disableRestoreFocus
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { minWidth: 150 } } }}
      >
        <MenuItem onClick={handleRenameOpen} dense>Rename</MenuItem>
        <Divider />
        <MenuItem onClick={handleMoveUp} dense disabled={!menuState || menuState.index <= 0}>Move Up</MenuItem>
        <MenuItem onClick={handleMoveDown} dense disabled={!menuState || menuState.index >= scripts.length - 1}>Move Down</MenuItem>
        {menuState && activeFileId && scripts[activeScriptIndex]?.id && scripts[menuState.index]?.id &&
          menuState.index !== activeScriptIndex &&
          !isNonScreenplay(scripts[activeScriptIndex]) && !isNonScreenplay(scripts[menuState.index]) &&
          <MenuItem dense onClick={() => {
            openRevisions(activeFileId, scripts[activeScriptIndex].id!, "compare", scripts[menuState.index].id);
            setMenuState(null);
          }}>Compare With Active Script</MenuItem>}
        {pluginItems.map((item,index)=><MenuItem key={index} dense onClick={()=>{setMenuState(null);item.action()}}>{item.label}</MenuItem>)}
        <MenuItem onClick={handleDuplicate} dense>Duplicate</MenuItem>
        {menuState && !isCanvasScript(scripts[menuState.index]) && !isProseScript(scripts[menuState.index]) && (
          <>
            <Divider />
            <MenuItem
              dense
              onClick={() => {
                if (menuState) {
                  handleTranslateWholeScript(menuState.index);
                }
                setMenuState(null);
              }}
            >
              Translate Whole Document
            </MenuItem>
          </>
        )}
        <Divider />
        <MenuItem onClick={handleDelete} dense sx={{ color: "error.main" }}>Delete</MenuItem>
      </Menu>

      {/* Add New Document Menu */}
      <Menu
        anchorEl={addMenuAnchor}
        open={!!addMenuAnchor}
        onClose={handleAddClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { minWidth: 150 } } }}
      >
        <MenuItem onClick={() => handleAddScriptType("fountain")} dense>
          <Typography variant="body2">Screenplay (.fountain)</Typography>
        </MenuItem>
        <MenuItem onClick={() => handleAddScriptType("canvas")} dense>
          <Typography variant="body2">Canvas</Typography>
        </MenuItem>
        <MenuItem onClick={() => handleAddScriptType("markdown")} dense>
          <Typography variant="body2">Prose (.md)</Typography>
        </MenuItem>
      </Menu>
    </Box>
  );
});
