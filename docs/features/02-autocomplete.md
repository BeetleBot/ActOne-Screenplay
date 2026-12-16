# Autocomplete (Ghost Text)

ActOne provides inline ghost-text autocomplete for screenplay elements.

## Sources

### Character Names

- Collected from the character list (`characters.json` in `.actone` bundles)
- Auto-detected from all-uppercase character cue lines in the document
- Includes gender information from character metadata

### Location Extensions

- `INT.`, `EXT.`, `INT./EXT.`, `I.E.`, `EST.`
- Dynamic suggestions based on partial input

### Scene/Section Names

- Previously typed scene headings
- Section headers from the document

### Transition Keywords

- `CUT TO:`, `FADE IN:`, `FADE OUT:`
- `FADE TO BLACK.`, `DISSOLVE TO:`, `SMASH CUT TO:`
- `MATCH CUT TO:` and other common transitions

### Screenplay Tags

Type `[[` on a scene heading to suggest a named scene color, `none`, or `storyline`. Accepting a color completes the tag, such as `[[red]]`. Accepting `storyline` inserts `[[storyline ` for the writer to enter the name.

On other lines, the editor suggests `marker` and the production breakdown categories. A breakdown suggestion inserts its category followed by a colon and space, such as `[[props: `. Accepting `marker` inserts `[[marker ` and opens the color suggestion stage. Accepting a color inserts its name followed by a colon and space. Writers finish descriptions, names, and breakdown items with `]]`.

Tab accepts the ghost suggestion. Down Arrow opens the completion list, and Tab or Enter accepts the selected item in that list. Suggestions use the screenplay line type and the text between the opening brackets and the cursor.

## Interaction

| Key | Behavior |
|-----|----------|
| `Tab` | Accept ghost text suggestion |
| `Enter` | Accept the selected dropdown item |
| `ArrowDown` | Show dropdown with alternatives |
| `Escape` | Dismiss suggestion |
| Continue typing | Suggestion recalculates automatically |

## Visual

Ghost text appears as a semi-transparent continuation of the current word, rendered inline at the cursor position. When multiple suggestions are available, pressing ArrowDown opens a dropdown list.

## Configuration

Autocomplete can be toggled in **Settings → Editor → Enable Autocomplete**.
