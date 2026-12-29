import {LineType} from "../parser/FountainParser";
import { useUrAITransform } from "./ai/UrAITransform";
import React, { useLayoutEffect, useEffect, useRef, useMemo } from "react";
import { useFile, useUI, useCustomModal, useWorkspaceMetadata } from "../context";
import { usePromptConfig } from "../hooks/usePromptConfig";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { useScriptCodeMirror } from "../editor";
import { lineIdsField } from "../editor/lineIds";
import { nextActivation, acknowledge, moveCursor } from "../plugins/liveScript";
import { registerPluginEditHandler } from "../plugins/scriptEdit";
import { flushPendingEditorEdits } from "../editor/pendingEdits";
import { buildScreenplaySnapshot } from "../plugins/screenplaySnapshot";
import {usePluginSlice,eventUI} from "../plugins/uiState";
import {indicatorRanges,setIndicators,useSuggestions} from "../plugins/editorTools";
import { marks, setMarks, scriptActions, type Payload } from "../plugins/contributions";
import { desktop, usePluginList } from "../plugins/registry";
import { logger } from "../utils/logger";
import { CoreEditor, type MenuSelectionSnap } from "./editor/CoreEditor";
import { type ContextMenuItem, type ContextMenuItemDef } from "./ContextMenu";
import { characterCueAtPosition } from "../document/characterRename";

const HIGHLIGHT_COLORS = [
  { key: "red", label: "Red", color: "var(--scene-color-red)" },
  { key: "orange", label: "Orange", color: "var(--scene-color-orange)" },
  { key: "yellow", label: "Yellow", color: "var(--scene-color-yellow)" },
  { key: "green", label: "Green", color: "var(--scene-color-green)" },
  { key: "blue", label: "Blue", color: "var(--scene-color-blue)" },
  { key: "purple", label: "Purple", color: "var(--scene-color-purple)" },
  { key: "pink", label: "Pink", color: "var(--scene-color-pink)" },
  { key: "none", label: "Clear Highlight", color: "var(--cat-other)" },
];

const MARKER_COLORS = [
  { key: "blue", label: "Blue", color: "var(--scene-color-blue)" },
  { key: "brown", label: "Brown", color: "var(--scene-color-brown)" },
  { key: "cyan", label: "Cyan", color: "var(--scene-color-cyan)" },
  { key: "green", label: "Green", color: "var(--scene-color-green)" },
  { key: "magenta", label: "Magenta", color: "var(--scene-color-magenta)" },
  { key: "orange", label: "Orange", color: "var(--scene-color-orange)" },
  { key: "pink", label: "Pink", color: "var(--scene-color-pink)" },
  { key: "purple", label: "Purple", color: "var(--scene-color-purple)" },
  { key: "red", label: "Red", color: "var(--scene-color-red)" },
  { key: "yellow", label: "Yellow", color: "var(--scene-color-yellow)" },
  { key: "none", label: "Default (Orange)", color: "var(--cat-other)" },
];

export const ScriptEditor = React.memo(() => {
  const containerRef = useRef<HTMLDivElement>(null);
  const {
    setActiveRightPane,
    setActiveTab,
    setIsTranslationModalOpen,
    setTranslationSetupTarget,
    openCharacterRename,
  } = useUI();
  const { parsedDoc, activeScriptIndex, activeFileId, scriptFileName } = useFile();
  const { prompt: showPrompt } = useCustomModal();

  const viewRef = useScriptCodeMirror(containerRef);

  const { activeScriptId, activeScriptName, isProse, isDocumentLoading, documentLoadError, hasNoScripts } = useWorkspaceMetadata();
  const scriptKey =
    activeFileId && !isProse && !isDocumentLoading && !documentLoadError && !hasNoScripts
      ? JSON.stringify([activeFileId, activeScriptId || scriptFileName || activeScriptIndex])
      : null;
  const { plugins } = usePluginList();
  useSuggestions(viewRef);
  const dynamic=usePluginSlice("commands");
  const actions=scriptKey?scriptActions(plugins,dynamic):[];
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        !viewRef.current?.hasFocus ||
        !(e.ctrlKey || e.metaKey) ||
        !e.altKey ||
        !e.shiftKey
      )
        return;
      const item = actions.find((a) => a.shortcut === "Ctrl+Alt+Shift+" + e.key.toUpperCase());
      if (item) {
        e.preventDefault();
        item.action();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [actions, viewRef]);
  const latestDoc = useRef(parsedDoc);
  latestDoc.current = parsedDoc;

  useLayoutEffect(() => {
    if (!desktop()) return;
    let activation = 0;
    let sequence = 0;
    let acknowledged = 0;
    let refreshId = 0;
    let lastDoc: typeof parsedDoc | null = null;
    function revoke() {
      activation = nextActivation();
      sequence = acknowledged = 0;
      previous = null;
      pending.clear();
      void invoke("plugin_set_script_snapshot", { activation, sequence: 0, scriptId: null }).catch((e) =>
        logger.warn("plugins", String(e)),
      );
    }
    let stopped = false;
    let subscribed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = new Set<string>();
    let previous: ReturnType<typeof buildScreenplaySnapshot> = null;
    let serial = 0;
    revoke();
    const clearPluginEdit = registerPluginEditHandler((request) => {
      const view = viewRef.current;
      if (!view) return { ok: false, error: "No active screenplay editor." };
      if (view.state.readOnly) return { ok: false, error: "The active screenplay is read-only." };
      if (!scriptKey || request.scriptId !== scriptKey || request.activation !== activation)
        return { ok: false, error: "The active screenplay changed. Run the command again." };
      const ids = view.state.field(lineIdsField, false);
      if (!ids || ids.revision !== request.revision)
        return { ok: false, error: "The screenplay changed. Run the command again." };
      const current = view.state.doc.toString();
      if (request.text === current) return { ok: true };
      if (request.text.length > 1024 * 1024)
        return { ok: false, error: "The replacement text is too large." };
      view.dispatch({
        changes: { from: 0, to: current.length, insert: request.text },
        userEvent: "input.plugin",
      });
      flushPendingEditorEdits();
      return { ok: true };
    });
    async function draw() {
      const seq = ++serial;
      const view = viewRef.current;
      const ids = view?.state.field(lineIdsField, false);
      if (!view || !ids || stopped) return;
      try {
        const ui = await invoke<{ activation: number; decorations: Payload[] }>("plugin_ui_state");
        if (!stopped && seq === serial && viewRef.current === view && view.state.field(lineIdsField, false) === ids)
          view.dispatch({
            effects: [setIndicators.of(indicatorRanges(previous&&ui.activation===activation?ui.decorations:[],ids.revision,view.state)),setMarks.of(
              marks(
                previous && ui.activation === activation ? ui.decorations : [],
                ids.revision,
                view.state.doc.length,
              ),
            )],
          });
      } catch (e) {
        logger.warn("plugins", String(e));
      }
    }
    const unlisten = listen("plugin-ui-changed", () => void draw());
    function publish() {
      timer = undefined;
      const view = viewRef.current;
      const doc = latestDoc.current;
      if (!view || !doc || !scriptKey || !subscribed || stopped) return;
      const ids = view.state.field(lineIdsField, false);
      if (!ids) return;
      const cached =
        previous && lastDoc === doc && previous.generation === ids.generation && previous.revision === ids.revision
          ? previous
          : null;
      if (!cached && view.state.doc.toString() !== doc.screenplayText) return;
      const selection = view.state.selection.main;
      const snapshot = cached
        ? moveCursor(cached, selection.from, selection.to)
        : buildScreenplaySnapshot({
            scriptId: scriptKey,
            scriptName: activeScriptName,
            doc,
            lineIds: ids,
            selection: { from: selection.from, to: selection.to },
          });
      if (!snapshot) return;
      if (previous?.currentSceneId !== snapshot.currentSceneId) pending.add("sceneChange");
      if (
        !previous ||
        (previous.revision !== snapshot.revision &&
          (JSON.stringify(previous.scenes) !== JSON.stringify(snapshot.scenes) ||
            JSON.stringify(previous.sections) !== JSON.stringify(snapshot.sections)))
      )
        pending.add("outlineChange");
      previous = snapshot;
      lastDoc = doc;
      const token = activation;
      const serial = ++sequence;
      const { currentLineId, currentSceneId, selection: cursor, ...body } = snapshot;
      const full = !cached || acknowledged !== serial - 1;
      void invoke<boolean>("plugin_set_script_snapshot", {
        activation: token,
        sequence: serial,
        scriptId: scriptKey,
        snapshotJson: full ? JSON.stringify(body) : null,
        cursor: { currentLineId, currentSceneId, selection: cursor, revision: snapshot.revision },
        event: [...pending].join(","),
      })
        .then((ok) => {
          if (stopped || token !== activation || serial !== sequence) return;
          if (ok) {
            acknowledged = serial;
            acknowledge(token, scriptKey);
          } else if (!full) {
            previous = null;
            schedule("textChange");
          }
        })
        .catch((e) => logger.warn("plugins", String(e)));
      pending.clear();
    }
    const schedule = (event: string) => {
      if (!subscribed || stopped) return;
      pending.add(event);
      if (timer) clearTimeout(timer);
      timer = setTimeout(publish, 140);
    };
    const refresh = async () => {
      const request = ++refreshId;
      const list =
        await invoke<{ enabled: boolean; manifest?: { scope: string; permissions: string[] } }[]>("plugin_list");
      if (stopped || request !== refreshId) return;
      const enabled = list.some((p) => p.enabled && p.manifest?.scope === "script");
      if (enabled === subscribed) return;
      subscribed = enabled;
      if (enabled) schedule("textChange");
      else revoke();
    };
    const context=()=>{if(subscribed)eventUI("contextMenuOpen")};window.addEventListener("contextmenu",context);
    const selection = () => schedule("selectionChange");
    const text = () => schedule("textChange");
    const save = () => schedule("save");
    const theme = new MutationObserver(() => schedule("themeChange"));
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class","style"] });
    window.addEventListener("plugin-selection", selection);
    window.addEventListener("plugin-document", text);
    window.addEventListener("plugin-written", save);
    const ready = listen("plugins-changed", () => void refresh());
    void refresh().catch((e) => logger.warn("plugins", String(e)));
    return () => {
      stopped = true;
      void unlisten.then((fn) => fn()).catch(() => {});
      previous = null;
      clearTimeout(timer);
      theme.disconnect();window.removeEventListener("contextmenu",context);
      window.removeEventListener("plugin-selection", selection);
      window.removeEventListener("plugin-document", text);
      window.removeEventListener("plugin-written", save);
      void ready.then((dispose) => dispose()).catch(() => {});
      clearPluginEdit();
      revoke();
    };
  }, [scriptKey, viewRef]);
  useEffect(() => {
    if (desktop()) window.dispatchEvent(new Event("plugin-document"));
  }, [parsedDoc]);

  const promptConfig = usePromptConfig();
  const transform = useUrAITransform(promptConfig);

  const currentSceneLine = useMemo(() => {
    const v = viewRef.current;
    if (!v || !parsedDoc?.lines) return null;
    const selection = v.state.selection.main;
    try {
      const lineObj = v.state.doc.lineAt(selection.from);
      const lineIndex = lineObj.number - 1;
      for (let i = lineIndex; i >= 0; i--) {
        const line = parsedDoc.lines[i];
        if (line && line.type === 10) {
          return { index: i, line };
        }
      }
    } catch (e) {
      logger.warn("editor", "Failed to find current scene line", e);
    }
    return null;
  }, [parsedDoc?.lines, viewRef.current?.state.selection.main]);

  const handlePromptAction = async (
    action: "lookup" | "synonyms",
    snap: MenuSelectionSnap | null,
    closeMenu: () => void,
  ) => {
    const v = viewRef.current;
    const text =
      snap && snap.from !== snap.to
        ? snap.text
        : v
          ? v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)
          : "";
    closeMenu();
    if (!text || !text.trim()) return;

    if (action === "lookup") {
      setActiveRightPane("prompt");
      setActiveTab("urai");
      (window as any).pendingPromptAction = { action: "lookup", text };
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("prompt-lookup", { detail: text }));
      }, 100);
    } else if (action === "synonyms") {
      setActiveRightPane("prompt");
      setActiveTab("urai");
      (window as any).pendingPromptAction = { action: "synonyms", text };
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("prompt-synonyms", { detail: text }));
      }, 100);
    }
  };

  const handleRephraseClick = async (userPrompt: string, snap: MenuSelectionSnap | null, closeMenu: () => void) => {
    const v = viewRef.current;
    const text =
      snap && snap.from !== snap.to
        ? snap.text
        : v
          ? v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)
          : "";
    closeMenu();
    if (!text || !text.trim()) return;

    if (v)
      transform.start(
        v,
        snap?.from ?? v.state.selection.main.from,
        snap?.to ?? v.state.selection.main.to,
        "rephrase",
        userPrompt,
      );
  };

  const handleTranslateClick = async (lang: string, snap: MenuSelectionSnap | null, closeMenu: () => void) => {
    const v = viewRef.current;
    closeMenu();
    if (!v) return;
    const from = snap?.from ?? v.state.selection.main.from;
    const to = snap?.to ?? v.state.selection.main.to;
    if (from !== to) transform.start(v, from, to, "translate", "", lang);
  };

  const handleTranslateWholeDocument = async (closeMenu: () => void) => {
    closeMenu();
    if (!activeFileId) return;
    setTranslationSetupTarget({ fileId: activeFileId, scriptIndex: activeScriptIndex });
    setIsTranslationModalOpen(true);
  };

  const handleHighlightScene = (colorName: string, closeMenu: () => void) => {
    const v = viewRef.current;
    if (!v || !currentSceneLine) return;
    const { index } = currentSceneLine;
    const lineObj = v.state.doc.line(index + 1);
    const originalText = lineObj.text;
    const supportedColors = ["blue", "brown", "cyan", "green", "magenta", "orange", "pink", "purple", "red", "yellow"];
    let newText = originalText.replace(/\s*\[\[color\s+[#\w]+\]\]/gi, "");
    const colorRegex = new RegExp(`\\s*\\[\\[(${supportedColors.join("|")}|#[0-9a-fA-F]{6})\\]\\]`, "gi");
    newText = newText.replace(colorRegex, "");
    if (colorName !== "none") {
      newText = `${newText.trimEnd()} [[${colorName}]]`;
    }
    v.dispatch({
      changes: { from: lineObj.from, to: lineObj.to, insert: newText },
    });
    closeMenu();
  };

  const handleDropMarkerWithColor = async (
    colorName: string,
    snap: MenuSelectionSnap | null,
    closeMenu: () => void,
  ) => {
    const v = viewRef.current;
    if (!v) return;
    const from = snap ? snap.from : v.state.selection.main.from;
    const to = snap ? snap.to : v.state.selection.main.to;
    const defaultDesc = snap ? snap.text : "";
    closeMenu();
    const desc = await showPrompt({
      title: "Drop Marker",
      message: `Enter ${colorName} marker description:`,
      defaultValue: defaultDesc,
    });
    if (desc !== null) {
      const markerText =
        colorName === "none" ? `[[marker: ${desc.trim()}]]` : `[[marker ${colorName}: ${desc.trim()}]]`;
      v.dispatch({
        changes: { from, to, insert: markerText },
        selection: { anchor: from + markerText.length },
      });
    }
  };

  const extraContextMenuItems = (
    snap: MenuSelectionSnap | null,
    hasSel: boolean,
    closeMenu: () => void,
  ): ContextMenuItem[] => {
    const isSceneLine = currentSceneLine !== null;
    const view = viewRef.current;
    const cueName =
      view && !view.state.readOnly && snap?.contextPosition != null
        ? characterCueAtPosition(view.state, snap.contextPosition)
        : null;

    const line=view&&snap?.contextPosition!=null?view.state.doc.lineAt(snap.contextPosition).number-1:-1;
    const kind=parsedDoc?.lines[line]?.type;
    const menuActions=actions.filter(a=>!a.when||(a.when==="selection"&&hasSel)||(a.when==="character"&&cueName)||a.when===String(kind)||kind!=null&&a.when===LineType[kind]);
    const uraiItems: ContextMenuItemDef[] = hasSel
      ? [
          { label: "Look up", action: () => handlePromptAction("lookup", snap, closeMenu) },
          { label: "Synonyms", action: () => handlePromptAction("synonyms", snap, closeMenu) },
          {
            label: "Rephrase",
            children: promptConfig.rephrasePresets.map((preset) => ({
              label: preset.name || "Untitled",
              enabled: !!preset.prompt.trim(),
              action: () => handleRephraseClick(preset.prompt, snap, closeMenu),
            })),
          },
          {
            label: "Translate",
            children: promptConfig.translateLanguages.map((lang) => ({
              label: lang,
              action: () => handleTranslateClick(lang, snap, closeMenu),
            })),
          },
        ]
      : [
          {
            label: "Translate Whole Document",
            action: () => handleTranslateWholeDocument(closeMenu),
          },
        ];

    return [
      ...(menuActions.length
        ? [
            {
              label: "Plugins",
              children: menuActions.map((a) => ({
                label: a.label,
                action: () => {
                  closeMenu();
                  a.action();
                },
              })),
            },
          ]
        : []),
      ...(cueName
        ? [
            {
              label: "Rename Character…",
              action: () => {
                closeMenu();
                openCharacterRename(cueName, activeFileId, scriptFileName);
              },
            },
          ]
        : []),
      { label: "UrAI", children: uraiItems },
      "separator",
      {
        label: "Highlight Scene",
        enabled: isSceneLine,
        children: HIGHLIGHT_COLORS.map((col) => ({
          label: col.label,
          action: () => handleHighlightScene(col.key, closeMenu),
        })),
      },
      {
        label: "Drop Marker",
        children: MARKER_COLORS.map((col) => ({
          label: col.label,
          action: () => handleDropMarkerWithColor(col.key, snap, closeMenu),
        })),
      },
    ];
  };

  return (
    <>
      {transform.dialog}
      <CoreEditor containerRef={containerRef} viewRef={viewRef} extraContextMenuItems={extraContextMenuItems} />
    </>
  );
});
