import type { ScreenplaySnapshot } from "./screenplaySnapshot";

// Keep ordering across editor remounts, including rapid A → B → A switches.
let clock = 0;
let current: string | undefined;
export function nextActivation() {
  current = undefined;
  window.dispatchEvent(new Event("plugin-revoke"));
  return (clock = Math.max(clock + 1, Date.now() * 1000));
}
export function acknowledge(activation: number, script: string) {
  if (activation === clock && !current) {
    current = JSON.stringify([activation, script]);
    window.dispatchEvent(new Event("plugin-activated"));
  }
}
export function activePluginTarget() {
  return current;
}

export function moveCursor(snapshot: ScreenplaySnapshot, from: number, to: number): ScreenplaySnapshot {
  const lines = snapshot.lines;
  let lo = 0,
    hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].to < from) lo = mid + 1;
    else hi = mid;
  }
  const first = lines[lo];
  const lineIds: string[] = [];
  for (let i = lo; i < lines.length && lines[i].from <= to; i++) lineIds.push(lines[i].id);
  return {
    ...snapshot,
    currentLineId: first?.id ?? null,
    currentSceneId: first?.sceneId ?? null,
    selection: { from, to, lineIds },
  };
}
