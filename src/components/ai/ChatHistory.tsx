import { Box, Button, IconButton, InputBase, Menu, MenuItem, Typography } from "@mui/material";
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import type { ChatSession } from "../../hooks/useAIChat";
import { isUrAIDesktop } from "../../lib/urai";
import { DeleteIcon, MoreHorizIcon, PushPinIcon } from "../Icons";
import { visibleReply } from "./ChatTranscript";
import type { ChatViewProps } from "./ChatView";

async function exportSession(session: ChatSession) {
  const lines = session.turns.map((turn) => {
    const answer = turn.role === "assistant";
    const content = answer && !turn.sourceText ? visibleReply(turn.content) : (turn.display ?? turn.content);
    const label = answer ? "UrAI" : "You";
    const status = turn.status && turn.status !== "completed" ? ` (${turn.status})` : "";
    return `## ${label}${status}\n\n${content}`;
  });
  const content = [`# ${session.title}`, ...lines].join("\n\n");
  const defaultName = "UrAI conversation.md";
  if (isUrAIDesktop()) {
    await invoke("export_markdown", { content, defaultName });
  } else {
    const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = defaultName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

interface HistoryProps extends Pick<ChatViewProps, "chat" | "nameForOrigin"> {
  history: boolean;
  onHistory: (open: boolean) => void;
  onRevoke: () => void;
  canRevoke: boolean;
}

function SessionActions({
  session,
  chat,
  onHistory,
  history,
  onRevoke,
  canRevoke,
}: HistoryProps & { session: ChatSession }) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [rename, setRename] = useState(false);
  const [title, setTitle] = useState(session.title);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <IconButton
        aria-label={history ? `Options for ${session.title}` : "More"}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        disabled={!chat.ready}
        onClick={(e) => setMenu(e.currentTarget)}
      >
        <MoreHorizIcon />
      </IconButton>
      <Menu
        open={!!menu}
        anchorEl={menu}
        onClose={() => setMenu(null)}
        slotProps={{
          paper: { sx: { maxWidth: "min(100vw - 32px, 256px)" } },
        }}
      >
        <MenuItem
          onClick={() => {
            setMenu(null);
            setTitle(session.title);
            setRename(true);
          }}
        >
          Rename
        </MenuItem>
        <MenuItem
          onClick={() => {
            setMenu(null);
            chat.patchSession(session.id, { pinned: !session.pinned });
          }}
        >
          {session.pinned ? "Unpin chat" : "Pin chat"}
        </MenuItem>
        <MenuItem
          disabled={!session.turns.length}
          onClick={() => {
            setMenu(null);
            void exportSession(session).catch(() => setFailed(true));
          }}
        >
          Export Markdown
        </MenuItem>
        {!history && canRevoke && (
          <MenuItem
            onClick={() => {
              setMenu(null);
              onRevoke();
            }}
          >
            Revoke access
          </MenuItem>
        )}
        {!history && (
          <MenuItem
            onClick={() => {
              setMenu(null);
              onHistory(true);
            }}
          >
            Manage history
          </MenuItem>
        )}
      </Menu>
      {rename && (
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            chat.patchSession(session.id, { title: title.trim() });
            setRename(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setRename(false);
            }
          }}
          sx={{
            position: "absolute",
            inset: 0,
            zIndex: 1,
            bgcolor: "background.paper",
            display: "flex",
            alignItems: "center",
            gap: 0.25,
            px: 0.5,
          }}
        >
          <InputBase
            autoFocus
            inputProps={{ "aria-label": "Conversation title", maxLength: 160 }}
            onFocus={(event) => event.target.select()}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            sx={{ fontSize: 12, flex: 1, minWidth: 0, px: 0.5, border: 1, borderColor: "primary.main" }}
          />
          <Button size="small" type="submit" disabled={!title.trim()}>
            Save
          </Button>
          <Button size="small" onClick={() => setRename(false)}>
            Cancel
          </Button>
        </Box>
      )}
      {failed && (
        <Button role="alert" color="error" size="small" onClick={() => setFailed(false)}>
          Export failed. Dismiss
        </Button>
      )}
    </>
  );
}

export function ChatTitle(props: HistoryProps & { anchor: string; activeScript: string; onFocus: () => void }) {
  const session = props.chat.activeSession;
  return (
    <Box sx={{ px: 1.5, py: 0.5, borderBottom: 1, borderColor: "divider" }}>
      <Box sx={{ display: "flex", alignItems: "center", position: "relative" }}>
        <Button
          size="small"
          color="inherit"
          sx={{ justifyContent: "start", flex: 1, minWidth: 0, ml: -0.75, textAlign: "left" }}
          aria-label="Open conversations"
          onClick={() => props.onHistory(true)}
          title={session?.title}
        >
          {session?.pinned && <PushPinIcon sx={{ mr: 0.5 }} />}
          <Typography noWrap variant="body2" sx={{ fontSize: 13, fontWeight: 600 }}>
            {session?.title || "Opening conversations…"}
          </Typography>
        </Button>
        {session && <SessionActions key={session.id} {...props} session={session} />}
      </Box>
      {session && (
        <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: 0.5 }}>
          <Typography variant="caption" noWrap title={props.anchor} color="text.secondary" sx={{ maxWidth: "100%", fontSize: 11, pb: 0.5 }}>
            {props.anchor} · {session.scope}
          </Typography>
          {props.anchor !== props.activeScript && (
            <Button size="small" onClick={props.onFocus}>
              Open original
            </Button>
          )}
        </Box>
      )}
    </Box>
  );
}

export function ChatHistory(props: HistoryProps) {
  const { chat, nameForOrigin, onHistory } = props;
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState<ChatSession>();
  const groups = new Map<string, ChatSession[]>();
  const filter = query.trim().toLocaleLowerCase();
  const sorted = [...chat.sessions].sort(
    (a, b) => Number(!!b.pinned) - Number(!!a.pinned) || (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt),
  );
  for (const session of sorted) {
    const title = nameForOrigin(session.origin);
    if (
      filter &&
      ![session.title, title, ...session.turns.map((t) => t.content)].some((value) =>
        value.toLocaleLowerCase().includes(filter),
      )
    )
      continue;
    const group = session.pinned ? "Pinned chats" : session.scope === "Entire project" ? "Entire project" : title;
    const entries = groups.get(group) ?? [];
    entries.push(session);
    groups.set(group, entries);
  }
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, p: 1 }}>
      <InputBase
        autoFocus
        placeholder="Search history…"
        inputProps={{ "aria-label": "Search history" }}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        sx={{
          px: 1,
          fontSize: 12,
          border: 1,
          borderColor: "divider",
          "&:focus-within": { borderColor: "primary.main" },
        }}
      />
      <Box sx={{ overflowY: "auto", flex: 1, minHeight: 0, scrollbarGutter: "stable" }}>
        {!groups.size && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 1 }}>
            No chats found. Try another word.
          </Typography>
        )}
        {[...groups].map(([label, sessions]) => (
          <Box key={label}>
            <Typography
              component="h3"
              variant="caption"
              color="text.secondary"
              sx={{ fontWeight: 600, mt: 1.5, mb: 0.5, px: 0.75, overflowWrap: "anywhere" }}
            >
              {label}
            </Typography>
            {sessions.map((session) => (
              <Box
                key={session.id}
                sx={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  bgcolor: session.id === chat.activeSessionId ? "action.selected" : undefined,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Button
                  size="small"
                  color="inherit"
                  sx={{ flex: 1, minWidth: 0, display: "block", textAlign: "left" }}
                  title={session.title}
                  onClick={() => {
                    chat.selectSession(session.id);
                    onHistory(false);
                  }}
                >
                  <Typography component="div" noWrap variant="body2">
                    {session.title}
                  </Typography>
                  <Typography component="div" noWrap variant="caption" color="text.secondary">
                    {nameForOrigin(session.origin)} · {session.scope}
                    {session.draft ? " · Draft" : ""}
                  </Typography>
                </Button>
                <SessionActions {...props} session={session} />
                <IconButton aria-label={`Delete chat: ${session.title}`} onClick={() => setTarget(session)}>
                  <DeleteIcon />
                </IconButton>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
      {target && (
        <Box
          role="alertdialog"
          aria-labelledby="urai-delete"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setTarget(undefined);
              onHistory(false);
            }
          }}
          sx={{ p: 1, border: 1, borderColor: "divider", bgcolor: "background.paper" }}
        >
          <Typography id="urai-delete" variant="subtitle2">
            Delete conversation?
          </Typography>
          <Typography noWrap variant="body2" title={target.title}>
            {target.title}
          </Typography>
          <Button
            autoFocus
            size="small"
            onClick={() => {
              setTarget(undefined);
              onHistory(false);
            }}
          >
            Cancel
          </Button>
          <Button
            size="small"
            color="error"
            onClick={() => {
              chat.deleteSession(target.id);
              setTarget(undefined);
              onHistory(false);
            }}
          >
            Delete chat
          </Button>
        </Box>
      )}
    </Box>
  );
}
