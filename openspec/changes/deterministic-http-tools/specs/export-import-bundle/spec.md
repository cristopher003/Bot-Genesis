# Delta for Export Import Bundle

## MODIFIED Requirements

### Requirement: Contrato de bundle portable

El sistema MUST producir y aceptar un bundle que contenga exclusivamente `canvas.json`,
`flow.ir.json`, `manifest.json` y `variables.schema.json`. Para nodos `http_tool`, el
manifest derivado MUST listar en `requiredEnv` únicamente los nombres referenciados por
`auth`, `authEnvVar` u otras claves de config que declaren env vars — nunca valores.

#### Scenario: Export lists auth env name only

- GIVEN a BotVersion whose `http_tool` uses `auth.envVar: STRIPE_API_KEY`
- WHEN the bundle is exported
- THEN `manifest.requiredEnv` contains `STRIPE_API_KEY`
- AND no file in the bundle contains the secret value

#### Scenario: Import preserves http_tool config without secrets

- GIVEN a valid exported bundle with `http_tool` configuration
- WHEN import succeeds
- THEN the new BotVersion stores the same structural config
- AND still contains no secret values
