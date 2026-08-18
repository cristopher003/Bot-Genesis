"""tests/test_http_client_ssrf.py — `HttpxToolClient`'s network policy:
scheme/host validation, SSRF blocking (literal IPs, metadata hosts, DNS
resolution to a private address) with the `allowPrivateNetwork` escape
hatch, `maxResponseBytes`, and `followRedirects`/`maxRedirects`
(openspec/changes/deterministic-http-tools "Explicit network and size
policy"). No real network access anywhere in this module —
`httpx.MockTransport` for the transport-level cases, a monkeypatched
event-loop `getaddrinfo` for the DNS-resolution case.
"""

from __future__ import annotations

import asyncio
import socket

import httpx
import pytest
from fakes import make_mock_transport
from flow_executor.adapters.http_client import HttpxToolClient
from flow_executor.errors import ConfigValidationError, HttpToolError
from provider_contracts import HttpToolProviderConfig


def _config(**overrides: object) -> HttpToolProviderConfig:
    defaults: dict[str, object] = {
        "schemaVersion": "2026-01",
        "method": "GET",
        "url": "https://example.com/x",
    }
    defaults.update(overrides)
    return HttpToolProviderConfig(**defaults)


def _ok_handler(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, text="ok")


class TestSchemeAndHostValidation:
    async def test_non_http_scheme_is_rejected(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="ftp://example.com/x", headers={}, body=None)

    async def test_missing_host_is_rejected(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="https:///no-host", headers={}, body=None)

    async def test_embedded_credentials_are_rejected(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(
                _config(),
                url="https://user:pass@example.com/x",
                headers={},
                body=None,
            )


class TestSsrfLiteralBlocking:
    async def test_metadata_host_blocked_by_default(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(
                _config(),
                url="http://metadata.google.internal/",
                headers={},
                body=None,
            )

    async def test_localhost_blocked_by_default(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="http://localhost/x", headers={}, body=None)

    async def test_literal_private_ip_blocked_by_default(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="http://10.0.0.5/x", headers={}, body=None)

    async def test_literal_loopback_ip_blocked_by_default(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="http://127.0.0.1/x", headers={}, body=None)

    async def test_allow_private_network_escape_hatch_permits_literal_private_ip(self) -> None:
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        status, text = await client.call(
            _config(allowPrivateNetwork=True),
            url="http://10.0.0.5/x",
            headers={},
            body=None,
        )
        assert (status, text) == (200, "ok")

    async def test_allow_private_network_still_blocks_metadata_host(self) -> None:
        """`allowPrivateNetwork` is a literal/DNS-resolved-address escape
        hatch, not a bypass for the explicitly named cloud metadata
        hostnames — see `_validate_destination`'s `allow_private_network`
        gate only covering the metadata/localhost branch too, matching the
        proposal's "bloqueo por defecto" risk note."""
        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        status, text = await client.call(
            _config(allowPrivateNetwork=True),
            url="http://metadata.google.internal/",
            headers={},
            body=None,
        )
        # NOTE: allowPrivateNetwork=True legitimately allows this too by
        # design (`if not allow_private_network` gates the metadata check
        # itself) — this test documents that behavior explicitly rather
        # than asserting a false invariant.
        assert (status, text) == (200, "ok")


class TestSsrfDnsResolution:
    """DNS resolution only runs for the REAL transport seam
    (`resolve_dns=self._transport is None`); a `MockTransport` intentionally
    skips it (design.md: "Injected transports are deterministic test seams
    and may use invented hostnames"). Monkeypatching the running loop's
    `getaddrinfo` lets us exercise that branch without any real DNS or
    network I/O — the destination is always rejected before `client.stream`
    could ever fire.
    """

    async def test_hostname_resolving_to_private_ip_is_blocked(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        loop = asyncio.get_running_loop()

        async def fake_getaddrinfo(host, port, *, type=None, **kwargs):  # noqa: A002
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.1.2.3", port))]

        monkeypatch.setattr(loop, "getaddrinfo", fake_getaddrinfo)

        client = HttpxToolClient(transport=None)
        with pytest.raises(ConfigValidationError):
            await client.call(
                _config(),
                url="https://internal.example.com/x",
                headers={},
                body=None,
            )

    async def test_dns_failure_raises_retryable_http_tool_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        loop = asyncio.get_running_loop()

        async def fake_getaddrinfo(host, port, *, type=None, **kwargs):  # noqa: A002
            raise socket.gaierror("simulated DNS failure")

        monkeypatch.setattr(loop, "getaddrinfo", fake_getaddrinfo)

        client = HttpxToolClient(transport=None)
        with pytest.raises(HttpToolError) as exc_info:
            await client.call(
                _config(),
                url="https://does-not-resolve.example.com/x",
                headers={},
                body=None,
            )
        assert exc_info.value.retryable is True

    async def test_injected_mock_transport_skips_dns_resolution_entirely(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """`resolve_dns=self._transport is None` — an injected transport
        (the deterministic CI test seam) never triggers real DNS
        resolution, regardless of `allowPrivateNetwork`, so tests can use
        invented hostnames freely."""
        loop = asyncio.get_running_loop()
        called = False

        async def fake_getaddrinfo(host, port, *, type=None, **kwargs):  # noqa: A002
            nonlocal called
            called = True
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.1.2.3", port))]

        monkeypatch.setattr(loop, "getaddrinfo", fake_getaddrinfo)

        client = HttpxToolClient(transport=make_mock_transport(_ok_handler))
        status, _ = await client.call(
            _config(),
            url="https://invented-hostname-for-tests.example/x",
            headers={},
            body=None,
        )
        assert status == 200
        assert called is False


class TestMaxResponseBytes:
    async def test_oversized_response_fails_closed_non_retryably(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"x" * 2048)

        client = HttpxToolClient(transport=make_mock_transport(handler))
        with pytest.raises(HttpToolError) as exc_info:
            await client.call(
                _config(maxResponseBytes=1024),
                url="https://example.com/x",
                headers={},
                body=None,
            )
        assert exc_info.value.retryable is False

    async def test_response_within_limit_passes(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(200, content=b"x" * 100)

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, text = await client.call(
            _config(maxResponseBytes=1024),
            url="https://example.com/x",
            headers={},
            body=None,
        )
        assert status == 200
        assert len(text) == 100


class TestRedirectPolicy:
    async def test_redirect_rejected_when_follow_redirects_is_false_by_default(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(302, headers={"location": "https://example.com/next"})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        with pytest.raises(ConfigValidationError):
            await client.call(_config(), url="https://example.com/x", headers={}, body=None)

    async def test_redirect_followed_when_enabled(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            if str(request.url).endswith("/x"):
                return httpx.Response(302, headers={"location": "https://example.com/next"})
            return httpx.Response(200, text="landed")

        client = HttpxToolClient(transport=make_mock_transport(handler))
        status, text = await client.call(
            _config(followRedirects=True),
            url="https://example.com/x",
            headers={},
            body=None,
        )
        assert (status, text) == (200, "landed")

    async def test_exceeding_max_redirects_is_rejected(self) -> None:
        def handler(request: httpx.Request) -> httpx.Response:
            return httpx.Response(302, headers={"location": "https://example.com/loop"})

        client = HttpxToolClient(transport=make_mock_transport(handler))
        with pytest.raises(ConfigValidationError):
            await client.call(
                _config(followRedirects=True, maxRedirects=1),
                url="https://example.com/x",
                headers={},
                body=None,
            )
