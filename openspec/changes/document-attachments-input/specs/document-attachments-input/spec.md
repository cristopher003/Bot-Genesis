# Document Attachments Input Specification

## Requirements

### Requirement: Attachments on RunRequest

`RunRequest.input.attachments` MAY list attachment metadata (`id`, `mimeType`,
optional `filename`, `source`, `channelMediaId`). Absence MUST be equivalent to
an empty list.

#### Scenario: /run with attachments seeds variables

- GIVEN a successful run with one PDF attachment
- WHEN execute completes
- THEN `variables._attachments[0].id` matches the request attachment id

### Requirement: WhatsApp media inbound

Inbound WhatsApp `document|image|audio|video` MUST produce at least one
attachment metadata entry and a text placeholder (caption or
`[type:filename|id]`).

#### Scenario: Document with caption

- GIVEN a document message with id, filename and caption
- WHEN the webhook extracts the turn
- THEN text equals the caption and attachments include `channelMediaId`

### Requirement: Media fetch helper

`fetch_media(media_id)` MUST perform the two-step Graph API download and MUST
raise `GraphApiError` on failure. Blobs MUST NOT be persisted in the session store.

#### Scenario: Two-step download

- GIVEN Graph meta returns a URL and the CDN returns bytes
- WHEN `fetch_media` is called with a mock client
- THEN the returned bytes match the CDN body
