import { SelectionIndicator } from "../SelectionIndicator";
import { focusTransition } from "../../theme/motion";
import React, { useState, useCallback } from "react";
import { useUI, useWorkspaceMetadata, useTheme } from "../../context";
import { themes, THEME_CATEGORIES } from "../../theme";
import { ThemeSwatchButton } from "../ThemeSwatch";
import Box from "@mui/material/Box";
import Tooltip from "@mui/material/Tooltip";
import Divider from "@mui/material/Divider";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import { alpha } from "@mui/material/styles";
import { blend, contrast, isHexColor, luminance } from "../../theme/paletteEngine";

export function activeButtonInk(bg: string, contrastText: string): string {
  if (!isHexColor(bg) || !isHexColor(contrastText)) return contrastText;
  if (luminance(contrastText) > luminance(bg)) return contrastText;
  for (const amount of [0.35, 0.28, 0.22, 0.16, 0.1]) {
    const tinted = blend(bg, contrastText, amount);
    if (contrast(tinted, bg) >= 3) return tinted;
  }
  return contrastText;
}
import {
  FolderSimplePlusIcon, SettingsIcon, TimerIcon,
  KeyboardArrowDownIcon, CameraIcon,
  ViewAgendaIcon, AddNotesIcon, BeenhereIcon, AssignmentAddIcon,
  GarageIcon, MoreHorizIcon, EyeIcon, FilePdfIcon,
} from "../Icons";
import { ThemeLogo } from "../ThemeLogo";

interface ActivityBarProps {
  previewOpen?: boolean;
  onTogglePreview?: () => void;
  exportPdfOpen?: boolean;
  onToggleExportPdf?: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isSidebarOpen: boolean;
  setIsSidebarOpen: (open: boolean) => void;
  onOpenSettingsModal: () => void;
  onOpenThemeManagerModal?: () => void;
  onOpenPalette?: () => void;
}

export const ActivityBar = React.memo<ActivityBarProps>(({
  activeTab, setActiveTab, isSidebarOpen, setIsSidebarOpen,
  onOpenSettingsModal, onOpenThemeManagerModal, onOpenPalette, previewOpen, onTogglePreview, exportPdfOpen, onToggleExportPdf,
}) => {
  const {
    paperSize, setPaperSize,
    typewriterMode, setTypewriterMode,
    hideSyntaxEnabled, setHideSyntaxEnabled,
    isZenMode,
    fountainColorsEnabled, setFountainColorsEnabled,
    setActiveRightPane,
  } = useUI();
  const { theme, setTheme, customThemes } = useTheme();
  const { filePath, hasNoScripts, isProse, scripts, activeScriptIndex } = useWorkspaceMetadata();
  const isCanvas = scripts?.[activeScriptIndex]?.type === "canvas";
  const supportsExtended = filePath === null || filePath.toLowerCase().endsWith(".actone");
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const toggleSection = useCallback((key: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleClick = (tab: string) => {
    if (isSidebarOpen && activeTab === tab) {
      setIsSidebarOpen(false);
    } else {
      setActiveTab(tab);
      setIsSidebarOpen(true);
      setActiveRightPane(null);
    }
  };



  const allTabs = [
    { id: "outline", icon: <ViewAgendaIcon sx={{ fontSize: 20 }} />, title: "Outline" },
    { id: "scripts", icon: <FolderSimplePlusIcon sx={{ fontSize: 20 }} />, title: "Project" },
    { id: "notepad", icon: <AddNotesIcon sx={{ fontSize: 20 }} />, title: "Notepad" },
    { id: "markers", icon: <BeenhereIcon sx={{ fontSize: 20 }} />, title: "Markers", scriptOnly: true },
    { id: "todo", icon: <AssignmentAddIcon sx={{ fontSize: 20 }} />, title: "Tasks" },
    { id: "snapshots", icon: <CameraIcon sx={{ fontSize: 20 }} />, title: "Snapshots" },
    { id: "sprint", icon: <TimerIcon sx={{ fontSize: 20 }} />, title: "Sprint", scriptOnly: true },
    { id: "parking", icon: <GarageIcon sx={{ fontSize: 20 }} />, title: "Parking", scriptOnly: true },
  ];

  const availableTabs = allTabs.filter(t => (!isProse || !t.scriptOnly) &&
    (!isCanvas || !["markers", "sprint", "parking", "snapshots"].includes(t.id)));
  const tabs = supportsExtended ? availableTabs : availableTabs.filter(t => t.id !== "scripts");

  React.useEffect(() => {
    if (!supportsExtended && activeTab === "scripts") {
      setActiveTab("outline");
    }
  }, [supportsExtended, activeTab, setActiveTab]);

  React.useEffect(() => {
    if ((isProse && (activeTab === "markers" || activeTab === "sprint" || activeTab === "parking")) ||
      (isCanvas && ["markers", "sprint", "parking", "snapshots"].includes(activeTab))) {
      setActiveTab(supportsExtended ? "scripts" : "outline");
    }
  }, [isProse, isCanvas, supportsExtended, activeTab, setActiveTab]);

  return (
    <Box
      id="activity-bar"
      inert={isZenMode}
      sx={{
        width: isZenMode ? 0 : 48, 
        minWidth: isZenMode ? 0 : 48,
        maxWidth: isZenMode ? 0 : 48,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center',
        bgcolor: 'transparent',
        boxSizing: 'border-box',
        flexShrink: 0,
        pointerEvents: isZenMode ? 'none' : 'auto',
        transition: focusTransition,
        opacity: isZenMode ? 0 : 1,
        overflow: 'hidden',
        py: 0.75,
      }}


    >
      <Box 
        sx={{ 
          display: 'flex', 
          flexDirection: 'column', 
          alignItems: 'center', 
          flex: 1, 
          overflowY: 'auto', 
          width: '100%',
          px: 0.5,
          gap: 0.5,
          '&::-webkit-scrollbar': { display: 'none' },
          scrollbarWidth: 'none',
          msOverflowStyle: 'none'
        }}
      >
        <Box
          id="command-palette-btn"
          className="command-palette-btn"
          sx={{
            width: 36,
            height: 36,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            borderRadius: '0px',
            cursor: 'pointer',
            bgcolor: (t) => alpha(t.palette.text.primary, 0.05),
            color: 'text.primary',
            border: 'none',
            mb: 0.5,
            transition: 'background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), box-shadow var(--duration-normal) var(--ease-glide), transform var(--duration-fast) var(--easing-snappy)',
            '&:hover': {
              bgcolor: (t) => alpha(t.palette.primary.main, 0.14),
              color: 'primary.main',
              boxShadow: (t) => `0 2px 8px ${alpha(t.palette.primary.main, 0.2)}`,
            },
            '&:active': {
              transform: 'scale(0.94)',
            },
          }}
          onClick={(e) => { e.stopPropagation(); onOpenPalette?.(); }}
        >
          <Box
            className="command-palette-icon"
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 20,
              height: 20,
            }}
          >
            <ThemeLogo variant="solid" />
          </Box>
        </Box>

        {tabs.map((tab) => {
          const isActive = isSidebarOpen && activeTab === tab.id;
          const disabled = hasNoScripts;
          const isDividerBefore = tab.id === "markers";
          return (
            <React.Fragment key={tab.id}>
              {isDividerBefore && (
                <Divider sx={{ width: 22, my: 0.4, borderColor: 'divider' }} />
              )}
              <Box
                id={"activity-tab-" + tab.id}
                data-tab={tab.id}
                onClick={() => !disabled && handleClick(tab.id)}
                sx={{
                  width: 36,
                  height: 36,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '0px',
                  cursor: disabled ? 'default' : 'pointer',
                  color: isActive ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.secondary',
                  bgcolor: isActive ? 'primary.main' : 'transparent',
                  boxShadow: isActive ? (t) => `0 2px 8px ${alpha(t.palette.primary.main, 0.35)}` : 'none',
                  flexShrink: 0,
                  opacity: disabled ? 0.4 : 1,
                  pointerEvents: disabled ? 'none' : 'auto',
                  transition: 'background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), box-shadow var(--duration-normal) var(--ease-glide), transform var(--duration-fast) var(--easing-snappy)',
                  '&:hover': {
                    bgcolor: disabled ? 'transparent' : (isActive ? 'primary.main' : (t) => alpha(t.palette.text.primary, 0.08)),
                    color: disabled ? 'text.secondary' : (isActive ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.primary'),
                  },
                  '&:active': {
                    transform: 'scale(0.94)',
                  },
                }}
              >
                <Box
                  className="activity-icon-inner"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {tab.icon}
                </Box>
              </Box>
            </React.Fragment>
          );
        })}
      </Box>

      <Divider sx={{ width: 22, my: 0.5 }} />

      {!isCanvas && <Tooltip title="Export PDF" placement="right">
        <Button aria-label="Export PDF" aria-pressed={!!exportPdfOpen} disabled={hasNoScripts} onClick={onToggleExportPdf}
          sx={{
            minWidth: 36, width: 36, height: 36, borderRadius: 0,
            color: exportPdfOpen ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.secondary',
            bgcolor: exportPdfOpen ? 'primary.main' : 'transparent',
            '&:hover': {
              bgcolor: exportPdfOpen ? 'primary.main' : (theme) => alpha(theme.palette.text.primary, 0.08),
              color: exportPdfOpen ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.primary',
            },
          }}>
          <FilePdfIcon sx={{ fontSize: 20 }} />
        </Button>
      </Tooltip>}

      {!isCanvas && <Tooltip title="Preview" placement="right">
        <Button aria-label="Preview" aria-pressed={!!previewOpen} disabled={hasNoScripts} onClick={onTogglePreview}
          sx={{
            minWidth: 36, width: 36, height: 36, borderRadius: 0,
            color: previewOpen ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.secondary',
            bgcolor: previewOpen ? 'primary.main' : 'transparent',
            '&:hover': {
              bgcolor: previewOpen ? 'primary.main' : (theme) => alpha(theme.palette.text.primary, 0.08),
              color: previewOpen ? (t) => activeButtonInk(t.palette.primary.main, t.palette.primary.contrastText) : 'text.primary',
            },
          }}>
          <EyeIcon sx={{ fontSize: 20 }} />
        </Button>
      </Tooltip>}

      <Box
        id="quick-settings"
        onClick={(e) => setAnchorEl(e.currentTarget)}
        sx={{
          width: 36,
          height: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '0px',
          cursor: 'pointer',
          color: anchorEl ? 'primary.contrastText' : 'text.secondary',
          bgcolor: anchorEl ? 'primary.main' : 'transparent',
          transition: 'background-color var(--duration-fast) var(--ease-glide), color var(--duration-fast) var(--ease-glide), box-shadow var(--duration-normal) var(--ease-glide), transform var(--duration-fast) var(--easing-snappy)',
          '&:hover': {
            bgcolor: anchorEl ? 'primary.main' : (t) => alpha(t.palette.text.primary, 0.08),
            color: anchorEl ? 'primary.contrastText' : 'text.primary',
          },
          '&:active': {
            transform: 'scale(0.94)',
          },
        }}
      >
          <Box
            className="activity-icon-inner"
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MoreHorizIcon sx={{ fontSize: 20 }} />
          </Box>
        </Box>


      <Menu
        anchorEl={anchorEl}
        open={!!anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { sx: { width: 220, ml: 1 } } }}
      >
        <Box sx={{ px: 2, py: 1.5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'primary.main' }}>
            Quick Settings
          </Typography>
        </Box>



        {/* ── Editor Preferences ── */}
        <Box
          sx={{ px: 2, pt: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}
          onClick={() => toggleSection('editor')}
        >
          <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, fontSize: '0.65rem' }}>
            Editor Preferences
          </Typography>
          <KeyboardArrowDownIcon sx={{
            fontSize: 16, color: 'text.disabled',
            transform: collapsedSections.has('editor') ? 'rotate(-90deg)' : 'rotate(0deg)',
            transition: 'transform var(--duration-normal)',
          }} />
        </Box>

        {!collapsedSections.has('editor') && (
          <>
            <MenuItem role="menuitemcheckbox" aria-checked={typewriterMode} onClick={() => setTypewriterMode(!typewriterMode)} dense sx={{ py: 0.25, px: 1.5 }}>
              <ListItemIcon sx={{ minWidth: 28 }}>
                <Box sx={{ width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <SelectionIndicator checked={typewriterMode} fontSize="small" />
                </Box>
              </ListItemIcon>
              <ListItemText primary={<Typography variant="body2" sx={{ fontSize: '0.8rem' }}>Typewriter Mode</Typography>} />
            </MenuItem>

            {!isProse && (
              <>
                <MenuItem role="menuitemcheckbox" aria-checked={hideSyntaxEnabled} onClick={() => setHideSyntaxEnabled(!hideSyntaxEnabled)} dense sx={{ py: 0.25, px: 1.5 }}>
                  <ListItemIcon sx={{ minWidth: 28 }}>
                    <Box sx={{ width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <SelectionIndicator checked={hideSyntaxEnabled} fontSize="small" />
                    </Box>
                  </ListItemIcon>
                  <ListItemText primary={<Typography variant="body2" sx={{ fontSize: '0.8rem' }}>Hide Fountain Markup</Typography>} />
                </MenuItem>

                <MenuItem role="menuitemcheckbox" aria-checked={fountainColorsEnabled} onClick={() => setFountainColorsEnabled(!fountainColorsEnabled)} dense sx={{ py: 0.25, px: 1.5 }}>
                  <ListItemIcon sx={{ minWidth: 28 }}>
                    <Box sx={{ width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <SelectionIndicator checked={fountainColorsEnabled} fontSize="small" />
                    </Box>
                  </ListItemIcon>
                  <ListItemText primary={<Typography variant="body2" sx={{ fontSize: '0.8rem' }}>Syntax Colors</Typography>} />
                </MenuItem>
              </>
            )}
          </>
        )}

        {collapsedSections.has('editor') && (
          <Box sx={{ px: 2, py: 0.6 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
              {[typewriterMode && 'Typewriter', !isProse && hideSyntaxEnabled && 'Markup hidden', !isProse && fountainColorsEnabled && 'Colors'].filter(Boolean).join(' • ') || 'All off'}
            </Typography>
          </Box>
        )}

        <Divider sx={{ my: 0.5 }} />

        {/* ── Theme ── */}
        <Box
          sx={{ px: 2, pt: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}
          onClick={() => toggleSection('theme')}
        >
          <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, fontSize: '0.65rem' }}>
            Theme
          </Typography>
          <KeyboardArrowDownIcon sx={{
            fontSize: 16, color: 'text.disabled',
            transform: collapsedSections.has('theme') ? 'rotate(-90deg)' : 'rotate(0deg)',
            transition: 'transform var(--duration-normal)',
          }} />
        </Box>

        {!collapsedSections.has('theme') && (
          <Box sx={{ px: 2, py: 1 }}>
            {THEME_CATEGORIES.map(cat => {
              const catThemes = themes.filter(t => t.category === cat.category);
              return (
                <Box key={cat.label}>
                  <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled', fontSize: '0.6rem', mb: 0.5, fontWeight: 600 }}>
                    {cat.label}
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mb: 1 }}>
                    {catThemes.map(t => {
                      const isActive = theme === t.id;
                      return (
                        <ThemeSwatchButton key={t.id} themeId={t.id} name={t.name} colors={t.colors}
                          selected={isActive} onSelect={() => { setTheme(t.id); }} />
                      );
                    })}
                  </Box>
                </Box>
              );
            })}

            {customThemes.some(t => t.id !== "live") && (
              <>
                <Typography variant="caption" sx={{ display: 'block', color: 'text.disabled', fontSize: '0.6rem', mb: 0.5, fontWeight: 600 }}>
                  Custom
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mb: 1 }}>
                  {customThemes.filter(t => t.id !== "live").map((t) => {
                    const isActive = theme === t.id;
                    return (
                      <ThemeSwatchButton key={t.id} themeId={t.id} name={t.name} colors={t.colors}
                        selected={isActive} onSelect={() => { setTheme(t.id); }} />
                    );
                  })}
                </Box>
              </>
            )}

            {onOpenThemeManagerModal && (
              <Button size="small" fullWidth onClick={onOpenThemeManagerModal} sx={{ fontSize: '0.65rem', py: 0.3, mt: 0.5 }}>
                Open Theme Manager
              </Button>
            )}
          </Box>
        )}

        <Divider sx={{ my: 0.5 }} />

        {/* ── Layout & Page ── */}
        <Box
          sx={{ px: 2, pt: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', userSelect: 'none' }}
          onClick={() => toggleSection('layout')}
        >
          <Typography variant="overline" sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, fontSize: '0.65rem' }}>
            Layout & Page
          </Typography>
          <KeyboardArrowDownIcon sx={{
            fontSize: 16, color: 'text.disabled',
            transform: collapsedSections.has('layout') ? 'rotate(-90deg)' : 'rotate(0deg)',
            transition: 'transform var(--duration-normal)',
          }} />
        </Box>

        {!collapsedSections.has('layout') && (
          <Box sx={{ px: 1.5, py: 0.5 }}>
            <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
               <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    size="small"
                    variant={paperSize === "letter" ? "contained" : "outlined"}
                    fullWidth
                    onClick={() => setPaperSize("letter")}
                     sx={{ fontSize: '0.65rem', py: 0.5, borderRadius: 0 }}
                   >
                    Letter
                  </Button>
                  <Button
                    size="small"
                    variant={paperSize === "a4" ? "contained" : "outlined"}
                    fullWidth
                    onClick={() => setPaperSize("a4")}
                    sx={{ fontSize: '0.65rem', py: 0.5, borderRadius: 0 }}
                  >
                    A4
                  </Button>
               </Box>
            </Box>
          </Box>
        )}

        <Divider sx={{ my: 0.5 }} />

        <MenuItem onClick={() => { setAnchorEl(null); onOpenSettingsModal(); }} dense sx={{ py: 0.25, px: 1.5 }}>
          <ListItemIcon sx={{ minWidth: 28 }}><SettingsIcon sx={{ fontSize: 18 }} /></ListItemIcon>
          <ListItemText primary={<Typography variant="body2" sx={{ fontSize: '0.8rem' }}>Full Settings</Typography>} />
        </MenuItem>
      </Menu>
    </Box>
  );
});
