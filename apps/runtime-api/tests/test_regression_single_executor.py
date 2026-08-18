"""pytest — regression guard (task 8.8).

`apps/runtime-api` and `apps/standalone-runtime` MUST resolve to the exact
SAME `flow_executor.execute` function object — not two independently
maintained copies of "a function with the same name". This is the entire
reason `packages/flow-executor` exists at all (see design.md's "RESOLVED
(user decision)" changelog entry): if this test ever starts failing, one
of the two apps has silently drifted off the shared package (e.g.
vendored a local copy, pinned a divergent version, or shadowed the import
with a local `execute()`), which would quietly break the export-first
guarantee that runtime-api (in-platform) and standalone-runtime (exported
bundle) execute a given Flow IR identically.

Lives in `apps/runtime-api/tests/` (rather than duplicated in both apps)
because a single cross-import assertion is a strictly stronger guard than
two independent "looks the same" assertions — both workspace members are
installed into the same shared `.venv` (uv workspace), so importing
`standalone_runtime` from here is legitimate for THIS regression-guard
purpose, even though neither app's production code cross-imports the
other.
"""

from __future__ import annotations

import inspect

import flow_executor
from app.api.run import execute as execute_via_runtime_api
from standalone_runtime.entrypoint import execute as execute_via_standalone_runtime


def test_runtime_api_and_standalone_runtime_import_the_same_execute_object() -> None:
    assert execute_via_runtime_api is execute_via_standalone_runtime
    assert execute_via_runtime_api is flow_executor.execute


def test_both_apps_resolve_execute_to_the_same_module_qualified_name_and_signature() -> None:
    assert execute_via_runtime_api.__module__ == execute_via_standalone_runtime.__module__
    assert execute_via_runtime_api.__qualname__ == execute_via_standalone_runtime.__qualname__
    assert inspect.signature(execute_via_runtime_api) == inspect.signature(
        execute_via_standalone_runtime
    )


def test_execute_ids_are_identical_not_just_equal_by_signature() -> None:
    assert id(execute_via_runtime_api) == id(execute_via_standalone_runtime)
