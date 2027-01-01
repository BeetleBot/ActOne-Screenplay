import { Box, Button, IconButton, Tooltip, Typography } from "@mui/material";
import { memo, useLayoutEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatTurn } from "../../hooks/useAIChat";
import type { UrAISceneRef } from "../../lib/uraiSources";
import { copyToClipboard } from "../../utils/clipboard";
import { ArrowDownwardIcon, ChevronRightIcon, ContentCopyIcon, EditIcon, PushPinIcon, RestartAltIcon } from "../Icons";
import type { ChatViewProps } from "./ChatView";

// Older transcripts can include inline tool calls. A partially streamed marker
// must stay hidden until it can be distinguished from ordinary answer text.
export function visibleReply(raw: string, running = false) {
  let text = raw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "");
  if (running) text = text.replace(/<(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/i, "");
  const visible: string[] = [];
  let protocol = false;
  let fence = false;
  for (const line of text.split("\n")) {
    if (/^\s*\{\s*"tool"\s*:/i.test(line)) {
      fence = /^\s*\x60{3}(?:json)?\s*$/i.test(visible.at(-1) ?? "");
      if (fence) visible.pop();
      while (visible.length && !visible.at(-1)?.trim()) visible.pop();
      if (/^[ #*_\x60]*(?:scene[- ]read|tool[- ]call(?:ing)?)[ *_\x60:]*$/i.test(visible.at(-1) ?? "")) visible.pop();
      protocol = true;
    }
    if (protocol) {
      if (fence ? /^\s*\x60{3}\s*$/.test(line) : /}\s*$/.test(line)) protocol = false;
      continue;
    }
    visible.push(line);
  }
  if (running) {
    const tail = visible.at(-1)?.trim().replaceAll(/\s/g, "") ?? "";
    if (['{"tool":', "<think>", "```json"].some((marker) => marker.startsWith(tail.toLowerCase()))) visible.pop();
  }
  return visible.join("\n").trim();
}

const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      components={{
        img: ({ alt }) => <span>{alt || "Image"}</span>,
        a: ({ href, children }) =>
          /^https?:\/\//i.test(href ?? "") ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ) : (
            <span>{children}</span>
          ),
      }}
    >
      {text}
    </ReactMarkdown>
  );
});

// Keep unfinished Markdown plain. A blank line outside code fences closes a
// block, so new text usually changes only the final paragraph.
function Reply({ content, running }: { content: string; running: boolean }) {
  const text = visibleReply(content, running);
  const blocks: string[] = [];
  let tail = "";
  if (running) {
    let fence = "";
    for (const line of text.split("\n")) {
      const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1];
      if (marker) {
        if (!fence) fence = marker;
        else if (marker.startsWith(fence) && line.trim() === marker) fence = "";
      }
      if (!line && !fence) {
        if (tail) blocks.push(tail);
        tail = "";
      } else tail += (tail ? "\n" : "") + line;
    }
  }
  return (
    <Box
      sx={{
        whiteSpace: "normal",
        "& p, & ul, & ol, & pre, & blockquote": { my: 1 },
        "& > :first-child": { mt: 0 },
        "& > :last-child": { mb: 0 },
        "& ul, & ol": { pl: 2.25 },
        "& li + li": { mt: 0.5 },
        "& li::marker": { color: "text.secondary" },
        "& h1, & h2, & h3, & h4": { fontSize: "1.05em", mt: 1.5, mb: 0.5 },
        "& pre": { overflowX: "auto", bgcolor: "action.hover", p: 1 },
        "& table": { display: "block", overflowX: "auto", borderCollapse: "collapse" },
        "& th, & td": { border: 1, borderColor: "divider", px: 1 },
        "& a": { color: "primary.main" },
      }}
    >
      {running ? (
        <>
          {blocks.map((block, index) => (
            <Markdown key={index} text={block} />
          ))}
          <Box
            sx={{
              whiteSpace: "pre-wrap",
              "&::after": {
                content: '""',
                display: "inline-block",
                width: "0.35em",
                height: "0.85em",
                ml: "2px",
                bgcolor: "text.secondary",
                animation: "actone-pulse var(--duration-breathe) infinite",
              },
            }}
          >
            {tail}
          </Box>
        </>
      ) : (
        <Markdown text={text} />
      )}
    </Box>
  );
}

function ChatSources({ sources, onSource }: { sources: UrAISceneRef[]; onSource: ChatViewProps["onSource"] }) {
  const [expanded, setExpanded] = useState(false);
  const refs = [
    ...new Map(
      sources.map((ref) => [JSON.stringify([ref.fileId, ref.kind, ref.passageId, ref.id, ref.startLine]), ref]),
    ).values(),
  ];
  const scenes = refs.filter((ref) => !ref.kind || ref.kind.toLowerCase() === "scene").length;
  const multipleFiles = new Set(refs.map((ref) => ref.fileId ?? ref.fileName)).size > 1;
  const summary = [
    scenes && `${scenes} scene${scenes === 1 ? "" : "s"}`,
    scenes < refs.length && `${refs.length - scenes} other source${refs.length - scenes === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" and ");
  return (
    <Box sx={{ mt: 1 }}>
      {refs.length > 1 && (
        <Button
          size="small"
          color="inherit"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          sx={{ color: "text.secondary", gap: 0.5, ml: -0.75 }}
        >
          <ChevronRightIcon sx={{ transform: expanded ? "rotate(90deg)" : "none" }} />
          Reviewed {summary}
        </Button>
      )}
      {(expanded || refs.length === 1) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
          {refs.map((ref, index) => {
            const scene = !ref.kind || ref.kind.toLowerCase() === "scene";
            const label = scene
              ? `Scene ${ref.label}`
              : [ref.kind, ref.heading || ref.label].filter(Boolean).join(" · ");
            return (
              <Button
                key={index}
                size="small"
                color="inherit"
                title={[ref.fileName, ref.heading].filter(Boolean).join(" · ")}
                aria-label={refs.length > 1 && ref.fileName ? label + " · " + ref.fileName : label}
                sx={{
                  maxWidth: "100%",
                  textAlign: "left",
                  overflowWrap: "anywhere",
                  bgcolor: "action.hover",
                  "&:hover": { bgcolor: "action.selected" },
                }}
                onClick={() => onSource(ref)}
              >
                {multipleFiles && ref.fileName && (
                  <Box component="span" sx={{ color: "text.secondary", mr: 0.5 }}>
                    {ref.fileName.split("/").at(-1)?.replace(/\.(fountain|md|excalidraw)$/i, "")} ·
                  </Box>
                )}
                {label}
              </Button>
            );
          })}
        </Box>
      )}
    </Box>
  );
}

interface TurnProps {
  turn: ChatTurn;
  running: boolean;
  disabled: boolean;
  onEdit: (id: number) => void;
  onRegenerate: (id: number) => void;
  onSource: ChatViewProps["onSource"];
  onPin: (id: number) => void;
}

const ChatMessage = memo(function ChatMessage({
  turn,
  running,
  disabled,
  onEdit,
  onSource,
  onPin,
  onRegenerate,
}: TurnProps) {
  const [copied, setCopied] = useState("");
  const user = turn.role === "user";
  const text = turn.display ?? turn.content;
  const complete = !turn.status || turn.status === "completed";
  const copy = async () => {
    const ok = await copyToClipboard(user || turn.sourceText ? text : visibleReply(text));
    setCopied(ok ? "Copied" : "Copy failed. Select the text and copy it manually.");
  };
  return (
    <Box
      component="article"
      className="urai-chat-message"
      sx={{
        alignSelf: user ? "flex-end" : "stretch",
        maxWidth: user ? "88%" : "100%",
        px: user ? 1.5 : 1,
        pt: 1,
        pb: 0.5,
        bgcolor: user ? "action.selected" : "transparent",
        overflowWrap: "anywhere",
        typography: "body2",
        fontSize: 13,
        lineHeight: 1.55,
      }}
    >
      {!user && (
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", mb: 0.75 }}>
          <Typography
            component="span"
            variant="caption"
            color="text.secondary"
            sx={{
              px: 0.75,
              bgcolor: "action.hover",
              fontWeight: 600,
              fontSize: 11,
              lineHeight: "18px",
            }}
          >
            UrAI
          </Typography>
          {turn.model && (
            <Box
              component="details"
              sx={{ ml: "auto", minWidth: 0, color: "text.secondary", typography: "caption", "& summary": { cursor: "pointer" } }}
            >
              <summary>Details</summary>
              {[turn.provider, turn.model].filter(Boolean).join(" · ")}
              {turn.estimatedInput != null && <div>Estimated input · {turn.estimatedInput}</div>}
              {turn.inputTokens != null && <div>Reported input · {turn.inputTokens}</div>}
              {turn.requestCount != null && <div>Requests · {turn.requestCount}</div>}
              {turn.tokens != null && <div>{turn.tokens} output tokens</div>}
            </Box>
          )}
        </Box>
      )}
      {user || turn.sourceText ? (
        <Box sx={{ whiteSpace: "pre-wrap" }}>{text}</Box>
      ) : (
        <Reply content={text} running={running} />
      )}
      {turn.status === "cancelled" && (
        <Typography variant="caption" color="text.secondary">
          Stopped
        </Typography>
      )}
      {turn.status === "failed" && (
        <Typography variant="caption" color="error">
          Reply failed
        </Typography>
      )}
      {!!turn.toolCalls?.length && (
        <Box
          component="details"
          sx={{ mt: 0.5, typography: "caption", color: "text.secondary", "& summary": { cursor: "pointer" } }}
        >
          <summary>Activity</summary>
          {turn.toolCalls.map((call) => (
            <div key={call.id}>{call.result || call.status}</div>
          ))}
        </Box>
      )}
      {!!turn.sources?.length && <ChatSources sources={turn.sources} onSource={onSource} />}
      {!running && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25, mt: 0.5, justifyContent: user ? "flex-end" : "flex-start" }}>
          {text && (
            <Tooltip title="Copy">
              <IconButton size="small" aria-label="Copy" onClick={copy}>
                <ContentCopyIcon />
              </IconButton>
            </Tooltip>
          )}
          {user ? (
            <Tooltip title="Edit">
              <span>
                <IconButton size="small" aria-label="Edit" disabled={disabled} onClick={() => onEdit(turn.id)}>
                  <EditIcon />
                </IconButton>
              </span>
            </Tooltip>
          ) : (
            <>
              <Tooltip title="Regenerate">
                <span>
                  <IconButton size="small" aria-label="Regenerate" disabled={disabled} onClick={() => onRegenerate(turn.id)}>
                    <RestartAltIcon />
                  </IconButton>
                </span>
              </Tooltip>
              {complete && text && (
                <Tooltip title={turn.pinned ? "Unpin idea" : "Pin idea"}>
                  <IconButton
                    size="small"
                    aria-label={turn.pinned ? "Unpin idea" : "Pin idea"}
                    aria-pressed={!!turn.pinned}
                    sx={{ bgcolor: turn.pinned ? "action.selected" : undefined }}
                    onClick={() => onPin(turn.id)}
                  >
                    <PushPinIcon />
                  </IconButton>
                </Tooltip>
              )}
            </>
          )}
          <Typography role="status" variant="caption">
            {copied}
          </Typography>
        </Box>
      )}
    </Box>
  );
});

interface TranscriptProps extends Pick<ChatViewProps, "chat" | "onSource"> {
  onEdit: TurnProps["onEdit"];
  onRegenerate: TurnProps["onRegenerate"];
  onStarter: (question: string) => void;
  positions: Map<string, number>;
  disabled: boolean;
}

export function ChatTranscript({
  chat,
  onSource,
  onEdit,
  onRegenerate,
  onStarter,
  positions,
  disabled,
}: TranscriptProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const messages = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [jump, setJump] = useState(false);
  const id = chat.activeSession.id;
  useLayoutEffect(() => {
    const area = viewport.current!;
    const saved = positions.get(id);
    follow.current = saved === undefined;
    area.scrollTop = saved ?? area.scrollHeight;
    setJump(!follow.current);
    const resize = new ResizeObserver(() => {
      if (follow.current) area.scrollTop = area.scrollHeight;
    });
    resize.observe(messages.current!);
    resize.observe(area);
    return () => {
      if (follow.current) positions.delete(id);
      else positions.set(id, area.scrollTop);
      resize.disconnect();
    };
  }, [id, positions]);
  const starters =
    chat.activeSession.scope === "General"
      ? ["Give me five ideas for a chase.", "How can I build suspense without dialogue?"]
      : [
          "What does the opening promise?",
          "Where could the stakes be higher?",
          "What changes if the ending is a secret?",
        ];
  return (
    <>
      <Box
        ref={viewport}
        onScroll={(event) => {
          const area = event.currentTarget;
          follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 32;
          setJump(!follow.current);
        }}
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          scrollbarGutter: "stable",
          overscrollBehavior: "contain",
          overflowAnchor: "none",
        }}
      >
        <Box
          ref={messages}
          sx={{ p: 1.5, mx: "auto", maxWidth: 640, display: "flex", flexDirection: "column", gap: 1.5 }}
        >
          {chat.ready && !chat.turns.length && (
            <Box sx={{ mx: "auto", mt: 2, maxWidth: 280 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Talk through your screenplay
              </Typography>
              {starters.map((question) => (
                <Button
                  key={question}
                  size="small"
                  sx={{ display: "block", textAlign: "left" }}
                  onClick={() => onStarter(question)}
                >
                  {question}
                </Button>
              ))}
            </Box>
          )}
          {chat.ready &&
            chat.turns.map((turn, index) => (
              <ChatMessage
                key={turn.id}
                turn={turn}
                running={chat.streaming && index === chat.turns.length - 1 && turn.role === "assistant"}
                disabled={disabled || chat.streaming}
                onEdit={onEdit}
                onRegenerate={onRegenerate}
                onSource={onSource}
                onPin={chat.togglePin}
              />
            ))}
        </Box>
      </Box>
      {jump && (
        <Button
          size="small"
          startIcon={<ArrowDownwardIcon />}
          sx={{ alignSelf: "center" }}
          onClick={() => {
            follow.current = true;
            if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
            setJump(false);
          }}
        >
          Jump to latest
        </Button>
      )}
    </>
  );
}
