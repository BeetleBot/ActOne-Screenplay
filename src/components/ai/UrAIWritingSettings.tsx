import { DesktopSelect } from "../ui/DesktopSelect";
import { SettingsSection } from "../ui/SettingsSection";
import { useEffect, useState } from "react";
import { Box, Button, FormControlLabel, MenuItem, Switch, Typography } from "@mui/material";
import { STORAGE_KEYS } from "../../constants";
import { taskModels } from "../../lib/uraiPreferences";
import { isUrAIDesktop, nativeTransform } from "../../lib/urai";
import { usePromptConfig } from "../../hooks/usePromptConfig";

interface Props {
  endpoint: string;
  models: string[];
  provider: string;
  model: string;
}

export function UrAIWritingSettings({ endpoint, models, provider, model }: Props) {
  const config = usePromptConfig();
  const [preview, setPreview] = useState(() => localStorage.getItem(STORAGE_KEYS.PROMPT_PREVIEW) !== "false");
  const [choices, setChoices] = useState(() => taskModels(endpoint));
  const [test, setTest] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => setChoices(taskModels(endpoint)), [endpoint]);
  useEffect(() => setTest(""), [endpoint, provider, model, config.apiEndpoint, config.apiModel]);

  async function testConnection() {
    setPending(true);
    setTest("");
    try {
      if (!isUrAIDesktop()) throw new Error("Open the desktop app to test your model.");
      const active = provider === "ollama" ? { ...config, model, ollamaUrl: endpoint } : config;
      await nativeTransform(
        active,
        "rephrase",
        [{ id: "test", text: "A light turns on.", kind: "action", speaker: "" }],
        { testConnection: true },
      );
      setTest("The default model responded.");
    } catch (error) {
      setTest(String(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsSection>
      <h3>Writing tools</h3>
      {provider !== "none" && (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" sx={{ flex: 1, overflowWrap: "anywhere" }}>
            Default model · {(provider === "ollama" ? model : config.apiModel) || "Choose a model"}
          </Typography>
          <Button
            size="small"
            variant="outlined"
            disabled={pending || config.provider !== provider}
            title="Send a short sample sentence to the default model"
            onClick={testConnection}
          >
            {pending ? "Testing…" : "Test connection"}
          </Button>
        </Box>
      )}
      {test && (
        <Typography role="status" variant="caption" sx={{ display: "block", mb: 1 }}>
          {test}
        </Typography>
      )}
      {provider === "ollama" &&
        (["rephrase", "translate"] as const).map((task) => {
          const label = task === "rephrase" ? "Rephrase" : "Translation";
          const selected = choices[task] || "";
          return (
            <Box
              key={task}
              sx={{ display: "grid", gridTemplateColumns: "minmax(80px, 32%) minmax(0, 1fr)", alignItems: "center", mb: 1 }}
            >
              <Typography variant="body2">{label}</Typography>
              <DesktopSelect
                size="small"
                displayEmpty
                inputProps={{ "aria-label": label + " model" }}
                value={selected}
                onChange={(event) => {
                  const next = { ...choices, endpoint, [task]: event.target.value };
                  setChoices(next);
                  localStorage.setItem(STORAGE_KEYS.PROMPT_TASK_MODELS, JSON.stringify(next));
                }}
              >
                <MenuItem value="">Use default model</MenuItem>
                {Array.from(new Set([...models, selected]))
                  .filter(Boolean)
                  .map((name) => (
                    <MenuItem value={name} key={name}>
                      {name}
                    </MenuItem>
                  ))}
              </DesktopSelect>
            </Box>
          );
        })}
      <FormControlLabel
        control={
          <Switch
            size="small"
            checked={preview}
            onChange={(_, value) => {
              setPreview(value);
              localStorage.setItem(STORAGE_KEYS.PROMPT_PREVIEW, String(value));
            }}
          />
        }
        label="Preview changes before applying"
      />
      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
        UrAI adjusts the response length and retries smaller passages automatically.
      </Typography>
    </SettingsSection>
  );
}
