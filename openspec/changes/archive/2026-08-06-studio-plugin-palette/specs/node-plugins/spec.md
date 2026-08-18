# Spec delta: node-plugins

## MODIFIED Requirements

### Requirement: Studio surface (was document-only)

Studio MUST expose signed plugin node types from the Control Plane catalog in
the palette and MUST allow compiling/saving canvases that use those types.

Execute of plugin nodes on hosted `runtime-api` / draft playground remains
OUT OF SCOPE (standalone only), and product docs MUST state that boundary.

#### Scenario: Design in Studio, run in standalone

- GIVEN a canvas with `demo_echo` saved/published via Studio+CP
- WHEN the version is exported and run with standalone + `BOT_GENESIS_PLUGIN_DIRS`
- THEN the plugin node executes
- AND hosted draft/run without plugins in runtime-api is not required to succeed
