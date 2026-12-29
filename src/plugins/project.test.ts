import { describe, expect, it, vi } from "vitest";
import { savedProject } from "./project";

const target = { projectId: "a", generation: 1 };
function setup(filePath: string | null = "/Draft.actone", isDirty = true) {
  const file = { id: "a", filePath, isDirty, isSaving: false };
  const actions = {
    currentProject: () => file,
    saveFile: vi.fn(async (_id?: string, written?: () => void) => {
      written?.();
    }),
    saveFileAs: vi.fn(async () => {
      file.filePath = "/New.actone";
      return file.filePath;
    }),
  };
  return { file, actions };
}

describe("saved project operation", () => {
  it("uses a clean saved file directly", async () => {
    const { actions } = setup("/Project.actone.zip", false);
    const confirm = vi.fn();
    expect(await savedProject(actions, confirm, target, () => true)).toBe("/Project.actone.zip");
    expect(confirm).not.toHaveBeenCalled();
  });
  it.each(["last", "save", "cancel"])("handles dirty project choice %s", async (choice) => {
    const { actions } = setup();
    const answer = await savedProject(
      actions,
      async () => choice,
      target,
      () => true,
    );
    expect(answer).toBe(choice === "cancel" ? null : "/Draft.actone");
    expect(actions.saveFile).toHaveBeenCalledTimes(choice === "save" ? 1 : 0);
  });
  it.each([null, "/Draft.md", "/Story.fountain"])("saves a bundle for %s", async (path) => {
    const { actions } = setup(path);
    expect(
      await savedProject(
        actions,
        async () => "save",
        target,
        () => true,
      ),
    ).toBe("/New.actone");
    expect(actions.saveFileAs).toHaveBeenCalledWith("a", undefined, true);
  });
  it("does not resume after a cancelled or failed save", async () => {
    const { actions } = setup();
    actions.saveFile.mockResolvedValueOnce(undefined);
    expect(
      await savedProject(
        actions,
        async () => "save",
        target,
        () => true,
      ),
    ).toBeNull();
    const fresh = setup(null);
    fresh.actions.saveFileAs.mockResolvedValueOnce(null);
    expect(
      await savedProject(
        fresh.actions,
        async () => "save",
        target,
        () => true,
      ),
    ).toBeNull();
  });
  it("matches IDs across tab reordering and rejects a stale generation", async () => {
    const { actions, file } = setup();
    const tabs = [file, { ...file, id: "b" }];
    actions.currentProject = () => tabs.find((f) => f.id === "a")!;
    expect(
      await savedProject(
        actions,
        async () => {
          tabs.reverse();
          return "last";
        },
        target,
        () => true,
      ),
    ).toBe("/Draft.actone");
    let generation = 1;
    await expect(
      savedProject(
        actions,
        async () => {
          generation += 2;
          return "save";
        },
        target,
        () => generation === 1,
      ),
    ).rejects.toThrow(/changed/);
    expect(actions.saveFile).not.toHaveBeenCalled();
  });
});
