import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { planRevisions, revisionGenerations, type RevisionRequest, type RevisionTarget } from "./revisionCore";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const desktop = window as unknown as Record<string, unknown>;
const mock = vi.mocked(invoke);
const target = { projectId: "show", documentId: "pilot", editVersion: 9 };
const request: RevisionRequest = { target, text: "abc", action: { type: "inspect" },
  revisions: { version: 1, activeGeneration: 1, tracking: false, ranges: [], anchors: [], removals: [] } };

beforeEach(() => { vi.resetAllMocks(); desktop.__TAURI_INTERNALS__ = {}; });
afterEach(() => { delete desktop.__TAURI_INTERNALS__; });

describe("revision service", () => {
  it("guards both commands outside the desktop app", async () => {
    delete desktop.__TAURI_INTERNALS__;
    expect(() => revisionGenerations()).toThrow(/desktop/);
    await expect(planRevisions(request, () => target)).rejects.toThrow(/desktop/);
    expect(mock).not.toHaveBeenCalled();
  });

  it("reads the native table and returns an exact matching plan", async () => {
    const table = [{ id: 0, name: "White", symbol: "" }];
    const result = { target, text: "abc" };
    mock.mockResolvedValueOnce(table).mockResolvedValueOnce(result);
    expect(await revisionGenerations()).toEqual(table);
    expect(mock).toHaveBeenCalledWith("revision_generations");
    expect(await planRevisions(request, () => target)).toEqual(result);
    expect(mock).toHaveBeenCalledWith("plan_revisions", { request });
  });

  it.each([{ ...target, projectId: "other" }, { ...target, documentId: "other" }, { ...target, editVersion: 10 }, undefined])(
    "drops late answers, late failures and pre-existing mismatches %j", async changed => {
      let current: RevisionTarget | undefined = target;
      mock.mockResolvedValueOnce({ target });
      const pending = planRevisions(request, () => current);
      current = changed;
      expect(await pending).toBeUndefined();
      current = target;
      mock.mockRejectedValueOnce("stale");
      const failed = planRevisions(request, () => current);
      current = changed;
      expect(await failed).toBeUndefined();
      expect(await planRevisions(request, () => current)).toBeUndefined();
      expect(mock).toHaveBeenCalledTimes(2);
    },
  );

  it("checks the echoed target and surfaces current validation errors", async () => {
    mock.mockResolvedValueOnce({ target: { ...target, editVersion: 8 } }).mockRejectedValueOnce("Invalid UTF-16 offset");
    expect(await planRevisions(request, () => target)).toBeUndefined();
    await expect(planRevisions(request, () => target)).rejects.toThrow(/Invalid UTF-16 offset/);
  });
});