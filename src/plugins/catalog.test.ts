import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { autoUpdateKey, checkStartup } from "./catalog";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const item = { manifest: { id: "test.tool" }, digest: "fresh", update: true };
beforeEach(() => {
  localStorage.clear();
  vi.mocked(invoke)
    .mockReset()
    .mockResolvedValueOnce([{ manifest: item.manifest, enabled: false }])
    .mockResolvedValue({ plugins: [item] });
});
it("checks once a day and leaves updates manual by default", async () => {
  expect(await checkStartup()).toMatch(/available/);
  expect(await checkStartup()).toBe("");
  expect(vi.mocked(invoke).mock.calls).toEqual([["plugin_list"], ["plugin_catalog"]]);
});
it.each([[], [{ manifest: null }]].map((plugins) => ({ plugins })))(
  "keeps startup local without installed plugins ($plugins)",
  async ({ plugins }) => {
    localStorage.setItem(autoUpdateKey, "1");
    vi.mocked(invoke).mockReset().mockResolvedValueOnce(plugins);
    expect(await checkStartup()).toBe("");
    expect(vi.mocked(invoke).mock.calls).toEqual([["plugin_list"]]);
    expect(localStorage.getItem("plugin.lastCheck")).toBeNull();
  },
);
it("auto downloads only with opt-in and never enables code", async () => {
  localStorage.setItem(autoUpdateKey, "1");
  expect(await checkStartup()).toMatch(/Review/);
  expect(invoke).toHaveBeenCalledWith("plugin_install_catalog", { id: "test.tool", digest: "fresh" });
  expect(invoke).toHaveBeenCalledTimes(3);
});
it("never auto installs from an offline cache", async () => {
  localStorage.setItem(autoUpdateKey, "1");
  vi.mocked(invoke).mockResolvedValue({ plugins: [item], warning: "offline" });
  expect(await checkStartup()).toBe("");
  expect(vi.mocked(invoke).mock.calls).toEqual([["plugin_list"], ["plugin_catalog"]]);
});
