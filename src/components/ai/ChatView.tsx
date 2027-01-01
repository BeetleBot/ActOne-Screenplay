import { Box, Button, IconButton, Tooltip, Typography } from "@mui/material";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { useAIChat } from "../../hooks/useAIChat";
import type { PromptConfig } from "../../hooks/usePromptConfig";
import type { ChatBudget } from "../../lib/uraiBudget";
import type { UrAISceneRef } from "../../lib/uraiSources";
import { AddIcon, ArrowBackIcon, HistoryIcon } from "../Icons";
import { ChatComposer } from "./ChatComposer";
import { ChatHistory, ChatTitle } from "./ChatHistory";
import { ChatTranscript } from "./ChatTranscript";

export interface ChatViewProps {
  chat: ReturnType<typeof useAIChat>;
  config: PromptConfig;
  anchor: string;
  activeScript: string;
  nameForOrigin: (id: string) => string;
  onFocus: () => void;
  onSource: (source: UrAISceneRef) => void;
  onSend: (question: string, retryFrom?: number, deep?: boolean) => void;
  mentions: string[];
  context: ChatBudget;
  onManage: () => void;
  notice?: ReactNode;
  disabled?: boolean;
  deepEstimate?: string;
  onRevoke: () => void;
  canRevoke: boolean;
}

// Avoid re-rendering the full transcript on every streamed snapshot. Actions
// always operate on the current session even if the referenced turn is memoized.
function useChatAction<T>(action: (arg: T) => void) {
  const latest = useRef(action);
  useLayoutEffect(() => {
    latest.current = action;
  });
  return useCallback((arg: T) => latest.current(arg), []);
}

export function ChatView(props: ChatViewProps) {
  const { chat, config, onSend, onManage, notice, disabled } = props;
  const [history, setHistory] = useState(false);
  const [positions] = useState(() => new Map<string, number>());
  const input = useRef<HTMLTextAreaElement>(null);
  const session = chat.activeSession;
  const onSource = useChatAction(props.onSource);
  const write = (draft: string, retryFrom?: number) => {
    chat.patchSession(session.id, { draft, retryFrom });
    input.current?.focus();
  };
  const edit = useChatAction((id: number) => {
    const index = chat.turns.findIndex((turn) => turn.id === id);
    if (index >= 0) write(chat.turns[index].content, index);
  });
  const regenerate = useChatAction((id: number) => {
    const index = chat.turns.findIndex((turn) => turn.id === id);
    const user = chat.turns
      .slice(0, index)
      .reverse()
      .find((turn) => turn.role === "user");
    if (user) onSend(user.content, chat.turns.indexOf(user));
  });
  const actions = {
    history,
    chat,
    onHistory: setHistory,
    nameForOrigin: props.nameForOrigin,
    onRevoke: props.onRevoke,
    canRevoke: props.canRevoke,
  };
  const last = chat.turns.at(-1);
  const recentQuestion = chat.error && [...chat.turns].reverse().find((turn) => turn.role === "user");
  const activity = chat.streaming
    ? last?.toolCalls?.at(-1)?.result || (last?.content ? "Replying…" : "Preparing reply…")
    : "";
  return (
    <Box
      sx={{
        height: "100%",
        minHeight: 0,
        display: "flex",
        flexDirection: "column",
        textAlign: "left",
        color: "text.primary",
        "& .MuiIconButton-root": { width: 28, height: 28, borderRadius: 0, "&:not(.Mui-disabled)": { color: "text.secondary" }, "&:hover": { bgcolor: "action.hover" } },
        "& .MuiButton-sizeSmall": { px: 0.75, py: 0.25, minWidth: 0, minHeight: 24, textTransform: "none", fontSize: 12, fontWeight: 500 },
        "& .MuiSvgIcon-root, & .MuiIconButton-root svg": { fontSize: 16, width: 16, height: 16 },
      }}
    >
      <Box
        sx={{
          height: 40,
          flexShrink: 0,
          pl: 1.5,
          pr: 5,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        {history && (
          <IconButton aria-label="Back" onClick={() => setHistory(false)}>
            <ArrowBackIcon />
          </IconButton>
        )}
        <Typography
          variant="subtitle2"
          noWrap
          sx={{
            flex: history ? 1 : "0 1 auto",
            minWidth: 0,
            fontWeight: 700,
            color: "text.secondary",
            fontSize: 11,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
          }}
        >
          {history ? "History" : "UrAI Chat"}
        </Typography>
        {!history && (
          <Typography
            component="span"
            variant="caption"
            color="text.secondary"
            sx={{ mr: "auto", px: 0.75, bgcolor: "action.hover", fontSize: 11, fontWeight: 600, lineHeight: "18px" }}
          >
            Beta
          </Typography>
        )}
        {!history && (
          <Tooltip title="History">
            <span>
              <IconButton aria-label="History" disabled={!chat.ready} onClick={() => setHistory(true)}>
                <HistoryIcon />
              </IconButton>
            </span>
          </Tooltip>
        )}
        <Tooltip title="New chat">
          <span>
            <IconButton
              aria-label="New chat"
              disabled={!chat.ready}
              onClick={() => {
                chat.newSession();
                setHistory(false);
              }}
            >
              <AddIcon />
            </IconButton>
          </span>
        </Tooltip>
      </Box>
      {history ? (
        <ChatHistory {...actions} />
      ) : (
        <>
          {chat.ready && (
            <ChatTitle {...actions} anchor={props.anchor} activeScript={props.activeScript} onFocus={props.onFocus} />
          )}
          {chat.ready && session ? (
            <ChatTranscript
              key={session.id}
              chat={chat}
              onSource={onSource}
              onEdit={edit}
              onRegenerate={regenerate}
              onStarter={write}
              positions={positions}
              disabled={!!disabled || config.provider === "none"}
            />
          ) : (
            <Box sx={{ flex: 1 }} />
          )}
          {notice}
          <Box
            role="status"
            aria-live="polite"
            sx={{
              px: 1.5,
              maxHeight: "15vh",
              overflowY: "auto",
              typography: "caption",
              overflowWrap: "anywhere",
              color: chat.error ? "error.main" : "text.secondary",
            }}
          >
            {chat.error || activity || (last?.status === "cancelled" && "Reply stopped.")}
            {chat.error && (!chat.ready || /history/i.test(chat.error)) && (
              <Button size="small" onClick={chat.reload}>
                Reload history
              </Button>
            )}
            {chat.error && chat.ready && recentQuestion && last?.status === "failed" && (
              <Button
                size="small"
                disabled={chat.streaming || disabled}
                onClick={() => onSend(recentQuestion.content, chat.turns.indexOf(recentQuestion))}
              >
                Retry
              </Button>
            )}
            {chat.error && chat.ready && (
              <Button size="small" onClick={onManage}>
                Settings
              </Button>
            )}
          </Box>
          <ChatComposer {...props} input={input} />
        </>
      )}
    </Box>
  );
}
