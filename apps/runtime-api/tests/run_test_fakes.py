"""tests/run_test_fakes.py — shared test doubles for `test_run.py` and
`test_identical_execution.py`.

Importable via `conftest.py`'s sys.path shim (see that file's docstring
for why this module is NOT named `fakes`, and why a relative import would
not work under this repo's `--import-mode=importlib` pytest config).

`FakeLlmAdapter` deliberately mirrors
`packages/flow-executor/tests/fakes.py::FakeLlmAdapter` (same call-counting
/ `fail_with` / `delay_s` shape) rather than cross-importing it: this
package's `tests/` directory is a separate pytest collection root with its
own import-mode scope, and cross-package test-helper imports are not an
established pattern anywhere else in this repo (see apply-progress.md
Batch 2's conftest.py deviation note for why `fakes.py` lives package-local
in flow-executor too).
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from typing import Any

from app.api.run import RunService, get_run_service
from app.main import app
from flow_executor import AdapterRegistry


class FakeLlmAdapter:
    """Minimal call-counting fake `flow_executor.adapters.LlmAdapter`."""

    def __init__(
        self,
        *,
        response: str = "ok",
        fail_with: Exception | None = None,
        delay_s: float = 0.0,
    ) -> None:
        self.calls: list[list[Mapping[str, str]]] = []
        self._response = response
        self._fail_with = fail_with
        self._delay_s = delay_s

    async def complete(self, messages: list[Mapping[str, str]], config: Any) -> str:
        self.calls.append(list(messages))
        if self._delay_s:
            # await, not time.sleep: only an AWAITED sleep is cancellable by
            # asyncio.wait_for — a blocking sleep would make the timeout
            # test a lie (see flow-executor's identical fakes.py comment).
            await asyncio.sleep(self._delay_s)
        if self._fail_with:
            raise self._fail_with
        return self._response


@contextmanager
def override_adapters(adapters: AdapterRegistry) -> Iterator[None]:
    """FastAPI `dependency_overrides` seam on `get_run_service` (design.md
    §13) — the same DI seam `RunService(adapters=...)` exposes, used here
    for its intended test purpose rather than invented ad hoc.
    """
    app.dependency_overrides[get_run_service] = lambda: RunService(adapters=adapters)
    try:
        yield
    finally:
        app.dependency_overrides.pop(get_run_service, None)


def chat_llm_flow_ir(*, flow_id: str = "bot-run-test") -> dict:
    """A minimal `chat_input -> llm -> chat_output` FlowIr, as a plain
    dict — the wire shape `/run`'s `flowIr` field actually carries.
    `config.model`/`config.provider` are enough; `schemaVersion` is
    injected by `flow_executor.config.coerce_config` at node-execution
    time, per design.md §6/§7 — it does not need to be repeated here.
    """
    return {
        "schemaVersion": "2026-01",
        "flowId": flow_id,
        "version": "0.1.0",
        "nodes": [
            # `inputs`/`outputs` default to `[]` in flow.ir.schema.json for
            # base node types (only set_variable/if_else/switch get a
            # schema-enforced `const` — see flow.ir.schema.json's flowNode
            # `allOf`); compile_flow()'s edge-port validation checks the
            # PORT LIST literally, so these must be spelled out explicitly
            # or every edge below fails with "unknown output/input port"
            # before the flow can even compile (same fixture-shape fix as
            # packages/flow-executor/tests/test_compiler.py's `_node` helper).
            {"id": "in", "type": "chat_input", "config": {}, "outputs": ["text"]},
            {
                "id": "llm",
                "type": "llm",
                "config": {"provider": "openai", "model": "gpt-4.1"},
                "inputs": ["text"],
                "outputs": ["text"],
            },
            {"id": "out", "type": "chat_output", "config": {}, "inputs": ["text"]},
        ],
        "edges": [
            {"from": {"node": "in", "port": "text"}, "to": {"node": "llm", "port": "text"}},
            {"from": {"node": "llm", "port": "text"}, "to": {"node": "out", "port": "text"}},
        ],
    }
