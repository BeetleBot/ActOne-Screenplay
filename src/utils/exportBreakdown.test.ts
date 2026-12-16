import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exportBreakdown } from "./exportBreakdown";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const report = { id: "cast", label: "Cast", columns: ["Character"], rows: [["DEEPAK"]] };

beforeEach(() => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  vi.clearAllMocks();
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

it.each([
  ["Interstellar", "Scenes", "Interstellar_scenes.csv"],
  ["Red Flags.fountain", "Time of Day", "Red Flags_time-of-day.csv"],
  ["அருண்: Cut 2", "Hair & Makeup", "அருண்- Cut 2_hair-makeup.csv"],
  ["", "Cast", "Untitled_cast.csv"],
])("suggests a portable filename for %s and %s", async (title, label, defaultName) => {
  invoke.mockResolvedValue(defaultName);
  await expect(exportBreakdown({ ...report, label }, title)).resolves.toBe(true);
  expect(invoke).toHaveBeenCalledWith("export_breakdown_csv", {
    defaultName,
    content: '"Character"\r\n"DEEPAK"\r\n',
  });
});

it("treats a canceled native export as unsaved", async () => {
  invoke.mockResolvedValue(null);
  await expect(exportBreakdown(report, "Interstellar")).resolves.toBe(false);
});
