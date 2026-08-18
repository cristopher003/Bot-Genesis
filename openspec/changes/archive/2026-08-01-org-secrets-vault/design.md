# Design: org-secrets-vault

## Architecture

```
Studio Secrets UI  --JWT-->  CP OrganizationSecretsModule
                                  | ciphertext
                                  v
                             Postgres organization_secrets

Studio playground  --JWT text-->  BotVersionsService.run
                                  | decrypt vault
                                  v
                             RunRequest + secretOverlay
                                  |
                                  v
                             runtime-api /run
                                  | ContextVar overlay
                                  v
                             resolve_secret(name)
```

## Encryption

- AES-256-GCM; key from `SECRETS_MASTER_KEY` (32 bytes base64 or 64-hex).
- Ciphertext storage: `iv:tag:ciphertext` as single text/bytea field (base64 segments).
- Master key via `ConfigService.getOrThrow`; never logged.

## secretOverlay

- Optional on `RunRequest`; Studio client never sets it.
- CP only populates on playground proxy.
- Runtime never echoes in `RunResult`/logs.
- Overlay wins over `os.environ`; missing both → `MissingSecretError` (name only).

## ADR-0009 note

Export and canvas remain names-only. Overlay is an execution-time hop for the hosted playground, equivalent to process env for that request — not a persisted secret in the bot definition.
