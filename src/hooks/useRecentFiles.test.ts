import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { STORAGE_KEYS } from "../constants";
import { useRecentFiles } from "./useRecentFiles";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.clearAllMocks();
});

it("displays cached records immediately and removes confirmed missing paths in the background", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  localStorage.setItem(
    STORAGE_KEYS.RECENT_FILES,
    JSON.stringify([
      { path: "missing.actone", name: "Missing", lastOpened: 1 },
      { path: "existing.actone", name: "Existing", lastOpened: 2 },
    ]),
  );
  vi.mocked(invoke).mockResolvedValue(["missing.actone"]);
  const { result } = renderHook(() => useRecentFiles());
  expect(result.current.recentFiles).toHaveLength(2);
  expect(invoke).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(invoke).toHaveBeenCalledWith("missing_recent_files", { paths: ["missing.actone", "existing.actone"] });
  expect(result.current.recentFiles.map((file) => file.path)).toEqual(["existing.actone"]);
});

it("keeps cached records when drive validation fails", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  localStorage.setItem(
    STORAGE_KEYS.RECENT_FILES,
    JSON.stringify([{ path: "network.actone", name: "Network", lastOpened: 1 }]),
  );
  vi.mocked(invoke).mockRejectedValue(new Error("Drive unavailable"));
  const { result } = renderHook(() => useRecentFiles());
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(result.current.recentFiles).toHaveLength(1);
});
