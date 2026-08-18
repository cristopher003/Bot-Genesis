# Architecture Overview

This is the primary onboarding document for a new contributor to Bot-Genesis.
It explains the shape of the repo, why it is shaped that way, and the one
pattern (JSON-Schema-as-canonical-source) you must understand before touching
any package under `packages/*`.

If you only read one document before your first PR, read this one. For the
day-to-day mechanics of contributing (commit format, branch naming), see
[`CONTRIBUTING.md`](../../CONTRIBUTING.md) at the repo root — this document
also has a dedicated [Contributor Guide](#contributor-guide-the-dual-workspace-in-practice)
section at the bottom covering the pnpm+uv bridge in more operational detail.

## Why a monorepo, why dual workspaces

Bot-Genesis is a **greenfield** platform (ADR-0010, monorepo modular) that
ships 4 apps and 7 shared packages across **two runtime languages**:

- **Node/TypeScript** — `studio-web` (Next.js canvas editor, ADR-0004),
  `control-plane-api` (NestJS control plane: auth, CRUD, RBAC, ADR-0005).
- **Python** — `runtime-api` (FastAPI bot runtime, ADR-0006),
  `standalone-runtime` (the exported, independently-deployable bundle
  runtime — the whole point of ADR-0002's export-first architecture).

Both languages need to agree, byte-for-byte, on the shape of `canvas.json`,
`flow.ir.json`, `manifest.json`, and the `/run` HTTP contract. A monorepo
lets contract changes, codegen, and both languages' consumers land in one
commit instead of coordinating across repos with independent release trains.

That means the repo has **two package managers wired together**, not one:

| Workspace | Manager | Declares members via | Who's in it |
|-----------|---------|----------------------|-------------|
| Node | `pnpm` (workspaces) | `pnpm-workspace.yaml` | `apps/studio-web`, `apps/control-plane-api`, all TS `packages/*` |
| Python | `uv` (workspace) | root `pyproject.toml`'s `[tool.uv.workspace]` | `apps/runtime-api`, `apps/standalone-runtime`, all Python-bearing `packages/*` |

**Turborepo sits on top of both**, as the single task-graph orchestrator.
Every workspace member — Node or Python — exposes a `package.json` (even the
Python-only ones, see below), so `pnpm turbo run <task>` always drives the
*entire* polyglot graph with one command, correctly ordered, correctly
cached. Turborepo has no native Python support and doesn't need one: it only
ever looks at `package.json` dependency graphs and shells out to whatever
script string is in `scripts.<task>`.

### The thin `package.json` → `uv run` bridge

Every Python-only workspace member (`apps/runtime-api`, `apps/standalone-runtime`,
`packages/flow-executor`, and the Python half of every dual-language
package) carries a **thin `package.json`** whose only job is to give
Turborepo a graph node and delegate the actual work to `uv run`:

```json
{
  "name": "@bot-genesis/runtime-api",
  "private": true,
  "scripts": {
    "lint": "uv run ruff check .",
    "test": "uv run pytest",
    "build": "uv run python -m compileall app",
    "dev": "uv run uvicorn app.main:app --reload"
  }
}
```

`pnpm turbo run test` walks the pnpm workspace graph, reaches this member,
runs its `test` script, which is just `uv run pytest` under the hood. Turbo
orchestrates (ordering, caching, parallelism); `uv` remains the sole
authority for actual Python dependency resolution and execution — Turbo
never parses `pyproject.toml` or resolves a single Python import itself.

**Why this matters more than it looks like it should**: because Turborepo's
task graph is built *exclusively* from `package.json`'s `dependencies` /
`devDependencies` fields (the pnpm workspace link graph), **any
Python-to-Python dependency declared only in `pyproject.toml`/
`[tool.uv.sources]` is invisible to Turborepo.** A package can be perfectly
correct from `uv`'s point of view and still silently break Turborepo's
`dependsOn` wiring. This bit us for real during scaffolding:
`packages/flow-executor`, `apps/runtime-api`, and `apps/standalone-runtime`
all correctly declared their Python dependency on `flow-schema` (and, for
the two apps, on `flow-executor` itself) in their `pyproject.toml`s — but
their thin `package.json`s initially declared **zero** `dependencies`. On an
incremental rebuild this was invisible (the already-generated `flow_schema`
output was still sitting on disk from an earlier step), but on a genuinely
clean rebuild (`rm -rf` all generated output + `.turbo`, exactly what a
fresh `git clone` + CI run looks like), `test`'s `dependsOn: ["^build",
"codegen"]` had **no edge at all** pointing at `flow-schema`, so
`flow-executor`'s tests ran before `flow-schema`'s codegen and failed with
`ModuleNotFoundError: No module named 'flow_schema.generated.models'`.

**The rule this taught us, and the one rule to remember from this whole
section**: whenever a Python package/app depends on another Python
package in this monorepo, mirror that dependency in its own
`package.json`'s `"dependencies"` field too, as a plain
`"@bot-genesis/{name}": "workspace:*"` entry — even though nothing in the
actual Python code ever imports through `node_modules`. This entry exists
*purely* to give Turborepo a graph edge; pnpm links the workspace package
(harmlessly, it's never `require()`d), and Turborepo now correctly runs the
dependency's `codegen`/`build` before the dependent's `test`/`build`. Skip
this and your package will "work" in dev (stale generated artifacts mask
the bug) and then fail on the first genuinely clean CI run or teammate
clone — exactly the failure mode described above, caught by an independent
from-scratch rebuild during Batch 3 of this change.

### `turbo.json`'s task graph, in one picture

```text
codegen   (packages/{flow-schema,provider-contracts,shared-types}/scripts/codegen.mjs)
   │  inputs: schemas/**/*.json, scripts/codegen.mjs
   │  outputs: src/generated/**, python/**/generated/**  (content-hash cached, NOT committed)
   ▼
build ──┬── dependsOn: ["^build", "codegen"]
        │   (a package's own build waits for its own codegen AND all its
        │    workspace dependencies' builds)
        ▼
test / typecheck ── same dependsOn shape as build
```

`pnpm turbo run lint test build` (what both CI jobs and Success Criteria
13.2 actually run) walks this graph once, runs `codegen` exactly where
needed, skips it everywhere the schema-derived inputs haven't changed
(content-hash cache — a second identical run is "FULL TURBO", zero
re-work), and fans out `build`/`test`/`lint` across all 16 workspace
members (4 apps + 12 packages) in dependency order.

## What lives in `apps/*` vs `packages/*`, and why

```text
repo/
├── apps/                         # deployable units — each ships as its own
│   │                             # container / process; may depend on packages/*
│   │                             # but packages/* NEVER depend on apps/*
│   ├── studio-web/               # Next.js canvas editor (Node) — ADR-0004
│   ├── control-plane-api/        # NestJS control plane (Node) — ADR-0005
│   ├── runtime-api/              # FastAPI in-platform runtime (Python) — ADR-0006
│   └── standalone-runtime/       # exported-bundle runtime (Python) — ADR-0002.
│                                 # Deliberately excluded from docker-compose.yml:
│                                 # it is meant to run wherever the EXPORTED bundle
│                                 # is deployed, not as part of the dev stack.
├── packages/                     # shared code, consumed by 2+ apps or by each
│   │                             # other (Python-to-Python only, never app-to-app)
│   ├── flow-schema/              # canonical dual-language pattern, see below
│   ├── provider-contracts/       # mirrors flow-schema — LLM/STT/TTS/HTTP-tool configs
│   ├── shared-types/             # mirrors flow-schema — /run endpoint contract only
│   ├── observability/            # dual, hand-mirrored (NOT schema-derived) OTel wrappers
│   ├── node-definitions/         # TS-only stub — canvas node-type registry (Épica 3/4)
│   ├── export-import/            # TS-only stub — export/import bundle shape (Épica 6)
│   └── flow-executor/            # Python-only — shared Flow IR executor, see below
├── infrastructure/                # docker/terraform/kubernetes — deploy-target stubs
├── examples/                      # exported-bundle fixtures (Épica 5+, currently stubs)
└── docs/                          # you are here
```

**Why `packages/flow-executor` exists** (not in the PRD's original
6-package list — added during this change, post-Batch-1 architecture
review, user-approved): `runtime-api` and `standalone-runtime` are BOTH
Python and MUST execute a given `flow.ir.json` identically — that identical
execution is the entire point of ADR-0002's export-first differentiator (a
bot behaves the same whether it's running inside the platform or as an
exported standalone bundle). The two options considered were (a)
`standalone-runtime` importing `runtime-api`'s executor directly, or (b) a
dedicated shared package. (a) was rejected because it couples
`standalone-runtime` — meant to be independently deployable, with no
knowledge of the control plane or the in-platform runtime app — to another
app's internals. `flow-executor` is the shared package both apps depend on
as a normal `uv` workspace path dependency, same pattern as `flow-schema`.
As of this change it is a **documented stub**: a real `ExecutionResult`
dataclass and a `execute(flow_ir) -> ExecutionResult` function signature
that raises `NotImplementedError` with a message identifying the flow —
real business logic is out of scope for this scaffolding change and belongs
to a future Épica 5 ("runtime MVP") change. Whether the real implementation
should be built on LangGraph (whose node/edge/state/cycle model maps
naturally onto `flow.ir.json`'s shape) or a custom interpreter is an **open
question, deliberately not decided here** — see the docstrings in
`packages/flow-executor/python/flow_executor/executor.py`.

## The JSON-Schema-as-canonical-source pattern

This is the single most important pattern in the repo. Three packages
(`flow-schema`, `provider-contracts`, `shared-types`) each need the exact
same data shape available as both real TypeScript types (for `studio-web`/
`control-plane-api`) and real Pydantic v2 models (for `runtime-api`/
`standalone-runtime`) — with runtime validation on both sides that provably
can't drift, because it validates against the literal same file.

**`packages/flow-schema` is the reference implementation.** Read its
source tree before touching `provider-contracts` or `shared-types` — they
mirror it file-for-file.

```text
packages/flow-schema/
├── schemas/                     # CANONICAL — JSON Schema draft 2020-12
│   ├── canvas.schema.json       #   (ADR-0003: canvas.json, the visual/editor shape)
│   ├── flow.ir.schema.json      #   (ADR-0003: flow.ir.json, the executable shape)
│   ├── manifest.schema.json     #   (export bundle metadata)
│   └── variables.schema.json    #   (ADR-0009: secret/variable DECLARATIONS only,
│                                #    never real secret values)
├── src/                          # TS side — generated + hand-written
│   ├── generated/types.ts        #   json-schema-to-typescript output (gitignored,
│   │                              #   turbo-cached — see "Not committed" below)
│   ├── validators.ts              #   Ajv2020, compiles each schema once at load
│   └── index.ts                   #   re-exports types + validators + raw schema
│                                   #   JSON + SCHEMA_VERSION
├── python/flow_schema/            # Python side — generated + hand-written
│   ├── generated/models.py        #   datamodel-code-generator Pydantic v2 output
│   │                               #   (gitignored, turbo-cached)
│   ├── validators.py               #   jsonschema Draft202012Validator wrappers
│   ├── schemas.py                  #   loads bundled schemas/*.json as package data
│   └── __init__.py
├── scripts/codegen.mjs             # runs BOTH generators against schemas/*.json
├── package.json / tsconfig.json / vitest.config.ts
└── pyproject.toml
```

Both `src/validators.ts` and `python/flow_schema/validators.py` compile and
validate against the exact same `schemas/*.json` files — there is no
independently hand-written validation logic on either side to drift out of
sync with the other.

For the exact pinned generator versions, the "not committed, turbo-cached"
decision, and the no-cross-schema-`$ref` constraint, see
[`docs/schemas/README.md`](../schemas/README.md).

### How a schema change flows through codegen to both language consumers

```text
 Dev edits packages/flow-schema/schemas/flow.ir.schema.json
        │
        ▼
 pnpm turbo run codegen          (or implicitly via `build`/`test`/`typecheck`,
        │                         which all `dependsOn: ["codegen"]`)
        │
        ├──► json-schema-to-typescript ──► src/generated/types.ts
        │        (pinned exact 15.0.4)         (TS interfaces: FlowIr, FlowNode, …)
        │
        └──► datamodel-code-generator  ──► python/flow_schema/generated/models.py
                 (pinned exact ==0.26.3)        (Pydantic v2 models: FlowIr, FlowNode, …)
        │
        ▼
 Turborepo content-hashes schemas/**/*.json + the codegen script as `inputs` —
 a second `turbo run build` with no schema change is a full cache hit ("FULL TURBO"),
 codegen does NOT re-run.
        │
        ▼
 TS consumers                              Python consumers
 (studio-web, control-plane-api)            (runtime-api, standalone-runtime)
   import { FlowIr, validateFlowIr }          from flow_schema import FlowIr, validate_flow_ir
     from "@bot-genesis/flow-schema"            SCHEMA_VERSION
     (pnpm workspace:* path dep)                (uv workspace path dep, [tool.uv.sources])
```

One schema edit, one `codegen` invocation (2 generators, run once each per
package, not duplicated per consumer), both languages update in lockstep.
CI (`.github/workflows/ci.yml`) exercises exactly this path via its bare
`pnpm turbo run lint typecheck test build` (node job) and `uv run pytest`
(python job, after a bare `uv sync` which does NOT run codegen itself — the
Python side's generated output is produced by the SAME `codegen.mjs`
Turborepo task, which is why the node job effectively "primes" it in CI's
checkout-per-job model; each job's own `uv sync`/`pnpm install` steps are
independent, but both ultimately depend on the same script and schema files
in the checked-out tree).

**Why export-first needs this specifically**: `canvas.json` (the editable,
React-Flow-shaped graph) and `flow.ir.json` (the stable, executable
representation, ADR-0003) are deliberately two different schemas compiled
from one to the other, precisely so the visual format can evolve faster
than the execution semantics without breaking exported bundles. Both need
type-safe, runtime-validated representations in Node (the compiler lives in
`studio-web`/`control-plane-api`) and Python (the executor lives in
`runtime-api`/`standalone-runtime`, via `flow-executor`) — which is exactly
what this whole pattern exists to guarantee without hand-maintained,
drift-prone parallel type definitions.

## Contributor Guide: the dual workspace in practice

This section is for you the first time you actually run commands, not just
read about the architecture above.

**Day-to-day commands** (all from the repo root):

| Command | What it does |
|---------|---------------|
| `pnpm install && uv sync` | installs both workspaces' dependencies — do this after every pull that touches a lockfile |
| `pnpm turbo run lint test build` | the one command that exercises the ENTIRE polyglot graph — same thing CI's two jobs run, just combined here into one call for local use |
| `pnpm turbo run test --filter=@bot-genesis/runtime-api` | scope any turbo task to one member (works identically for Python-backed members, since Turbo only sees the `package.json` graph) |
| `uv run pytest packages/flow-schema/tests` | run one Python package's tests directly, bypassing Turbo (useful while iterating, but NOT what CI runs — CI's `python` job runs a bare `uv run pytest` from the root, see below) |

**The one gotcha that will cost you an hour if you don't know it**: a bare
`uv sync` installs the root `[dependency-groups].dev` group (currently
`pytest`, `ruff`, `httpx`) into the shared workspace `.venv`, but it does
**NOT** install any individual member's own
`[project.optional-dependencies]` extras — those require an explicit
`--extra <name>` / `--project <path>` scope. If you add a new dev-only
Python dependency (a test helper, a new linter plugin, anything `uv run
pytest`/`uv run ruff` from the repo root needs to find), it belongs in the
root `pyproject.toml`'s `[dependency-groups].dev`, never in a package's own
`optional-dependencies` — this exact mistake broke `pytest` and `ruff`
themselves during this change's first batch, and broke `jsonschema[format]`
(needed for the `"format": "uri"` keyword) during the second, before both
were corrected. `datamodel-code-generator` is the one intentional
exception — it's invoked ephemerally via `uv run --with
datamodel-code-generator==0.26.3 datamodel-codegen` inside `codegen.mjs`,
never needs to be pre-installed into the shared venv.

**How `turbo run <task>` drives both languages uniformly**: Turborepo does
not know or care that half the workspace is Python. It sees 16
`package.json`s (4 apps + 12 packages, including the thin Python-bridge
ones), builds one dependency graph from their `dependencies`/
`devDependencies` fields, and for each task name (`lint`, `test`, `build`,
`typecheck`, `codegen`) runs whatever that member's `scripts.<task>` string
says — `next build`/`tsc`/`vitest run` for TS members, `uv run ruff
check .`/`uv run pytest`/`uv run python -m compileall` for Python members.
The **only** thing you must remember when adding a new Python-to-Python
dependency is the rule from the "thin `package.json` → `uv run` bridge"
section above: mirror it in `package.json`'s `dependencies`, or Turborepo's
graph will have no edge for it and your build will pass locally (stale
artifacts) and fail on a clean CI run.
