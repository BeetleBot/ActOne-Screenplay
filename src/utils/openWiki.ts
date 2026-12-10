import { logger } from "./logger";

export const WIKI_URL = "https://github.com/BeetleBot/ActOne-Screenplay/wiki";

export async function openWiki(): Promise<void> {
  if (typeof window === "undefined") return;
  if ("__TAURI_INTERNALS__" in window) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(WIKI_URL);
    } catch (error) {
      logger.error("wiki", "Failed to open the ActOne wiki", error);
    }
    return;
  }
  window.open(WIKI_URL, "_blank", "noopener,noreferrer");
}
