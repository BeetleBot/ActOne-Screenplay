# Screenplay

Use script scope and `script.read`. Treat snapshots as read-only. Read again after a script change.

| ActOne method | Result |
| --- | --- |
| lines(), lineById(id), currentLine() | Line records including ID, kind, rawText, displayText, from and to. A missing lookup returns null. |
| scenes(), currentScene() | Scene headings and ranges, or the current scene when available |
| sections(), synopses(), outline() | Section hierarchy, synopsis records, or the combined sections and scenes |
| characters(), dialogues() | Character names, counts and dialogue records |
| scriptId(), scriptName(), revision(), selection() | Active identity, script display name, revision and selection offsets with line IDs |

Use UTF-16 offsets with an exclusive end. Store identifiers together with the script ID. See [UI Playground](../../../test-plugins/ui-playground).

With `script.write`, call `ActOne.replaceScript(text)` from a command to replace the active screenplay with the packaged revision. The host applies one undoable edit only when the document is editable and has not changed since the snapshot was read. It returns `{ok:true}` or `{ok:false,error}`. See [Fountain Fix](../../../plugins/official/FountainFix.actPlugin).

With `script.create`, call `ActOne.createScript(name, text)` to add a new Fountain file to the active project. It returns the unique script name or null. See [Every Line by a Character](../../../plugins/official/every-line-by-character/EveryLineByCharacter.actPlugin).
