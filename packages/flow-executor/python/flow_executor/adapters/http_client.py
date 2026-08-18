"""flow_executor.adapters.http_client — the httpx-backed HttpToolClient
(design.md §5)."""

from __future__ import annotations

import json
import asyncio
import ipaddress
import socket
from collections.abc import Mapping
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx
from provider_contracts import HttpToolProviderConfig

from ..errors import ConfigValidationError, HttpToolError
from .http_types import HttpToolResponse

_METADATA_HOSTS = {
    "metadata",
    "metadata.google.internal",
    "instance-data",
}
_REDIRECT_STATUSES = {301, 302, 303, 307, 308}


def _blocked_ip(address: str) -> bool:
    try:
        return not ipaddress.ip_address(address.split("%", 1)[0]).is_global
    except ValueError:
        return True


async def _validate_destination(
    url: str, *, allow_private_network: bool, resolve_dns: bool
) -> None:
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ConfigValidationError("http_tool URL must use http or https and include a host")
    if parsed.username is not None or parsed.password is not None:
        raise ConfigValidationError("http_tool URL must not contain embedded credentials")

    host = parsed.hostname.rstrip(".").lower()
    if host in _METADATA_HOSTS or host == "localhost" or host.endswith(".localhost"):
        if not allow_private_network:
            raise ConfigValidationError(f"http_tool destination host {host!r} is blocked")

    try:
        literal = ipaddress.ip_address(host.split("%", 1)[0])
    except ValueError:
        literal = None
    if literal is not None:
        if not allow_private_network and not literal.is_global:
            raise ConfigValidationError(f"http_tool destination address {host!r} is blocked")
        return

    # Injected transports are deterministic test seams and may use invented
    # hostnames. Literal/metadata checks still apply; only real clients resolve.
    if resolve_dns and not allow_private_network:
        loop = asyncio.get_running_loop()
        try:
            addresses = await loop.getaddrinfo(
                host,
                parsed.port or (443 if parsed.scheme == "https" else 80),
                type=socket.SOCK_STREAM,
            )
        except socket.gaierror as exc:
            raise HttpToolError(f"http_tool DNS resolution failed for {host!r}") from exc
        for entry in addresses:
            address = entry[4][0]
            if _blocked_ip(address):
                raise ConfigValidationError(
                    f"http_tool destination {host!r} resolved to blocked address {address!r}"
                )


class HttpxToolClient:
    """Concrete `HttpToolClient`. `transport` is the test seam:
    `httpx.MockTransport(handler)` in tests, `None` (real network) in
    production — the same DI shape as the provider adapters.
    """

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._transport = transport

    async def call(
        self,
        config: HttpToolProviderConfig,
        *,
        url: str,
        headers: Mapping[str, str],
        body: object | None,
    ) -> tuple[int, str]:
        """`body` arrives ALREADY placeholder-resolved from the node
        executor (`templating.resolve_json_template`) and is one of:
        `None`, `dict`, `str`. The method/body coherence check
        (GET-with-a-body rejected) has already run by the time this is
        called, so there is no method-based gating here — the caller
        decided; this client only transports. A non-2xx status is returned
        as-is `(status_code, text)` rather than raised — mapping it into a
        retryable `HttpToolError` is the calling node executor's job,
        consistent with this Protocol's plain `tuple[int, str]` return
        shape.
        """
        sent = dict(headers)
        # Case-insensitive probe: HTTP header names are case-insensitive
        # and an author may legitimately write "content-type". Checking
        # only the exact "Content-Type" key would silently double-declare
        # the header.
        author_set_content_type = any(k.lower() == "content-type" for k in sent)

        kwargs: dict[str, Any] = {}
        if isinstance(body, (dict, list)):
            # json= makes httpx serialize AND set application/json. Passing
            # it only when the author did NOT set a content type keeps the
            # author authoritative (design.md §4a-C); otherwise serialize
            # ourselves via content= so we never silently override an
            # explicit Content-Type.
            if author_set_content_type:
                kwargs["content"] = json.dumps(body).encode("utf-8")
            else:
                kwargs["json"] = body
        elif isinstance(body, str):
            kwargs["content"] = body.encode("utf-8")
            if not author_set_content_type:
                sent["Content-Type"] = "text/plain; charset=utf-8"
        # body is None -> no body kwarg at all, which is what GET needs.

        timeout_ms = config.timeoutMs if config.timeoutMs is not None else 10_000
        max_bytes = config.maxResponseBytes or 1_048_576
        max_redirects = config.maxRedirects if config.maxRedirects is not None else 3
        current_url = url
        method = config.method.value
        request_kwargs = kwargs

        async with httpx.AsyncClient(
            transport=self._transport,
            timeout=timeout_ms / 1000.0,
            follow_redirects=False,
        ) as client:
            for redirect_count in range(max_redirects + 1):
                await _validate_destination(
                    current_url,
                    allow_private_network=bool(config.allowPrivateNetwork),
                    resolve_dns=self._transport is None,
                )
                async with client.stream(
                    method, current_url, headers=sent, **request_kwargs
                ) as response:
                    if response.status_code in _REDIRECT_STATUSES and response.headers.get(
                        "location"
                    ):
                        if not config.followRedirects:
                            raise ConfigValidationError("http_tool redirects are disabled")
                        if redirect_count >= max_redirects:
                            raise ConfigValidationError(
                                f"http_tool exceeded maxRedirects={max_redirects}"
                            )
                        current_url = urljoin(str(response.url), response.headers["location"])
                        if response.status_code == 303 or (
                            response.status_code in {301, 302} and method == "POST"
                        ):
                            method = "GET"
                            request_kwargs = {}
                        continue

                    content_length = response.headers.get("content-length")
                    if content_length is not None:
                        try:
                            if int(content_length) > max_bytes:
                                raise HttpToolError(
                                    f"http_tool response exceeds maxResponseBytes={max_bytes}",
                                    retryable=False,
                                )
                        except ValueError:
                            pass
                    chunks: list[bytes] = []
                    size = 0
                    async for chunk in response.aiter_bytes():
                        size += len(chunk)
                        if size > max_bytes:
                            raise HttpToolError(
                                f"http_tool response exceeds maxResponseBytes={max_bytes}",
                                retryable=False,
                            )
                        chunks.append(chunk)
                    parsed = HttpToolResponse(
                        status_code=response.status_code,
                        body=b"".join(chunks),
                        headers={key.lower(): value for key, value in response.headers.items()},
                        url=str(response.url),
                    )
                    return parsed.status_code, parsed.text

        raise ConfigValidationError("http_tool redirect handling failed")
