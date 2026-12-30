import { Annotation, type Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import { lineIdsField } from "../editor/lineIds";

export interface Edit {
  lineId?: string;
  from?: number;
  to?: number;
  text: string;
  selection?: boolean;
}
export const pluginSource = Annotation.define<string>();
export const pluginOrigin = new WeakMap<Text, string>();
export interface PluginEditRequest {
  owner: string;
  activation: number | null;
  scriptId: string;
  revision: number;
  text?: string;
  op?: "selectLine" | "scrollLine" | "editRanges";
  generation?: number;
  expectedActivation?: number;
  lineId?: string;
  edits?: Edit[];
  preview?: boolean;
}
export interface EditPreview {
  line: number;
  before: string;
  after: string;
}
export type PluginEditResult = { ok: true; preview?: EditPreview[] } | { ok: false; error: string; code?: string };
type Handler = (request: PluginEditRequest) => PluginEditResult | Promise<PluginEditResult>;
let handler: Handler | null = null;

export function registerPluginEditHandler(next: Handler) {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

export async function applyPluginEdit(request: PluginEditRequest): Promise<PluginEditResult> {
  if (!handler) return { ok: false, error: "No active screenplay editor." };
  try {
    return await handler(request);
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

function conflict(code: string, error: string): PluginEditResult {
  return { ok: false, code, error };
}
function boundary(doc: Text, pos: number) {
  if (!Number.isSafeInteger(pos) || pos < 0 || pos > doc.length) return false;
  return pos === 0 || pos === doc.length || !/[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(doc.sliceString(pos - 1, pos + 1));
}

export function executeEditorRequest(
  view: EditorView,
  r: PluginEditRequest,
  script: string | null | undefined,
  activation: number,
  flush: () => void,
): PluginEditResult {
  const { state } = view;
  const { doc } = state;
  const ids = state.field(lineIdsField, false);
  if (
    !script ||
    r.scriptId !== script ||
    r.activation !== activation ||
    !ids ||
    (r.op && (r.expectedActivation !== activation || r.generation !== ids.generation)) ||
    ids.revision !== r.revision
  )
    return conflict("stale", "The screenplay changed. Refresh and try again.");
  function line(id?: string) {
    const index = id ? ids!.ids.indexOf(id) : -1;
    return index < 0 ? null : doc.line(index + 1);
  }
  if (r.op === "scrollLine" || r.op === "selectLine") {
    const target = line(r.lineId);
    if (!target) return conflict("missing", "Line no longer exists.");
    if (r.op === "scrollLine") view.dispatch({ effects: EditorView.scrollIntoView(target.from, { y: "center" }) });
    else view.dispatch({ selection: { anchor: target.from, head: target.to }, scrollIntoView: true });
    return { ok: true };
  }
  if (state.readOnly || !state.facet(EditorView.editable))
    return conflict("readonly", "The active screenplay is read-only.");
  const edits: Edit[] | undefined = r.op
    ? r.edits
    : typeof r.text === "string"
      ? [{ from: 0, to: doc.length, text: r.text }]
      : undefined;
  if (!Array.isArray(edits) || !edits.length || edits.length > 200)
    return conflict("invalid", "Provide 1 to 200 edits.");
  const changes = [];
  let size = doc.length;
  for (const edit of edits) {
    if (!edit || typeof edit.text !== "string") return conflict("invalid", "Expected replacement text.");
    let { from, to } = edit;
    if (edit.lineId !== undefined) {
      if (from !== undefined || to !== undefined || edit.selection)
        return conflict("invalid", "Use one target per edit.");
      const target = line(edit.lineId);
      if (!target) return conflict("missing", "Line no longer exists.");
      from = target.from;
      to = target.to;
    }
    if (from === undefined || to === undefined || !boundary(doc, from) || !boundary(doc, to) || from > to)
      return conflict("range", "Invalid screenplay range.");
    if (
      edit.selection &&
      (state.selection.ranges.length !== 1 || state.selection.main.from !== from || state.selection.main.to !== to)
    )
      return conflict("selection", "The selection changed. Select the text again.");
    const insert = edit.text.replace(/\r\n?/g, "\n");
    size += insert.length - (to - from);
    changes.push({ from, to, insert });
  }
  if (size > 1048576) return conflict("limit", "The edited screenplay is too large.");
  changes.sort((a, b) => a.from - b.from);
  for (let i = 1; i < changes.length; i++) {
    const prev = changes[i - 1],
      next = changes[i];
    if (prev.to > next.from || prev.from === next.from) return conflict("overlap", "Edits overlap.");
  }
  if (r.preview)
    return {
      ok: true,
      preview: changes.map(({ from, to, insert }) => ({
        line: doc.lineAt(from).number,
        before: doc.sliceString(from, to),
        after: insert,
      })),
    };
  const effective = changes.filter((c) => doc.sliceString(c.from, c.to) !== c.insert);
  if (effective.length) {
    const tr = state.update({
      changes: effective,
      userEvent: "input.plugin",
      annotations: [pluginSource.of(r.owner), isolateHistory.of("full")],
    });
    if (!tr.newDoc.eq(state.changes(effective).apply(doc)))
      return conflict("blocked", "Editor restrictions prevented this edit.");
    pluginOrigin.set(tr.newDoc, r.owner);
    view.dispatch(tr);
    flush();
  }
  return { ok: true };
}
