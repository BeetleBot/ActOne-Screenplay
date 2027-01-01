import { TextField, styled } from "@mui/material";
import { desktopMetrics as size } from "../../theme/desktopMetrics";

export const SearchField = styled(TextField)({
  "& .MuiInputBase-root": { minHeight: size.control, fontSize: 13 },
  "& input": { paddingBlock: 5 },
});
