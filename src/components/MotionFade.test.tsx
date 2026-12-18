import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Dialog, DialogTitle, ThemeProvider } from "@mui/material";
import { createActOneTheme, themes } from "../theme/muiTheme";

it("dismisses an Escape-closed dialog before its ordinary exit duration", () => {
  vi.useFakeTimers();
  function Example() {
    const [open, setOpen] = useState(true);
    return <ThemeProvider theme={createActOneTheme(themes[0])}>
      <Dialog open={open} onClose={() => setOpen(false)}>
        <DialogTitle>Example dialog</DialogTitle>
      </Dialog>
    </ThemeProvider>;
  }
  const view = render(<Example />);
  try {
    act(() => vi.advanceTimersByTime(300));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("Example dialog")).toBeNull();
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
