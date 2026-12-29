# Package manifest

Use [DailyWordCount](../../test-plugins/daily-word-count/Main.actPlugin) as a template. Put a JSON object inside the opening `/* actone … */` comment.

| Field | Meaning |
| --- | --- |
| id | Unique lowercase identifier such as `example.hello-world`. Avoid official IDs. |
| name, description | Display name and a sentence describing the result |
| version, minActOneVersion | Semantic versions of the package and oldest compatible ActOne release |
| api | Numeric API major, currently 1 |
| scope | `project` for bundle operations or `script` for the active screenplay |
| permissions | [Requested capabilities](permissions.md) |
| commands | Up to 32 unique IDs and titles. Register matching handlers with ActOne.command. A script subscriber can use an empty array. |
| assets | Relative paths for every supporting file. Use forward slashes. |
| settings | Optional grouped [settings fields](api-reference/storage.md) |

Optional command properties include `category`, `keywords`, `hidden`, `when` and `shortcut`. Use hidden commands for interface callbacks. A script shortcut uses Ctrl+Alt+Shift and one uppercase letter. See [editor contexts](api-reference/editor.md).

An imported folder must directly contain one entry. The header limit is 8 KiB, the entry limit is 256 KiB and the package limit is 128 files and 8 MiB. Unknown manifest fields can prevent loading.
