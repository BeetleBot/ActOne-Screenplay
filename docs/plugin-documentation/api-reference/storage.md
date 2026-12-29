# Storage and settings

| API | Use |
| --- | --- |
| ActOne.settings.get(key), await ActOne.settings.set(key, value) | Read or update a declared global setting |
| await ActOne.ui.openSettings() | Open the same form as Plugin Manager |
| ActOne.preferences.get, set, delete | JSON-compatible per-plugin preferences |
| ActOne.storage.get, set, remove, clear | Per-plugin string data. Use JSON.stringify for structured values. |

Declare settings as an array of fields. Give each input a unique ID, type, label and compatible default. A group contains fields. File and folder pickers belong in runtime forms. Save triggers settingsChange. Include the script ID in keys for per-script data. See [Daily Word Count](../../../test-plugins/daily-word-count).
