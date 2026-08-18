"""flow_executor.nodes.http_tool — the `http_tool` node executor: `{{var}}`
substitution against `url`/`headers`/`body` via the shared `templating`
module, method/body coherence gating, declarative auth (`auth` |
legacy `authEnvVar`) header injection, `responseMappings` extraction,
`outputMode` handling, per-node retry + errorPolicy (http-tools-robust),
and dispatch through the injected `HttpToolClient`.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from flow_schema import FlowNode
from provider_contracts import HttpToolProviderConfig

from ..adapters import resolve_secret
from ..config import coerce_config
from ..errors import ConfigValidationError, HttpToolError, is_retryable
from ..state import FlowState
from ..templating import (
    build_template_scope,
    extract_response_path,
    resolve_json_template,
    resolve_template,
)

if TYPE_CHECKING:
    from ..compiler import ExecutionContext

BODYLESS_METHODS = {"GET"}

resolve_placeholders = resolve_template
resolve_body = resolve_json_template

_DEFAULT_RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})


def _resolve_headers(headers: Mapping[str, str], scope: Mapping[str, Any]) -> dict[str, str]:
    return {k: resolve_placeholders(v, scope, where=f"headers.{k}") for k, v in headers.items()}


def _output_mode(config: HttpToolProviderConfig) -> str:
    mode = config.outputMode
    return mode.value if hasattr(mode, "value") else (mode or "replaceText")


def _apply_auth(config: HttpToolProviderConfig, headers: dict[str, str]) -> None:
    if config.auth is not None:
        auth = config.auth
        token = resolve_secret(auth.envVar, default=auth.envVar)
        if auth.type == "bearer":
            headers["Authorization"] = f"Bearer {token}"
        else:
            headers[auth.headerName] = token
        return
    if config.authEnvVar:
        token = resolve_secret(config.authEnvVar, default=config.authEnvVar)
        headers["Authorization"] = f"Bearer {token}"


def _parse_response_body(text: str) -> Any:
    try:
        return json.loads(text)
    except (ValueError, TypeError):
        return text


def _extract_mappings(
    config: HttpToolProviderConfig, parsed_body: Any
) -> dict[str, Any]:
    variables: dict[str, Any] = {}
    for mapping in config.responseMappings or []:
        try:
            variables[mapping.variable] = extract_response_path(parsed_body, mapping.path)
        except (KeyError, TypeError, IndexError) as exc:
            raise ConfigValidationError(
                f"responseMapping path {mapping.path!r} not found in response body"
            ) from exc
    return variables


def _retry_settings(config: HttpToolProviderConfig) -> tuple[int, int, frozenset[int]]:
    retry = getattr(config, "retry", None)
    if retry is None:
        return 0, 200, _DEFAULT_RETRY_STATUSES
    max_retries = int(getattr(retry, "maxRetries", 0) or 0)
    backoff_ms = int(getattr(retry, "backoffMs", 200) or 0)
    statuses = getattr(retry, "retryOnStatuses", None)
    if statuses:
        retry_on = frozenset(int(s) for s in statuses)
    else:
        retry_on = _DEFAULT_RETRY_STATUSES
    return max(0, min(max_retries, 5)), max(0, backoff_ms), retry_on


def _error_policy(config: HttpToolProviderConfig) -> tuple[str, frozenset[int] | None]:
    policy = getattr(config, "errorPolicy", None)
    if policy is None:
        return "fail", None
    on_non = getattr(policy, "onNonSuccess", None) or "fail"
    if hasattr(on_non, "value"):
        on_non = on_non.value
    success = getattr(policy, "successStatuses", None)
    success_set = frozenset(int(s) for s in success) if success else None
    return str(on_non), success_set


def _is_success(status_code: int, success_statuses: frozenset[int] | None) -> bool:
    if success_statuses is not None:
        return status_code in success_statuses
    return 200 <= status_code < 300


def _build_success_update(
    *,
    config: HttpToolProviderConfig,
    state: FlowState,
    status_code: int,
    text: str,
    record_http: bool,
) -> dict[str, Any]:
    update: dict[str, Any] = {}
    variables_patch: dict[str, Any] = {}
    if record_http:
        variables_patch["_httpStatus"] = status_code
        variables_patch["_httpOk"] = True
    parsed_body: Any = None
    parsed = False

    if config.responseMappings:
        parsed_body = _parse_response_body(text)
        parsed = True
        variables_patch.update(_extract_mappings(config, parsed_body))

    mode = _output_mode(config)
    if mode == "storeBody":
        if not parsed:
            parsed_body = _parse_response_body(text)
        variables_patch[config.outputVariable] = parsed_body
    elif mode == "preserveText":
        pass
    else:
        update["current_text"] = text

    if variables_patch:
        update["variables"] = {**state["variables"], **variables_patch}
    return update


def _build_continue_update(
    *,
    config: HttpToolProviderConfig,
    state: FlowState,
    status_code: int,
    text: str,
    error_message: str,
) -> dict[str, Any]:
    variables_patch: dict[str, Any] = {
        "_httpStatus": status_code,
        "_httpOk": False,
        "_httpError": error_message,
    }
    if config.responseMappings or _output_mode(config) == "storeBody":
        parsed_body = _parse_response_body(text)
        if config.responseMappings:
            try:
                variables_patch.update(_extract_mappings(config, parsed_body))
            except ConfigValidationError:
                pass
        if _output_mode(config) == "storeBody" and config.outputVariable:
            variables_patch[config.outputVariable] = parsed_body
    update: dict[str, Any] = {
        "variables": {**state["variables"], **variables_patch},
    }
    if _output_mode(config) == "replaceText":
        update["current_text"] = text
    return update


async def execute_http_tool(
    *, node: FlowNode, state: FlowState, ctx: ExecutionContext
) -> dict[str, Any]:
    config = coerce_config(node, ctx, HttpToolProviderConfig)

    if config.body is not None and config.method.value in BODYLESS_METHODS:
        raise ConfigValidationError(
            f"node {node.id!r}: body is not permitted with method {config.method.value}"
        )

    if _output_mode(config) == "storeBody" and not config.outputVariable:
        raise ConfigValidationError(
            f"node {node.id!r}: outputMode 'storeBody' requires outputVariable"
        )

    scope = build_template_scope(
        input_text=state["input_text"],
        current_text=state["current_text"],
        variables=state["variables"],
    )

    raw_url = str(node.config["url"])
    url = resolve_placeholders(raw_url, scope, where="url")
    headers = _resolve_headers(config.headers or {}, scope)
    body = resolve_body(config.body, scope)
    _apply_auth(config, headers)

    max_retries, backoff_ms, retry_on = _retry_settings(config)
    on_non_success, success_statuses = _error_policy(config)
    record_http = getattr(config, "errorPolicy", None) is not None

    last_status = 0
    last_text = ""
    last_error: Exception | None = None

    for attempt in range(max_retries + 1):
        try:
            status_code, text = await ctx.adapters.http.call(
                config, url=url, headers=headers, body=body
            )
        except Exception as exc:
            last_error = exc
            if attempt < max_retries and is_retryable(exc):
                if backoff_ms:
                    await asyncio.sleep((backoff_ms * (attempt + 1)) / 1000.0)
                continue
            if on_non_success == "continue":
                return _build_continue_update(
                    config=config,
                    state=state,
                    status_code=0,
                    text="",
                    error_message=str(exc),
                )
            raise

        last_status = status_code
        last_text = text
        last_error = None

        if _is_success(status_code, success_statuses):
            return _build_success_update(
                config=config,
                state=state,
                status_code=status_code,
                text=text,
                record_http=record_http,
            )

        should_retry = attempt < max_retries and status_code in retry_on
        if should_retry:
            if backoff_ms:
                await asyncio.sleep((backoff_ms * (attempt + 1)) / 1000.0)
            continue
        break

    message = (
        str(last_error)
        if last_error
        else f"node {node.id!r}: http_tool received status {last_status}: {last_text}"
    )
    if on_non_success == "continue":
        return _build_continue_update(
            config=config,
            state=state,
            status_code=last_status,
            text=last_text,
            error_message=message,
        )
    raise HttpToolError(message)
