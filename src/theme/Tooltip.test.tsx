import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import { describe, expect, it } from "vitest";
import { createActOneTheme, themes } from "./muiTheme";

describe("tooltip styling", () => {
  it.each(themes.map((theme) => [theme.name, theme] as const))(
    "renders a square tooltip in the %s theme",
    (_name, theme) => {
      render(
        <ThemeProvider theme={createActOneTheme(theme)}>
          <Tooltip title="Tooltip details" open>
            <button type="button">Target</button>
          </Tooltip>
        </ThemeProvider>,
      );

      expect(screen.getByRole("tooltip").querySelector(".MuiTooltip-tooltip")).toHaveStyle({ borderRadius: "0" });
    },
  );
});
