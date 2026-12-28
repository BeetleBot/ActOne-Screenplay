import Box from "@mui/material/Box";

interface SelectionIndicatorProps {
  checked?: boolean;
  indeterminate?: boolean;
  fontSize?: string;
}

export function SelectionIndicator({ checked, indeterminate, fontSize }: SelectionIndicatorProps) {
  return (
    <Box
      component="span"
      aria-hidden="true"
      sx={{
        display: "inline-grid",
        placeItems: "center",
        width: fontSize === "small" ? 12 : 14,
        height: fontSize === "small" ? 12 : 14,
        boxSizing: "border-box",
        flexShrink: 0,
        border: "1px solid currentColor",
        "&::after": {
          content: '""',
          width: "60%",
          height: indeterminate ? 2 : "60%",
          bgcolor: checked || indeterminate ? "currentColor" : "transparent",
        },
      }}
    />
  );
}
