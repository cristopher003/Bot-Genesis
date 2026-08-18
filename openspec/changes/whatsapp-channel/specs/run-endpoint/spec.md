# Delta for Run Endpoint

## MODIFIED Requirements

### Requirement: Session identification for channel adapters

Channel adapters MUST pass an opaque `sessionId` on `RunRequest` when correlating
multi-turn conversations. WhatsApp MUST derive `sessionId` deterministically from the sender
and configured phone number id. The execution engine MUST treat `sessionId` as an opaque
correlation key and MUST NOT require channel-specific fields on the wire contract beyond
`RunRequest`.

#### Scenario: WhatsApp supplies sessionId on run

- GIVEN an inbound WhatsApp text message from user `15551234567`
- WHEN the adapter invokes `/run`
- THEN the request includes `sessionId`
- AND `input.text` contains the message body
