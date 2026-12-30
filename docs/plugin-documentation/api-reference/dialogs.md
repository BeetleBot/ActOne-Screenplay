# Dialogs

Alerts and dialogs accept `{ title, message, summary?, details? }`. `details` renders a compact list of label/value rows, for example a summary of changes after a command.

Await `ActOne.ui.alert`, `confirm`, `prompt` or `dialog`. A custom dialog returns a button label. Treat null and dismissed confirmations as cancellation. Forms return values keyed by field ID.

```js
const answer = await ActOne.ui.form({title:"Find a scene", fields:[
  {id:"place", type:"select", label:"Place", options:["Inside","Outside"], default:"Inside"},
  {id:"scene", type:"select", label:"Scene", searchable:true, required:true,
   optionsBy:{field:"place", choices:{Inside:["Kitchen","Office"],Outside:["Beach","Park"]}}}
]})
```

Use `select` or `multiSelect` with string options for a single question. Use `visibleWhen: {id:"enabled",equals:true}` for conditional fields. See the [SDK](../../../plugins/sdk/actone-plugin.d.ts) for supported field types.

Use `notify({id,message,type})` for a toast. Reuse its ID to update it or pass `action:"dismiss"`. For longer work use [status tasks](../guides/custom-interfaces.md#native-controls). Check cancellation between steps.

The shared renderer keeps labels above controls and scrolls the body independently of the title and actions. Closing a confirmation returns false. Closing a prompt returns null. Bulk edit previews show each affected line with separate Before and After values.
