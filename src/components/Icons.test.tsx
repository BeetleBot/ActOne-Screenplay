import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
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

  describe("custom 3-variant icons", () => {
    afterEach(() => {
      cleanup();
      localStorage.removeItem(STORAGE_KEYS.ICON_STYLE);
    });

    for (const [label, Icon] of [
      ["BreakdownsIcon", BreakdownsIcon],
      ["RevisionIcon", RevisionIcon],
      ["DiffViewerIcon", DiffViewerIcon],
    ] as const) {
      it(`${label} renders Dual Tone (duotone), Solid (fill), and Stroke (regular) variants`, () => {
        localStorage.setItem(STORAGE_KEYS.ICON_STYLE, "duotone");
        const duotone = render(React.createElement(Icon));
        expect(duotone.container.querySelector('[opacity="0.2"]')).toBeTruthy();
        expect(duotone.container.querySelector('rect[stroke="currentColor"]')).toHaveAttribute("fill", "none");
        cleanup();

        localStorage.setItem(STORAGE_KEYS.ICON_STYLE, "fill");
        const fill = render(React.createElement(Icon));
        expect(fill.container.querySelector("mask")).toBeTruthy();
        cleanup();

        localStorage.setItem(STORAGE_KEYS.ICON_STYLE, "regular");
        const regular = render(React.createElement(Icon));
        expect(regular.container.querySelector("svg")).toBeTruthy();
        expect(regular.container.querySelector('rect[stroke="currentColor"]')).toHaveAttribute("fill", "none");
        expect(regular.container.querySelector('[opacity="0.2"]')).toBeNull();
        expect(regular.container.querySelector("mask")).toBeNull();
      });
    }
  });
});
