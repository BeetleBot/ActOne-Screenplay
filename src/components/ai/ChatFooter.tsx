import { Box, Button, ListSubheader, Menu, MenuItem, Popover, Typography } from "@mui/material";
import { useState } from "react";
import { fetchModels } from "../../hooks/usePromptConfig";
import { useApiList } from "../../hooks/useApiList";
import { estimateUrAITokens } from "../../lib/urai";
import { selectChatModel } from "../../lib/uraiBudget";
import { KeyboardArrowDownIcon } from "../Icons";
import type { ChatViewProps } from "./ChatView";

type FooterProps = Pick<ChatViewProps, "chat" | "config" | "context" | "onManage">;

function ModelPicker({ chat, config, onManage }: Omit<FooterProps, "context">) {
  const entries = useApiList();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [models, setModels] = useState<string[]>();
  const [error, setError] = useState("");
  const activeApi = entries.find((entry) => entry.endpoint === config.apiEndpoint && entry.model === config.apiModel);
  const label =
    config.provider === "ollama" ? config.model : config.provider === "openai-compatible" ? config.apiModel : "";
  const choose = (choice: Parameters<typeof selectChatModel>[0]) => {
    setMenu(null);
    try {
      selectChatModel(choice);
      setError("");
    } catch {
      setError("Could not save the chat model. Check local storage.");
    }
  };
  const load = () => {
    setModels(undefined);
    void fetchModels("ollama")
      .then(setModels)
      .catch(() => setModels([]));
  };
  return (
    <>
      <Button
        size="small"
        aria-label={label ? `Choose model, current model ${label}` : "Choose model"}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        title={label}
        disabled={chat.streaming}
        endIcon={<KeyboardArrowDownIcon />}
        onClick={(event) => {
          setMenu(event.currentTarget);
          load();
        }}
        sx={{
          flex: 1,
          minWidth: 0,
          justifyContent: "start",
          textTransform: "none",
          "& .MuiButton-endIcon": { flexShrink: 0 },
        }}
      >
        <Typography variant="caption" noWrap>
          {label || "Choose model"}
        </Typography>
      </Button>
      {error && (
        <Typography role="alert" variant="caption" color="error">
          {error}
        </Typography>
      )}
      <Menu
        anchorEl={menu}
        open={!!menu}
        onClose={() => setMenu(null)}
        anchorOrigin={{ vertical: "top", horizontal: "left" }}
        transformOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              maxWidth: menu?.parentElement?.clientWidth || 230,
              maxHeight: "min(344px, 56vh)",
              mt: -0.5,
              overflowWrap: "anywhere",
              "& li": { whiteSpace: "normal" },
            },
          },
        }}
      >
        <MenuItem onClick={() => choose(null)}>Use default model</MenuItem>
        {!!entries.length && <ListSubheader>Configured providers</ListSubheader>}
        {entries.map((entry) => (
          <MenuItem
            key={entry.id}
            selected={config.provider === "openai-compatible" && entry.id === activeApi?.id}
            onClick={() => choose(entry)}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2">{entry.name}</Typography>
              <Typography component="div" variant="caption" color="text.secondary">
                {entry.model}
              </Typography>
            </Box>
          </MenuItem>
        ))}
        <ListSubheader>Ollama</ListSubheader>
        {!models?.length && (
          <MenuItem disabled>{models ? "Ollama offline or no models installed" : "Loading models…"}</MenuItem>
        )}
        {models?.length === 0 && <MenuItem onClick={load}>Try again</MenuItem>}
        {[...new Set(models)].map((model) => (
          <MenuItem
            key={model}
            selected={config.provider === "ollama" && model === config.model}
            onClick={() => choose(model)}
          >
            {model}
          </MenuItem>
        ))}
        <MenuItem
          divider
          onClick={() => {
            setMenu(null);
            onManage();
          }}
        >
          Manage models
        </MenuItem>
      </Menu>
    </>
  );
}

function ContextMeter({ chat, config, context, onManage }: FooterProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const draft = estimateUrAITokens(chat.activeSession?.draft ?? "");
  const last = [...chat.turns]
    .reverse()
    .find((turn) => turn.role === "assistant" && !turn.sourceText && turn.status === "completed");
  const percent = Math.ceil((100 * draft) / context.usable);
  const label = `~${percent}% context`;
  return (
    <>
      <Button
        size="small"
        aria-label={`${label} for draft. Context details`}
        aria-expanded={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          position: "relative",
          whiteSpace: "nowrap",
          fontSize: 11,
          fontWeight: 500,
          pb: 0.5,
          "&::after": {
            position: "absolute",
            content: '""',
            bottom: 0,
            left: 0,
            height: 2,
            width: `${Math.min(100, percent)}%`,
            bgcolor: "primary.main",
            transition: "width var(--duration-smooth) var(--ease-glide)",
          },
        }}
      >
        {label}
      </Button>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "bottom", horizontal: "right" }}
        slotProps={{
          paper: {
            sx: {
              width: Math.min(anchor?.parentElement?.clientWidth || 230, 320),
              maxHeight: "60vh",
              p: 1.5,
              overflowWrap: "anywhere",
            },
          },
        }}
      >
        <Typography variant="subtitle2">Next question</Typography>
        <Typography variant="body2" color="text.secondary">
          Draft only · ~{draft} of {context.usable} available input tokens. History and excerpts use the remaining space
          at send time.
        </Typography>
        <Box
          component="dl"
          sx={{
            my: 1,
            typography: "caption",
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: 0.5,
            "& dd": { m: 0, textAlign: "right" },
          }}
        >
          <dt>Advertised maximum</dt>
          <dd>{context.advertised ?? "Unknown"}</dd>
          {config.provider === "ollama" && (
            <>
              <dt>Loaded</dt>
              <dd>{context.loaded ?? "Unknown"}</dd>
            </>
          )}
          <dt>Preference</dt>
          <dd>{context.override ?? "Auto"}</dd>
          <dt>Effective limit{context.estimated ? " (estimate)" : ""}</dt>
          <dd>{context.limit}</dd>
          <dt>Reserved for reply</dt>
          <dd>{context.output}</dd>
          <dt>Safety margin</dt>
          <dd>{context.safety}</dd>
        </Box>
        {context.requiresReload && <Typography variant="body2">Ollama may reload this model on send.</Typography>}
        {last && (
          <Box sx={{ borderTop: 1, borderColor: "divider", pt: 1, typography: "caption" }}>
            <Typography variant="subtitle2">Last reply</Typography>
            {last.model}
            {last.estimatedInput != null && <div>Estimated input · {last.estimatedInput}</div>}
            <div>Reported input · {last.inputTokens ?? "Unavailable"}</div>
            {last.contextLimit && <div>Limit · {last.contextLimit}</div>}
            {last.reservedOutput && <div>Reserved for reply · {last.reservedOutput}</div>}
          </Box>
        )}
        <Button
          size="small"
          onClick={() => {
            setAnchor(null);
            onManage();
          }}
        >
          Context settings
        </Button>
      </Popover>
    </>
  );
}

export function ChatFooter(props: FooterProps) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, px: 1.5, py: 0.75, color: "text.secondary" }}>
      <ModelPicker chat={props.chat} config={props.config} onManage={props.onManage} />
      <ContextMeter {...props} />
    </Box>
  );
}
