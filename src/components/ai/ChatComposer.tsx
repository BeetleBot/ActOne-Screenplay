import { Box, Button, IconButton, InputBase, Menu, MenuItem, Paper, Tooltip, Typography } from "@mui/material";
import { useState, type RefObject } from "react";
import { scopes, type ChatScope } from "../../lib/uraiProject";
import { estimateUrAITokens } from "../../lib/urai";
import { AddIcon, KeyboardArrowDownIcon, SearchIcon, SendIcon, StopIcon } from "../Icons";
import { ChatFooter } from "./ChatFooter";
import type { ChatViewProps } from "./ChatView";

const help: Record<ChatScope, string> = {
  Auto: "Start with this script and related notes. Ask explicitly to compare drafts.",
  "Current script": "Only the script named at the top.",
  "Entire project": "Search across project scripts and notes.",
  "Current scene": "Use the scene containing your cursor when you send.",
  Selection: "Use exactly the text selected when you send.",
  General: "Skip project sources and earlier project messages.",
};

interface ComposerProps extends ChatViewProps {
  input: RefObject<HTMLTextAreaElement | null>;
}

export function ChatComposer(props: ComposerProps) {
  const { chat, anchor, activeScript, context, config, disabled, input, mentions, onManage, onSend, deepEstimate } =
    props;
  const session = chat.activeSession;
  const [scopeMenu, setScopeMenu] = useState<HTMLElement | null>(null);
  const [mentionMenu, setMentionMenu] = useState<HTMLElement | null>(null);
  const [review, setReview] = useState(false);
  const draft = session?.draft ?? "";
  const scope = session?.scope ?? "Auto";
  const different = activeScript !== anchor;
  const local = scope === "Current scene" || scope === "Selection";
  const model = config.provider === "ollama" ? config.model : config.apiModel;
  const missing = config.provider === "none" || !model;
  const blocked = !chat.ready || disabled || missing || chat.streaming;
  const reason =
    different && local
      ? "Open the original script or change scope."
      : estimateUrAITokens(draft) > context.usable
        ? "This question is too long. Shorten it or increase the context limit."
        : "";
  const canSend = !blocked && !!draft.trim() && !reason;
  const send = (deep = false) => {
    if (!canSend) return;
    setReview(false);
    onSend(draft.trim(), session.retryFrom, deep);
  };
  const mention = (name: string) => {
    const field = input.current;
    const start = field?.selectionStart ?? draft.length;
    const before = draft.slice(0, start);
    const prefix = before.endsWith("@") ? before.slice(0, -1) : before;
    const text = prefix + `@"${name}" `;
    chat.patchSession(session.id, { draft: text + draft.slice(field?.selectionEnd ?? start) });
    setMentionMenu(null);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(text.length, text.length);
    });
  };
  return (
    <>
      {missing && (
        <Box sx={{ px: 1.5, typography: "caption", color: "text.secondary" }}>
          {config.provider === "none" ? "Choose a provider in Settings." : "Model unavailable. Choose another model."}
          <Button size="small" onClick={onManage}>
            Manage models
          </Button>
        </Box>
      )}
      {!!reason && (
        <Typography role="status" variant="caption" color="text.secondary" sx={{ px: 1.5 }}>
          {reason}
        </Typography>
      )}
      {session?.retryFrom !== undefined && (
        <Box sx={{ px: 1.5, typography: "caption" }}>
          Editing a copy. Sending starts a separate conversation.
          <Button size="small" onClick={() => chat.patchSession(session.id, { draft: "", retryFrom: undefined })}>
            Cancel edit
          </Button>
        </Box>
      )}
      {review && deepEstimate && (
        <Paper variant="outlined" sx={{ p: 1, mx: 1 }}>
          <Typography variant="subtitle2">Review more passages?</Typography>
          <Typography variant="body2">{deepEstimate}</Typography>
          <Button size="small" onClick={() => setReview(false)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" disabled={!canSend} onClick={() => send(true)}>
            Start review
          </Button>
        </Paper>
      )}
      <Paper
        variant="outlined"
        sx={{
          mt: 1,
          p: 1,
          borderWidth: "1px 0 0",
          borderColor: "var(--separator-strong)",
          bgcolor: "background.default",
          "&:focus-within": { borderColor: "primary.main", outline: "1px solid var(--accent-color)", outlineOffset: -1 },
        }}
      >
        <InputBase
          multiline
          minRows={1}
          maxRows={4}
          fullWidth
          inputRef={input}
          inputProps={{ "aria-label": "Message UrAI" }}
          placeholder={scope === "General" ? "Ask UrAI…" : "Ask about your project…"}
          sx={{ p: 0.5, typography: "body2", fontSize: 13, mb: 1, "& textarea": { maxHeight: "17vh" } }}
          disabled={!chat.ready || disabled}
          value={draft}
          onChange={(event) => {
            setReview(false);
            chat.patchSession(session.id, { draft: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (!event.repeat && !review) send();
            }
          }}
        />
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
          <Tooltip title="Mention a source">
            <span>
              <IconButton
                size="small"
                aria-label="Mention a source"
                aria-haspopup="menu"
                aria-expanded={!!mentionMenu}
                disabled={disabled || !chat.ready || !mentions.length || scope === "General"}
                onClick={(event) => setMentionMenu(event.currentTarget)}
              >
                <AddIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Menu
            open={!!mentionMenu}
            anchorEl={mentionMenu}
            onClose={() => setMentionMenu(null)}
            anchorOrigin={{ vertical: "top", horizontal: "left" }}
            transformOrigin={{ vertical: "bottom", horizontal: "left" }}
            slotProps={{
              paper: { sx: { maxWidth: mentionMenu?.parentElement?.clientWidth || 216, maxHeight: "48vh" } },
            }}
          >
            {mentions.map((name) => (
              <MenuItem
                key={name}
                sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}
                onClick={() => mention(name)}
              >
                {name}
              </MenuItem>
            ))}
          </Menu>
          <Button
            size="small"
            aria-label={`Reading scope, ${scope}`}
            aria-haspopup="menu"
            aria-expanded={!!scopeMenu}
            endIcon={<KeyboardArrowDownIcon />}
            title={help[scope]}
            disabled={chat.streaming || !chat.ready}
            sx={{ minWidth: 0, maxWidth: "70%" }}
            onClick={(event) => setScopeMenu(event.currentTarget)}
          >
            <Typography noWrap variant="caption">
              {scope}
            </Typography>
          </Button>
          <Menu
            open={!!scopeMenu}
            anchorEl={scopeMenu}
            onClose={() => setScopeMenu(null)}
            anchorOrigin={{ vertical: "top", horizontal: "left" }}
            transformOrigin={{ vertical: "bottom", horizontal: "left" }}
            slotProps={{ paper: { sx: { maxWidth: scopeMenu?.parentElement?.clientWidth || 216, maxHeight: "55vh" } } }}
          >
            {scopes.map((option) => {
              const unavailable = different && (option === "Current scene" || option === "Selection");
              return (
                <MenuItem
                  key={option}
                  selected={scope === option}
                  disabled={unavailable}
                  sx={{ display: "block", whiteSpace: "normal" }}
                  onClick={() => {
                    setScopeMenu(null);
                    setReview(false);
                    chat.patchSession(session.id, { scope: option });
                  }}
                >
                  <Typography variant="body2">{option}</Typography>
                  <Typography component="div" variant="caption" color="text.secondary">
                    {unavailable ? "Open the original script first." : help[option]}
                  </Typography>
                </MenuItem>
              );
            })}
          </Menu>
          <Box sx={{ flex: 1 }} />
          {deepEstimate && !review && (
            <Tooltip title="Review in depth">
              <span>
                <IconButton size="small" aria-label="Review in depth" disabled={!canSend} onClick={() => setReview(true)}>
                  <SearchIcon />
                </IconButton>
              </span>
            </Tooltip>
          )}
          {chat.streaming ? (
            <Tooltip title="Stop">
              <IconButton size="small" color="primary" aria-label="Stop" onClick={chat.stop}>
                <StopIcon />
              </IconButton>
            </Tooltip>
          ) : (
            <Tooltip title="Send">
              <span>
                <IconButton
                  size="small"
                  color="primary"
                  aria-label="Send"
                  disabled={!canSend || review}
                  sx={{ bgcolor: "action.selected" }}
                  onClick={() => send()}
                >
                  <SendIcon />
                </IconButton>
              </span>
            </Tooltip>
          )}
        </Box>
      </Paper>
      <ChatFooter chat={chat} context={context} config={config} onManage={onManage} />
    </>
  );
}
