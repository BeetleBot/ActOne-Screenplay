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

Select the screenplay or prose document in Scripts, then press **Ctrl+P** to open PDF Preview. Review the options and choose **Export PDF**. Each export uses the active document. To export another screenplay, switch to it and repeat.

## Legacy Compatibility

When opening a standalone `.fountain` file or pre-multi-script `.actone` file:
- A single script is created named after the file
- On save as `.actone`, the project is stored in the standard multi-script format

## Opening older and newer projects

You can open earlier ActOne projects and save them in the current format when ready. Use **Save As** to keep an earlier copy. If a newer version of ActOne saved your project, a message recommends updating for the best experience. Earlier releases can lose unfamiliar features on save.

If ActOne opens a recovery copy, use **Save As** with a different name. Keep the original so you can reopen it with a compatible version.

## Keeping drafts separate

Revision data belongs to each screenplay. When you duplicate a screenplay, the copy keeps its existing marks with automatic tracking paused. You can rename and reorder drafts without changing which screenplay owns those marks.

## Diff Viewer and recovery

Diff Viewer uses the separate `diff-viewer` Tauri window, with its own event channel, maximized launch, custom title bar and edge resize handles. Revision Options can stay open or pinned. Each mounted window receives the owner’s current session ID. The viewer sends decisions to the editor, which rechecks both snapshots and recomputes alignment before dispatching one isolated history transaction. Choosing a suggested cut deletes its text on Commit or clears only its suggestion on Don’t Commit. A comparison decision keeps the modified fragment or restores the original fragment. Draft approvals last for the current comparison session. A fresh comparison against the unmodified reference can show the differences again.

The Changes list includes pending removals independently of native text differences. A standalone script can review them against its current text. Commit All in the viewer confirms the remaining comparison decisions, while Commit All in Revision Options invokes the existing screenplay-wide review and optional duplicate. The viewer requires an editable active Modified script. A stale snapshot requires Refresh. Both bulk controls are disabled when their own review queue is empty.


The Scripts menu dispatches a comparison request with the selected script ID and the active editor ID. The editor owns both project mutations and history. RevisionControls reads the live CodeMirror document for the active draft and the in-memory project for other screenplays. The child revision window receives read-only snapshots. An editor switch closes the session. Each apply checks both drafts and the active target against the owner, including edit versions, text and native marks. External inputs use the project reader or the native screenplay importer. The owner reads the files again before applying.

The comparison command runs in a blocking Rust worker. Scene and line anchors partition the word alignment. The worker bounds the alignment table, checks for newer requests and returns UTF-16 spans, change groups, word counts and overview positions. Hidden notes split source ranges, so a revision cannot silently absorb a production tag. Compare Formatting includes Fountain syntax. The read-only CodeMirror document virtualizes the combined view and either full draft. Only explicit navigation can move an editor selection.

Generation reruns comparison against the captured pair in the owner. Each insertion contributes its Modified ranges. A group with only deletions contributes one anchor. Rust checks overlaps, protects removal suggestions and coalesces repeated marks. One isolated CodeMirror transaction applies metadata to the active target. Replacement uses a full-document edit with reset history effects so undo recovers the previous text and marks. Restore as New Script creates a new UUID, clones available revision metadata and disables tracking.
