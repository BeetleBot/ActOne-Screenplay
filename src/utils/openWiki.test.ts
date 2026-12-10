import { openUrl } from "@tauri-apps/plugin-opener";
import { expect, it, vi } from "vitest";
import { openWiki, WIKI_URL } from "./openWiki";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

it("opens the GitHub wiki through the native desktop opener", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  try {
    await openWiki();
    expect(openUrl).toHaveBeenCalledWith(WIKI_URL);
  } finally {
    vi.unstubAllGlobals();
  }
});
