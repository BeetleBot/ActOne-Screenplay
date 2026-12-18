import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openAboutWindow } from "./aboutWindow";

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  create: vi.fn(),
  error: undefined as string | undefined,
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: class {
    static getByLabel = mocks.find;
    constructor(label: string, options: unknown) {
      mocks.create(label, options);
    }
    async once(event: string, callback: (event: { payload?: string }) => void) {
      if (event === "tauri://created" && !mocks.error) callback({});
      if (event === "tauri://error" && mocks.error) callback({ payload: mocks.error });
    }
  },
}));

describe("openAboutWindow", () => {
  beforeEach(() => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.clearAllMocks();
    mocks.find.mockResolvedValue(null);
    mocks.error = undefined;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens one fixed-size window for concurrent requests", async () => {
    await Promise.all([openAboutWindow(), openAboutWindow()]);
    expect(mocks.create).toHaveBeenCalledExactlyOnceWith("about", expect.objectContaining({
      url: "/?modal=about",
      width: 500,
      height: 470,
      resizable: false,
    }));
    expect(mocks.create.mock.calls[0][1]).not.toHaveProperty("parent");
  });

  it("restores and focuses the existing About window", async () => {
    const existing = {
      isMinimized: vi.fn().mockResolvedValue(true),
      unminimize: vi.fn().mockResolvedValue(undefined),
      setFocus: vi.fn().mockResolvedValue(undefined),
    };
    mocks.find.mockResolvedValue(existing);
    await openAboutWindow();
    expect(existing.unminimize).toHaveBeenCalledBefore(existing.setFocus);
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("allows retry after window creation fails", async () => {
    mocks.error = "Failed to open";
    await expect(openAboutWindow()).rejects.toThrow("Failed to open");
    mocks.error = undefined;
    await expect(openAboutWindow()).resolves.toBeUndefined();
  });
});
