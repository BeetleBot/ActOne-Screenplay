# File I/O Commands

## `open_file_dialog`

Opens a native file picker for ActOne-supported formats.

```typescript
invoke<OpenFileResult | null>("open_file_dialog");
```

**Returns:** `{ path: string, content: string } | null`

**Filters:** `.actone` and `.zip` (ActOne project bundles)

**Implementation:** Uses `rfd::FileDialog::new().add_filter(...).pick_file()` and returns the selected path with an empty content field. The frontend reads the project bundle separately.

---

## `import_script_dialog`

If a native picker allows an override, ActOne verifies the selected file extension against the requested format before import.

Opens the import picker for screenplay files and excludes `.actone` bundles. The desktop importer converts the selected file to Fountain before creating an ActOne project.

```typescript
invoke<ImportResult | null>("import_script_dialog");
```

**Returns:** `{ path: string, name: string, extension: string } | null`

The Import buttons open the combined picker, which includes Markdown (`.md`, `.markdown`). The project importer uses the selected extension to distinguish Markdown from screenplays. Callers can also pass a format ID to apply a single picker filter.

The command awaits the native picker and any extension warning asynchronously so the WebView can continue processing events.

**Supported screenplay formats:** `.pdf`, `.fdx`, `.fadein`, `.docx`, `.fountain`, and `.txt`. Word files use `import_script_content`, which reads WordprocessingML paragraph layout and returns Fountain. PDF files are parsed via `parse_pdf_to_fountain`.

`import_fountain_dialog` remains registered as a compatibility alias that opens the combined picker.

---

## `parse_pdf_to_fountain`

Converts a screenplay PDF file into Fountain formatted text using `pdf2fountain`.

```typescript
invoke<string>("parse_pdf_to_fountain", { path: string });
```

**Parameters:** `{ path: string }`
**Returns:** `string` (Fountain text) or throws on error.

---

## `save_file_dialog`

Opens a native save dialog. Writes content to the selected path.

```typescript
invoke<string | null>("save_file_dialog", { content: string });
```

**Parameters:**
- `content: string` — text content to write

**Returns:** Saved file path or `null` if cancelled.

**Filters:** `.actone` (with `.fountain` as alternative). The command adds `.actone` if the native picker returns a name without an extension. It checks the final path for an existing file before proceeding. For an ActOne bundle, the caller writes the project to the returned path.

---

## `save_file_content`

Writes string content to a specific file path (no dialog). Writes are performed **atomically** (via a temporary file in the same directory, which is renamed upon successful write completion) to prevent file truncation or corruption.

```typescript
invoke<void>("save_file_content", { path: string, content: string });
```

**Parameters:**
- `path: string` — target file path
- `content: string` — text content to write

**Errors:** If path is invalid or write fails.

---

## `read_file_content`

Reads a file as UTF-8 string.

```typescript
invoke<string>("read_file_content", { path: string });
```

**Parameters:**
- `path: string` — file path to read

**Returns:** File contents as string.

**Errors:** If file doesn't exist or isn't valid UTF-8.

---

## `read_file_binary`

Reads a file as raw bytes.

```typescript
invoke<number[]>("read_file_binary", { path: string });
```

**Returns:** Byte array (used for `.actone` bundle reading).

---

## `save_file_binary`

Writes bytes to a specific file path. Writes are performed **atomically** (via a temporary file in the same directory, which is renamed upon successful write completion) to prevent file truncation or corruption.

```typescript
invoke<void>("save_file_binary", { path: string, bytes: number[] });
```

**Parameters:**
- `path: string` — target file path
- `bytes: number[]` — byte data to write

---

## `file_exists`

Checks if a file exists at the given path.

```typescript
invoke<boolean>("file_exists", { path: string });
```

**Returns:** `true` if file exists.

---

## `pick_directory`

Opens a native directory picker.

```typescript
invoke<string | null>("pick_directory");
```

**Returns:** Selected directory path or `null`.

---

## `get_cli_args`

Returns command-line arguments matching ActOne supported file extensions (`.actone`, `.fountain`, `.txt`, `.pdf`, `.fdx`, `.fadein`, `.docx`, `.md`, `.markdown`). Only returns once per session. External formats are automatically converted into an unsaved project when opened.

```typescript
invoke<string[]>("get_cli_args");
```

**Returns:** Array of file paths passed as CLI arguments.
