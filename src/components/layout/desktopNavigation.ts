import type { KeyboardEvent } from "react";

const panes = ["#activity-bar", "#header-bar", "#sidebar-container", ".editor-container", ".right-pane", "#status-bar"];

export function navigateWorkspace(event: KeyboardEvent<HTMLElement>) {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    !(event.target instanceof HTMLElement)
  )
    return;
  const root = event.currentTarget;
  const target = event.target;
  if (!root.contains(target) || target.closest('[role="dialog"], [role="menu"]')) return;
  if (event.key === "F6") {
    const available = panes
      .map((selector) => root.querySelector<HTMLElement>(selector))
      .filter((pane): pane is HTMLElement => !!pane && !pane.closest('[inert], [aria-hidden="true"]'));
    const current = available.findIndex((pane) => pane.contains(target));
    const direction = event.shiftKey ? -1 : 1;
    for (let i = 1; i <= available.length; i++) {
      const pane = available[(current + direction * i + available.length * 2) % available.length];
      const control =
        pane.querySelector<HTMLElement>('.cm-content[contenteditable="true"], .header-tab.active') ??
        pane.querySelector<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [tabindex="0"], textarea, iframe',
        ) ??
        pane;
      control.focus();
      if (pane.contains(document.activeElement)) {
        event.preventDefault();
        return;
      }
    }
  }
  if (!target.matches(".MuiListItemButton-root") || event.shiftKey) return;
  const list = target.closest('ul, [role="list"], .sidebar-content, .right-pane');
  if (!list) return;
  const rows = Array.from(list.querySelectorAll<HTMLElement>(".MuiListItemButton-root:not(.Mui-disabled)"));
  const index = rows.indexOf(target);
  if (index < 0) return;
  const next = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: rows.length - 1 };
  if (!Object.prototype.hasOwnProperty.call(next, event.key)) return;
  event.preventDefault();
  rows[next[event.key as keyof typeof next]]?.focus();
}
