"""flow_executor.config — provider-config coercion (design.md §6, the
Python half of the `schemaVersion` seam).

All four provider-contracts schemas mark `schemaVersion` REQUIRED and set
`additionalProperties: false` (verified directly against the JSON), while
`flow.ir.schema.json` types `FlowNode.config` as a bare `{"type": "object"}`
with no `schemaVersion` field at all. So the repo's own canonical fixture —
`{"provider": "openai", "model": "gpt-4.1"}` — would FAIL to parse against
e.g. `LlmProviderConfig` without this injection.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, TypeVar

from flow_schema import FlowNode
from pydantic import BaseModel, ValidationError

from .errors import ConfigValidationError

if TYPE_CHECKING:
    from .compiler import ExecutionContext

TModel = TypeVar("TModel", bound=BaseModel)


def coerce_config(node: FlowNode, ctx: ExecutionContext, model: type[TModel]) -> TModel:
    """Parses FlowNode.config into its provider-contracts Pydantic model.

    The enclosing FlowIr is the authoritative source of the wire version,
    so we inherit it via `ctx.schema_version` — the NodeExecutor Protocol
    hands executors only `(node, state, ctx)`, never the whole FlowIr.
    `**node.config` is spread LAST so an explicitly-supplied `schemaVersion`
    still wins (and a WRONG one is still rejected by the model's `const`).

    This logic is mirrored EXACTLY by `node-config-validation.ts` on the TS
    side — see design.md §7/§8. If one side changes, both must.
    """
    candidate = {"schemaVersion": ctx.schema_version, **node.config}
    try:
        return model.model_validate(candidate)
    except ValidationError as exc:
        # The error message carries the node id and the error COUNT, never
        # the config values — a config could legitimately contain a
        # baseUrl with credentials in it, and echoing a raw Pydantic error
        # would print the offending value.
        raise ConfigValidationError(
            f"node {node.id!r} has an invalid {model.__name__}: {exc.error_count()} error(s)",
        ) from exc
