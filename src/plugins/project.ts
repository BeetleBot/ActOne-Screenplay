import type { FileActions } from "../context/FileSubscriptions";
import type { ConfirmOptions } from "../context/CustomModalContext";
import { isActonePath } from "../utils/scriptMode";

export interface Target {
  projectId: string;
  generation: number;
  scriptId?: string;
  revision?: number;
}

export async function savedProject(
  actions: Pick<FileActions, "currentProject" | "saveFile" | "saveFileAs">,
  confirm: (options: ConfirmOptions) => Promise<string>,
  target: Target,
  current: () => boolean,
) {
  function project() {
    const file = actions.currentProject();
    if (!current() || file?.id !== target.projectId)
      throw new Error("The active project changed. Run the command again.");
    return file;
  }
  const file = project();
  const path = file.filePath;
  const cancel = { value: "cancel", label: "Cancel" };
  if (!path || !isActonePath(path)) {
    const choice = await confirm({
      title: "Save project before extraction",
      message: "Choose Save As to create an ActOne project, then select where to extract its files.",
      buttons: [cancel, { value: "save", label: "Save As", variant: "contained" }],
    });
    if (choice !== "save") return null;
    project();
    const saved = await actions.saveFileAs(file.id, undefined, true);
    if (!saved) return null;
    if (project().filePath !== saved || !isActonePath(saved))
      throw new Error("Save the project as an ActOne file and try again.");
    return saved;
  }
  if (file.isDirty) {
    const choice = await confirm({
      title: "Extract saved project",
      message: (path.split(/[/\\]/).pop() || path) + " has unsaved changes. Which version do you want to extract?",
      buttons: [
        cancel,
        { value: "last", label: "Extract Last Saved" },
        { value: "save", label: "Save and Extract", variant: "contained" },
      ],
    });
    if (choice !== "save" && choice !== "last") return null;
    if (project().filePath !== path) throw new Error("The project was renamed. Run the command again.");
    if (choice === "save") {
      let written = false;
      await actions.saveFile(file.id, () => {
        written = true;
      });
      if (!written) return null;
    }
  }
  if (project().filePath !== path) throw new Error("The project was renamed. Run the command again.");
  return path;
}
