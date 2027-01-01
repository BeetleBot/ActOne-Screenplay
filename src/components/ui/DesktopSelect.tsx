import { Box, Select, type SelectProps } from "@mui/material";
import { useId } from "react";

/** A compact choice field. Supply caption or an existing labelId / aria-label. */
export function DesktopSelect<Value = unknown>({ caption, sx, ...props }: SelectProps<Value> & { caption?: string }) {
  const id = useId();
  const field = (
    <Select<Value>
      size="small"
      {...props}
      native={false}
      labelId={caption ? id : props.labelId}
      sx={[
        {
          minWidth: 0,
          maxWidth: "100%",
          fontSize: 13,
          "& .MuiSelect-select": { display: "flex", alignItems: "center", minHeight: 18, py: "5px" },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
  if (!caption) return field;
  return (
    <Box sx={{ display: "grid", minWidth: 0, gap: 0.5 }}>
      <Box id={id} component="span" sx={{ fontSize: 12, fontWeight: 500 }}>
        {caption}
      </Box>
      {field}
    </Box>
  );
}
