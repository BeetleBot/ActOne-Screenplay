# Extract a saved ActOne project

Use `"scope": "project"` and `"permissions": ["project.extractSavedBundle"]`. Register a visible command named `extract` in the manifest.

```js
ActOne.command("extract", async () => {
  await ActOne.project.extractSavedBundle()
})
```

Run the command with a project open. ActOne handles saving, destination selection and progress. Select the **parent** folder. The host creates a new child folder and chooses a numbered name if the destination already exists.

Extraction includes the saved bundle’s files across the project. It does not filter for Fountain files or expose arbitrary file paths to JavaScript. For a report on the current screenplay, use [script access](screenplay.md) instead.

Cancellation or a failed save stops the export. The host cleans up its own temporary output. Never assume an extraction succeeded just because the command started.

[Complete official example](https://github.com/BeetleBot/ActOnePlugins/blob/main/Plugins/Official/BundleExtractor/BundleExtractor.actPlugin) · [Permissions](../permissions.md)
