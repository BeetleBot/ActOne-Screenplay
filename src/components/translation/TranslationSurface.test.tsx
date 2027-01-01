import { expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TranslationSurface } from "./TranslationSurface";
import { analyzeDocument, type TranslationData } from "./document";
import type { TranslationJob } from "../../context/UIContext";
import { cleanTranslationText, translationPercent } from "../../utils/translationProgress";

const job: TranslationJob = {
  nativeJobId: "job",
  fileId: "project",
  scriptIndex: 1,
  scriptName: "Copy",
  sourceScriptName: "Original",
  lang: "Tamil",
  langCode: "ta",
  langNative: "தமிழ்",
  model: "local",
  provider: "ollama",
  state: "running",
  statusMessage: "Translating",
  totalScenes: 50,
  completedScenes: 0,
  currentSceneHeading: "INT. ROOM",
  currentSceneIndex: 7,
  translatedLines: 39,
  totalLines: 646,
};
const data: TranslationData = {
  session: "test",
  source: "Original",
  counts: [],
  languages: [],
  models: [],
  job,
  busy: false,
  error: "",
  pausing: false,
};
it("shows saved progress even when no scenes are complete", () => {
  const send = vi.fn();
  render(<TranslationSurface data={data} send={send} embedded />);
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "6");
  expect(screen.getByText("Scene 7 of 50")).toBeVisible();
  fireEvent.click(screen.getByText("Run in Background"));
  expect(send).toHaveBeenCalledWith("close");
  expect(translationPercent({ translatedLines: 999, totalLines: 1000 })).toBe(99);
});
it("pages through failed passages and only offers retry on incomplete results", () => {
  const send = vi.fn();
  const finished = {
    ...job,
    state: "completed" as const,
    completedScenes: 49,
    translatedLines: 644,
    failedScenes: 1,
    failures: [
      { line: 4, scene: 2, text: "First" },
      { line: 6, scene: 2, text: "Second" },
    ],
  };
  const { rerender } = render(<TranslationSurface data={{ ...data, job: finished }} send={send} embedded />);
  expect(screen.getByText("49 of 50 scenes complete")).toBeVisible();
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText(/Show scene 2/));
  expect(send).toHaveBeenCalledWith({ line: 6 });
  fireEvent.click(screen.getByText("Retry 2 elements"));
  expect(send).toHaveBeenCalledWith("retry");
  fireEvent.click(screen.getByText("Retry this line"));
  expect(send).toHaveBeenCalledWith({ retryLine: 6 });
  fireEvent.click(screen.getByText("Keep original"));
  expect(send).toHaveBeenCalledWith({ keepLine: 6, keep: true });
  rerender(<TranslationSurface data={{ ...data, job: { ...finished, keptLines: [6] } }} send={send} embedded />);
  expect(screen.getByText("Retry 1 element")).toBeVisible();
  fireEvent.click(screen.getByText("Undo keep"));
  expect(send).toHaveBeenCalledWith({ keepLine: 6, keep: false });
  rerender(<TranslationSurface data={{ ...data, job: { ...finished, keptLines: [4, 6] } }} send={send} embedded />);
  expect(screen.getByText("Finished with originals")).toBeVisible();
  expect(screen.queryByText("Retry 2 elements")).toBeNull();
  rerender(
    <TranslationSurface
      data={{ ...data, job: { ...job, state: "completed", translatedLines: 646, completedScenes: 50 } }}
      send={send}
      embedded
    />,
  );
  expect(screen.getByText("Translation complete")).toBeVisible();
  expect(screen.queryByRole("button", { name: /retry|resume/i })).toBeNull();
});
it("keeps production metadata outside translation and previews", () => {
  const text = "INT. LIBRARY - DAY [[purple]] #4C#";
  expect(cleanTranslationText(text)).toBe("INT. LIBRARY - DAY");
  expect(analyzeDocument(text).analyzed[0].part.cleanText).toBe("INT. LIBRARY - DAY");
  expect(cleanTranslationText("!She *runs*.")).toBe("She runs.");
});
