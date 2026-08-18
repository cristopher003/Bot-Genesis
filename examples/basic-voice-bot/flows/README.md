# `examples/basic-voice-bot/flows/` — reserved for a real exported-bundle fixture

This directory is a structural placeholder created by `scaffold-monorepo`
(Épica 1 — fundación del repositorio) for tree completeness. It does not yet
contain a real bot flow.

## What will live here

Once `packages/flow-executor`'s stub `execute()` function is implemented
for real (Épica 5 — runtime MVP; see
[`docs/architecture/overview.md`](../../../docs/architecture/overview.md)'s
"What lives in `apps/*` vs `packages/*`" section), this directory will hold
a complete, real exported bundle for the PRD's second use case ("Crear un
bot con STT -> LLM -> TTS"):

- `manifest.json` — conforming to `packages/flow-schema`'s
  `manifest.schema.json`, declaring the `stt`/`llm`/`tts` capabilities and
  whichever providers are configured (via `packages/provider-contracts`'
  `stt-provider.schema.json` / `llm-provider.schema.json` /
  `tts-provider.schema.json` shapes).
- `flow.ir.json` — conforming to `flow.ir.schema.json`: a real
  `chat_input → stt → llm → tts → chat_output` graph, exercising all but
  one (`http_tool`) of the PRD's 6 MVP node kinds in a single flow — a
  meaningfully more complex fixture than `examples/basic-chat-bot`'s
  3-node graph, useful as a stress test for the compiler and executor once
  both exist.
- `variables.json` — the required secret declarations (e.g. STT/TTS/LLM
  provider API keys) per ADR-0009 — declarations only, never real values.
- Likely a `.env.example` and bundle-level `README.md`, matching
  `basic-chat-bot`'s eventual shape.

This fixture is also the natural home for validating the PRD's "voice
playground básico" requirement once the studio side (Épica 4) exists to
produce it, and for exercising `standalone-runtime`'s Docker deployment
path (ADR-0002) with a voice-capable flow specifically, not just a
text-only one.

## Why this is empty right now

Same reason as `examples/basic-chat-bot/flows/`: this needs a working
canvas→IR compiler (Épica 3/4) and a working executor (`packages/
flow-executor`, Épica 5), neither of which exist yet beyond scaffolded
stubs. This directory exists now purely so the target tree is complete and
the fixture's eventual home is already agreed — no flow content is
hand-crafted speculatively ahead of the real compiler/executor.
