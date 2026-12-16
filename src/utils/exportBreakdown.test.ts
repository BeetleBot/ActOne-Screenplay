import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { exportBreakdown } from "./exportBreakdown";

const { save, invoke } = vi.hoisted(() => ({ save: vi.fn(), invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save }));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const report = { id: "cast", label: "Cast", columns: ["Character"], rows: [["DEEPAK"]] };

beforeEach(() => {
  Object.defineProperty(window, "__TAURI_INTERNALS__", { configurable: true, value: {} });
  vi.clearAllMocks();
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

it.each(["/tmp/cast", "/tmp/cast.custom"])("exports to the exact selected path %s", async path => {
  save.mockResolvedValue(path);
  await expect(exportBreakdown(report)).resolves.toBe(true);
  expect(save).toHaveBeenCalledWith({ defaultPath: "breakdown-cast.csv" });
  expect(invoke).toHaveBeenCalledWith("save_file_content", { path, content: '"Character"\r\n"DEEPAK"\r\n' });
});

it("does not save when the dialog is canceled", async () => {
  save.mockResolvedValue(null);
  await expect(exportBreakdown(report)).resolves.toBe(false);
  expect(invoke).not.toHaveBeenCalled();
});
