import { DesktopSelect } from "../ui/DesktopSelect";
import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { TitleBar } from "../TitleBar";
import {
  categories,
  initialOptions,
  labels,
  selectionCounts,
  tones,
  type TranslationData,
  type WindowAction,
} from "./document";
import { translationActive, translationPercent } from "../../utils/translationProgress";
import type { TranslationJob } from "../../context/UIContext";

interface Props {
  data: TranslationData;
  send: (action: WindowAction) => void;
  embedded?: boolean;
}
const heading = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: ".04em",
  textTransform: "uppercase",
  color: "text.secondary",
};
const footer = {
  px: 2,
  py: 1.25,
  gap: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  flexWrap: "wrap",
  borderTop: "1px solid",
  borderColor: "divider",
};
const body = {
  px: 2,
  py: 1.5,
  gap: 1,
  minHeight: 0,
  flex: 1,
  justifyContent: "space-between",
  "@media(max-height:640px)": {
    gap: 0.5,
    py: 0.75,
    "& .MuiInputBase-root": { fontSize: 12 },
    "& .MuiOutlinedInput-input": { py: 0.6 },
    "& .MuiCheckbox-root": { p: 0.25 },
  },
};
const clamp = {
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: 2,
  overflow: "hidden",
  overflowWrap: "anywhere",
};
const row = {
  display: "grid",
  gridTemplateColumns: "142px minmax(0, 1fr)",
  alignItems: "center",
  minHeight: 32,
  gap: 1,
};
const box = { border: "1px solid", borderColor: "divider", p: 1.5, bgcolor: "background.paper" };
function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .slice(s >= 3600 ? 0 : 1)
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function Setup({ data, send }: Props) {
  const [options, set] = useState(() => initialOptions(data));
  const [named, rename] = useState(false);
  const { lang, filename, selectedModelId, elements } = options;
  const model = data.models.find((m) => m.id === selectedModelId);
  const { scenes, lines } = selectionCounts(data.counts, elements);
  const change = (patch: Partial<typeof options>) => set((prev) => ({ ...prev, ...patch }));
  return (
    <>
      <Stack sx={body}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "142px minmax(0,1fr)",
            alignItems: "center",
            rowGap: 0.875,
            columnGap: 1,
            "& .MuiTypography-body2": { fontSize: 13 },
            "& .MuiInputBase-root": { fontSize: 13 },
            "& .MuiSelect-select, & input": { py: 0.875 },
          }}
        >
          <Typography variant="body2">Source script</Typography>
          <Typography noWrap title={data.source} sx={{ fontSize: 14, fontWeight: 600 }}>
            {data.source}
          </Typography>
          <Typography id="translation-language" variant="body2">
            Target language
          </Typography>
          <DesktopSelect
            labelId="translation-language"
            size="small"
            value={lang}
            onChange={(e) =>
              change({ lang: e.target.value, ...(!named ? { filename: data.source + "-" + e.target.value } : {}) })
            }
          >
            {data.languages.map((l) => (
              <MenuItem key={l} value={l}>
                {l}
              </MenuItem>
            ))}
          </DesktopSelect>
          <Typography id="translation-model" variant="body2">
            Translation model
          </Typography>
          <DesktopSelect
            labelId="translation-model"
            size="small"
            value={model ? selectedModelId : ""}
            onChange={(e) => change({ selectedModelId: e.target.value })}
          >
            {data.models.map((m) => (
              <MenuItem key={m.id} value={m.id}>
                {m.name}
              </MenuItem>
            ))}
          </DesktopSelect>
          <Typography variant="caption" noWrap color="text.secondary" sx={{ gridColumn: 2, mt: -0.75 }}>
            {model?.destination || "Choose an available translation model."}
          </Typography>
          <Typography component="label" htmlFor="translation-filename" variant="body2">
            New script name
          </Typography>
          <TextField
            id="translation-filename"
            size="small"
            value={filename}
            onChange={(e) => {
              rename(true);
              change({ filename: e.target.value });
            }}
          />
        </Box>
        <Box>
          <Box sx={{ ...row, minHeight: 24 }}>
            <Typography sx={heading}>Translate</Typography>
            <Typography sx={heading}>Style</Typography>
          </Box>
          {categories.map((key) => (
            <Box key={key} sx={{ ...row, borderTop: "1px solid", borderColor: "divider", py: 0.25 }}>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Checkbox
                    size="small"
                    sx={{ p: 0.5, mr: 0.5 }}
                    checked={elements[key]}
                    onChange={(_, v) => change({ elements: { ...elements, [key]: v } })}
                  />
                }
                label={labels[key]}
              />
              {elements[key] ? (
                <DesktopSelect
                  size="small"
                  inputProps={{ "aria-label": labels[key] + " style" }}
                  value={options.tones[key]}
                  onChange={(e) => change({ tones: { ...options.tones, [key]: e.target.value } })}
                >
                  {tones[key].map((t) => (
                    <MenuItem key={t} value={t}>
                      {t}
                    </MenuItem>
                  ))}
                </DesktopSelect>
              ) : (
                <Typography variant="caption" color="text.secondary">
                  Keep original
                </Typography>
              )}
            </Box>
          ))}
        </Box>
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            columnGap: 1,
            "& .MuiFormControlLabel-root": { ml: 0, mr: 1 },
            "& .MuiCheckbox-root": { p: 0.5, mr: 0.5 },
          }}
        >
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={options.preserveNames}
                onChange={(_, v) => change({ preserveNames: v })}
              />
            }
            label="Keep character names"
          />
          <FormControlLabel
            control={<Checkbox size="small" checked={options.mixed} onChange={(_, v) => change({ mixed: v })} />}
            label="Keep mixed-language dialogue"
          />
        </Box>
        <TextField
          size="small"
          multiline
          rows={2}
          placeholder="Additional instructions (optional)"
          slotProps={{ htmlInput: { "aria-label": "Custom Instructions (optional)" } }}
          value={options.customInstruction}
          onChange={(e) => change({ customInstruction: e.target.value })}
        />
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600 }} aria-live="polite">
            {lines} {lines === 1 ? "element" : "elements"} in {scenes} {scenes === 1 ? "scene" : "scenes"}
          </Typography>
          {data.error ? (
            <Typography role="alert" variant="caption" color="error" sx={clamp}>
              {data.error}
            </Typography>
          ) : (
            <Typography variant="caption" color="text.secondary">
              {lines
                ? "ActOne creates a separate script and keeps the original unchanged."
                : "Select content that appears in this script."}
            </Typography>
          )}
        </Box>
      </Stack>
      <Box sx={{ ...footer, flexShrink: 0, "& .MuiButton-root": { fontSize: 12, px: 1.25 } }}>
        <FormControlLabel
          sx={{ mr: "auto", ml: 0 }}
          control={
            <Checkbox
              size="small"
              sx={{ p: 0.5, mr: 0.5 }}
              checked={options.remember}
              onChange={(_, v) => change({ remember: v })}
            />
          }
          label="Remember settings"
        />
        <Button onClick={() => send("close")}>Cancel</Button>
        <Button
          variant="contained"
          disabled={data.busy || !lines || !filename.trim() || !lang || !model}
          onClick={() => send({ start: options })}
        >
          {data.busy ? "Preparing…" : "Start Translation"}
        </Button>
      </Box>
    </>
  );
}

function Progress({ data, send, job }: Props & { job: TranslationJob }) {
  const active = translationActive(job);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const total = job.totalLines || 0,
    done = job.translatedLines || 0;
  const percent = translationPercent(job);
  const failed = job.failures?.length ?? 0;
  const [page, setPage] = useState(0);
  const current = Math.min(page, failed - 1);
  const failure = job.failures?.[current];
  const remaining = Math.max(0, total - done);
  const kept = new Set(job.keptLines);
  const keep = !!failure && kept.has(failure.line);
  const retryCount = Math.max(0, remaining - kept.size);
  const reviewed = !active && remaining > 0 && retryCount === 0;
  const complete = !active && job.state === "completed" && !remaining && !job.failedScenes;
  const paused = job.state === "paused";
  const duration = Math.max(0, (job.endTime || job.pausedAt || now) - (job.startTime || now) - (job.pauseTime || 0));
  const recent = done - (job.initialCount || 0);
  const eta =
    recent >= 2 && duration > 0 ? Math.ceil(((duration / recent) * Math.max(0, remaining - failed)) / 60000) : null;
  const status = active
    ? data.pausing
      ? "Pausing after this request…"
      : job.statusMessage
    : reviewed
      ? "Finished with originals"
    : complete
      ? "Translation complete"
      : job.state === "cancelled"
        ? "Translation stopped"
        : job.state === "error"
          ? "Translation interrupted"
          : "Translation incomplete";
  const showProgress = done > 0 || failed > 0 || !active || paused;
  return (
    <>
      <Stack sx={body}>
        <Box>
          <Typography sx={heading}>{job.lang} translation</Typography>
          <Typography
            sx={{ fontSize: 16, fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}
          >
            {job.scriptName}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
            From {job.sourceScriptName} · {job.model}
          </Typography>
        </Box>
        <Box sx={{ ...box, p: 2 }}>
          <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, justifyContent: "space-between" }}>
            <Typography role="status" sx={{ fontWeight: 600, fontSize: 14 }}>
              {status}
            </Typography>
            <Typography sx={{ fontSize: 20, fontWeight: 600 }}>
              {showProgress ? (percent === 0 && done > 0 ? "<1%" : percent + "%") : "…"}
            </Typography>
          </Stack>
          <LinearProgress
            aria-label="Translation progress"
            variant={showProgress ? "determinate" : "indeterminate"}
            value={percent}
            sx={{ my: 1, height: 6, borderRadius: 0 }}
          />
          <Stack direction="row" sx={{ justifyContent: "space-between", gap: 1 }}>
            <Typography variant="body2">
              {done} of {total} elements translated
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {job.completedScenes} of {job.totalScenes} scenes complete
            </Typography>
          </Stack>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3,1fr)",
              borderTop: "1px solid",
              borderColor: "divider",
              pt: 1.5,
              mt: 2,
            }}
          >
            {[
              ["Elapsed", elapsed(duration)],
              [
                active ? "Estimated left" : "Untranslated",
                active
                  ? paused
                    ? "Paused"
                    : eta === null
                      ? "Estimating…"
                      : eta <= 1
                        ? "< 1 min"
                        : "~" + eta + " min"
                  : remaining,
              ],
              [reviewed ? "Kept original" : "Needs retry", reviewed ? kept.size : Math.max(0, failed - kept.size)],
            ].map(([label, value]) => (
              <Box key={label}>
                <Typography sx={heading}>{label}</Typography>
                <Typography sx={{ fontSize: 14, fontWeight: 600 }}>{value}</Typography>
              </Box>
            ))}
          </Box>
        </Box>
        {active && job.currentSceneHeading && (
          <Box>
            <Typography sx={heading}>
              Scene {job.currentSceneIndex} of {job.totalScenes}
            </Typography>
            <Typography variant="body2" sx={{ ...clamp, fontWeight: 600 }}>
              {job.currentSceneHeading}
            </Typography>
          </Box>
        )}
        {(data.error || (job.error && job.state !== "completed")) && (
          <Typography role="alert" color="warning.main" sx={{ ...clamp, fontSize: 12 }}>
            {data.error || job.error}
          </Typography>
        )}
        {!active && failed > 0 && !data.error && job.state === "completed" && (
          <Typography variant="body2">
            {kept.size ? kept.size + " kept in the original language. " : ""}
            {reviewed ? "You can change your choices below." : "Retry one passage or keep its original wording. The batch retry skips kept passages."}
          </Typography>
        )}
        {!active && !complete && job.state !== "completed" && !job.error && !data.error && (
          <Typography variant="body2">
            Completed translations are saved in the copy. Resume to translate only the remaining text.
          </Typography>
        )}
        {failure && !active ? (
          <Box sx={box}>
            <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
              <Typography sx={{ ...heading, mr: "auto" }}>
                {keep ? "Original kept" : "Needs retry"} · {current + 1} of {failed}
              </Typography>
              <Button size="small" disabled={!current} onClick={() => setPage(current - 1)}>
                Previous
              </Button>
              <Button size="small" disabled={current === failed - 1} onClick={() => setPage(current + 1)}>
                Next
              </Button>
            </Stack>
            <Typography
              title={failure.text}
              sx={{ ...clamp, WebkitLineClamp: 3, fontSize: 14, fontFamily: "var(--font-editor)" }}
            >
              {failure.text}
            </Typography>
            <Stack direction="row" sx={{alignItems:"center",gap:1,mt:1}}>
              <Button size="small" sx={{mr:"auto"}} onClick={() => send({ line: failure.line })}>
                Show scene {failure.scene} · Line {failure.line + 1}
              </Button>
              <Button size="small" disabled={data.busy} variant={keep?"contained":"outlined"}
                aria-pressed={keep} onClick={()=>send({keepLine:failure.line,keep:!keep})}>
                {keep?"Undo keep":"Keep original"}
              </Button>
              <Button size="small" variant="outlined" disabled={data.busy}
                onClick={()=>send({retryLine:failure.line})}>Retry this line</Button>
            </Stack>
          </Box>
        ) : (
          job.latestPreview && (
            <Box sx={{ ...box, overflowWrap: "anywhere" }}>
              <Typography sx={heading}>Original</Typography>
              <Typography
                title={job.latestSource}
                sx={{ ...clamp, my: 0.75, fontFamily: "var(--font-editor)", fontSize: 14 }}
              >
                {job.latestSource}
              </Typography>
              <Typography sx={{ ...heading, mt: 1.5 }}>Latest translation</Typography>
              <Typography
                title={job.latestPreview}
                sx={{ ...clamp, mt: 0.75, fontFamily: "var(--font-editor)", fontSize: 15 }}
              >
                {job.latestPreview}
              </Typography>
            </Box>
          )
        )}
        {active && (
          <Typography variant="caption" color="text.secondary" sx={{ mt: 0 }}>
            Closing this window keeps the job in the background. Reopen it from Scripts.
          </Typography>
        )}
      </Stack>
      <Box sx={{ ...footer, flexShrink: 0, "& .MuiButton-root": { fontSize: 12, px: 1.25 } }}>
        {active ? (
          <>
            <Button color="error" sx={{ mr: "auto" }} onClick={() => send("stop")}>
              Stop
            </Button>
            <Button variant="outlined" disabled={data.pausing} onClick={() => send(paused ? "resume" : "pause")}>
              {paused ? "Resume" : "Pause"}
            </Button>
            <Button variant="contained" onClick={() => send("close")}>
              Run in Background
            </Button>
          </>
        ) : (
          <>
            <Button sx={{ mr: "auto" }} onClick={() => send("close")}>
              Close
            </Button>
            <Button variant={complete ? "contained" : "outlined"} onClick={() => send("open")}>
              Open Translated Script
            </Button>
            {!complete && retryCount > 0 && job.nativeJobId && (
              <Button variant="contained" disabled={data.busy} onClick={() => send("retry")}>
                {failed && failed === remaining ? "Retry " + retryCount + (retryCount === 1 ? " element" : " elements") : "Resume translation"}
              </Button>
            )}
          </>
        )}
      </Box>
    </>
  );
}
export function TranslationSurface(props: Props) {
  return (
    <Paper
      square
      elevation={0}
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100dvh",
        "& .MuiStack-root > *": { minWidth: 0 },
        overflow: "hidden",
        bgcolor: "background.default",
        fontVariantNumeric: "tabular-nums",
        "& .MuiButton-root": { boxShadow: "none" },
        "& .MuiFormControlLabel-label": { fontSize: 12 },
      }}
    >
      <TitleBar
        hideMaximize
        title="Document Translation"
        isModal={props.embedded}
        onClose={() => props.send("close")}
      />
      {props.data.job ? <Progress {...props} job={props.data.job} /> : <Setup key={props.data.session} {...props} />}
    </Paper>
  );
}
