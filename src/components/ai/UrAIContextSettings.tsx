import { DesktopSelect } from "../ui/DesktopSelect";
import { SettingsSection } from "../ui/SettingsSection";
import { useState } from "react";
import { Box, Button, MenuItem, TextField, Typography } from "@mui/material";
import { usePromptConfig, type PromptConfig } from "../../hooks/usePromptConfig";
import {
  MAX_CONTEXT,
  MIN_CONTEXT,
  refreshChatContext,
  selectChatModel,
  setChatContext,
  useChatBudget,
  useChatConfig,
  validContext,
} from "../../lib/uraiBudget";
import { isUrAIDesktop, providerConfig } from "../../lib/urai";

const presets = [4096, 8192, 16384, 32768];

export function UrAIContextSettings() {
  const defaults = usePromptConfig();
  const config = useChatConfig(defaults);
  if (defaults.provider === "none") return null;
  const { model, endpoint } = providerConfig(config);
  return <ContextChoice key={JSON.stringify([config.provider, endpoint, model])} config={config} />;
}

function ContextChoice({ config }: { config: PromptConfig }) {
  const budget = useChatBudget(config);
  const { model } = providerConfig(config);
  const [custom, setCustom] = useState(false);
  const [value, setValue] = useState(String(budget.override ?? budget.limit));
  const [status, setStatus] = useState("");
  const mode =
    custom || (budget.override && !presets.includes(budget.override)) ? "custom" : String(budget.override || "auto");
  const ceiling = Math.min(MAX_CONTEXT, budget.advertised ?? MAX_CONTEXT);
  const valid = validContext(Number(value), ceiling);

  function save(size?: number) {
    try {
      setChatContext(config, size);
      setStatus("");
    } catch {
      setStatus("Could not save this context size. Try Auto.");
    }
  }

  return (
    <SettingsSection>
      <h3>Chat</h3>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}>
        <Typography variant="body2" sx={{ flex: 1, overflowWrap: "anywhere" }}>
          {model || "Choose a chat model"}
        </Typography>
        <Button variant="outlined" size="small" onClick={() => selectChatModel(null)}>
          Use default model
        </Button>
      </Box>
      {!!model && (
        <>
          <Box
            sx={{ display: "grid", gridTemplateColumns: "minmax(80px, 32%) minmax(0, 1fr)", alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}
          >
            <Typography component="label" id="chat-context-label" htmlFor="chat-context" variant="body2">
              Chat context
            </Typography>
            <DesktopSelect
              size="small"
              id="chat-context"
              labelId="chat-context-label"
              value={mode}
              onChange={(e) => {
                const next = e.target.value;
                setCustom(next === "custom");
                if (next !== "custom") save(next === "auto" ? undefined : Number(next));
                else setValue(String(budget.override ?? budget.limit));
              }}
            >
              <MenuItem value="auto">Auto</MenuItem>
              {presets.map((size) => (
                <MenuItem key={size} value={size} disabled={size > ceiling}>
                  {size / 1024}K
                </MenuItem>
              ))}
              <MenuItem value="custom">Custom</MenuItem>
            </DesktopSelect>
          </Box>
          {mode === "custom" && (
            <Box sx={{ display: "flex", alignItems: "start", gap: 1, mb: 1 }}>
              <TextField
                size="small"
                type="number"
                value={value}
                error={!valid}
                slotProps={{
                  htmlInput: { "aria-label": "Custom chat tokens", min: MIN_CONTEXT, max: ceiling, step: 1 },
                }}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && valid) save(Number(value));
                }}
                helperText={valid ? "Tokens" : `Enter ${MIN_CONTEXT} to ${ceiling} tokens.`}
              />
              <Button variant="outlined" size="small" disabled={!valid} onClick={() => save(Number(value))}>
                Apply
              </Button>
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
            {budget.limit.toLocaleString()} tokens per request{budget.estimated ? " (estimate)" : ""} ·{" "}
            {budget.output.toLocaleString()} reserved for the reply.
            {budget.advertised && ` Model maximum ${budget.advertised.toLocaleString()}.`}
            {budget.loaded && ` Loaded with ${budget.loaded.toLocaleString()}.`}
            {budget.requiresReload && " Ollama may reload the model when you send."}
            {budget.override && budget.limit < budget.override && " UrAI reduced the requested size to fit."}
          </Typography>
          {isUrAIDesktop() && (
            <Button
              size="small"
              disabled={status === "Checking…"}
              title={
                config.provider === "ollama"
                  ? "Read model details without loading the model"
                  : "Request the model list using this API’s saved credentials"
              }
              onClick={async () => {
                setStatus("Checking…");
                try {
                  const details = await refreshChatContext(config, config.provider === "openai-compatible");
                  setStatus(
                    details?.advertised || details?.loaded
                      ? "Capacity refreshed."
                      : "This provider did not report a context size.",
                  );
                } catch {
                  setStatus("Check the provider address, model and connection.");
                }
              }}
            >
              Check capacity
            </Button>
          )}
          {status && (
            <Typography variant="caption" role="status">
              {status}
            </Typography>
          )}
        </>
      )}
    </SettingsSection>
  );
}
