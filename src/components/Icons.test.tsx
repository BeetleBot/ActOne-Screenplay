import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import * as Coolicons from "@coolicons/react/bulk/sharp";
import { STORAGE_KEYS } from "../constants";
import {
  AddIcon, CloseIcon, SearchIcon, SaveIcon, SettingsIcon,
  DeleteIcon, ZoomInIcon, ZoomOutIcon, HelpOutlinedIcon,
  KeyboardArrowDownIcon, MoreVertIcon, BookmarkIcon,
  BreakdownsIcon, RevisionIcon, DiffViewerIcon, GarageIcon, UrAIIcon, PinRevisionWindowIcon, PushPinIcon, SupportHeartIcon,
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

  it.each([
    [GarageIcon, Coolicons.Inbox],
    [UrAIIcon, Coolicons.Sparkle],
    [PinRevisionWindowIcon, Coolicons.Pin],
    [PushPinIcon, Coolicons.Pin],
    [DiffViewerIcon, Coolicons.GitCompare],
    [RevisionIcon, Coolicons.FileClockCorner],
    [BreakdownsIcon, Coolicons.LayoutBoard],
    [SupportHeartIcon, Coolicons.HeartHandshake],
  ])("uses the selected coolicon drawing", (Icon, Source) => {
    const icon = render(React.createElement(Icon));
    const source = render(React.createElement(Source));
    const iconPaths = [...icon.container.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    const sourcePaths = [...source.container.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    expect(iconPaths.length).toBeGreaterThan(0);
    expect(iconPaths).toEqual(sourcePaths);
  });
});
