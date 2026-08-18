# Delta for Studio Version Save

## ADDED Requirements

### Requirement: Publish draft as dual snapshot

Publishing a draft MUST create a new immutable BotVersion storing validated Canvas and
compiled FlowIR together, using server-assigned versioning. The publish path MUST apply the
same validation rules as direct version creation from Studio.

#### Scenario: Publish from draft matches direct save semantics

- GIVEN a draft whose canvas and configs pass validation
- WHEN publish succeeds
- THEN the created BotVersion contains equivalent artifacts to a direct create with the same canvas
- AND receives the next server-assigned patch version

#### Scenario: Publish invalid draft rejected

- GIVEN a draft failing provider config validation
- WHEN publish is attempted
- THEN the API returns `400`
- AND no BotVersion is created
