import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  Box,
  Typography,
  Button,
  useTheme as useMuiTheme,
  InputBase,
  Chip,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import {
  SearchIcon,
  MenuBookIcon,
} from "./Icons";
import { openWiki } from "../utils/openWiki";
import { LiveThemeHelp } from "./LiveThemeHelp";
import { TitleBar } from "./TitleBar";
import { SHORTCUTS_REGISTRY, SYNTAX_REGISTRY, QUICK_ACTIONS_REGISTRY, type ShortcutItem } from "../constants/shortcuts";
interface QuickGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  const muiTheme = useMuiTheme();
  const isDark = muiTheme.palette.mode === "dark";
  const [tab, setTab] = useState<"shortcuts" | "quick-actions" | "syntax" | "live-theme">("shortcuts");
  const [search, setSearch] = useState("");

  const handleOpenWiki = () => {
    onClose();
    void openWiki();
  };

  const categories = useMemo(() => {
    const catNames: ShortcutItem["category"][] = [
      "File & Document",
      "Navigation & View",
      "Editor & Formatting",
      "Zoom & Interface",
    ];

    return catNames
      .map((catTitle) => {
        const items = SHORTCUTS_REGISTRY.filter(
          (item) =>
            item.category === catTitle &&
            (item.label.toLowerCase().includes(search.toLowerCase()) ||
              item.keys.some((k) => k.toLowerCase().includes(search.toLowerCase())))
        );
        return { title: catTitle, items };
      })
      .filter((cat) => cat.items.length > 0);
  }, [search]);

  const filteredSyntax = useMemo(() => {
    const q = search.toLowerCase();
    return SYNTAX_REGISTRY.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.autoSyntax && item.autoSyntax.toLowerCase().includes(q)) ||
        (item.forcedSyntax && item.forcedSyntax.toLowerCase().includes(q)) ||
        (item.autoExample && item.autoExample.toLowerCase().includes(q)) ||
        (item.forcedExample && item.forcedExample.toLowerCase().includes(q))
    );
  }, [search]);

  const filteredQuickActions = useMemo(() => {
    const q = search.toLowerCase();
    return QUICK_ACTIONS_REGISTRY.filter(
      (item) =>
        item.prefix.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q)
    );
  }, [search]);

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      fullWidth
      maxWidth="md"
      disableScrollLock
      sx={{
        "& .MuiDialog-paper": {
          borderRadius: '0px',
          height: 560,
          maxHeight: "90vh",
          bgcolor: "background.paper",
          backgroundImage: "none",
          boxShadow: "var(--shadow-md)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <DialogTitle sx={{ m: 0, p: 0 }}>
        <TitleBar
          title="Quick Guide"
          isModal
          onClose={onClose}
        />
      </DialogTitle>

      <DialogContent sx={{ p: 0, display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
        {/* Sticky Header with Tabs & Search */}
        <Box
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            bgcolor: "background.paper",
            px: 2,
            py: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            flexWrap: "wrap",
            borderBottom: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
          }}
        >
          <ToggleButtonGroup
            sx={{ flexWrap: "wrap", maxWidth: "100%" }}
            value={tab}
            exclusive
            onChange={(_, val) => val !== null && setTab(val)}
            size="small"
          >
            <ToggleButton value="shortcuts" sx={{ fontSize: 12, py: 0.5, px: 2, textTransform: "none", fontWeight: 600 }}>Shortcuts</ToggleButton>
            <ToggleButton value="quick-actions" sx={{ fontSize: 12, py: 0.5, px: 2, textTransform: "none", fontWeight: 600 }}>Quick Actions</ToggleButton>
            <ToggleButton value="syntax" sx={{ fontSize: 12, py: 0.5, px: 2, textTransform: "none", fontWeight: 600 }}>Syntax Reference</ToggleButton>
            <ToggleButton value="live-theme" sx={{ fontSize: 12, py: 0.5, px: 2, textTransform: "none", fontWeight: 600 }}>Live Theme</ToggleButton>
          </ToggleButtonGroup>

          {tab !== "live-theme" && <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              px: 1.5,
              py: 0.6,
              bgcolor: isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
              border: `1px solid ${isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)"}`,
              width: 240, maxWidth: "100%",
            }}
          >
            <SearchIcon sx={{ fontSize: 18, color: "text.secondary" }} />
            <InputBase
              placeholder={tab === "shortcuts" ? "Search shortcuts..." : tab === "quick-actions" ? "Search quick actions..." : "Search syntax..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{
                fontSize: "0.85rem",
                color: "inherit",
                width: "100%",
                "& input": { p: 0 },
              }}
            />
          </Box>}
        </Box>

        {/* Scrollable Content */}
        <Box sx={{ flex: 1, overflowY: "auto", px: 2, py: 1.5, display: "flex", flexDirection: "column", gap: 2 }}>
          {tab === "live-theme" && <Box sx={{ animation: "actone-fade var(--duration-normal) var(--ease-glide) both" }}><LiveThemeHelp /></Box>}
          {/* Tab 1: Shortcuts Grid */}
          {tab === "shortcuts" && (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 2.5,
              }}
            >
              {categories.map((category) => (
                <Box
                  key={category.title}
                  sx={{
                    p: 2,
                    bgcolor: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                    border: `1px solid ${isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)"}`,
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    sx={{
                      fontWeight: 700,
                      fontSize: "0.8rem",
                      letterSpacing: "0.05em",
                      textTransform: "uppercase",
                      color: muiTheme.palette.primary.main,
                      mb: 1.5,
                    }}
                  >
                    {category.title}
                  </Typography>

                  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    {category.items.map((item) => (
                      <Box
                        key={item.label}
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 1,
                        }}
                      >
                        <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.primary" }}>
                          {item.label}
                        </Typography>
                        <Box sx={{ display: "flex", gap: 0.5 }}>
                          {item.keys.map((k, i) => (
                            <Chip
                              key={i}
                              label={k}
                              size="small"
                              sx={{
                                height: 22,
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                fontFamily: "monospace",
                                bgcolor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
                                color: "text.primary",
                                border: `1px solid ${isDark ? "rgba(255,255,255,0.15)" : "rgba(0,0,0,0.15)"}`,
                              }}
                            />
                          ))}
                        </Box>
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </Box>
          )}

          {/* Tab 2: Quick Actions */}
          {tab === "quick-actions" && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Typography variant="body2">
                <strong>UrAI</strong> · Choose a provider and model in Settings → UrAI, then use Test connection.
                Open Chat to brainstorm. Auto starts with the original script and relevant notes. Mention another
                draft with @ to compare, or choose Entire project, Current script, Current scene, Selection or General.
                General lets you chat without project files and keeps its own conversation history.
                You can refer to scenes by name without looking up IDs. Check the destination before sharing. Remote models
                can receive your question, approved writing, earlier messages and pinned ideas. Open Reviewed sources
                to check a passage. Use History to reopen a chat and Stop to interrupt a reply. Deep review can use
                several requests and may cover only part of a long project. The context meter estimates how much fits.
                Choose Auto or a specific limit in Settings → UrAI.
              </Typography>
              <Typography variant="body2">
                Select text and right-click to choose Rephrase or Translate. Review the suggestion, try again,
                discard it or accept it as one edit. Undo restores the selection’s original wording.
                Character cues, scene headings and lines with notes or links stay unchanged in the editor.
                Turn off Preview changes before applying for immediate edits.
                Under Translation, choose a dialogue style and whether to keep character names.
                Saved whole-document preferences take precedence when you translate an entire script.
                Choose Translate Whole Document to create a copy. Check which parts to translate, including parentheticals,
                then choose Start Translation. The percentage tracks translated passages. Close the window to keep working.
                You can scroll through the copy as it translates. In Scripts, choose Show Progress or Translation details under the copy. Use Previous and Next to review
                missed passages. Choose Retry this line to translate just that passage. Keep original skips it
                when retrying the rest. Undo keep adds it back to the retry list. Stop keeps saved progress. Dismiss hides the status in Scripts and keeps your translated copy.
              </Typography>
              <Typography variant="body2">
                If a project exceeds a save limit, keep it open. Use <strong>Export Script</strong> (Ctrl+Shift+P)
                to save individual drafts. Open each exported copy and check it before removing the original from the project.
                You can also remove unused images or replace large images with smaller copies. Try saving again.
              </Typography>
              <Typography variant="body2">
                Save your screenplay as an ActOne project to keep your revision history.
                {" "}
                In the <strong>Command Palette</strong>, choose <strong>Revision Options</strong> to open a small
                window beside your screenplay. Below the script name, choose the <strong>Active Pass</strong> beside <strong>Track revisions</strong> and switch tracking on.
                While tracking, the status bar shows <strong>Tracking Revision</strong> with the active pass color. Switching scripts closes Revision Options. Open it again from the Command Palette for the new script.
                Pausing tracking keeps existing marks attached to your words.
              </Typography>
              <Typography variant="body2">
                Delete removes words immediately. To suggest a cut while tracking revisions, select screenplay text and choose <strong>Mark for Removal</strong> from
                the right-click menu or the Command Palette. A red strikethrough shows the suggested cut.
                {" "}
                <strong>Clear Selected Revisions</strong> keeps the words and clears their marks.
                Undo and redo restore the words and their marks together.
              </Typography>
              <Typography variant="body2">
                Use <strong>Minify and pin</strong> to keep a small toolbar above the editor. The toolbar fades while you type and returns when you pause. The arrows jump between
                matching changes. <strong>Commit</strong> opens a review of all passes. Use the expand icon to reopen Revision Options.
                Click the colored pass dot in the status bar to pause or resume tracking.
              </Typography>
              <Typography variant="body2">
                Under <strong>Pass actions</strong>, choose <strong>Start Next Pass</strong> to save the current wording
                and choose a new color. ActOne saves a baseline when you start tracking or start a pass if the wording
                differs from the latest baseline. Changing the active color or resuming tracking skips this step.
                Choose a duplicate to keep an editable copy with marks. <strong>Convert Revisions</strong> moves marks to another pass.
                {" "}
                <strong>Remove Marks</strong> keeps the writing. <strong>Commit Revisions</strong> applies the suggested cuts and
                clears the marks. Keep a duplicate to preserve both the text and the marks for review.
              </Typography>
              <Typography variant="body2">
                Turn off <strong>Show Marks</strong> for a clean read, or check individual passes
                to focus on one round of changes. The margin shows the latest visible pass on each line.
                You can switch underlines, colored text and margin symbols on or off independently.
                {" "}Selecting Blue alone filters the marks on today's text. Open the saved Blue copy to read the wording you sent before Pink edits.
                {" "}Editor and PDF margin symbols are visual guides. Editing the words can move page breaks.
              </Typography>
              <Typography variant="body2">
                Open <strong>Preview</strong> and expand <strong>Revisions</strong> on a marked screenplay.
                Choose the passes to print or use <strong>Latest Only</strong>. The PDF shows your current
                words with the selected margin symbols. Choose text or background color to highlight changes.
                Set a pass date in Revision Options to add a dated header.
              </Typography>
              <Typography variant="body2">
                Turn off <strong>Include revision marks</strong> for a clean copy. Suggested cuts appear
                crossed out on marked copies and stay in clean copies. Choose <strong>Omit suggested text</strong>
                to leave out cuts from selected passes, or all cuts on a clean copy. Pages may shift.
                The editor keeps the words. Each script remembers its own PDF choices.
              </Typography>
              <Typography variant="body2">
                Choose <strong>Open Diff Viewer</strong> from the Command Palette. In Scripts, choose
                <strong> Compare With Active Script</strong> on an earlier draft. Set Original to the older version and
                Modified to your working script. Use Open to read an outside draft or pick a script inside another project.
                Compare Formatting includes Fountain styling. Switch to Original or Modified for the full text.
              </Typography>
              <Typography variant="body2">
                In <strong>Baselines</strong>, choose an earlier draft to compare with your current screenplay.
                Double-click an entry in Changes to jump to it. Use <strong>Save Baseline as New Script</strong>
                to edit a separate copy. <strong>Revert to Baseline</strong> replaces your current wording,
                clears marks and pauses tracking. Keep the suggested duplicate to preserve your marked draft.
              </Typography>
              <Typography variant="body2">
                Open <strong>Manage Baselines</strong> from Pass actions or the Baselines tab.
                Select Current screenplay, enter a name and choose Save Current Draft. Select a saved draft
                to rename, compare or delete it. Undo and Redo in the editor keep your saved baselines.
                Choosing another comparison updates the open viewer. Baselines store the words. A duplicate also keeps the marks.
              </Typography>
              <Typography variant="body2">
                Choose <strong>Review Suggested Cuts</strong> under Pass actions or <strong>Review Cuts</strong>
                on the pinned toolbar. Select a suggestion and choose <strong>Accept Cut</strong> to delete the words
                or <strong>Keep Text</strong> to clear the suggestion. Undo in the editor reverses a decision.
              </Typography>
              <Typography variant="body2">
                In Scripts, set the active script as Modified and choose <strong>Generate Revisions</strong>.
                Select a pass, check the affected lines and confirm any overlaps. Undo reverses the marks in one step.
                Switch to Original or Modified before choosing <strong>Save Selected Draft as New Script</strong>.
              </Typography>
              <Box
                sx={{
                  p: 2,
                  bgcolor: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)",
                  border: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`,
                }}
              >
                <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary", lineHeight: 1.5 }}>
                  Type these prefixes directly inside the <strong>Command Palette (Ctrl+K)</strong> to filter scenes or browse recent projects in one quick stroke.
                </Typography>
              </Box>

              {typeof window !== "undefined" && "__TAURI_INTERNALS__" in window &&
                "plugin manager discover installed updates reinstall check for updates automatic downloads timeout timed out memory javascript failed reset permissions disable all plugins actone bundle extractor extract saved folder import plugin file import plugin folder settings right pane dock pop out progress tasks windows fountain fix formatting".includes(search.trim().toLowerCase()) && (
                <Box sx={{ mb: 1.5, p: 1.5, border: 1, borderColor: "divider" }}>
                  <Typography component="h3" sx={{ fontSize: 13, fontWeight: 700 }}>Extract an ActOne bundle</Typography>
                  <Typography variant="body2" sx={{ mt: 0.5 }}>
                    Press Ctrl+K, choose Plugin Manager, open Discover and install ActOne Bundle Extractor. Enable it in Installed. From a screenplay, prose or canvas tab,
                    press Ctrl+K again and choose Extract ActOne Bundle. Save a new project first. With unsaved changes, choose
                    Extract Last Saved or Save and Extract. Choose Cancel to stop. Pick a parent folder. ActOne creates a project folder and adds (2),
                    (3) and so on if the name is taken. Choose Open Folder to see your files.
                  </Typography>
                  <Typography variant="body2" sx={{mt:1}}>
                    Open Plugin Manager from the bottom of the welcome screen or press Ctrl+K in the editor.
                    Open Discover to browse official and community plugins. Choose Install, review permissions in Installed and check the box to enable a plugin.
                    Installed plugins work offline. Opening Plugin Manager checks GitHub for plugins. If you have any plugins installed, ActOne also checks for updates once a day at startup, even if all plugins are disabled. Choose Check for updates to refresh sooner.
                    In Updates, choose Update or Update all, or turn on automatic downloads. An update can appear even if the version number stays the same.
                    Reinstall downloads a fresh copy. Review changed plugins and enable them again.
                    If a command times out or runs out of memory, check for updates and try a shorter script.
                    If the plugin reports a JavaScript error, tell the author which command you ran. After repeated failures, uncheck the plugin and check it again to retry.
                    Uncheck a plugin to disable it. To stop all plugins, open the arrow next to Import Plugin,
                    choose Reset Plugin Permissions and confirm Disable all plugins. Your projects and preferences are kept.
                  </Typography>
                  <Typography variant="body2" sx={{mt:1}}>
                    For a single file, choose Import Plugin. For a plugin with supporting files, open the arrow beside Import Plugin,
                    choose Import Plugin Folder. Review the third-party notice and choose Continue to select the file or folder. Only install plugins you
                    trust and review their permissions before enabling them.
                    Open plugin panels follow theme changes immediately, even while Quick Settings stays open.
                    Screenplay tools follow the active script. In the separate Every Line by a Character window, search for a name and choose Dialogue with scene headings or Full scenes. Create Script saves a separate script. Full scenes include action and everyone’s dialogue where the character speaks. Review proposed batch edits before applying them. Undo reverses the entire batch. Enable Fountain Fix and run it from Ctrl+K to normalize spacing, dialogue blocks, syntax prefixes, inline notes and title-page layout as one undoable edit. Use Ctrl+K or right-click in the editor to run a command. Some tools open in the right pane. Choose Pop out or Dock to move a tool when available. Click progress in the status bar to see tasks and cancel supported ones. Right-click a status item to hide it. In Plugin Manager, select a plugin and open Settings to change its settings, shortcuts or visible controls.
                  </Typography>
                </Box>
              )}
              {filteredQuickActions.map((item) => (
                <Box
                  key={item.prefix}
                  sx={{
                    p: 2,
                    bgcolor: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                    border: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 1.25,
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, fontSize: "0.95rem", color: muiTheme.palette.primary.main }}>
                      {item.label}
                    </Typography>
                    <Chip
                      label={item.prefix}
                      size="small"
                      sx={{
                        height: 24,
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        fontFamily: "monospace",
                        bgcolor: isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.08)",
                        color: "text.primary",
                        border: `1px solid ${isDark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.15)"}`,
                      }}
                    />
                  </Box>

                  <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary", lineHeight: 1.5 }}>
                    {item.description}
                  </Typography>

                  <Box sx={{ p: 1.2, bgcolor: isDark ? "#0d1117" : "#f6f8fa", border: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`, display: "flex", alignItems: "center", gap: 1 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, textTransform: "uppercase", color: "text.secondary", fontSize: "0.72rem" }}>
                      Example:
                    </Typography>
                    <Typography component="span" sx={{ fontFamily: "monospace", fontSize: "0.82rem", color: isDark ? "#e6edf3" : "#24292f" }}>
                      {item.example}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          )}

          {/* Tab 3: Syntax Reference */}
          {tab === "syntax" && (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {filteredSyntax.map((item) => (
                <Box
                  key={item.name}
                  sx={{
                    p: 2,
                    bgcolor: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)",
                    border: `1px solid ${isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 1.25,
                  }}
                >
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, fontSize: "0.95rem", color: muiTheme.palette.primary.main }}>
                    {item.name}
                  </Typography>

                  <Typography variant="body2" sx={{ fontSize: "0.85rem", color: "text.secondary", lineHeight: 1.5 }}>
                    {item.description}
                  </Typography>

                  <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: item.autoSyntax && item.forcedSyntax ? "1fr 1fr" : "1fr" }, gap: 1.5 }}>
                    {item.autoSyntax && (
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75, p: 1.5, bgcolor: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)", border: `1px solid ${isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)"}` }}>
                        <Typography sx={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "text.secondary", letterSpacing: 0.5 }}>
                          Auto Finding ({item.autoSyntax})
                        </Typography>
                        {item.autoExample && (
                          <Box sx={{ p: 1, bgcolor: isDark ? "#0d1117" : "#f6f8fa", fontFamily: "monospace", fontSize: "0.8rem", color: isDark ? "#e6edf3" : "#24292f", whiteSpace: "pre-wrap" }}>
                            {item.autoExample}
                          </Box>
                        )}
                      </Box>
                    )}

                    {item.forcedSyntax && (
                      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75, p: 1.5, bgcolor: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)", border: `1px solid ${isDark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)"}` }}>
                        <Typography sx={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: muiTheme.palette.primary.main, letterSpacing: 0.5 }}>
                          {item.autoSyntax ? "Force Syntax" : "Syntax"} ({item.forcedSyntax})
                        </Typography>
                        {item.forcedExample && (
                          <Box sx={{ p: 1, bgcolor: isDark ? "#0d1117" : "#f6f8fa", fontFamily: "monospace", fontSize: "0.8rem", color: isDark ? "#e6edf3" : "#24292f", whiteSpace: "pre-wrap" }}>
                            {item.forcedExample}
                          </Box>
                        )}
                      </Box>
                    )}
                  </Box>
                </Box>
              ))}
            </Box>
          )}
        </Box>

        <Typography variant="caption" sx={{ px: 2, py: 1, color: "text.secondary" }}>
          ActOne follows your operating system’s reduced-motion preference. Enable it in your system accessibility settings for fewer animations.
        </Typography>

        {/* Footer with Copyright Info & Wiki Button */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: 2,
            py: 1.75,
            bgcolor: "background.paper",
            borderTop: `1px solid ${isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)"}`,
          }}
        >
          <Typography variant="caption" sx={{ fontSize: "0.75rem", color: "text.secondary" }}>
            © {new Date().getFullYear()} <strong>ActOne Screenplay</strong> · <a href="https://iyal.ink" target="_blank" rel="noopener noreferrer" style={{ color: muiTheme.palette.primary.main, textDecoration: "none", fontWeight: 600 }}>iyal.ink</a>
          </Typography>

          <Button
            variant="contained"
            color="primary"
            size="small"
            startIcon={<MenuBookIcon />}
            onClick={handleOpenWiki}
            sx={{
              textTransform: "none",
              fontWeight: 600,
              px: 2,
              py: 0.6,
            }}
          >
            Wiki
          </Button>
        </Box>
      </DialogContent>
    </Dialog>
  );
};
