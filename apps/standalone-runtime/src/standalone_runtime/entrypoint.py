"""standalone_runtime.entrypoint — thin execute helper for already-loaded FlowIR.

Bundle directory loading lives in `loader.py`; the CLI lives in `cli.py`.
This module remains the small `run_standalone(flow_ir)` surface used by
existing smoke tests and programmatic callers.
"""

from __future__ import annotations

from flow_executor import execute
from flow_schema import FlowIr


def run_standalone(flow_ir: FlowIr) -> None:
    """Runs a single, already-loaded `FlowIr` standalone (no studio, no
    control plane — the export-first differentiator, ADR-0002).
    """
    execute(flow_ir)
