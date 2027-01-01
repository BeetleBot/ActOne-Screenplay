import { Button, Paper, Typography } from "@mui/material";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFile, useCursor, useEditor } from "../../context";
import { useAIChat } from "../../hooks/useAIChat";
import { usePromptConfig } from "../../hooks/usePromptConfig";
import { useModalWindows } from "../../hooks/useModalWindows";
import { useChatNavigation } from "../../hooks/useChatNavigation";
import { readLiveEditorText } from "../../editor/pendingEdits";
import { EMPTY_CONTEXT, providerConfig } from "../../lib/urai";
import { projectKey } from "../../lib/uraiProject";
import { useChatConfig, useChatBudget } from "../../lib/uraiBudget";
import { ProjectIndex, supportingRecords, fingerprint, type IndexedFile } from "../../lib/uraiIndex";
import { allowedFiles, retrieve } from "../../lib/uraiRetrieval";
import { ChatView } from "./ChatView";

interface Pending {
  identity: string;
  question: string;
  retryFrom?: number;
  deep: boolean;
}
export function UrAIChatPane() {
  const { filePath, activeFileId, scriptFileName, rawText, parsedDoc, scripts, setActiveScript } = useFile();
  const { editorView, scrollToLine } = useEditor();
  const { activeLineNumber } = useCursor();
  const { openSettingsWindow } = useModalWindows();
  const config = useChatConfig(usePromptConfig());
  const budget = useChatBudget(config);
  const { endpoint, model } = providerConfig(config);
  const project = projectKey(filePath, activeFileId);
  const index = useMemo(() => new ProjectIndex(project), [project]);
  const latest = useRef(rawText);
  latest.current = rawText;
  const currentRevision = () =>
    (readLiveEditorText(activeFileId, scriptFileName) ?? latest.current ?? "").replace(/\r\n/g, "\n");
  const settings = parsedDoc?.settings ?? {};
  const chat = useAIChat(
    filePath,
    activeFileId,
    scriptFileName,
    {
      config,
      budget,
      context: EMPTY_CONTEXT,
      contextTokens: budget.limit,
      scripts,
      archive: settings.promptChats,
      currentRevision,
    },
    true,
  );
  const { origin, scope, id } = chat.activeSession;
  const editor = chat.anchor;
  const files = useMemo(
    () =>
      chat.inventory.map((item, i) => ({
        ...item,
        type: scripts?.[i]?.type,
        content: item.id === editor ? rawText : (scripts?.[i]?.content ?? ""),
      })),
    [chat.inventory, editor, scripts, rawText],
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const active = files.find((f) => f.id === editor);
      if (active) index.read(active, parsedDoc);
      void index.warm(files, controller.signal);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [index, files, editor, parsedDoc]);
  const live = (file: IndexedFile) => (file.id === editor ? { ...file, content: currentRevision() } : file);
  const navigation = useChatNavigation(
    project,
    files,
    editor,
    setActiveScript,
    scrollToLine,
    (file) => [
      ...index.read(live(file), parsedDoc).records,
      ...supportingRecords(project, file, settings, files.length === 1),
    ],
    editorView?.state.doc.toString(),
  );
  const identity = JSON.stringify([project, id, scope, origin, editor, config.provider, endpoint, model]);
  const [access, setAccess] = useState("");
  const [pending, setPending] = useState<Pending>();
  const [epoch, setEpoch] = useState(0);
  const local =
    config.provider === "ollama" &&
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(endpoint) &&
    !model?.includes("cloud");
  const nameForOrigin = (key: string) => files.find((f) => f.id === key)?.name ?? "Unavailable document";
  const prompt = pending?.identity === identity ? pending : undefined;
  useEffect(() => {
    setPending(undefined);
    setAccess("");
  }, [identity]);
  function submit(p: Pending, confirmed = false) {
    if (p.identity !== identity || !chat.ready || chat.streaming) return;
    navigation.setNotice("");
    try {
      const eligible = allowedFiles({ scope, origin, editor, query: p.question, files });
      const permission = JSON.stringify([identity, eligible.map((f) => f.id)]);
      if (!confirmed && (!local || (scope !== "General" && access !== permission))) {
        setPending(p);
        return;
      }
      setPending(undefined);
      if (local && scope !== "General") setAccess(permission);
      const state = editorView?.state;
      const range = state?.selection.main;
      const matched = state && state.doc.toString() === currentRevision();
      if (scope === "Current scene" && !matched) throw new Error("Open the original scene in the editor first.");
      const selection = scope === "Selection" && matched && range ? state.sliceDoc(range.from, range.to) : "";
      const currentLine = matched && range ? state.doc.lineAt(range.head).number : activeLineNumber + 1;
      const snapshot = scope === "General" ? [] : files.map((f) => (eligible.includes(f) ? live(f) : f));
      const scene =
        scope === "Current scene"
          ? index
              .read(snapshot.find((f) => f.id === origin)!, parsedDoc)
              .records.find((r) => r.kind === "Scene" && r.startLine <= currentLine && r.endLine >= currentLine)
          : undefined;
      const key = JSON.stringify([
        project,
        origin,
        scope,
        config.provider,
        endpoint,
        model,
        epoch,
        eligible.map((f) => f.id),
        scene?.fingerprint,
        fingerprint(selection),
      ]);
      void chat.send(p.question, undefined, p.retryFrom, {
        key,
        deep: p.deep,
        resolve: (query, previous, signal) =>
          retrieve({
            query,
            previous,
            signal,
            scope,
            origin,
            editor,
            files: snapshot,
            index,
            settings,
            currentLine,
            selection,
            deep: p.deep,
          }),
      });
    } catch (error) {
      navigation.setNotice(String(error));
    }
  }
  function onSend(question: string, retryFrom?: number, deep = false) {
    submit({ identity, question, retryFrom, deep });
  }
  useEffect(() => {
    const lookup = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (!text || !chat.ready || chat.streaming) return;
      onSend(
        (e.type === "prompt-lookup" ? "Explain the meaning and usage of " : "Suggest synonyms for ") +
          JSON.stringify(text),
      );
    };
    window.addEventListener("prompt-lookup", lookup);
    window.addEventListener("prompt-synonyms", lookup);
    return () => {
      window.removeEventListener("prompt-lookup", lookup);
      window.removeEventListener("prompt-synonyms", lookup);
    };
  });
  const material =
    scope === "General"
      ? "General chat only"
      : scope === "Selection"
        ? "the exact selected text"
        : scope === "Current scene"
          ? "the current scene"
          : scope === "Current script"
            ? "passages from " + nameForOrigin(origin)
            : scope === "Entire project"
              ? "ranked passages, notes, profiles and tasks across the project"
              : "the anchored script, relevant notes and explicitly requested drafts";
  const notice = prompt ? (
    <Paper variant="outlined" sx={{ m: 1, p: 1, overflowWrap: "anywhere", maxHeight: "35%", overflowY: "auto" }}>
      <Typography variant="body2">
        Allow {model} at {endpoint} to receive your question, {material}, eligible earlier messages and pinned ideas?{" "}
        {prompt.deep ? "Deep review can use up to nine requests." : ""}
      </Typography>
      <Button onClick={() => submit(prompt, true)}>Allow</Button>
      <Button
        onClick={() => {
          setPending(undefined);
          navigation.setNotice("Sharing declined. Edit your question or choose General.");
        }}
      >
        Cancel
      </Button>
    </Paper>
  ) : navigation.notice ? (
    <Typography role="status" variant="body2" sx={{ p: 1, overflowWrap: "anywhere" }}>
      {navigation.notice}
    </Typography>
  ) : null;
  return (
    <ChatView
      key={project}
      chat={chat}
      config={config}
      context={budget}
      anchor={nameForOrigin(origin)}
      activeScript={nameForOrigin(editor)}
      nameForOrigin={nameForOrigin}
      onFocus={() => {
        const i = files.findIndex((f) => f.id === origin);
        if (i >= 0) setActiveScript(i);
        else navigation.setNotice("Original document unavailable.");
      }}
      onSource={navigation.navigate}
      onSend={onSend}
      mentions={files.map((f) => f.name)}
      onManage={() => openSettingsWindow("urai")}
      disabled={!!prompt}
      notice={notice}
      deepEstimate={
        ["General", "Selection"].includes(scope)
          ? undefined
          : "Up to 8 batches and one synthesis, at most " +
            (budget.usable * 9).toLocaleString() +
            " estimated input tokens. Large projects may be sampled."
      }
      canRevoke={!!access || !!prompt}
      onRevoke={() => {
        chat.stop();
        setAccess("");
        setPending(undefined);
        setEpoch((n) => n + 1);
      }}
    />
  );
}
