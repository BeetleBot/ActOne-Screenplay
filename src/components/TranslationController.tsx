import { useEffect, useMemo, useRef, useState } from "react";
import { useEditor, useFile, useUI } from "../context";
import { readLiveEditorText } from "../editor/pendingEdits";
import { writingConfig } from "../lib/uraiPreferences";
import { usePromptConfig, fetchModels, getActiveModelName, type PromptConfig } from "../hooks/usePromptConfig";
import { useApiList } from "../hooks/useApiList";
import { runTranslationJob } from "../utils/translationEngine";
import { translationActive } from "../utils/translationProgress";
import {
  analyzeDocument,
  categories,
  labels,
  preferencesKey,
  selectionCounts,
  tones,
  type Options,
  type WindowAction,
} from "./translation/document";
import { TranslationBridge } from "./translation/TranslationWindow";

function destination(config: PromptConfig) {
  if (config.provider === "none") return "Choose a provider in Settings → UrAI.";
  try {
    const url = new URL(config.provider === "ollama" ? config.ollamaUrl : config.apiEndpoint);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (local ? "Local server" : "External server") + " · " + url.host;
  } catch {
    return "Check the server address in Settings → UrAI.";
  }
}

export function TranslationController() {
  const ui = useUI();
  const {
    scripts,
    activeScriptIndex,
    activeFileId,
    filePath,
    duplicateScript,
    updateFileScriptContent,
    setActiveScript,
  } = useFile();
  const { scrollToLine, editorView } = useEditor();
  const config = writingConfig(usePromptConfig(), "translate");
  const apis = useApiList();
  const [models, setModels] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [jump, setJump] = useState<{ index: number; line: number; file: string }>();
  const { translationJob: job, translationSetupTarget: target, isTranslationWindowOpen: open } = ui;
  const running = translationActive(job) || ui.translationState === "running" || ui.translationState === "paused";
  const setup = open && !running && !!(target || !job);
  const index = target?.scriptIndex ?? activeScriptIndex ?? 0;
  const script = scripts?.[index];
  const source = script?.name.replace(/\.fountain$/i, "").trim() || "Script";
  const session = useMemo(
    () => crypto.randomUUID(),
    [open, setup, setup ? script?.id : job?.nativeJobId, setup ? index : null],
  );
  const content = setup && script ? (readLiveEditorText(activeFileId, script.fileName) ?? script.content) : "";
  const document = useMemo(() => analyzeDocument(content), [content]);
  useEffect(() => {
    if (!open) {
      setError("");
      return;
    }
    let active = true;
    void fetchModels("ollama").then((items) => {
      if (active) setModels(items);
    });
    return () => {
      active = false;
    };
  }, [open, config.ollamaUrl]);
  useEffect(() => {
    if (!jump || jump.file !== activeFileId || jump.index !== activeScriptIndex || !editorView) return;
    const frame = requestAnimationFrame(() => {
      scrollToLine(jump.line);
      setJump(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, activeFileId, activeScriptIndex, editorView, scrollToLine]);
  if (!open) return null;
  const choices = [
    { id: "current", name: getActiveModelName(config) + " (Default)", config },
    ...apis.map((a) => ({
      id: "api-" + (a.id || a.model),
      name: (a.name || a.model) + " (API)",
      config: {
        ...config,
        provider: "openai-compatible" as const,
        apiModel: a.model,
        apiEndpoint: a.endpoint,
        apiKey: a.apiKey || "",
      },
    })),
    ...models.map((model) => ({
      id: "ollama-" + model,
      name: model + " (Ollama)",
      config: { ...config, provider: "ollama" as const, model, apiKey: "" },
    })),
  ];
  const close = () => {
    ui.setIsTranslationWindowOpen(false);
    ui.setTranslationSetupTarget(null);
  };
  const targetIndex = job ? scripts.findIndex((s) => s.name === job.scriptName) : -1;
  const sameProject = job?.projectPath
    ? job.projectPath === filePath
    : job?.fileId === activeFileId || (!running && targetIndex >= 0);
  const uiActions = {
    setAiStatus: (message: string | null) => setError(message || ""),
    setTranslationState: ui.setTranslationState,
    setTranslatingTarget: ui.setTranslatingTarget,
    setTranslationJob: ui.setTranslationJob,
    registerTranslationAbort: ui.registerTranslationAbort,
    getTranslationState: ui.getTranslationState,
  };
  async function start(options?: Options, retryLine?: number) {
    if (lock.current || running || setup !== !!options) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const modelId = options?.selectedModelId ?? job?.modelId ?? "current";
      const selected = choices.find((m) => m.id === modelId)?.config;
      if (
        !selected ||
        selected.provider === "none" ||
        !(selected.provider === "ollama"
          ? selected.model && selected.ollamaUrl
          : selected.apiModel && selected.apiEndpoint)
      )
        throw new Error("AI model is not configured. Choose a model in Settings → UrAI.");
      if (!options) {
        if (!job?.nativeJobId || !sameProject || targetIndex < 0)
          throw new Error("Open the project containing the translated copy to resume.");
        const copy = scripts[targetIndex];
        const text = readLiveEditorText(activeFileId, copy.fileName) ?? copy.content;
        const retryConfig = { ...selected };
        if (job.provider !== selected.provider) throw new Error("Select the original translation provider to resume.");
        if (selected.provider === "ollama") retryConfig.model = job.model;
        else retryConfig.apiModel = job.model;
        await runTranslationJob({
          lang: job.lang,
          modelId,
          projectPath: filePath ?? undefined,
          promptConfig: retryConfig,
          sourceScriptName: job.sourceScriptName,
          duplicatedName: copy.name,
          targetFileId: activeFileId,
          targetScriptIndex: targetIndex,
          lines: text.split(/\r?\n/),
          analyzedLines: [],
          parsedDoc: null,
          nativeJobId: job.nativeJobId,
          retryLine,
          keptLines: job.keptLines,
          updateFileScriptContent,
          uiActions,
        });
        return;
      }
      if (!script || !activeFileId || (target && target.fileId !== activeFileId))
        throw new Error("Return to the source project before starting.");
      if (!options.filename.trim() || !config.translateLanguages.includes(options.lang))
        throw new Error("Choose a language and enter a new script name.");
      if (!selectionCounts(document.counts, options.elements).lines)
        throw new Error("Choose at least one element to translate.");
      const instructions = categories
        .filter((k) => options.elements[k])
        .map((k) => {
          if (!tones[k].includes(options.tones[k])) throw new Error("Choose a valid translation style.");
          return labels[k] + ": " + options.tones[k];
        });
      if (options.mixed) instructions.push("Preserve intentional code-switching in dialogue.");
      const { filename, ...prefs } = options;
      if (options.remember) localStorage.setItem(preferencesKey, JSON.stringify(prefs));
      else localStorage.removeItem(preferencesKey);
      const duplicatedName = await duplicateScript(index, filename.trim(), true);
      if (!duplicatedName) throw new Error("Could not create the translated copy.");
      ui.setTranslationJob(null);
      ui.setTranslationSetupTarget(null);
      await runTranslationJob({
        lang: options.lang,
        modelId,
        projectPath: filePath ?? undefined,
        promptConfig: selected,
        sourceScriptName: script.name,
        duplicatedName,
        targetFileId: activeFileId,
        targetScriptIndex: index + 1,
        lines: document.lines,
        parsedDoc: document.parsedDoc,
        analyzedLines: document.analyzed.map(({ key, part }) => ({
          ...part,
          isTranslatable: !!key && options.elements[key],
        })),
        preserveCharacterNames: options.preserveNames,
        dynamicToneInstructions: instructions.join("\n"),
        customInstruction: options.customInstruction.trim(),
        updateFileScriptContent,
        uiActions,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function send(action: WindowAction) {
    if (action === "close") {
      close();
      return;
    }
    if (typeof action === "object" && "start" in action) {
      void start(action.start);
      return;
    }
    if (!job) return;
    if (typeof action === "object" && "keepLine" in action) {
      if (running || lock.current || !job.failures?.some(f => f.line === action.keepLine)) return;
      ui.setTranslationJob(prev => {
        if (!prev || prev.nativeJobId !== job.nativeJobId) return prev;
        const kept = new Set(prev.keptLines);
        if (action.keep) kept.add(action.keepLine);
        else kept.delete(action.keepLine);
        return { ...prev, keptLines: [...kept] };
      });
      return;
    }
    if (typeof action === "object" && "retryLine" in action) {
      if (job.failures?.some(f => f.line === action.retryLine)) void start(undefined, action.retryLine);
      return;
    }
    if (action === "retry") {
      void start();
      return;
    }
    if (running) {
      if (action === "stop") ui.cancelTranslation();
      if (action === "pause") ui.pauseTranslation();
      if (action === "resume") ui.resumeTranslation();
      return;
    }
    if (action === "open" || typeof action === "object") {
      if (!sameProject || targetIndex < 0) {
        setError("Open the project containing the translated copy.");
        return;
      }
      setActiveScript(targetIndex);
      if (typeof action === "object" && job.failures?.some((f) => f.line === action.line))
        setJump({ file: activeFileId, index: targetIndex, line: action.line });
      close();
    }
  }
  return (
    <TranslationBridge
      send={send}
      data={{
        session,
        source,
        job: setup ? null : job,
        busy,
        error,
        pausing: ui.translationState === "paused" && job?.state !== "paused",
        counts: document.counts,
        languages: config.translateLanguages,
        models: choices.map((m) => ({ id: m.id, name: m.name, destination: destination(m.config) })),
      }}
    />
  );
}
