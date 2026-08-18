"""apps/runtime-api — FastAPI runtime (ADR-0006: "runtime de bots en
FastAPI + Python"). Real `uvicorn` app; `/run` genuinely executes a
`FlowIr` end-to-end (chat_input/llm/http_tool/stt/tts/chat_output
dispatch, PRD Épica 5) via the real `flow_executor.execute()` — no longer
a stub (see packages/flow-executor and design.md §10).

Run locally: `uv run uvicorn app.main:app --reload` (see package.json's
`dev` script, which wraps this exact command for Turborepo).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from observability import init_observability

from app.api.health import router as health_router
from app.api.run import router as run_router
from app.api.sessions import router as sessions_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Real first caller of packages/observability (design.md §10): registers
    # the OTel SDK exactly once, as early as possible, per that package's own
    # documented convention. handle.shutdown() on teardown so any buffered
    # spans flush before the process exits.
    handle = init_observability(service_name="runtime-api", service_version="0.1.0")
    try:
        yield
    finally:
        handle.shutdown()


app = FastAPI(
    title="Bot Genesis Runtime API",
    description=(
        "Runtime execution API (ADR-0006). /run compiles and executes a "
        "real FlowIr end-to-end via flow_executor.execute()."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

app.include_router(health_router)
app.include_router(run_router)
app.include_router(sessions_router)
