type PluginEventName =
  | "activate"
  | "scriptChange"
  | "textChange"
  | "outlineChange"
  | "selectionChange"
  | "sceneChange"
  | "save"
  | "themeChange"
  | "close"
  | "settingsChange"
  | "windowOpen"
  | "windowClose"
  | "windowFocus"
  | "windowBlur"
  | "windowResize"
  | "panelShow"
  | "panelHide"
  | "notificationClick"
  | "contextMenuOpen"
  | "projectOpen"
  | "projectClose";
interface PluginEvent {
  readonly type: PluginEventName;
  readonly origin: "editor" | "plugin";
  readonly pluginId?: string;
  readonly activation?: number;
  readonly sequence?: number;
  readonly resync: boolean;
  readonly revision?: number;
  readonly scriptId?: string;
}
interface PluginInput {
  lineNumber?: number;
  id: string;
  value?: string;
  fields: Record<string, string>;
}
interface PluginField {
  id?: string;
  label?: string;
  type:
    | "group"
    | "label"
    | "divider"
    | "text"
    | "textarea"
    | "number"
    | "slider"
    | "select"
    | "multiselect"
    | "radio"
    | "checkbox"
    | "switch"
    | "boolean"
    | "date"
    | "time"
    | "color"
    | "file"
    | "folder"
    | "search";
  fields?: PluginField[];
  searchable?: boolean;
  optionsBy?: { field: string; choices: Record<string, string[]> };
  options?: string[];
  min?: number;
  max?: number;
  default?: unknown;
  value?: unknown;
  required?: boolean;
  placeholder?: string;
  visibleWhen?: { id: string; equals: unknown };
}
interface PluginOptions {
  title?: string;
  message?: string;
  summary?: string;
  details?: { label: string; value: string | number }[];
  label?: string;
  placeholder?: string;
  value?: unknown;
  modes?: string[];
  options?: string[];
  fields?: PluginField[];
  buttons?: string[];
  confirmText?: string;
  cancelText?: string;
  submitText?: string;
  command?: string;
  id?: string;
  action?: string;
  type?: string;
  duration?: number;
  html?: string;
  data?: Record<string, unknown>;
  width?: number;
  height?: number;
  resizable?: boolean;
  maximizable?: boolean;
  allowedLocations?: ("right" | "window")[];
  anchor?: string;
  searchable?: boolean;
  cancellable?: boolean;
  extensions?: string[];
  suggestedName?: string;
  items?: { label: string; command: string }[];
  enabled?: boolean;
  shortcut?: string;
  alwaysOnTop?: boolean;
}
interface PluginTask {
  update(value: number, message?: string): boolean;
  complete(message?: string): boolean;
  close(): boolean;
  cancelled(): boolean;
}
interface PluginChoice {
  name: string;
  kind: "file" | "folder";
}
type PluginRequest<T> = (options?: PluginOptions | string) => Promise<T | null>;
interface PluginMark {
  kind?: "badge" | "gutter" | "hover" | "diagnostic" | "highlight";
  text?: string;
  from: number;
  to: number;
  message?: string;
}
interface PluginStatus {
  id: string;
  text: string;
  tooltip?: string;
  command?: string;
}
interface PluginLine {
  readonly id: string;
  readonly lineNumber: number;
  readonly rawText: string;
  readonly displayText: string;
  readonly kind: string;
  readonly from: number;
  readonly to: number;
  readonly sceneId: string | null;
  readonly sectionId: string | null;
  readonly dual: boolean;
}
interface PluginLineHandle {
  readonly id: string;
  select(): PluginEditResult;
  scrollIntoView(): PluginEditResult;
  replace(text: string): PluginEditResult;
}
type PluginEdit = { lineId: string; text: string } | { from: number; to: number; text: string };
interface PluginEditResult {
  code?: string;
  ok: boolean;
  error?: string;
}
declare const ActOne: {
  readonly command: (id: string, handler: (input?: PluginInput) => unknown) => void;
  readonly project: {
    readonly extractSavedBundle: () => Promise<void>;
  };
  readonly preferences: {
    readonly get: <T = unknown>(key: string) => T | null;
    readonly set: (key: string, value: unknown) => void;
    readonly delete: (key: string) => void;
  };
  readonly storage: {
    readonly get: (key: string) => string | null;
    readonly set: (key: string, value: string) => void;
    readonly remove: (key: string) => void;
    readonly clear: () => void;
  };
  readonly scriptId: () => string | null;
  readonly scriptName: () => string | null;
  readonly revision: () => number | null;
  readonly line: (id: string) => PluginLineHandle | null;
  readonly edit: (edits: PluginEdit[], options?: { preview?: boolean }) => PluginEditResult;
  readonly replaceSelection: (text: string) => PluginEditResult;
  readonly replaceScript: (text: string) => PluginEditResult;
  readonly createScript: (name: string, text: string) => string | null;
  readonly on: (name: PluginEventName, handler: (event: PluginEvent) => void | Promise<void>) => { dispose(): void };
  readonly theme: { current(): Record<string, string> };
  readonly settings: { get(key: string): unknown; set(key: string, value: unknown): Promise<unknown> };
  readonly commands: { update(id: string, state: PluginOptions): boolean };
  readonly ui: {
    alert: PluginRequest<boolean>;
    confirm: PluginRequest<boolean>;
    prompt: PluginRequest<string>;
    dialog: PluginRequest<string>;
    form: PluginRequest<Record<string, unknown>>;
    select: PluginRequest<string>;
    multiSelect: PluginRequest<string[]>;
    notify: PluginRequest<boolean>;
    openSettings: PluginRequest<Record<string, unknown>>;
    openFile: PluginRequest<PluginChoice>;
    chooseFolder: PluginRequest<PluginChoice>;
    saveFile: PluginRequest<PluginChoice>;
    openWindow: PluginRequest<boolean>;
    openPanel: PluginRequest<boolean>;
    popover: PluginRequest<boolean>;
    send(id: string, data: Record<string, unknown>): boolean;
    surface(id: string, action: "show" | "focus" | "hide" | "close" | "resize", options?: PluginOptions): boolean;
    toolbar: PluginRequest<boolean>;
    suggestions: PluginRequest<boolean>;
    reset: PluginRequest<boolean>;
    progress(options?: PluginOptions): Promise<PluginTask>;

    readonly statusBar: { set(item: PluginStatus): void; remove(id: string): void };
    readonly decorations: { set(revision: number, ranges: PluginMark[]): void; clear(): void };
  };
  readonly lines: () => readonly PluginLine[];
  readonly lineById: (id: string) => PluginLine | null;
  readonly scenes: () => readonly unknown[];
  readonly outline: () => { readonly sections: readonly unknown[]; readonly scenes: readonly unknown[] };
  readonly sections: () => readonly unknown[];
  readonly synopses: () => readonly unknown[];
  readonly characters: () => readonly unknown[];
  readonly dialogues: () => readonly unknown[];
  readonly currentLine: () => PluginLine | null;
  readonly currentScene: () => unknown | null;
  readonly selection: () => { readonly from: number; readonly to: number; readonly lineIds: readonly string[] };
};
