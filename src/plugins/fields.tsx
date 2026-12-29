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
  MenuItem,
  Radio,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { invoke } from "@tauri-apps/api/core";
import { CheckIcon } from "../components/Icons";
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
  request,
  initial,
  finish,
}: {
  request: RequestUI;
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
          label: o.label || o.title,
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
          disablePortal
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
          renderInput={(params) => <TextField {...params} label={label} placeholder={f.placeholder} />}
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
  const dialogTitle = name && o.title && name !== o.title ? name + " · " + o.title : name || o.title || "";
  return (
    <Dialog
      open
      onClose={cancel}
      fullWidth
      maxWidth="xs"
      aria-label={dialogTitle}
      slotProps={{
        paper: {
          sx: {
            maxWidth: one ? 380 : 460,
            border: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
            backgroundImage: "none",
          },
        },
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <DialogTitle
          sx={{
            px: 2.5,
            pt: 2,
            pb: 1.25,
            fontSize: 15,
            fontWeight: 700,
            lineHeight: 1.3,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          {dialogTitle}
        </DialogTitle>
        <DialogContent sx={{ overflowWrap: "anywhere", px: 2.5, py: 1.75 }}>
          <Stack spacing={1.5} sx={{ pt: 0 }}>
            {o.message && !o.details?.length && (
              <Typography sx={{ whiteSpace: "pre-wrap" }}>{o.message}</Typography>
            )}
            {!!o.details?.length && (
              <Box sx={{ border: "1px solid", borderColor: "divider", bgcolor: "background.paper", overflow: "hidden" }}>
                {o.summary && (
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.5,
                      p: 1.5,
                      bgcolor: "action.hover",
                      borderBottom: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Box
                      sx={{
                        width: 36,
                        height: 36,
                        bgcolor: "primary.main",
                        color: "primary.contrastText",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <CheckIcon sx={{ fontSize: 20 }} />
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography sx={{ fontWeight: 800, fontSize: 15, lineHeight: 1.2 }}>{o.message}</Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.25 }}>
                        {o.summary}
                      </Typography>
                    </Box>
                  </Box>
                )}
                {o.details.map((detail, index) => (
                  <Box
                    key={detail.label + index}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 2,
                      p: 1.25,
                      borderBottom: index < o.details!.length - 1 ? "1px solid" : "none",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2" sx={{ fontWeight: 600, fontSize: 12 }}>
                      {detail.label}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontFamily: "monospace",
                        fontWeight: 700,
                        fontSize: 12,
                        color: Number(detail.value) > 0 ? "primary.main" : "text.secondary",
                      }}
                    >
                      {detail.value}
                    </Typography>
                  </Box>
                ))}
              </Box>
            )}
            {fields.map(render)}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", px: 2.5, pt: 0.5, pb: 2, gap: 1 }}>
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
      </form>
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
