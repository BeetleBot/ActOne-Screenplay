import { PluginUpdateNotice } from "./PluginUpdateNotice";
import { usePluginSlice, updateUI } from "./uiState";
import { activePluginTarget } from "./liveScript";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress } from "@mui/material";
import { useModalWindows } from "../hooks/useModalWindows";
import { usePluginList, desktop } from "./registry";
import { Channel, invoke } from "@tauri-apps/api/core";
import { useCustomModal, useFileActions, useWorkspaceMetadata } from "../context";
import { savedProject, type Target } from "./project";

export interface PalettePlugins {
  manage: () => void;
  commands: { id: string; name: string; subtitle: string; run: () => void }[];
}
interface Job {
  requestId: string;
  sequence: number;
  target: Target;
  name: string;
  copying: boolean;
  progress?: number;
}
interface Output {
  token: string;
  files: number;
  folder: string;
}
type HostEvent =
  | { type: "prepare"; operation: string; sequence: number }
  | { type: "copying"; bytes: number; total: number }
  | ({ type: "extracted" } & Output);

const preparations = new Map([["project.extractSavedBundle", savedProject]]);

function commandMessage(error: unknown) {
  if (typeof error === "object" && error && "kind" in error) {
    if (error.kind === "cancelled") return "";
    if ("message" in error) return String(error.message);
  }
  return String(error);
}

export function usePlugins() {
  const { activeFileId, files, isDocumentLoading, documentLoadError } = useWorkspaceMetadata();
  const actions = useFileActions();
  const { confirm } = useCustomModal();
  const { openPluginsWindow } = useModalWindows();
  const { plugins, error, setError, refresh } = usePluginList();
  useEffect(() => {
    updateUI({ plugins });
    return () => updateUI({ plugins: [] });
  }, [plugins]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [results, setResults] = useState<Output[]>([]);
  const active = useRef(new Map<string, Job>());
  const generation = useRef(0);
  const cancel = useCallback(
    (task: Job, switched: boolean) => {
      void invoke("plugin_cancel", { requestId: task.requestId, switched }).catch((e) => setError(String(e)));
    },
    [setError],
  );
  useLayoutEffect(() => {
    generation.current++;
    for (const task of active.current.values()) cancel(task, true);
  }, [activeFileId, cancel]);
  useEffect(() => {
    for (const task of active.current.values()) {
      if (!files.some((f) => f.id === task.target.projectId)) cancel(task, false);
    }
  }, [files, jobs.length, cancel]);
  useEffect(() => {
    const running = active.current;
    return () => {
      for (const task of running.values()) cancel(task, false);
      running.clear();
    };
  }, [cancel]);

  const dynamic = usePluginSlice("commands");
  async function run(command: string, name: string, input?: unknown) {
    if (!desktop()) return "Desktop required.";

    const project = actions.currentProject();
    if (!project || isDocumentLoading || documentLoadError) {
      setError("Open a project and wait for it to load before running this command.");
      return "Open a project and wait for it to load before running this command.";
    }
    if (active.current.has(project.id)) {
      setError("Finish or cancel the running command for this project first.");
      return "Finish or cancel the running command for this project first.";
    }
    const target: Target = { projectId: project.id, generation: generation.current };
    if (plugins.find((p) => p.id === command.split(":")[0])?.manifest?.scope === "script") {
      target.scriptId = activePluginTarget();
      if (!target.scriptId) {
        setError("Wait for the active screenplay to finish loading.");
        return "Wait for the active screenplay to finish loading.";
      }
    }
    const requestId = crypto.getRandomValues(new Uint32Array(4)).join("-");
    const task: Job = { requestId, target, name, copying: false, sequence: 0 };
    active.current.set(project.id, task);
    const live = () => active.current.get(project.id) === task;
    const update = () => setJobs(Array.from(active.current.values(), (item) => ({ ...item })));
    update();
    setError("");
    const current = () => live() && generation.current === target.generation;
    let preparationError = "";
    const events = new Channel<HostEvent>();
    events.onmessage = async (event) => {
      if (!live()) return;
      if (event.type === "extracted") {
        task.copying = false;
        task.progress = undefined;
        setResults((prior) => [...prior, event]);
        update();
        return;
      }
      if (event.type === "copying") {
        task.copying = true;
        task.progress = event.total ? (100 * event.bytes) / event.total : undefined;
        update();
        return;
      }
      try {
        if (!current()) {
          cancel(task, true);
          return;
        }
        const prepare = preparations.get(event.operation);
        if (!prepare) throw new Error("Unsupported project operation.");
        if (event.sequence <= task.sequence) return;
        task.sequence = event.sequence;
        const path = await prepare(actions, confirm, target, current);
        if (!live() || task.sequence !== event.sequence) return;
        if (!path || !current()) {
          cancel(task, false);
          return;
        }
        task.name = path.split(/[/\\]/).pop() || name;
        await invoke("plugin_saved", { requestId, target, sequence: event.sequence, path });
      } catch (e) {
        if (!live()) return;
        preparationError = String(e);
        cancel(task, false);
      }
    };
    try {
      await invoke("plugin_run", {
        request: { requestId, target, command, ...(input === undefined ? {} : { input }) },
        events,
      });
    } catch (e) {
      const message = preparationError || commandMessage(e);
      if (live() && message) setError(message);
      return message || "Command cancelled.";
    } finally {
      if (live()) {
        active.current.delete(project.id);
        update();
        void refresh();
      }
    }
  }

  useEffect(() => {
    function activate(event: Event) {
      const detail = (event as CustomEvent).detail;
      const key = typeof detail === "string" ? detail : detail?.key;
      if (typeof key !== "string") return;
      const complete = detail?.accept?.();
      if (dynamic[key]?.enabled === false) return complete?.("This command is disabled.");
      const [id, command] = key.split(":");
      const plugin = plugins.find((p) => p.id === id && ["Enabled", "Running"].includes(p.status));
      const item = plugin?.manifest?.commands.find((c) => c.id === command);
      if (!item) return complete?.("Command unavailable. Check Plugin Manager.");
      void run(key, item.title, detail.input).then(
        (message) => complete?.(message),
        (error) => complete?.(commandMessage(error)),
      );
    }
    window.addEventListener("plugin-command", activate);
    return () => window.removeEventListener("plugin-command", activate);
  });

  const job = jobs.find((item) => item.target.projectId === activeFileId);
  const result = results[0];
  const dismiss = () => setResults((prior) => prior.slice(1));
  const palette: PalettePlugins | undefined = desktop()
    ? {
        manage: () => void Promise.resolve(openPluginsWindow()).catch((e) => setError(String(e))),
        commands: plugins.flatMap(({ id, status, manifest }) =>
          manifest && (status === "Enabled" || status === "Running")
            ? manifest.commands
                .filter((c) => !c.hidden && dynamic[id + ":" + c.id]?.enabled !== false)
                .map((command) => {
                  const key = id + ":" + command.id;
                  return {
                    id: key,
                    name: dynamic[key]?.title || command.title,
                    subtitle: [manifest.name, command.category, ...(command.keywords || [])]
                      .filter(Boolean)
                      .join(" · "),
                    run: () => void run(key, command.title),
                  };
                })
            : [],
        ),
      }
    : undefined;
  return {
    palette,
    error,
    clearError: () => setError(""),
    job,
    stop: () => job && cancel(job, false),
    result,
    dismiss,
    reveal: async () => {
      if (!result || !desktop()) return;
      dismiss();
      try {
        await invoke("plugin_open", { requestId: result.token });
      } catch (e) {
        setError(String(e));
      }
    },
  };
}

export function PluginManager({ host }: { host: ReturnType<typeof usePlugins> }) {
  const { error, clearError, job, result, dismiss } = host;
  return (
    <>
      <PluginUpdateNotice />
      <Dialog open={!!job?.copying && !result} aria-labelledby="plugin-progress" fullWidth maxWidth="xs">
        <DialogTitle id="plugin-progress">Extracting {job?.name}</DialogTitle>
        <DialogContent>
          <LinearProgress
            aria-label="Extraction progress"
            variant={job?.progress === undefined ? "indeterminate" : "determinate"}
            value={job?.progress}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={host.stop}>Cancel</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!result} onClose={dismiss} aria-labelledby="plugin-result" maxWidth="xs" fullWidth>
        <DialogTitle id="plugin-result">Extraction complete</DialogTitle>
        <DialogContent role="status">
          {result?.files} {result?.files === 1 ? "file" : "files"} extracted to “{result?.folder}”.
        </DialogContent>
        <DialogActions>
          <Button onClick={dismiss}>Close</Button>
          <Button variant="contained" onClick={host.reveal}>
            Open Folder
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!error} onClose={clearError} aria-label="Plugin error">
        <Alert severity="error" onClose={clearError}>
          {error}
        </Alert>
      </Dialog>
    </>
  );
}
