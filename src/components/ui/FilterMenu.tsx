import { Box, Divider, ListSubheader, Menu, MenuItem } from "@mui/material";
import { SelectionIndicator } from "../SelectionIndicator";

interface FilterGroup {
  label: string;
  all: string;
  total?: number;
  counts: Record<string, number>;
  selected: string | null;
  select: (value: string | null) => void;
  color?: (name: string) => string | undefined;
}

interface FilterMenuProps {
  anchor: HTMLElement | null;
  close: () => void;
  label: string;
  groups: FilterGroup[];
}

export function FilterMenu({ anchor, close, label, groups }: FilterMenuProps) {
  if (!anchor) return null;
  return (
    <Menu
      open
      anchorEl={anchor}
      onClose={close}
      variant="menu"
      anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      transformOrigin={{ vertical: "top", horizontal: "right" }}
      slotProps={{ list: { "aria-label": label }, paper: { sx: { width: 248, maxHeight: "min(480px, 70vh)" } } }}
    >
      {groups.flatMap((group, index) => {
        const keys: (string | null)[] = [null, ...Object.keys(group.counts)];
        return [
          ...(index ? [<Divider key={group.label + "-divider"} />] : []),
          <ListSubheader disableSticky key={group.label}>
            {group.label}
          </ListSubheader>,
          ...keys.map((key) => {
            const checked = group.selected === key;
            const count = key === null ? group.total : group.counts[key];
            const name = key === null ? group.all : group.color ? key.charAt(0).toUpperCase() + key.slice(1) : key;
            return (
              <MenuItem
                key={JSON.stringify([group.label, key])}
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => group.select(checked ? null : key)}
                sx={{ gap: 1 }}
              >
                {group.color && (
                  <Box
                    aria-hidden
                    sx={{ width: 10, height: 10, flexShrink: 0, bgcolor: key ? group.color(key) : "transparent" }}
                  />
                )}
                <Box component="span" title={name} sx={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {name}
                </Box>
                {count !== undefined && (
                  <Box component="span" sx={{ fontVariantNumeric: "tabular-nums", opacity: 0.8 }}>
                    {count}
                  </Box>
                )}
                <SelectionIndicator checked={checked} fontSize="small" />
              </MenuItem>
            );
          }),
        ];
      })}
    </Menu>
  );
}
