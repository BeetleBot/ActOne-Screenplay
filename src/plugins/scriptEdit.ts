export interface PluginEditRequest {
  owner: string;
  activation: number | null;
  scriptId: string;
  revision: number;
  text: string;
}
export type PluginEditResult = { ok: true } | { ok: false; error: string };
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
