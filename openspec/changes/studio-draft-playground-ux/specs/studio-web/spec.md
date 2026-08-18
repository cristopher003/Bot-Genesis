# Delta for Studio Web

## ADDED Requirements

### Requirement: Mutable bot draft in Studio

Studio MUST maintain a working copy separate from immutable `BotVersion` rows. When opening
a bot, Studio MUST load the org-scoped draft from the control plane or initialize from the
selected published version. Studio MUST distinguish draft state from published versions in the
UI and MUST NOT treat draft canvas as exportable.

#### Scenario: Draft loads on editor open

- GIVEN a bot with a persisted draft
- WHEN the user opens the bot in Studio
- THEN the editor shows the draft canvas
- AND the UI indicates draft mode

#### Scenario: Export requires published version

- GIVEN only unsaved or draft changes not yet published
- WHEN the user attempts export
- THEN Studio does not export the draft as a BotVersion bundle
- AND prompts to publish or select a published version

### Requirement: Draft playground execution

The playground MUST execute the current draft via the control-plane draft run route when the
canvas differs from the selected published snapshot or when no suitable published version is
selected. Draft runs MUST NOT create a `BotVersion`.

#### Scenario: Run draft without new version

- GIVEN a valid draft canvas and playground input text
- WHEN the user runs the playground
- THEN Studio calls `POST /bots/:botId/draft/run`
- AND no new BotVersion row appears

#### Scenario: Invalid draft shows validation error

- GIVEN a draft whose provider config fails schema validation
- WHEN the user runs the playground
- THEN Studio shows an actionable validation error
- AND does not silently fall back to a published version

### Requirement: Readable playground response UX

Studio MUST present run results with a primary card showing `status`, prominent `output.text`
on success, and a human-readable error summary on failure. The full `RunResult` JSON and
`traceId` MUST be available in a collapsed technical details panel for diagnosis.

#### Scenario: Success highlights assistant text

- GIVEN a successful run with `output.text`
- WHEN Studio renders the playground result
- THEN the assistant text is visible without expanding technical details
- AND raw JSON is not shown by default

#### Scenario: Technical details available on demand

- GIVEN any completed run with a `traceId`
- WHEN the user expands technical details
- THEN Studio shows formatted JSON and the `traceId`

### Requirement: Explicit publish from draft

Studio MUST offer an explicit action to publish the current draft as a new immutable
`BotVersion`. After successful publish, Studio MUST select the server-assigned version and
update saved state to match the published snapshot.

#### Scenario: Publish creates immutable version

- GIVEN a valid draft
- WHEN the user publishes
- THEN Studio calls `POST /bots/:botId/draft/publish`
- AND selects the returned BotVersion

## MODIFIED Requirements

### Requirement: Playground de texto

El playground MUST aceptar entrada textual. MUST ejecutar la versión persistida seleccionada
mediante el proxy existente **o** el draft run cuando corresponda según el estado del borrador.
Studio SHALL mostrar resultados con la UX legible definida arriba; `traceId` MUST NOT ser el
elemento principal de la vista por defecto.

#### Scenario: Published version run unchanged

- GIVEN a selected published version and no draft override for playground
- WHEN the user executes the playground
- THEN Studio uses `POST /bots/:botId/versions/:version/run`

#### Scenario: Draft run when editing

- GIVEN unsaved draft changes relative to the selected published version
- WHEN the user executes the playground
- THEN Studio uses draft run without requiring an intermediate version save

#### Scenario: Sin versión ni draft válido

- GIVEN an empty bot without a valid draft canvas
- WHEN the user attempts to run
- THEN Studio blocks execution with guidance to configure or save a draft
