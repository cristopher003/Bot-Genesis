# `schemas/*.json` — the canonical source of truth

Every dual-language package in this monorepo (`packages/flow-schema`,
`packages/provider-contracts`, `packages/shared-types`) follows the same
rule: **the JSON Schema files under that package's own `schemas/` directory
are the single, language-neutral source of truth.** Nothing else defines
the shape of `canvas.json`, `flow.ir.json`, `manifest.json`,
`variables.json`, the provider-config shapes, or the `/run` endpoint's
request/response bodies — those shapes are *derived* from the schema files,
never hand-authored a second time in TypeScript or Python.

See [`docs/architecture/overview.md`](../architecture/overview.md) for the
full rationale (why JSON Schema, why not zod-as-source, why not hand-written
parallel types) and a diagram of how a schema edit flows to both language
consumers. This document is the narrower, mechanical reference: where the
files live, exactly what generates what, and the constraints you must
respect when adding or editing a schema.

## Where the canonical files live

```text
packages/flow-schema/schemas/
├── canvas.schema.json       # ADR-0003: the editable, React-Flow-shaped graph
├── flow.ir.schema.json      # ADR-0003: the stable, executable representation
├── manifest.schema.json     # export bundle metadata (botId, runtime, capabilities, …)
└── variables.schema.json    # ADR-0009: secret/variable DECLARATIONS only —
                             # never a real secret value, just name/type/description

packages/provider-contracts/schemas/
├── llm-provider.schema.json
├── stt-provider.schema.json
├── tts-provider.schema.json
└── http-tool-provider.schema.json

packages/shared-types/schemas/
├── run-request.schema.json  # the PRD's Épica 5 POST /run request body
└── run-result.schema.json   # the PRD's Épica 5 POST /run response body
```

All schemas are JSON Schema **draft 2020-12**, all declare
`"additionalProperties": false`, and all carry a `schemaVersion` const set
to `"2026-01"` (the current, single, flat wire-format version — see
"Versioning" below).

## The codegen flow

Each package's `scripts/codegen.mjs` runs **two** generators against that
package's own `schemas/*.json`, once each, pinned to **exact** versions (no
`^`/`~` ranges — a codegen tool upgrade must be a deliberate, reviewed
change, not something that silently shifts output on a routine
`pnpm install`):

| Generator | Pinned version | Produces |
|-----------|-----------------|----------|
| [`json-schema-to-typescript`](https://www.npmjs.com/package/json-schema-to-typescript) | `15.0.4` (exact) | `src/generated/types.ts` |
| [`datamodel-code-generator`](https://pypi.org/project/datamodel-code-generator/) | `==0.26.3` (exact) | `python/{package}/generated/models.py` (Pydantic v2) |

Run it via `pnpm turbo run codegen`, or implicitly by running `build`/
`test`/`typecheck` (all three declare `codegen` as a `dependsOn` in root
`turbo.json`). You should rarely need to invoke `node scripts/codegen.mjs`
directly.

**Generated output is `.gitignore`d, not committed.** `codegen`'s `inputs`
in `turbo.json` are `schemas/**/*.json` + the codegen script itself, so
Turborepo content-hashes them and re-runs codegen only when a schema (or the
script) actually changes — a second `turbo run build` with no schema
changes is a full cache hit, no regeneration, no wasted work. This
supersedes an earlier design (committed generated output + a CI `git diff
--exit-code` drift guard) that was reversed post-Batch-1 as redundant with
Turborepo's own content-hash caching — see `design.md`'s Architecture
Decisions Changelog if you want the full history of that decision.

**Both generators run once per package, not once per consumer.** A single
`codegen.mjs` invocation produces both `types.ts` and `models.py` from the
same schema files in one pass — there is no separate "generate for
studio-web" vs. "generate for control-plane-api" step; both TS apps import
the same generated `types.ts`, and both Python apps import the same
generated `models.py`.

### A real gotcha you will hit if you use `"format"`

Python's `jsonschema` package does **not** enforce JSON Schema's `"format"`
keyword (e.g. `"format": "uri"`, `"email"`, `"date-time"`) unless a
`FormatChecker` is explicitly passed to the validator, **and** for several
formats (notably `"uri"`/`"iri"`) the checker itself requires the
`jsonschema[format]` extra (pulls in `rfc3987` and friends) to be installed
— without both, format validation silently passes every string as valid.
This surfaced for real in `provider-contracts` (`llm-provider.schema.json`'s
`baseUrl`, `http-tool-provider.schema.json`'s `url`, both `"format":
"uri"`) — caught by a real failing test, not by inspection. **If you add a
schema field with a `"format"` keyword, check whether your package's
`pyproject.toml` dependency needs to become `jsonschema[format]` instead of
plain `jsonschema`, and whether your `validators.py` needs to construct and
pass a `FormatChecker()`.** The TS side needs no equivalent change —
`ajv-formats` enforces `"uri"` and friends out of the box.

## Constraint: no cross-schema `$ref`

`codegen.mjs`'s approach — invoke `datamodel-code-generator` once **per
schema file**, then textually merge the resulting Python modules into one
`models.py` — only works when every schema in a package is fully
**self-contained**. The moment a schema `$ref`s another schema file
(whether in the same package or a different one), `datamodel-code-generator`
switches to its "modular" output mode, which requires an output *directory*
instead of a single file — incompatible with this merge approach as
written.

**Rule**: no `$ref` from one package's schema to another package's schema,
and no `$ref` between schema files within the same package either. This is
a scoped, deliberate limitation for this generation of packages, not an
oversight — if a genuine cross-package/cross-schema reference need emerges
later (e.g. a shared enum used by both `flow-schema` and
`provider-contracts`), *that* is the trigger to redesign `codegen.mjs` for
modular output, not something to solve speculatively now. See `design.md`'s
Architecture Decisions Changelog for the full reasoning.

## Versioning: `schemaVersion` vs. package version

These are deliberately two separate, orthogonal axes:

- **`schemaVersion`** (e.g. `"2026-01"`) — a `const` inside every JSON
  Schema, re-exported as `SCHEMA_VERSION` from both the TS and Python
  packages. This is the **wire-format contract version** — it bumps only on
  a breaking data-shape change, and is calendar-tagged rather than
  semver'd. All schemas across all three packages currently ship a single
  flat `"2026-01"`.
- **npm/uv package version** — tracks code releases (bug fixes, non-breaking
  additions, dependency bumps) via Changesets on the JS/TS side, independent
  of whether `schemaVersion` changed at all.

**Evolution path** (not yet needed, documented for when it is): on a
breaking `schemaVersion` bump, keep both `schemas/2026-01/` and
`schemas/2026-06/` side by side, and have validators dispatch on the
incoming document's own `schemaVersion` field rather than assuming a single
version. This scaffolding ships the single flat version only — the
directory-per-version layout is designed but intentionally not built until
a second calendar version genuinely exists (see `design.md`'s Open
Questions).

## Exact export surface, if you're consuming rather than editing schemas

If you just need to *use* the generated types/validators rather than edit a
schema, the exact exported names for each package (types, validators, raw
schema JSON, field-naming quirks like `FlowEdge.from_`) are documented in
`openspec/changes/scaffold-monorepo/apply-progress.md`'s "Exact final
shape … exposes" sections (Batches 1 and 2) — that level of per-symbol
detail is intentionally kept there rather than duplicated here, since this
document is about the *schemas themselves*, not the generated API surface.
