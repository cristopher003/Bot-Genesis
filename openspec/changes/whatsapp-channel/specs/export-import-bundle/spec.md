# Delta for Export Import Bundle

## MODIFIED Requirements

### Requirement: Contrato de bundle portable

When a bot is intended for WhatsApp delivery, the derived manifest MAY declare channel
`whatsapp` in addition to `api` and/or `webchat`. The manifest MUST list required WhatsApp
environment variable **names** (access token, app secret, phone number id, verify token) and
MUST NOT embed credential values.

#### Scenario: WhatsApp channel declared with env names

- GIVEN a bot version authored for WhatsApp Cloud API
- WHEN the bundle manifest is derived
- THEN `channels` includes `whatsapp`
- AND `requiredEnv` lists the WhatsApp configuration names without values
