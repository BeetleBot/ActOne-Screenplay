import { useContextActions } from "./menuActions";
import { useState } from "react";
import { Button, Box, Popover, LinearProgress } from "@mui/material";
import { usePluginUI, task, keyOf, firePlugin } from "./uiState";
import type { RequestUI } from "./fields";
function bar(t: RequestUI) {
  const v = t.options.value;
  return (
    <LinearProgress
      aria-label={t.options.title || t.name}
      variant={typeof v === "number" ? "determinate" : "indeterminate"}
      value={typeof v === "number" ? Math.min(100, Math.max(0, v)) : undefined}
    />
  );
}
export function TaskIndicator() {
  const { tasks, tools } = usePluginUI();
  const [anchor, set] = useState<HTMLElement | null>(null);
  return (
    <>
      {tools
        .filter((t) => t.op === "toolbar" && t.options.anchor !== "selection")
        .map((t) =>
          t.options.items?.map((i) => (
            <Button size="small" key={t.owner + i.command} onClick={() => firePlugin(t.owner, i.command)}>
              {i.label}
            </Button>
          )),
        )}
      {!!tasks.length && (
        <>
          <Button size="small" sx={{ fontSize: 11, maxWidth: 180 }} onClick={(e) => set(e.currentTarget)}>
            <Box
              role="status"
              aria-live="polite"
              sx={{ width: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            >
              {tasks.length === 1
                ? tasks[0].options.message || tasks[0].options.title || tasks[0].name
                : tasks.length + " tasks"}
              {bar(tasks[0])}
            </Box>
          </Button>
          <Popover
            open={!!anchor}
            anchorEl={anchor}
            onClose={() => set(null)}
            anchorOrigin={{ vertical: "top", horizontal: "right" }}
            transformOrigin={{ vertical: "bottom", horizontal: "right" }}
          >
            <Box sx={{ p: 2, width: 280 }}>
              {tasks.map((t) => (
                <Box key={keyOf(t)} sx={{ mb: 1 }}>
                  {t.name} · {t.options.title}
                  {bar(t)}
                  {t.options.cancellable && (
                    <Button onClick={() => task({ ...t, options: { ...t.options, action: "cancel" } })}>Cancel</Button>
                  )}
                </Box>
              ))}
            </Box>
          </Popover>
        </>
      )}
    </>
  );
}

import { Checkbox, Menu, MenuItem, Typography } from "@mui/material";
import type { PluginStatusBarItem } from "./registry";
export function PluginStatusItems({ items }: { items: PluginStatusBarItem[] }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const owner = anchor?.dataset.pluginStatus?.split(":")[0];
  const actions = useContextActions("statusItem", !!anchor, owner);
  const [hidden, hide] = useState<string[]>(() => {
    try {
      const keys = JSON.parse(localStorage.getItem("plugin.status.hidden") || "[]");
      return Array.isArray(keys) ? keys : [];
    } catch {
      return [];
    }
  });
  const key = (i: PluginStatusBarItem) => i.pluginId + ":" + i.id;
  const run = (i: PluginStatusBarItem) => {
    if (i.command?.startsWith(i.pluginId + ":")) firePlugin(i.pluginId, i.command.slice(i.pluginId.length + 1));
  };
  const shown = items.filter((i) => !hidden.includes(key(i))).slice(0, 3);
  return (
    <>
      {shown.map((i) => (
        <Typography
          key={key(i)}
          component={i.command ? "button" : "span"}
          title={i.tooltip || i.text}
          aria-label={i.tooltip || i.text}
          data-plugin-status={key(i)}
          onContextMenu={(e: React.MouseEvent<HTMLElement>) => {
            e.preventDefault();
            setAnchor(e.currentTarget);
          }}
          onClick={() => run(i)}
          sx={{
            fontSize: 11,
            color: "text.secondary",
            cursor: i.command ? "pointer" : "default",
            background: "transparent",
            border: 0,
            maxWidth: 160,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            px: 0.75,
          }}
        >
          {i.text}
        </Typography>
      ))}
      {!!items.length && (
        <Button
          size="small"
          aria-label="Plugin status items"
          sx={{ minWidth: 22 }}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          …
        </Button>
      )}
      <Menu open={!!anchor} anchorEl={anchor} onClose={() => setAnchor(null)}>
        {actions.map((item, index) => (
          <MenuItem
            key={index}
            onClick={() => {
              setAnchor(null);
              item.action();
            }}
          >
            {item.label}
          </MenuItem>
        ))}
        {items.map((i) => (
          <MenuItem
            key={key(i)}
            role="menuitemcheckbox"
            aria-checked={!hidden.includes(key(i))}
            onClick={() => {
              const next = hidden.includes(key(i)) ? hidden.filter((x) => x !== key(i)) : [...hidden, key(i)];
              hide(next);
              localStorage.setItem("plugin.status.hidden", JSON.stringify(next));
              setAnchor(null);
            }}
          >
            <Checkbox tabIndex={-1} size="small" checked={!hidden.includes(key(i))} />
            Show {i.text}
          </MenuItem>
        ))}
        {items
          .filter((i) => i.command)
          .map((i) => (
            <MenuItem
              key={"run:" + key(i)}
              onClick={() => {
                setAnchor(null);
                run(i);
              }}
            >
              {i.tooltip || i.text}
            </MenuItem>
          ))}
      </Menu>
    </>
  );
}
