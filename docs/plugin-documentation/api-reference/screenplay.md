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

With `script.write`, call `ActOne.replaceScript(text)` from a command to replace the active screenplay with the packaged revision. The host applies one undoable edit only when the document is editable and has not changed since the snapshot was read. It returns `{ok:true}` or `{ok:false,error}`. See [Fountain Fix](https://github.com/BeetleBot/ActOnePlugins/blob/main/Plugins/Official/FountainFix/FountainFix.actPlugin).

With `script.create`, call `ActOne.createScript(name, text)` to add a new Fountain file to the active project. It returns the unique script name or null. See [Every Line by a Character](https://github.com/BeetleBot/ActOnePlugins/blob/main/Plugins/Official/EveryLineByCharacter/EveryLineByCharacter.actPlugin).

## Editing from a command

Use a script-scoped command with `script.read` and the permission for each operation. Resolve a fresh line handle for each invocation.

```js
const first = ActOne.lines()[0]
const line = first && ActOne.line(first.id)
if (line) {
  const result = line.scrollIntoView()
  if (!result.ok) console.warn(result.error)
}
```

- `script.navigate` allows `line.scrollIntoView()`. `script.select` allows `line.select()`.
- `script.write` allows `line.replace(text)`, `ActOne.replaceSelection(text)` and `ActOne.edit(edits, {preview: true})`.
- Supply 1–200 non-overlapping edits against the same snapshot. Each is `{lineId, text}` or `{from, to, text}`. Offsets count UTF-16 code units, with an exclusive end. Avoid splitting surrogate pairs or sharing a start offset.
- Multiple edits always require confirmation. The editor checks the active document, activation, generation and revision again before committing. Selection edits also require the original range. On failure, inspect `ok`, `code` and `error`. Ask the writer to retry with a fresh snapshot.
- One batch creates one undo step and uses the editor revision and save machinery. Event listeners cannot issue edits.

See [Line Editing](../../../test-plugins/line-editing/LineEditing.actPlugin) for a batch example.
