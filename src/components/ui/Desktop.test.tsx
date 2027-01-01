import { FilterMenu } from "./FilterMenu";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Splitter } from "./Splitter";
import { ListRow } from "./ListRow";
import { navigateWorkspace } from "../layout/desktopNavigation";

it.each(["left", "right"] as const)("resizes and resets the %s divider", (side) => {
  const resize = vi.fn();
  render(<Splitter side={side} open width={300} resize={resize} onDrag={vi.fn()} />);
  const handle = screen.getByRole("separator");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(resize).toHaveBeenCalledWith(side === "left" ? 310 : 290);
  fireEvent.doubleClick(handle);
  expect(resize).toHaveBeenLastCalledWith(side === "left" ? 260 : 360);
});

it("cycles open panes and moves focus through rows without opening them", () => {
  const open = vi.fn();
  render(
    <div onKeyDown={navigateWorkspace}>
      <div id="activity-bar">
        <button>Tools</button>
      </div>
      <div id="header-bar" inert>
        <button>Hidden</button>
      </div>
      <div id="sidebar-container" className="sidebar-content">
        <ListRow>First</ListRow>
        <ListRow onClick={open}>Last</ListRow>
      </div>
    </div>,
  );
  const tools = screen.getByText("Tools");
  fireEvent.keyDown(tools, { key: "F6" });
  expect(screen.getByText("First")).toHaveFocus();
  fireEvent.keyDown(screen.getByText("First"), { key: "ArrowDown" });
  expect(screen.getByText("Last")).toHaveFocus();
  expect(open).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByText("Last"), { key: "F6", shiftKey: true });
  expect(tools).toHaveFocus();
});

it("shows color counts and clears the active filter without dismissing the menu", () => {
  const select = vi.fn();
  const close = vi.fn();
  render(
    <FilterMenu
      anchor={document.body}
      label="Filter Outline"
      close={close}
      groups={[
        {
          label: "Scene color",
          all: "All colors",
          total: 6,
          counts: { blue: 2 },
          selected: "blue",
          select,
          color: () => "#00f",
        },
      ]}
    />,
  );
  const active = screen.getByRole("menuitemradio", { name: /Blue.*2/ });
  expect(active).toHaveAttribute("aria-checked", "true");
  fireEvent.click(active);
  expect(select).toHaveBeenCalledWith(null);
  expect(close).not.toHaveBeenCalled();
});
