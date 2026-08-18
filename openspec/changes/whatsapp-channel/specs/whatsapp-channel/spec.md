# WhatsApp Channel Specification

## ADDED Requirements

### Requirement: WhatsApp Cloud API webhook verification

When `WHATSAPP_ENABLED` is true, the standalone service MUST expose
`GET /webhooks/whatsapp` that validates `hub.mode`, `hub.verify_token` against
`WHATSAPP_VERIFY_TOKEN`, and returns `hub.challenge` on success.

#### Scenario: Meta verification succeeds

- GIVEN correct `hub.verify_token` and `hub.mode=subscribe`
- WHEN Meta sends the verification GET request
- THEN the service returns the challenge string with HTTP 200

#### Scenario: Wrong verify token rejected

- GIVEN an incorrect verify token
- WHEN the verification GET request arrives
- THEN the service MUST NOT return the challenge
- AND MUST respond with an error status

### Requirement: Signed inbound webhooks

Every `POST /webhooks/whatsapp` MUST validate `X-Hub-Signature-256` using
`WHATSAPP_APP_SECRET` before processing payload bodies. Invalid signatures MUST NOT trigger
flow execution.

#### Scenario: Valid signature processes message

- GIVEN a signed payload fixture matching the app secret
- WHEN POST webhook is received
- THEN signature verification passes
- AND a new text message MAY proceed to execution

#### Scenario: Invalid signature blocked

- GIVEN a tampered body or wrong signature
- WHEN POST webhook is received
- THEN the service responds with `401` or `403`
- AND `/run` is not invoked

### Requirement: Idempotent message handling

The adapter MUST deduplicate inbound events by WhatsApp `message.id` (or equivalent stable id).
Duplicate deliveries MUST ACK HTTP 200 without re-executing the flow.

#### Scenario: Duplicate message id skipped

- GIVEN a webhook whose `message.id` was already processed within the retention window
- WHEN the duplicate POST arrives
- THEN the service returns HTTP 200
- AND `/run` is invoked at most once for that id

### Requirement: Session correlation and text mapping

Text inbound messages MUST map to `RunRequest.input.text`. The adapter MUST set
`sessionId` to a stable value derived from sender and phone number id so multi-turn flows
can reuse flow state when supported.

#### Scenario: Session id stable per sender

- GIVEN two sequential messages from the same WhatsApp user to the same phone number id
- WHEN both are processed
- THEN both `/run` calls use the same `sessionId`

#### Scenario: Assistant text sent on success

- GIVEN `/run` returns `status: success` with `output.text`
- WHEN outbound delivery runs
- THEN a WhatsApp text message with that body is sent via Graph API

### Requirement: Secrets by name only

WhatsApp credentials MUST be configured via environment variable names documented in the
bundle manifest. Values MUST NOT appear in exported bundles, logs, or webhook ACK bodies.

#### Scenario: Export lists WhatsApp env names

- GIVEN a bot configured for WhatsApp channel
- WHEN exported
- THEN `manifest.requiredEnv` includes documented WhatsApp variable names
- AND no secret values are present in the bundle files
