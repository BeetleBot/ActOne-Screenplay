import { useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Radio,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { invoke } from "@tauri-apps/api/core";
import { CloseIcon } from "../components/Icons";
import { desktop } from "./registry";

export interface Field {
  id?: string;
  type: string;
  label?: string;
  default?: unknown;
  value?: unknown;
  placeholder?: string;
  required?: boolean;
  min?: number;
  max?: number;
  searchable?: boolean;
  optionsBy?: { field: string; choices: Record<string, string[]> };
  options?: string[];
  fields?: Field[];
  visibleWhen?: { id: string; equals: unknown };
}
export interface Options {
  title?: string;
  name?: string;
  message?: string;
  summary?: string;
  details?: { label: string; value: string | number }[];
  label?: string;
  placeholder?: string;
  value?: unknown;
  modes?: string[];
  options?: string[];
  fields?: Field[];
  buttons?: string[];
  confirmText?: string;
  cancelText?: string;
  submitText?: string;
  command?: string;
  id?: string;
  action?: string;
  type?: string;
  duration?: number;
  key?: string;
  html?: string;
  data?: Record<string, unknown>;
  width?: number;
  height?: number;
  resizable?: boolean;
  maximizable?: boolean;
  allowedLocations?: string[];
  defaultLocation?: string;
  anchor?: string;
  searchable?: boolean;
  cancellable?: boolean;
  extensions?: string[];
  suggestedName?: string;
  items?: { label: string; command: string }[];
  enabled?: boolean;
  shortcut?: string;
  remember?: boolean;
  alwaysOnTop?: boolean;
  text?: string;
  scriptId?: string;
  generation?: number;
  expectedActivation?: number;
  lineId?: string;
  edits?: import("./scriptEdit").Edit[];
  preview?: boolean;
  revision?: number;
}
export interface RequestUI {
  owner: string;
  name: string;
  token: number;
  activation: number | null;
  automatic: boolean;
  op: string;
  options: Options;
}
export function flatten(fields: Field[]): Field[] {
  return fields.flatMap((f) => (f.type === "group" ? flatten(f.fields || []) : [f]));
}
export function defaults(fields: Field[]) {
  return Object.fromEntries(
    flatten(fields)
      .filter((f) => f.id)
      .map((f) => [
        f.id!,
        f.value ??
          f.default ??
          (["switch", "boolean", "checkbox"].includes(f.type)
            ? false
            : f.type === "multiselect"
              ? []
              : f.type === "slider"
                ? (f.min ?? 0)
                : ""),
      ]),
  );
}
export function validFields(fields: Field[]) {
  try {
    const keys = new Set<string>();
    function validate(items: Field[], depth: number): boolean {
      return (
        depth < 6 &&
        Array.isArray(items) &&
        items.length <= 64 &&
        items.every((f) => {
          if (!f || typeof f.type !== "string" || (f.label != null && typeof f.label !== "string")) return false;
          if (
            (f.placeholder != null && typeof f.placeholder !== "string") ||
            (f.min != null && typeof f.min !== "number") ||
            (f.max != null && typeof f.max !== "number")
          )
            return false;
          for (const v of [f.default, f.value])
            if (
              v != null &&
              typeof v === "object" &&
              !(f.type === "multiselect" && Array.isArray(v) && v.every((x) => typeof x === "string"))
            )
              return false;
          if (f.optionsBy !== undefined) {
            const source = f.optionsBy;
            if (
              !source ||
              typeof source.field !== "string" ||
              !source.choices ||
              typeof source.choices !== "object" ||
              !Object.values(source.choices).every(
                (opts) => Array.isArray(opts) && opts.every((x) => typeof x === "string"),
              )
            )
              return false;
          }
          if (f.type === "group") return validate(f.fields || [], depth + 1);
          if (["label", "divider"].includes(f.type)) return true;
          if (
            typeof f.id !== "string" ||
            !f.id ||
            !/^[a-z0-9_-]+$/i.test(f.id) ||
            ["constructor", "__proto__", "prototype"].includes(f.id) ||
            keys.has(f.id)
          )
            return false;
          keys.add(f.id);
          return (
            keys.size <= 64 &&
            (!f.options || (Array.isArray(f.options) && f.options.every((v) => typeof v === "string"))) &&
            [
              "text",
              "number",
              "checkbox",
              "switch",
              "boolean",
              "color",
              "time",
              "date",
              "radio",
              "textarea",
              "slider",
              "select",
              "multiselect",
              "search",
              "file",
              "folder",
            ].includes(f.type)
          );
        })
      );
    }
    return validate(fields, 0);
  } catch {
    return false;
  }
}
export async function pick(op: string, o: Options) {
  if (!desktop()) return null;
  const { open, save } = await import("@tauri-apps/plugin-dialog");
  const extensions = o.extensions?.filter((e) => /^[a-z0-9]+$/i.test(e));
  const filters = extensions?.length ? [{ name: "Supported files", extensions }] : undefined;
  const path =
    op === "saveFile"
      ? await save({ filters, defaultPath: o.suggestedName?.split(/[\\/]/).pop() })
      : await open({ directory: op === "chooseFolder", filters: op === "chooseFolder" ? undefined : filters });
  return path ? { name: path.split(/[\\/]/).pop(), kind: op === "chooseFolder" ? "folder" : "file" } : null;
}
export function PluginForm({
  preview,
  inline = false,
  request,
  initial,
  finish,
}: {
  request: RequestUI;
  preview?: import("./scriptEdit").EditPreview[];
  inline?: boolean;
  initial?: Record<string, unknown>;
  finish: (v: unknown) => void;
}) {
  const { op, name, options: o } = request;
  const one = ["prompt", "select", "multiSelect"].includes(op);
  const form = one || op === "form" || op === "openSettings";
  const fields: Field[] = one
    ? [
        {
          id: "result",
          label: o.label || o.title || (op === "prompt" ? "Text" : "Choose an option"),
          type: op === "prompt" ? "text" : op.toLowerCase(),
          value: o.value,
          options: o.options,
          searchable: o.searchable,
          placeholder: o.placeholder,
        },
      ]
    : o.fields || [];
  const [values, set] = useState<Record<string, unknown>>(() => ({ ...defaults(fields), ...initial }));
  const [error, fail] = useState("");
  const cancel = () => finish(op === "confirm" ? false : null);
  const show = (f: Field) => !f.visibleWhen || values[f.visibleWhen.id] === f.visibleWhen.equals;
  const choices = (f: Field) => {
    const source = f.optionsBy;
    if (!source) return f.options || [];
    const key = String(values[source.field]);
    return Object.hasOwn(source.choices, key) ? source.choices[key] : [];
  };
  function render(f: Field, index: number): React.ReactNode {
    if (!show(f)) return null;
    const key = f.id || String(index),
      label = f.label || key,
      v = values[key];
    const change = (x: unknown) =>
      set((prev) => {
        const next = { ...prev, [key]: x };
        for (const child of flatten(fields))
          if (child.optionsBy?.field === key && child.id) next[child.id] = child.type === "multiselect" ? [] : "";
        return next;
      });
    if ((f.searchable || f.optionsBy || choices(f).length > 12) && ["select", "multiselect"].includes(f.type)) {
      const multiple = f.type === "multiselect";
      return (
        <Autocomplete
          key={key}
          multiple={multiple}
          size="small"
          openOnFocus
          options={choices(f)}
          value={multiple ? (Array.isArray(v) ? v : []) : typeof v === "string" && v ? v : null}
          onChange={(_, value) => change(value ?? "")}
          noOptionsText="No matches"
          slotProps={{
            paper: { sx: { maxHeight: 224, mt: 0.5 } },
            listbox: { sx: { maxHeight: 224, overflowY: "auto", py: 0.5 } },
          }}
          renderInput={(params) => (
            <TextField
              {...params}
              label={label}
              autoFocus={one}
              placeholder={f.placeholder}
              slotProps={{ ...params.slotProps, inputLabel: { ...params.slotProps.inputLabel, shrink: true } }}
            />
          )}
        />
      );
    }
    if (f.type === "group")
      return (
        <Stack key={key} spacing={1.5}>
          <Typography variant="subtitle2">{label}</Typography>
          {f.fields?.map(render)}
        </Stack>
      );
    if (f.type === "divider") return <Divider key={key} />;
    if (f.type === "label") return <Typography key={key}>{label}</Typography>;
    if (["checkbox", "boolean", "switch"].includes(f.type)) {
      const C = f.type === "checkbox" ? Checkbox : Switch;
      return <FormControlLabel key={key} label={label} control={<C checked={!!v} onChange={(_, b) => change(b)} />} />;
    }
    if (f.type === "radio" || f.type === "multiselect")
      return (
        <fieldset key={key}>
          <legend>{label}</legend>
          {f.options?.map((item) => {
            const list = Array.isArray(v) ? v : [];
            return (
              <FormControlLabel
                key={item}
                label={item}
                control={
                  f.type === "radio" ? (
                    <Radio name={key} checked={v === item} onChange={() => change(item)} />
                  ) : (
                    <Checkbox
                      checked={list.includes(item)}
                      onChange={(_, yes) => change(yes ? [...list, item] : list.filter((x) => x !== item))}
                    />
                  )
                }
              />
            );
          })}
        </fieldset>
      );
    if (["file", "folder"].includes(f.type))
      return (
        <Button
          key={key}
          onClick={() =>
            void pick(f.type === "file" ? "openFile" : "chooseFolder", {})
              .then((x) => x && change(x))
              .catch((e) => fail(String(e)))
          }
        >
          {label} {(v as { name?: string })?.name}
        </Button>
      );
    const numeric = ["slider", "number"].includes(f.type);
    return (
      <TextField
        key={key}
        size="small"
        fullWidth
        label={label}
        autoFocus={op === "prompt"}
        required={f.required}
        placeholder={f.placeholder}
        multiline={f.type === "textarea"}
        select={f.type === "select"}
        type={f.type === "slider" ? "range" : f.type === "select" ? "text" : f.type}
        value={v ?? ""}
        slotProps={{ htmlInput: { min: f.min, max: f.max }, inputLabel: { shrink: true } }}
        onChange={(e) => change(numeric && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
      >
        {f.type === "select"
          ? f.options?.map((x) => (
              <MenuItem key={x} value={x}>
                {x}
              </MenuItem>
            ))
          : undefined}
      </TextField>
    );
  }
  async function submit() {
    if (
      flatten(fields).some(
        (f) => show(f) && f.id && f.required && (!String(values[f.id] ?? "").trim() || values[f.id] === false),
      )
    ) {
      fail("Complete the required fields.");
      return;
    }
    for (const field of flatten(fields)) {
      if (!field.id || !show(field)) continue;
      const v = values[field.id];
      if (
        ["select", "multiselect", "radio"].includes(field.type) &&
        v !== "" &&
        v != null &&
        !(Array.isArray(v) ? v : [v]).every((item) => choices(field).includes(item))
      ) {
        fail("Choose an available option.");
        return;
      }
    }
    if (op === "openSettings" && desktop()) {
      try {
        await invoke("plugin_options", { id: request.owner, values });
      } catch (e) {
        fail(String(e));
        return;
      }
    }
    finish(one ? values.result : form ? values : true);
  }
  if (inline)
    return (
      <Stack
        component="form"
        spacing={2}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {fields.map(render)}
        {error && <Alert severity="error">{error}</Alert>}
        <Stack direction="row" sx={{ justifyContent: "space-between" }}>
          <Button onClick={() => set(defaults(fields))}>Restore Defaults</Button>
          <Button variant="contained" type="submit">
            Save
          </Button>
        </Stack>
      </Stack>
    );
  const dialogTitle = name && o.title && name !== o.title ? name + " · " + o.title : name || o.title || "Plugin";
  const report = !!o.details?.length;
  return (
    <Dialog
      open
      onClose={cancel}
      fullWidth
      maxWidth={false}
      aria-label={dialogTitle}
      slotProps={{
        paper: {
          sx: {
            maxWidth: preview ? 640 : report || fields.length > 1 ? 460 : 400,
            width: "calc(100% - 32px)",
            m: 2,
            maxHeight: "calc(100% - 32px)",
            boxShadow: "var(--shadow-floating)",
            backgroundImage: "none",
          },
        },
      }}
    >
      <Box
        component="form"
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (op !== "dialog") void submit();
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            pl: 2,
            pr: 1,
            py: 0.75,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Box
            component="span"
            sx={{
              flex: 1,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              overflowWrap: "anywhere",
            }}
          >
            {dialogTitle}
          </Box>
          <IconButton size="small" aria-label="Close dialog" onClick={cancel}>
            <CloseIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </DialogTitle>
        <DialogContent
          sx={{
            overflowWrap: "anywhere",
            px: 2.25,
            py: 2.25,
            "&&": { pt: 2.25 },
            "& .MuiInputLabel-root": {
              position: "static",
              transform: "none",
              maxWidth: "100%",
              whiteSpace: "normal",
              fontSize: 12,
              fontWeight: 600,
              lineHeight: 1.4,
              color: "text.primary",
              mb: 0.75,
            },
            "& .MuiInputLabel-root + .MuiInputBase-root": { mt: 0 },
            "& .MuiOutlinedInput-notchedOutline legend": { maxWidth: 0 },
            "& .MuiInputBase-root, & .MuiFormControlLabel-label": { fontSize: 13 },
            "& fieldset:not(.MuiOutlinedInput-notchedOutline)": {
              border: 1,
              borderColor: "divider",
              minWidth: 0,
              m: 0,
            },
          }}
        >
          <Stack spacing={1.75}>
            {o.message && (
              <Typography
                sx={{ fontSize: 13, lineHeight: 1.55, fontWeight: report ? 600 : 400, whiteSpace: "pre-wrap" }}
              >
                {o.message}
              </Typography>
            )}
            {o.summary && <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{o.summary}</Typography>}
            {report && (
              <Box component="dl" sx={{ border: 1, borderColor: "divider" }}>
                {o.details?.map((detail, index) => (
                  <Stack
                    key={index}
                    direction="row"
                    spacing={2}
                    sx={{
                      alignItems: "baseline",
                      px: 1.5,
                      py: 1,
                      bgcolor: index % 2 ? "action.hover" : "transparent",
                      fontSize: 12,
                    }}
                  >
                    <Box component="dt" sx={{ flex: 1 }}>
                      {detail.label}
                    </Box>
                    <Box
                      component="dd"
                      sx={{
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 600,
                        color: Number(detail.value) === 0 ? "text.secondary" : "text.primary",
                      }}
                    >
                      {detail.value}
                    </Box>
                  </Stack>
                ))}
              </Box>
            )}
            {preview?.map(({ line, before, after }, index) => (
              <Box key={index} sx={{ border: 1, borderColor: "divider" }}>
                <Typography sx={{ px: 1.5, py: 0.75, fontSize: 11, fontWeight: 700, bgcolor: "action.hover" }}>
                  Line {line}
                </Typography>
                {(
                  [
                    ["Before", before],
                    ["After", after],
                  ] as const
                ).map(([label, text]) => (
                  <Box
                    key={label}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: "52px minmax(0,1fr)",
                      gap: 1,
                      px: 1.5,
                      py: 1,
                      borderTop: 1,
                      borderColor: "divider",
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: label === "After" ? "primary.main" : "text.secondary",
                      }}
                    >
                      {label}
                    </Typography>
                    <Box
                      component="code"
                      sx={{ fontFamily: "var(--font-editor)", fontSize: 13, whiteSpace: "pre-wrap" }}
                    >
                      {text || <em>Empty</em>}
                    </Box>
                  </Box>
                ))}
              </Box>
            ))}
            {fields.map(render)}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions
          disableSpacing
          sx={{
            flexWrap: "wrap",
            px: 2,
            py: 1.25,
            gap: 1,
            borderTop: 1,
            borderColor: "divider",
            "& .MuiButton-root": { fontSize: 12, minHeight: 30, py: 0.5, px: 1.5, boxShadow: "none" },
          }}
        >
          {op === "openSettings" && <Button onClick={() => set(defaults(fields))}>Restore Defaults</Button>}
          {op !== "alert" && <Button onClick={cancel}>{o.cancelText || "Cancel"}</Button>}
          {op === "dialog" ? (
            o.buttons?.slice(0, 8).map((x) => (
              <Button key={x} onClick={() => finish(x)}>
                {x}
              </Button>
            ))
          ) : (
            <Button variant="contained" type="submit">
              {o.submitText || o.confirmText || (op === "openSettings" ? "Save" : "OK")}
            </Button>
          )}
        </DialogActions>
      </Box>
    </Dialog>
  );
}
export function SettingsButton({ owner, name, fields }: { owner: string; name: string; fields: Field[] }) {
  const [initial, set] = useState<Record<string, unknown> | null>(null);
  const [error, fail] = useState("");
  return (
    <>
      <Button
        size="small"
        onClick={() => {
          if (desktop())
            void invoke<Record<string, unknown>>("plugin_options", { id: owner })
              .then(set)
              .catch((e) => fail(String(e)));
        }}
      >
        Settings…
      </Button>
      {error && <Alert severity="error">{error}</Alert>}
      {initial && (
        <PluginForm
          request={{
            owner,
            name,
            op: "openSettings",
            options: { title: "Settings", fields },
            activation: null,
            automatic: false,
            token: 0,
          }}
          initial={initial}
          finish={() => set(null)}
        />
      )}
    </>
  );
}
