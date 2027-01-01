import type { TranslationJob } from "../context/UIContext";
import { stripFormatting } from "../parser/FountainParser";

export function translationPercent(job: Pick<TranslationJob, "translatedLines" | "totalLines">) {
  const total = job.totalLines || 0;
  const count = job.translatedLines || 0;
  return !total || !count ? 0 : count >= total ? 100 : Math.min(99, Math.floor((count * 100) / total));
}

export function cleanTranslationText(text: string) {
  return stripFormatting(text)
    .replace(/^[.!@~>]+\s*/, "")
    .replace(/\s*#[^#]+#\s*$/, "")
    .trim();
}

export function translationActive(job?: TranslationJob | null) {
  return !!job && ["running", "waiting", "paused", "preflight"].includes(job.state);
}
