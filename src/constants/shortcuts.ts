export interface ShortcutItem {
  id: string;
  label: string;
  category: "File & Document" | "Navigation & View" | "Editor & Formatting" | "Zoom & Interface";
  keys: string[];
}

export interface SyntaxItem {
  name: string;
  autoSyntax?: string;
  forcedSyntax?: string;
  autoExample?: string;
  forcedExample?: string;
  description: string;
}

export const SYNTAX_REGISTRY: SyntaxItem[] = [
  {
    name: "Production Breakdown Notes",
    forcedSyntax: "[[category: item, item]]",
    forcedExample: "[[props: Car, Car keys]]",
    description: "Tag a scene heading or any line within the scene, then open Breakdowns from the Command Palette. Each production report shows an example for its category. Export CSV suggests a filename such as Interstellar_scenes.csv and adds .csv when needed. Cast includes speaking characters automatically. Use [[cast: Arun, Nithila]] to add other characters. Tags stay in the project, and ActOne omits them from screenplay exports.",
  },
  {
    name: "Scene Heading (Slugline)",
    autoSyntax: "INT. / EXT. / INT/EXT. / I/E.",
    forcedSyntax: ".",
    autoExample: "INT. COFFEE SHOP - DAY",
    forcedExample: ".ON THE HIGHWAY",
    description: "Auto-detected when starting with INT., EXT., INT/EXT., or I/E. Force any line as a scene heading by starting with a leading dot (.) followed by text. ActOne automatically capitalizes the actual heading text as you type, while preserving scene numbers and notes."
  },
  {
    name: "Character Name",
    autoSyntax: "ALL CAPS",
    forcedSyntax: "@",
    autoExample: "JOHN\nHello, world.",
    forcedExample: "@MCDONALD\nWhere is the briefcase?",
    description: "Auto-detected when an ALL-CAPS line follows a blank line. Start a line with @ to force a character cue and ActOne will capitalize your typed name and extensions automatically. To change a character throughout the screenplay, right-click their character name line to select that character, or open Rename Character from Ctrl+K and choose the character yourself. Enter a new name and review the checked mentions in the right pane. ActOne preserves capitalization in action and dialogue, uses uppercase for character cues and scene headings, and updates the character profile when all cues are renamed. Undo the rename with Ctrl+Z."
  },
  {
    name: "Transition",
    autoSyntax: "ALL CAPS ending in TO:",
    forcedSyntax: ">",
    autoExample: "CUT TO:",
    forcedExample: "> FADE OUT.",
    description: "Auto-detected when an ALL-CAPS line ends in TO: after a blank line. Common transitions such as cut to: are capitalized automatically. Force any transition line using a leading greater-than symbol (>). ActOne capitalizes the transition when it is finished, preserving mixed case for centered text ending with <."
  },
  {
    name: "Action Paragraph",
    autoSyntax: "Standard Text",
    forcedSyntax: "!",
    autoExample: "John paces back and forth, tapping his fingers.",
    forcedExample: "!INT. STAGE - NIGHT\n(This action paragraph starts with INT. text)",
    description: "Default fallback for text lines. Force an action line that would otherwise trigger automatic slugline or character parsing by prefixing with an exclamation mark (!)."
  },
  {
    name: "Shot Line",
    autoSyntax: "ALL CAPS",
    forcedSyntax: "!!",
    autoExample: "CLOSE UP ON THE MAP",
    forcedExample: "!!CAMERA PANNING LEFT",
    description: "Force a shot description using a double exclamation prefix (!!). ActOne capitalizes the actual shot text as you type."
  },
  {
    name: "Lyrics",
    forcedSyntax: "~",
    forcedExample: "~ Oh, beautiful morning light...",
    description: "Song lyrics inside screenplay scenes are created using a leading tilde (~)."
  },
  {
    name: "Centered Text",
    forcedSyntax: "> text <",
    forcedExample: "> THE END <",
    description: "Center any line on the page by placing inward facing angle brackets (> and <) around the line."
  },
  {
    name: "Dual Dialogue",
    forcedSyntax: "CHARACTER ^",
    forcedExample: "JOHN\nI'm ready.\nMARY ^\nMe too.",
    description: "Indicate simultaneous side-by-side speech by placing a caret (^) at the end of the second character name."
  },
  {
    name: "Section Headings",
    forcedSyntax: "# / ## / ###",
    forcedExample: "# ACT I - THE BEGINNING\n## SEQUENCE 1",
    description: "Outline section hierarchy from # (Act level) down to ###### (Sub-sequence level)."
  },
  {
    name: "Synopsis",
    forcedSyntax: "=",
    forcedExample: "= John and Mary discover the hidden map.",
    description: "Scene overview beats rendered beneath scene cards in the Outline View. Hidden in clean PDF export."
  },
  {
    name: "Inline Markers & Notes",
    forcedSyntax: "[[marker color: Description]]",
    forcedExample: "John walks [[marker red: this is how marker works]]",
    description: "Outside a scene heading, type [[ and accept marker with Tab. ActOne then suggests a color. Accept the color to insert a colon and space before the description. Press Down Arrow to see all suggestions."
  },
  {
    name: "Storyline Tags",
    forcedSyntax: "[[storyline storyline1, storyline2, storyline3]]",
    forcedExample: "INT. COFFEE SHOP - DAY [[storyline SubplotA, RomanceArc]]",
    description: "Subplot tracking tags embedded in scene headings inside double brackets [[storyline storyline1, storyline2]]. Displayed as sub-cards in the Outline View."
  },
  {
    name: "Scene Color Highlighting",
    forcedSyntax: "[[red]]",
    forcedExample: "INT. WAREHOUSE - NIGHT [[red]]\nEXT. PARK - DAY [[blue]]",
    description: "Type [[ on a scene heading to suggest a color or storyline. Tab completes a color tag, such as [[red]]. Down Arrow shows the full list."
  },
];

export const SHORTCUTS_REGISTRY: ShortcutItem[] = [
  // ===== File & Document =====
  { id: "new-file", label: "New Project", category: "File & Document", keys: ["Ctrl", "N"] },
  { id: "open-file", label: "Open Project", category: "File & Document", keys: ["Ctrl", "O"] },
  { id: "save-file", label: "Save", category: "File & Document", keys: ["Ctrl", "S"] },
  { id: "save-as", label: "Save As", category: "File & Document", keys: ["Ctrl", "Shift", "S"] },
  { id: "close-tab", label: "Close Tab", category: "File & Document", keys: ["Alt", "Q"] },
  { id: "export-pdf", label: "Export PDF", category: "File & Document", keys: ["Ctrl", "P"] },
  { id: "export-script", label: "Export Script", category: "File & Document", keys: ["Ctrl", "Shift", "P"] },
  { id: "next-tab", label: "Next Tab", category: "File & Document", keys: ["Ctrl", "Tab"] },
  { id: "prev-tab", label: "Previous Tab", category: "File & Document", keys: ["Ctrl", "Shift", "Tab"] },

  // ===== Navigation & View =====
  { id: "cycle-panes", label: "Focus next pane (Shift for previous)", category: "Navigation & View", keys: ["F6"] },
  { id: "rename-project-item", label: "Rename focused document in Project", category: "Navigation & View", keys: ["F2"] },
  { id: "resize-pane", label: "Resize focused divider (Enter resets)", category: "Navigation & View", keys: ["← / →"] },
  { id: "toggle-preview", label: "Toggle Preview", category: "Navigation & View", keys: ["Alt", "P"] },
  { id: "pdf-preview-scroll-zoom", label: "Preview: zoom (Eye button)", category: "Navigation & View", keys: ["Ctrl", "Scroll"] },
  { id: "pdf-preview-fit-width", label: "Preview: fit width", category: "Navigation & View", keys: ["Ctrl", "2"] },
  { id: "pdf-preview-next-page", label: "Preview: next / previous page", category: "Navigation & View", keys: ["Page Down / Page Up"] },
  { id: "pdf-preview-ends", label: "Preview: first / last page", category: "Navigation & View", keys: ["Home / End"] },
  { id: "prev-scene", label: "Previous Scene", category: "Navigation & View", keys: ["Alt", "↑"] },
  { id: "next-scene", label: "Next Scene", category: "Navigation & View", keys: ["Alt", "↓"] },
  { id: "shortcuts-modal", label: "Quick Guide", category: "Navigation & View", keys: ["F1"] },
  { id: "command-palette", label: "Command Palette", category: "Navigation & View", keys: ["Ctrl", "K"] },
  { id: "revision-options", label: "Revision Options via Command Palette", category: "Editor & Formatting", keys: ["Ctrl", "K"] },
  { id: "find-replace", label: "Find & Replace (choose a screenplay element to narrow results)", category: "Navigation & View", keys: ["Ctrl", "F"] },
  { id: "toggle-sidebar", label: "Toggle Sidebar", category: "Navigation & View", keys: ["Ctrl", "\\"] },
  { id: "toggle-zen", label: "Toggle Zen Mode", category: "Navigation & View", keys: ["Ctrl", "Alt", "Enter"] },
  { id: "open-urai", label: "Open UrAI AI", category: "Navigation & View", keys: ["Alt", "M"] },
  { id: "open-model-palette", label: "Switch AI Model", category: "Navigation & View", keys: ["Alt", "Shift", "M"] },
  { id: "open-snapshots", label: "Open Snapshots", category: "Navigation & View", keys: ["Alt", "S"] },
  { id: "toggle-timeline", label: "Toggle Timeline View", category: "Navigation & View", keys: ["Alt", "T"] },
  { id: "open-settings", label: "Settings", category: "Navigation & View", keys: ["Ctrl", ","] },

  // ===== Editor & Formatting =====
  { id: "prose-page-break", label: "Insert Page Break in Prose (===)", category: "Editor & Formatting", keys: ["Ctrl", "Enter"] },
  { id: "bold", label: "Bold Text (**)", category: "Editor & Formatting", keys: ["Ctrl", "B"] },
  { id: "italic", label: "Italic Text (*)", category: "Editor & Formatting", keys: ["Ctrl", "I"] },
  { id: "underline", label: "Underline Text (_)", category: "Editor & Formatting", keys: ["Ctrl", "U"] },
  { id: "highlight", label: "Highlight Text (==)", category: "Editor & Formatting", keys: ["Ctrl", "Shift", "H"] },
  { id: "cycle-prefix", label: "Cycle Line Element Prefix", category: "Editor & Formatting", keys: ["Tab"] },
  { id: "accept-autocomplete", label: "Accept Suggestion (recent locations, scene times, custom cue extensions, or names in action after 3 letters)", category: "Editor & Formatting", keys: ["Tab"] },
  { id: "undo", label: "Undo", category: "Editor & Formatting", keys: ["Ctrl", "Z"] },
  { id: "redo", label: "Redo", category: "Editor & Formatting", keys: ["Ctrl", "Y"] },

  // ===== Zoom & Interface =====
  { id: "app-zoom-in", label: "Increase Application Scale", category: "Zoom & Interface", keys: ["Ctrl", "Alt", "="] },
  { id: "app-zoom-out", label: "Decrease Application Scale", category: "Zoom & Interface", keys: ["Ctrl", "Alt", "-"] },
  { id: "app-zoom-reset", label: "Reset Application Scale", category: "Zoom & Interface", keys: ["Ctrl", "Alt", "0"] },
  { id: "zoom-in", label: "Zoom In Editor", category: "Zoom & Interface", keys: ["Ctrl", "="] },
  { id: "zoom-out", label: "Zoom Out Editor", category: "Zoom & Interface", keys: ["Ctrl", "-"] },
  { id: "reset-zoom", label: "Reset Editor Zoom", category: "Zoom & Interface", keys: ["Ctrl", "0"] },
];


export interface QuickActionItem {
  prefix: string;
  label: string;
  description: string;
  example: string;
}

export const QUICK_ACTIONS_REGISTRY: QuickActionItem[] = [
  {
    prefix: "sc.",
    label: "Filter & Go to Scene",
    description: "Instantly search and jump to screenplay scenes or prose headings by scene number, slugline, location, or synopsis.",
    example: "sc. coffee (or sc. 14)",
  },
  {
    prefix: "rf.",
    label: "Search Recent Projects",
    description: "Browse previously saved projects. Earlier projects update when you save. If a newer version notice appears, we recommend updating ActOne for the best experience. Use Save As to keep the earlier copy.",
    example: "rf. interstellar",
  },
  {
    prefix: "ch.",
    label: "Characters & Dialogue Pass",
    description: "List speaking characters with speech counts and jump directly to their dialogue.",
    example: "ch. bob",
  },
  {
    prefix: "th.",
    label: "Theme Switcher",
    description: "Fast-switch color palettes, light/dark modes, and custom theme presets.",
    example: "th. midnight",
  },
  {
    prefix: "mk.",
    label: "Markers & Notes",
    description: "Audit revision notes and color-coded markers throughout the script.",
    example: "mk. red (or mk. fix)",
  },
];
