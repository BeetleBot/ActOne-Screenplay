import { useEffect, useState } from "react";
import { Button, IconButton, Paper, Portal, Stack, Tooltip, Typography } from "@mui/material";
import { ArrowDownwardIcon, ArrowUpwardIcon, CloseIcon, DiffViewerIcon, MinimizeIcon, OpenInNewIcon, PauseIcon, PlayArrowIcon } from "../Icons";
import { PassDot } from "./PassLabel";
import type { OptionsAction, OptionsState } from "./RevisionWindow";

interface Props {
  editor: HTMLElement;
  data: OptionsState;
  send: (action: OptionsAction) => void;
}

export function PinnedRevisions({ editor, data, send }: Props) {
  const host = editor.closest(".editor-container");
  const [writing, setWriting] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let idle: number;
    const onInput = () => {
      setWriting(true);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => setWriting(false), 1500);
    };
    editor.addEventListener("input", onInput);
    return () => {
      editor.removeEventListener("input", onInput);
      window.clearTimeout(idle);
    };
  }, [editor]);

  const pass = data.passes.find(g => g.id === data.active);
  const toggle = data.tracking ? "Pause tracking" : data.activated ? "Resume tracking" : "Start tracking";
  const count = data.position ? data.position + " of " + data.stops :
    data.stops ? data.stops + (data.stops === 1 ? " change" : " changes") :
    data.total ? "No matching changes" : "No changes";
  const button = (title: string, action: OptionsAction, icon: React.ReactElement, disabled = false) => (
    <Tooltip title={title}>
      <span>
        <IconButton aria-label={title} size="small" disabled={disabled || data.busy}
          onClick={() => send(action)} sx={{ borderRadius: "7px", "& svg": { fontSize: 17 } }}>
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  );

  if (!host) return null;

  if (hidden) {
    return <Portal container={host}>
      <Button size="small" variant="outlined" onClick={() => setHidden(false)}
        sx={{ position: "absolute", right: 16, top: 12, zIndex: 10, borderRadius: "10px",
          bgcolor: "background.paper", textTransform: "none", fontSize: 12, fontWeight: 600 }}>
        Revisions
      </Button>
    </Portal>;
  }

  return <Portal container={host}>
    <Paper role="group" aria-label={"Pinned revisions · " + data.script} elevation={5}
      sx={{ position: host ? "absolute" : "fixed", right: 16, top: host ? 12 : 62, zIndex: 10,
        opacity: writing && !data.error ? .25 : 1,
        transition: "opacity var(--duration-fast) var(--ease-glide)",
        "&:hover, &:focus-within": { opacity: 1 },
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        width: "fit-content", maxWidth: "calc(100% - 32px)", border: "1px solid", borderColor: "divider",
        borderRadius: "12px", overflow: "hidden", fontSize: 13 }}>
      <Stack direction="row" sx={{ alignItems: "center", px: 1, py: .625, gap: .5 }}>
        <Stack direction="row" title={pass?.name} aria-label={pass?.name}
          sx={{ pl: .5, mr: 1, flex: 1, minWidth: 0, alignItems: "center", gap: .875 }}>
          {pass && <PassDot id={pass.id} />}
          <Typography variant="caption" noWrap sx={{ fontWeight: 500 }}>
            {data.tracking ? "Tracking" : data.activated ? "Paused" : "Tracking off"}
          </Typography>
        </Stack>
        {button(toggle, "track", data.tracking ? <PauseIcon /> : <PlayArrowIcon />, !pass)}
        {button("Show this line in Diff Viewer", "compare", <DiffViewerIcon />)}
        {button("Revision Options", "expand", <OpenInNewIcon />)}
        <Tooltip title="Hide">
          <span>
            <IconButton aria-label="Hide" size="small" onClick={() => setHidden(true)}
              sx={{ borderRadius: "7px", "& svg": { fontSize: 17 } }}>
              <MinimizeIcon />
            </IconButton>
          </span>
        </Tooltip>
        {button("Close pinned revisions", "close", <CloseIcon />)}
      </Stack>
      <Stack direction="row" sx={{ alignItems: "center", gap: .5, px: 1, py: .625, borderTop: "1px solid",
        borderColor: "divider", bgcolor: "action.hover" }}>
        <Typography variant="caption" aria-live="polite" sx={{ pl: .5, mr: .5, fontVariantNumeric: "tabular-nums" }}>
          {count}
        </Typography>
        {data.stops > 0 && <>
          {button("Previous revision", "previous", <ArrowUpwardIcon />)}
          {button("Next revision", "next", <ArrowDownwardIcon />)}
        </>}
        {!!data.cuts && <Button size="small" disabled={data.busy} onClick={() => send("cuts")}>Review Cuts</Button>}
        {!!data.total && <Tooltip describeChild title="Review all passes before committing">
          <Button size="small" disabled={data.busy} onClick={() => send({ operation: "commit" })}
            sx={{ ml: "auto", minWidth: 0, fontSize: 12, textTransform: "none", fontWeight: 600 }}>Commit</Button>
        </Tooltip>}
      </Stack>
      {data.error && <Typography role="alert" color="error" sx={{ maxWidth: 230, p: 1, fontSize: 12 }}>{data.error}</Typography>}
    </Paper>
  </Portal>;
}
