import { WindowLoading } from "./WindowLoading";
import React, { useState, useEffect } from "react";
import { useFile, useEditor } from "../context";
import { invoke } from "@tauri-apps/api/core";
import { AddCircleIcon, RestartAltIcon, ArrowCircleDownIcon } from "./Icons";
import { TitleBar } from "./TitleBar";
import { logger } from "../utils/logger";
import { confirmDialog } from "../utils/dialog";

import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  Typography,
  Button,
  useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";

interface StructureBeat {
  label: string;
  description: string;
}

interface Structure {
  name: string;
  description: string;
  beats: StructureBeat[];
}

interface StructureImportModalProps {
  onClose: () => void;
}

export const StructureImportModal: React.FC<StructureImportModalProps> = ({ onClose }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const { rawText, setRawText, files, activeFileId, filePath, addScript } = useFile();
  const { editorView } = useEditor();
  const [structures, setStructures] = useState<Structure[]>([]);
  const [selectedStructure, setSelectedStructure] = useState<Structure | null>(null);
  const [loading, setLoading] = useState(true);

  const activeFile = files.find(f => f.id === activeFileId);
  const hasNoScripts = !activeFile?.scripts || activeFile.scripts.length === 0;

  const getBaseFileName = () => {
    if (filePath) {
      const filename = filePath.split(/[/\\]/).pop() || "Untitled";
      return filename.replace(/\.(actone|fountain|txt)$/i, "");
    }
    return "Untitled";
  };

  useEffect(() => {
    const fetchStructures = async () => {
      try {
        const data = await invoke<Structure[]>("get_structures");
        setStructures(data);
        if (data.length > 0) {
          setSelectedStructure(data[0]);
        }
      } catch (err) {
        logger.error("structure", "Failed to load structures:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchStructures();
  }, []);

  const buildFountainText = (s: Structure, includeHeader = true) => {
    let text = "";
    if (includeHeader) {
      text += `# ${s.name}\n`;
      if (s.description) {
        text += `= ${s.description}\n`;
      }
      text += "\n";
    }
    s.beats.forEach((beat) => {
      text += `# ${beat.label}\n`;
      if (beat.description) {
        text += `= ${beat.description}\n`;
      }
      text += "\n\n\n";
    });
    return text.trimEnd() + "\n";
  };

  const importIntoNewScript = async (s: Structure) => {
    const baseName = getBaseFileName();
    const scriptName = `${baseName}_${s.name}`;
    const fountainText = buildFountainText(s, true);
    await addScript(scriptName, "fountain", fountainText);
    onClose();
  };

  const handleInsertAtCursor = async () => {
    if (!selectedStructure) return;
    if (hasNoScripts) {
      await importIntoNewScript(selectedStructure);
      return;
    }
    const insertText = "\n\n" + buildFountainText(selectedStructure, false);

    if (editorView) {
      const { from, to } = editorView.state.selection.main;
      const transaction = editorView.state.update({
        changes: { from, to, insert: insertText },
        selection: { anchor: from + insertText.length },
      });
      editorView.dispatch(transaction);
      editorView.focus();
    } else {
      setRawText(rawText + insertText);
    }
    onClose();
  };

  const handleAppendToEnd = async () => {
    if (!selectedStructure) return;
    if (hasNoScripts) {
      await importIntoNewScript(selectedStructure);
      return;
    }
    const insertText = (rawText.trim() ? rawText + "\n\n" : "") + buildFountainText(selectedStructure, true);
    setRawText(insertText);
    onClose();
  };

  const handleOverwrite = async () => {
    if (!selectedStructure) return;
    if (hasNoScripts) {
      await importIntoNewScript(selectedStructure);
      return;
    }
    const isConfirmed = await confirmDialog("Are you sure you want to overwrite your entire screenplay with this structure outline? This cannot be undone.", { kind: "warning" });
    if (isConfirmed) {
      setRawText(buildFountainText(selectedStructure, true));
      onClose();
    }
  };

  const scrollbarSx = {
    scrollbarWidth: "thin",
    scrollbarColor: `${theme.palette.divider} transparent`,
    "&::-webkit-scrollbar": { width: 5 },
    "&::-webkit-scrollbar-button": { display: "none" },
    "&::-webkit-scrollbar-track": { background: "transparent" },
    "&::-webkit-scrollbar-thumb": {
      bgcolor: alpha(theme.palette.text.secondary, 0.25),
      borderRadius: "4px",
      "&:hover": { bgcolor: alpha(theme.palette.text.secondary, 0.4) },
    },
  };

  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="md"
      disableScrollLock
      transitionDuration={200}
      sx={{ "& .MuiDialog-paper": { borderRadius: "12px", overflow: "hidden", maxWidth: 780 } }}
    >
      <DialogTitle sx={{ m: 0, p: 0 }}>
        <TitleBar
          title="Screenplay Structures"
          isModal
          onClose={onClose}
        />
      </DialogTitle>

      <DialogContent
        dividers
        sx={{
          p: 0,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "280px 1fr" },
          height: { xs: "auto", sm: 440 },
          maxHeight: "65vh",
          overflow: "hidden",
        }}
      >
        {/* Left Pane: Template List */}
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            borderRight: { sm: "1px solid" },
            borderBottom: { xs: "1px solid", sm: "none" },
            borderColor: "divider",
            bgcolor: alpha(theme.palette.background.default, isDark ? 0.35 : 0.45),
            overflow: "hidden",
          }}
        >
          <Box sx={{ px: 2, pt: 1.75, pb: 1 }}>
            <Typography
              variant="overline"
              sx={{
                fontSize: "0.65rem",
                fontWeight: 700,
                letterSpacing: "0.08em",
                color: "text.secondary",
                lineHeight: 1,
              }}
            >
              Templates
            </Typography>
          </Box>

          <Box
            sx={{
              flex: 1,
              overflowY: "auto",
              px: 1.5,
              pb: 1.5,
              display: "flex",
              flexDirection: "column",
              gap: 0.75,
              ...scrollbarSx,
            }}
          >
            {loading ? (
              <WindowLoading label="Loading import" embedded />
            ) : structures.length === 0 ? (
              <Typography variant="caption" color="text.secondary" sx={{ p: 2, textAlign: "center" }}>
                No structure templates available.
              </Typography>
            ) : (
              structures.map((s) => {
                const isSelected = selectedStructure?.name === s.name;
                return (
                  <Box
                    key={s.name}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedStructure(s)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedStructure(s);
                      }
                    }}
                    sx={{
                      p: 1.5,
                      borderRadius: "8px",
                      border: "1px solid",
                      borderColor: isSelected ? "primary.main" : "transparent",
                      bgcolor: isSelected
                        ? alpha(theme.palette.primary.main, isDark ? 0.16 : 0.09)
                        : "transparent",
                      cursor: "pointer",
                      transition: "background-color var(--duration-fast) ease, border-color var(--duration-fast) ease",
                      "&:hover": {
                        bgcolor: isSelected
                          ? alpha(theme.palette.primary.main, isDark ? 0.2 : 0.12)
                          : alpha(theme.palette.text.primary, 0.05),
                        borderColor: isSelected ? "primary.main" : alpha(theme.palette.divider, 0.9),
                      },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: isSelected ? 700 : 600,
                          fontSize: "0.82rem",
                          color: "text.primary",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {s.name}
                      </Typography>
                      <Typography
                        component="span"
                        sx={{
                          fontSize: "0.66rem",
                          fontWeight: 600,
                          color: isSelected ? "primary.main" : "text.secondary",
                          bgcolor: isSelected
                            ? alpha(theme.palette.primary.main, isDark ? 0.22 : 0.14)
                            : alpha(theme.palette.text.primary, 0.06),
                          px: 0.75,
                          py: 0.2,
                          borderRadius: "4px",
                          flexShrink: 0,
                        }}
                      >
                        {s.beats.length} {s.beats.length === 1 ? "beat" : "beats"}
                      </Typography>
                    </Box>
                    {s.description && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{
                          mt: 0.5,
                          fontSize: "0.72rem",
                          lineHeight: 1.4,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {s.description}
                      </Typography>
                    )}
                  </Box>
                );
              })
            )}
          </Box>
        </Box>

        {/* Right Pane: Selected Template Details & Beats */}
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
            p: 2.5,
            gap: 2,
            ...scrollbarSx,
          }}
        >
          {loading ? (
            <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <WindowLoading label="Loading import" embedded />
            </Box>
          ) : selectedStructure ? (
            <>
              <Box>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
                  <Typography
                    variant="h6"
                    sx={{ fontSize: "1.02rem", fontWeight: 700, color: "text.primary", lineHeight: 1.3 }}
                  >
                    {selectedStructure.name}
                  </Typography>
                  <Typography
                    component="span"
                    sx={{
                      fontSize: "0.7rem",
                      fontWeight: 600,
                      color: "text.secondary",
                      border: "1px solid",
                      borderColor: "divider",
                      px: 0.9,
                      py: 0.2,
                      borderRadius: "4px",
                    }}
                  >
                    {selectedStructure.beats.length} {selectedStructure.beats.length === 1 ? "beat" : "beats"}
                  </Typography>
                </Box>
                {selectedStructure.description && (
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ mt: 0.9, fontSize: "0.8rem", lineHeight: 1.55 }}
                  >
                    {selectedStructure.description}
                  </Typography>
                )}
              </Box>

              <Box sx={{ borderTop: "1px solid", borderColor: "divider", pt: 2 }}>
                <Typography
                  variant="overline"
                  sx={{
                    display: "block",
                    mb: 1.25,
                    fontSize: "0.65rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: "text.secondary",
                    lineHeight: 1,
                  }}
                >
                  Outline Beats
                </Typography>
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  {selectedStructure.beats.map((beat, index) => (
                    <Box
                      key={`${beat.label}-${index}`}
                      sx={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 1.5,
                        p: 1.25,
                        borderRadius: "8px",
                        border: "1px solid",
                        borderColor: alpha(theme.palette.divider, 0.7),
                        bgcolor: alpha(theme.palette.background.default, isDark ? 0.25 : 0.35),
                      }}
                    >
                      <Box
                        sx={{
                          width: 22,
                          height: 22,
                          borderRadius: "6px",
                          bgcolor: alpha(theme.palette.primary.main, isDark ? 0.18 : 0.1),
                          color: "primary.main",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          fontFamily: "monospace",
                          flexShrink: 0,
                          mt: 0.1,
                        }}
                      >
                        {index + 1}
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontWeight: 600, fontSize: "0.8rem", color: "text.primary", lineHeight: 1.35 }}>
                          {beat.label}
                        </Typography>
                        {beat.description && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: "block", mt: 0.35, fontSize: "0.73rem", lineHeight: 1.45 }}
                          >
                            {beat.description}
                          </Typography>
                        )}
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            </>
          ) : (
            <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.82rem" }}>
                Select a template on the left to preview its beats.
              </Typography>
            </Box>
          )}
        </Box>
      </DialogContent>

      <DialogActions
        sx={{
          px: 2.5,
          py: 1.75,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1.5,
        }}
      >
        {selectedStructure ? (
          hasNoScripts ? (
            <>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  fontSize: "0.74rem",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  minWidth: 0,
                }}
              >
                Creates {getBaseFileName()}_{selectedStructure.name}.fountain
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
                <Button
                  variant="outlined"
                  onClick={onClose}
                  size="small"
                  sx={{ fontSize: "0.78rem", borderRadius: "6px", px: 1.75, py: 0.7, textTransform: "none", fontWeight: 600 }}
                >
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  onClick={() => importIntoNewScript(selectedStructure)}
                  startIcon={<AddCircleIcon sx={{ fontSize: 15 }} />}
                  size="small"
                  sx={{ fontSize: "0.78rem", borderRadius: "6px", px: 2, py: 0.7, textTransform: "none", fontWeight: 600 }}
                >
                  Create Script
                </Button>
              </Box>
            </>
          ) : (
            <>
              <Button
                variant="outlined"
                onClick={handleOverwrite}
                startIcon={<RestartAltIcon sx={{ fontSize: 15 }} />}
                size="small"
                color="error"
                sx={{ fontSize: "0.78rem", borderRadius: "6px", px: 1.5, py: 0.7, textTransform: "none", fontWeight: 600 }}
              >
                Overwrite Screenplay
              </Button>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>
                <Button
                  variant="outlined"
                  onClick={handleAppendToEnd}
                  startIcon={<ArrowCircleDownIcon sx={{ fontSize: 15 }} />}
                  size="small"
                  sx={{ fontSize: "0.78rem", borderRadius: "6px", px: 1.75, py: 0.7, textTransform: "none", fontWeight: 600 }}
                >
                  Append to End
                </Button>
                <Button
                  variant="contained"
                  onClick={handleInsertAtCursor}
                  startIcon={<AddCircleIcon sx={{ fontSize: 15 }} />}
                  size="small"
                  sx={{ fontSize: "0.78rem", borderRadius: "6px", px: 2, py: 0.7, textTransform: "none", fontWeight: 600 }}
                >
                  Insert at Cursor
                </Button>
              </Box>
            </>
          )
        ) : (
          <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center", fontSize: "0.75rem", width: "100%", py: 0.5 }}>
            Select a template above to see import options.
          </Typography>
        )}
      </DialogActions>
    </Dialog>
  );
};
