# `examples/basic-chat-bot/flows/` — reserved for a real exported-bundle fixture

This directory is a structural placeholder created by `scaffold-monorepo`
(Épica 1 — fundación del repositorio) for tree completeness. It does not yet
contain a real bot flow.

## What will live here

Once `packages/flow-executor`'s stub `execute()` function is implemented
for real (Épica 5 — runtime MVP; see
[`docs/architecture/overview.md`](../../../docs/architecture/overview.md)'s
"What lives in `apps/*` vs `packages/*`" section for why `flow-executor`
exists and what's still an open question), this directory will hold a
complete, real exported bundle for the PRD's first use case ("Crear un bot
de chat con LLM y tool HTTP"):

- `manifest.json` — conforming to `packages/flow-schema`'s
  `manifest.schema.json` (bot metadata, declared runtime, required
  capabilities/providers/env vars).
- `flow.ir.json` — conforming to `flow.ir.schema.json`: a real
  `chat_input → llm → chat_output` graph (the 3 simplest of the PRD's 6 MVP
  node kinds), using `packages/provider-contracts`' `llm-provider.schema.json`
  shape for the LLM node's `config`.
- `variables.json` — conforming to `variables.schema.json`, declaring (not
  containing) the required secret, e.g. `OPENAI_API_KEY` — per ADR-0009,
  secrets are never present in the exported bundle itself, only their
  declarations.
- Likely a `.env.example` and a short bundle-level `README.md`, per the
  PRD's Épica 6 "Generar README y `.env.example` automáticos" story.

This fixture is meant to double as a real, runnable `standalone-runtime`
validation case — the first end-to-end proof that an exported bundle
actually runs standalone via Docker (the PRD's "Definición de terminado del
MVP" criterion: "ese bundle se pueda levantar con Docker").

## Why this is empty right now

Writing a real flow here requires a working canvas→IR compiler
(`apps/studio-web`/`apps/control-plane-api`, Épica 3/4) and a working
executor (`packages/flow-executor`, Épica 5) — neither exists yet as more
than a scaffolded stub. Populating this directory with a hand-crafted
`flow.ir.json` before the compiler exists would risk the fixture silently
drifting from whatever the real compiler eventually emits. This directory
exists now so the target tree is complete and the eventual home for this
fixture is already agreed.
