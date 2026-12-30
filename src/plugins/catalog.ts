import { invoke } from "@tauri-apps/api/core";
import type { Manifest } from "./registry";

export interface CatalogItem {
  manifest: Manifest & { id: string };
  source: "Official" | "Community";
  author: string;
  digest: string;
  error: string | null;
  update: boolean;
  migrate: boolean;
}
export interface Catalog {
  plugins: CatalogItem[];
  warning: string | null;
}
export const autoUpdateKey = "plugin.autoUpdate";
export const fetchCatalog = () => invoke<Catalog>("plugin_catalog");
export const installCatalog = (item: CatalogItem) =>
  invoke<void>("plugin_install_catalog", { id: item.manifest.id, digest: item.digest });

export async function checkStartup() {
  const last = "plugin.lastCheck";
  if (Date.now() - Number(localStorage.getItem(last)) < 86400000) return "";
  const catalog = await fetchCatalog();
  if (catalog.warning) return "";
  const auto = localStorage.getItem(autoUpdateKey) === "1";
  const pending = catalog.plugins.filter((item) => item.update || item.migrate);
  let updated = 0;
  for (const item of pending) {
    if (item.migrate || auto) {
      await installCatalog(item);
      if (item.update) updated++;
    }
  }
  localStorage.setItem(last, String(Date.now()));
  if (updated) return "Plugins updated. Review permissions in Plugin Manager to enable them.";
  return pending.some((item) => item.update) ? "Plugin updates available in Plugin Manager." : "";
}
