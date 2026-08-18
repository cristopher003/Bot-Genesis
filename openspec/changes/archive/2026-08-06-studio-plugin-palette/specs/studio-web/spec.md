# Spec delta: studio-web

## ADDED Requirements

### Requirement: Plugin nodes in palette

Studio MUST fetch `GET /plugins/catalog` when opening the bot editor and MUST
merge catalog items into the node registry used by the palette, canvas
diagnostics, and property panel.

Plugin entries MUST appear in the palette with their `label` (fallback: `type`).
Clicking MUST add a canvas node of that `type` with empty `data` by default.

#### Scenario: Palette shows Demo Echo

- GIVEN catalog returns `demo_echo` / label `Demo Echo`
- WHEN the editor loads
- THEN the palette includes a control to add `Demo Echo`
- AND adding it inserts a node with `type: "demo_echo"`

---

### Requirement: Generic plugin properties

For catalog/plugin node types without a core `configForm`, Studio MUST show a
minimal properties panel (at least type/label and optional JSON config editor)
instead of an empty panel with no identity.

#### Scenario: Plugin node selected

- GIVEN a selected canvas node whose type comes from the plugin catalog
- WHEN the properties panel renders
- THEN it shows the plugin label/type
- AND allows editing `data` as JSON (or leaves empty config valid)

---

### Requirement: Hosted playground limit is visible

Studio SHOULD surface that draft/run on the hosted runtime does not execute
plugin node types (execute remains standalone). A short note in playground or
manual is sufficient for this change.

#### Scenario: Docs or UI note exists

- GIVEN plugins are available in the palette
- WHEN the operator reads Studio help / manual section for plugins
- THEN hosted draft/run limitation is stated
