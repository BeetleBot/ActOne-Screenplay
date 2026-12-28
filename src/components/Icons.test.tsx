import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { STORAGE_KEYS } from "../constants";
import {
  AddIcon, CloseIcon, SearchIcon, SaveIcon, SettingsIcon,
  DeleteIcon, ZoomInIcon, ZoomOutIcon, HelpOutlinedIcon,
  KeyboardArrowDownIcon, MoreVertIcon, BookmarkIcon,
  BreakdownsIcon, RevisionIcon, DiffViewerIcon,
} from "./Icons";

const icons = [
  AddIcon, CloseIcon, SearchIcon, SaveIcon, SettingsIcon,
  DeleteIcon, ZoomInIcon, ZoomOutIcon, HelpOutlinedIcon,
  KeyboardArrowDownIcon, MoreVertIcon, BookmarkIcon
];

describe("Icons", () => {
  for (const Icon of icons) {
    it(`${Icon.name || "Icon"} renders an SVG`, () => {
      const { container } = render(React.createElement(Icon));
      const svg = container.querySelector("svg");
      expect(svg).toBeTruthy();
    });
  }

  it("uses the same icon drawing regardless of a legacy style preference", () => {
    localStorage.setItem(STORAGE_KEYS.ICON_STYLE, "regular");
    const { container, rerender } = render(<SearchIcon />);
    const original = container.querySelector("svg")?.innerHTML;
    localStorage.setItem(STORAGE_KEYS.ICON_STYLE, "duotone");
    rerender(<SearchIcon />);
    expect(container.querySelector("svg")?.innerHTML).toBe(original);
    expect(container.querySelector('[fill-opacity="0.4"]')).toBeTruthy();
    localStorage.removeItem(STORAGE_KEYS.ICON_STYLE);
  });

  for (const Icon of [BreakdownsIcon, RevisionIcon, DiffViewerIcon]) {
    it("renders the existing custom icon", () => {
      const { container } = render(React.createElement(Icon));
      expect(container.querySelector("svg")).toBeTruthy();
    });
  }
});
