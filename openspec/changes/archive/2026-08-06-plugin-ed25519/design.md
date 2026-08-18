# Design: plugin-ed25519

## Technical Approach

Dual verification shared by Python executor and CP catalog. Prefer Ed25519;
keep HMAC for migration. Re-sign demo-echo with Ed25519.

## Architecture Decisions

### Decision: Prefix-based algorithm detection

**Choice**: `ed25519:<hex>` vs bare HMAC hex.
**Alternatives**: env-only alg; JSON signature envelope.
**Rationale**: self-describing per plugin; no global env flip required.

### Decision: Raw hex public key env

**Choice**: `BOT_GENESIS_PLUGIN_PUBLIC_KEY` = 64 hex chars (32-byte raw Ed25519 PK).
**Alternatives**: PEM multiline; JWK.
**Rationale**: easy in Compose/systemd; matches test fixtures.

### Decision: cryptography for Python

**Choice**: add `cryptography` dependency for Ed25519.
**Alternatives**: PyNaCl; openssl CLI.
**Rationale**: standard, maintained; Node uses built-in `crypto`.

### Decision: HMAC remains supported

**Choice**: legacy path without deprecation cut-off in this change.
**Rationale**: roadmap says “evolves HMAC”; cut-off can be a later change.

## Data Flow

```mermaid
flowchart TD
  sig[signature.sig]
  sig -->|starts with ed25519:| ed[Ed25519 verify]
  sig -->|else| hm[HMAC-SHA256 verify]
  ed --> pk[BOT_GENESIS_PLUGIN_PUBLIC_KEY]
  hm --> sk[BOT_GENESIS_PLUGIN_SIGNING_KEY]
  ed -->|ok| load[Register / catalog]
  hm -->|ok| load
```

## File Changes

| Path | Change |
|------|--------|
| `flow_executor/plugins.py` | dual sign/verify + env pubkey |
| `flow_executor/plugin_cli.py` | keygen + sign |
| `pyproject.toml` | `cryptography` |
| `plugin-catalog.ts` | mirror dual verify |
| `demo-echo/signature.sig` + README | Ed25519 + test keys |
| tests + docs + specs | update |

## Test keys (dev only)

Generate once via CLI; commit **public** hex + signature; keep private key
only in README regenerate snippet / test fixture file that is clearly marked
dev-only (or regenerate in tests). Prefer: store test private hex in test
code only; commit public key in README as `BOT_GENESIS_PLUGIN_PUBLIC_KEY=...`.
