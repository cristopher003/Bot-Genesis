# Delta for Standalone Deployable App

## MODIFIED Requirements

### Requirement: Beta channels API and webchat

When the WhatsApp channel change is applied and enabled, the standalone service MUST also
serve `GET/POST /webhooks/whatsapp` and MUST accept bundles whose manifest declares channel
`whatsapp` alongside `api` and/or `webchat`.

#### Scenario: Bundle with whatsapp channel loads when enabled

- GIVEN `WHATSAPP_ENABLED=true` and valid WhatsApp env configuration
- WHEN a bundle declaring channel `whatsapp` is loaded
- THEN startup succeeds
- AND webhook routes are registered

#### Scenario: WhatsApp disabled rejects whatsapp-only bundle

- GIVEN `WHATSAPP_ENABLED=false`
- WHEN loading a bundle that requires WhatsApp delivery exclusively
- THEN behavior follows documented rollback: either load succeeds without webhook routes or
  fails with `UNSUPPORTED_CHANNEL` per manifest/runtime capability matrix
