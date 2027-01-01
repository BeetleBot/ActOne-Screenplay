import { parseScreenplay, LineType } from "../../parser";
import { useEffect, useRef, useState } from "react";
import { Box, Button, LinearProgress, Typography } from "@mui/material";
import type { EditorView } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import { STORAGE_KEYS } from "../../constants";
import { lineIdsField } from "../../editor/lineIds";
import type { PromptConfig } from "../../hooks/usePromptConfig";
import { nativeTransform, isUrAIDesktop } from "../../lib/urai";
import { dialogueStyle, preserveNames, type WritingTask } from "../../lib/uraiPreferences";
import { setRephraseRangeEffect } from "../../editor/rephraseState";

interface Proposal {
  view: EditorView;
  error?: string;
  preview?: string;
  accept?: () => void;
  retry?: () => void;
}

const editable = new Set([
  LineType.action,
  LineType.dialogue,
  LineType.dualDialogue,
  LineType.lyrics,
  LineType.centered,
  LineType.parenthetical,
  LineType.dualDialogueParenthetical,
]);

export function useUrAITransform(config: PromptConfig, prose = false) {
  const [status, setStatus] = useState<Proposal | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const start = async (
    view: EditorView,
    from: number,
    to: number,
    operation: WritingTask,
    instruction = "",
    language = "",
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;
    const { doc } = view.state;
    const identity = view.state.field(lineIdsField, false);
    const unchanged = () =>
      view.state.doc === doc && view.state.field(lineIdsField, false) === identity && !view.state.readOnly;
    const stale = "The document changed while UrAI was working. Select the text again.";
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      setStatus({
        view,
        error: error instanceof Error ? error.message : String(error),
        retry: unchanged() ? retry : undefined,
      });
      view.dispatch({ effects: setRephraseRangeEffect.of(null) });
    };
    const retry = () => {
      if (!unchanged()) return fail(stale);
      void start(view, from, to, operation, instruction, language);
    };
    setStatus({ view });
    view.dispatch({ effects: setRephraseRangeEffect.of({ from, to }) });
    try {
      if (!isUrAIDesktop()) throw new Error("UrAI writing actions run in the desktop app.");
      if (!identity || !unchanged()) throw new Error("Open an editable document to use UrAI.");
      const parsed = prose ? undefined : parseScreenplay(doc.toString());
      const first = doc.lineAt(from).number;
      const last = doc.lineAt(to).number;
      const ranges = new Map<string, { from: number; to: number }>();
      const elements = [];
      for (let n = first; n <= last; n++) {
        const line = doc.line(n);
        const info = parsed?.lines[n - 1];
        if (info && (!editable.has(info.type) || info.marker || info.breakdownOnly)) continue;
        if (/\[\[|\]\]|!\[|\]\(|\/\*|\*\//.test(line.text)) continue;
        const lo = Math.max(from, line.from);
        const hi = Math.min(to, line.to);
        const slice = doc.sliceString(lo, hi);
        const prefix = slice.match(lo === line.from ? /^\s*(?:[!~>]+\s*|\(\s*)?/ : /^\s*/)?.[0] ?? "";
        const suffix = slice.match(hi === line.to ? /\s*[)<]?\s*$/ : /\s*$/)?.[0] ?? "";
        const left = lo + prefix.length;
        const right = hi - suffix.length;
        if (left >= right) continue;
        const id = identity.ids[n - 1];
        let speaker = "";
        if (parsed && (info?.type === LineType.dialogue || info?.type === LineType.dualDialogue)) {
          for (let i = n - 2; i >= 0; i--) {
            const cue = parsed.lines[i];
            if (cue.type === LineType.empty) break;
            if (cue.type === LineType.character || cue.type === LineType.dualDialogueCharacter) {
              speaker = cue.text.replace(/[@^]/g, "").trim();
              break;
            }
          }
        }
        ranges.set(id, { from: left, to: right });
        elements.push({ id, text: doc.sliceString(left, right), kind: info ? LineType[info.type] : "prose", speaker });
      }
      if (!elements.length)
        throw new Error("Select dialogue, action or prose. Notes, links and character cues stay unchanged.");
      const results = await nativeTransform(config, operation, elements, {
        language,
        instructions:
          operation === "translate"
            ? [
                "Dialogue style: " + dialogueStyle(),
                preserveNames() ? "Keep character names exactly as written." : "Use consistent names.",
                config.translatePrompt,
              ]
                .filter(Boolean)
                .join("\n")
            : instruction,
        signal,
      });
      if (signal.aborted) return;
      if (!unchanged()) throw new Error(stale);
      const byId = new Map(results.map((item) => [item.id, item.text]));
      if (results.length !== ranges.size || byId.size !== ranges.size)
        throw new Error("UrAI returned an incomplete selection.");
      const changes = elements.map(({ id }) => {
        const insert = byId.get(id);
        if (!insert?.trim() || /[\r\n]/.test(insert)) throw new Error("UrAI returned an invalid line.");
        return { ...ranges.get(id)!, insert };
      });
      const changeSet = view.state.changes(changes);
      const revised = changeSet.apply(doc);
      if (parsed) {
        const checked = parseScreenplay(revised.toString());
        if (parsed.lines.some((line, i) => line.type !== checked.lines[i]?.type))
          throw new Error("UrAI changed the screenplay structure. Try again.");
      }
      const end = changeSet.mapPos(to, 1);
      const accept = () => {
        if (signal.aborted) return;
        if (!unchanged()) return fail(stale);
        view.dispatch({
          changes: changeSet,
          selection: { anchor: end },
          annotations: isolateHistory.of("full"),
          effects: setRephraseRangeEffect.of(null),
        });
        setStatus(null);
        view.focus();
      };
      if (localStorage.getItem(STORAGE_KEYS.PROMPT_PREVIEW) === "false") accept();
      else setStatus({ view, preview: revised.sliceString(from, end), accept, retry });
    } catch (error) {
      fail(error);
    }
  };

  const dismiss = () => {
    abortRef.current?.abort();
    status?.view.dispatch({ effects: setRephraseRangeEffect.of(null) });
    setStatus(null);
  };

  const dialog = status && (
    <Box
      sx={{
        position: "fixed",
        zIndex: 1400,
        left: "50%",
        bottom: 24,
        transform: "translateX(-50%)",
        width: "min(480px, calc(100vw - 32px))",
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        boxShadow: 6,
      }}
    >
      <Box sx={{ px: 1.5, py: 1 }} role={status.error ? "alert" : "status"}>
        <Typography sx={{ fontWeight: 700, fontSize: 11, textTransform: "uppercase" }}>
          {status.error ? "UrAI · No changes applied" : status.preview ? "UrAI · Review changes" : "UrAI · Working…"}
        </Typography>
        {status.error ? (
          <Typography variant="body2" sx={{ mt: 1 }}>
            {status.error}
          </Typography>
        ) : status.preview ? (
          <Box
            sx={{
              mt: 1,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              maxHeight: "40vh",
              overflow: "auto",
              fontFamily: "var(--font-editor)",
              fontSize: 14,
            }}
          >
            {status.preview}
          </Box>
        ) : (
          <LinearProgress sx={{ mt: 1 }} />
        )}
      </Box>
      <Box
        sx={{
          display: "flex",
          justifyContent: "flex-end",
          gap: 1,
          borderTop: "1px solid",
          borderColor: "divider",
          px: 1,
          py: 0.75,
        }}
      >
        {status.retry && (
          <Button size="small" onClick={status.retry} sx={{ mr: "auto" }}>
            Try again
          </Button>
        )}
        <Button size="small" onClick={dismiss}>
          {status.error ? "Dismiss" : status.preview ? "Discard" : "Cancel"}
        </Button>
        {status.accept && (
          <Button size="small" variant="contained" onClick={status.accept}>
            Accept
          </Button>
        )}
      </Box>
    </Box>
  );
  return { start, dialog };
}
