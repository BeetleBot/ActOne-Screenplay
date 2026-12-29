# Right panes

Use `await ActOne.ui.openPanel({id:"view",html:"ui/index.html"})` in a palette command with ui.panel. ActOne selects the pane. A pane-only package needs no window grant.

For docking, request both ui.panel and ui.window and include `allowedLocations:["right","window"]`. The last location is remembered. Use named form controls to preserve typed values across moves. Script changes clear old inputs. Use panelShow and panelHide to refresh or pause work. See [UI Playground](../../../test-plugins/ui-playground).
