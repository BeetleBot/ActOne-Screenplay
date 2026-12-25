# Multi-Script Projects

ActOne's `.actone` project format supports multiple named screenplay scripts within a single project file.

## Feature Overview

A single `.actone` project can contain multiple `.fountain` screenplay scripts (e.g., "Main Draft", "Director's Cut", "Act One", "Episode 1"). Each script is a separate Fountain document within the project.

## Landing Pad (Empty Project State)

Saving and reopening a project with no documents returns you to the Landing Pad.

When a new `.actone` project is created with no scripts, or if all existing scripts are deleted from a project, the main window enters the **Landing Pad** state:

- **Editor is replaced with Landing Pad UI**: A clean, centered desktop prompt ("Act One, Scene One. / Every screenplay starts here. Create your first script to begin writing.") with a **"Create a new script"** button.
- **Sidebar Feature Tabs Disabled**: Feature buttons (Outline, Notepad, Markers, Tasks, Snapshots, Sprint, Parking) in the Activity Bar are greyed out (`opacity: 0.35`, `pointerEvents: 'none'`) since they require an active screenplay.
- **Scripts Pane Active**: The sidebar automatically switches to and opens the Scripts pane so you can view project files and add or import scripts.
- **Status Bar & UrAI Muted**: Word counts, scene counts, and page metrics display *"No active script"*. The UrAI AI button is greyed out, unclickable, and its background glow is disabled.
- **Creating a Script**: Clicking "Create a new script" on the Landing Pad or the `[+]` button in the Scripts pane prompts for a name, adds the script to the project, and automatically transitions into the editor.

## Switching Scripts

**Via Status Bar:**
```
Project: MyProject.actone (Act One)                                     Words: 4,200  Pages: 12
```

Clicking the filename in the Status Bar opens a drop-up menu showing all scripts in the project. Select one to switch.

**Via Scripts Sidebar Tab:**
The Scripts tab (second in the activity bar — Content group) lists all documents as **rounded cards** (`8px` radius, `40px` min-height, soft shadow, drag handle `14px`):
- **Pill search** (`20px` radius) to filter documents; thin `6px` pill scrollbar
- Active document highlighted with `action.selected` + border glow and stronger shadow
- Click any card to switch; document-type tag (`SCRIPT`/`PROSE`, `5px` radius, `accent` vs `default`)
- Use the `[+]` menu to add a screenplay or prose document, or **Import File** to add an existing file to the project.
- Drag-and-drop reordering of documents; `⋮` menu (`16px` icon) per card: Rename / Duplicate / Move Up/Down / Delete
- **Import picker**: Click **Import** to open a file picker for all supported formats. The welcome screen imports a screenplay into a new project. The Scripts pane adds the selected screenplay or prose file to the current project. PDF and Word imports are available in the desktop app.
- **Drag-and-Drop Import**: Dragging external files (`.pdf`, `.fdx`, `.fadein`, `.docx`, `.fountain`, `.txt`, `.md`) directly into the Scripts pane automatically imports them into the active project (.pdf/.fdx/.fadein/.docx/.fountain as scripts; .md as prose)
- **Microsoft Word**: Click **Import File** in the desktop app and select your `.docx` file. ActOne uses paragraph layout to recognize scene headings, character cues, dialogue, and transitions. ActOne also recognizes a cover with a centered or Title-styled heading followed by a byline and author. After import, a Word Import Note reminds you to check the title page and screenplay formatting.

## Managing Documents

### Adding a Document

Click `[+]` in the Scripts sidebar or click "Create a new script" in the Landing Pad. Choose Screenplay or Prose, and enter a name when prompted.

### Renaming a Document

Double-click a document name in the list, or click the `⋮` menu and select "Rename". Enter the new name and press Enter. All per-document metadata (todos, notepad, character genders, parked snippets, production tags) is automatically migrated to the new name.

### Deleting a Document

Click the `⋮` menu and select "Delete." Confirm the deletion, then save the project to keep the change when you reopen it. You can reuse the deleted document’s name immediately. Deletion cannot be undone. You can recover the document only from an earlier version of the project file or a snapshot that contains it. If you delete the last remaining document in a project, the project transitions back to the **Landing Pad** state.

## Export

### Active Script Export

Export PDF (`Ctrl+P`) opens the preview and PDF export options for the active script or prose document. Suggested filename format: `{ProjectName}_{ScriptName}.pdf`

### Export All

The Scripts sidebar has an **Export All** button that exports every script in the project as separate files:
- `MyProject_Act One.pdf`
- `MyProject_Act Two.pdf`
- `MyProject_Act Three.pdf`

## Legacy Compatibility

When opening a standalone `.fountain` file or pre-multi-script `.actone` file:
- A single script is created named after the file
- On save as `.actone`, the project is stored in the standard multi-script format

## Opening older and newer projects

You can open earlier ActOne projects and save them in the current format when ready. Use **Save As** to keep an earlier copy. If a newer version of ActOne saved your project, a message recommends updating for the best experience. Earlier releases can lose unfamiliar features on save.

If ActOne opens a recovery copy, use **Save As** with a different name. Keep the original so you can reopen it with a compatible version.

## Keeping drafts separate

Revision data belongs to each screenplay. When you duplicate a screenplay, the copy keeps its existing marks with automatic tracking paused. You can rename and reorder drafts without changing which screenplay owns those marks.
