# API v1 compatibility and migration

## Which version should I declare?

| Field | Example | Meaning |
| --- | --- | --- |
| `api` | `1` | Numeric major of the host contract. This build supports 1 only. |
| `minActOneVersion` | `"0.9.0"` | Oldest ActOne release containing every feature your plugin uses. |
| `version` | `"1.3.0"` | Your package release. Increment it when distributing a change. |

ActOne checks the minimum using semantic version precedence. A prerelease such as 0.9.0-beta.1 is earlier than 0.9.0. A newer ActOne cannot make an unsupported API major compatible. A valid but incompatible package stays suspended.

The manifest uses the API major. Screenplay snapshots carry `apiVersion: 1`. [SDK declarations](../../plugins/sdk/actone-plugin.d.ts) define public method names, arguments and return types. [Permissions](permissions.md) define which operations each grant authorizes. Internal worker messages, local file layout and editor objects are implementation details.

**Compatibility policy.** Within v1, additions may introduce optional fields, operations and events. Ignore unfamiliar returned fields. Raise the minimum ActOne version when adopting an addition. Removing a public name, changing a documented field type or permission meaning, or breaking event or error semantics requires a new major. Do not assume a future major can load v1 packages.

## Execution and ordering

1. A palette command runs in a fresh worker. Register every declared command, including hidden callbacks, exactly once at the top level. Use [storage](api-reference/storage.md) for state shared across invocations.
2. A separate resident worker handles subscriptions. Activation comes before its queued events. A switch sends scriptChange before the new document’s queued updates. Repeated pending names coalesce in first-seen order. Handlers for one event run in registration order.
3. Multiple events can share a sequence. On a new activation or resync discard old handles and reread the current snapshot. Closing is best effort. Do not depend on a close callback to save work.
4. Only explicit commands may move the editor, edit or create scripts. Read-only subscriptions can suggest an action for the writer to invoke. See [events](api-reference/events.md).

## Handle failures by result

Line and range requests return `{ok:true}` or a failure with `ok:false`, an explanation and, where available, a code. Treat a missing code as an unclassified failure. Do not match translated messages or retry edits automatically.

| Code | Response |
| --- | --- |
| `inactive`, `unavailable` | Wait for an active screenplay and check access. |
| `stale`, `missing`, `selection` | Discard the old target. Ask the writer to run the command again. |
| `readonly`, `blocked` | Respect the editor restriction. |
| `invalid`, `range`, `overlap`, `limit` | Fix the proposal before resubmission. Check offsets, counts and size. |
| `cancelled` | Stop without applying changes. |

Other calls have their own results. A dismissed prompt returns null, a declined confirmation returns false and script creation returns a name or null. A denied host operation can throw. Catch errors around the call and avoid logging writing or sensitive paths.

## Upgrade an existing package

- Keep the ID stable. Check the [manifest](manifest.md) for supported keys. Declare new commands, assets and grants explicitly. Unknown header fields can invalidate the package.
- Replace cached line numbers with fresh handles. Use [validated edits](api-reference/screenplay.md#editing-from-a-command) and handle cancellation.
- Use controlled HTML callbacks for browser-style layouts. JavaScript runs in QuickJS. Packages cannot call browser DOM or Tauri APIs.
- Import the changed package, review permissions and re-enable it. Approval is tied to source, ID, version and package digest. Test with two scripts, then disable and restart.
- Verify with [the example suite](examples/README.md). See the [release matrix](internal/api-v1-release.md) for measured coverage.
