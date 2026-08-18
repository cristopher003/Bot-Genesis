"""tests/fakes.py — Protocol-conforming fake adapters + a named httpx
transport helper (design.md §13, specs/provider-adapters "Fake Adapter Test
Seam"). No real API keys, no VCR cassettes, no network access anywhere in
this module.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

import httpx
from flow_executor.adapters import ChatMessage


class FakeLlmAdapter:
    """Counts its own invocations — that counter IS the maxRetries
    assertion (design.md §13, specs/flow-execution "maxRetries produces
    exactly N+1 invocations")."""

    def __init__(
        self,
        *,
        response: str = "ok",
        fail_with: Exception | None = None,
        delay_s: float = 0.0,
    ) -> None:
        self.calls: list[list[ChatMessage]] = []
        self._response = response
        self._fail_with = fail_with
        self._delay_s = delay_s

    async def complete(self, messages: list[ChatMessage], config: Any) -> str:
        self.calls.append(list(messages))
        if self._delay_s:
            # await, not time.sleep: only an AWAITED sleep is CANCELLABLE
            # by asyncio.wait_for. A blocking sleep would make the timeout
            # test a lie (it would run to completion regardless of the
            # configured timeout).
            await asyncio.sleep(self._delay_s)
        if self._fail_with:
            raise self._fail_with
        return self._response


class FakeSttAdapter:
    """Same call-counting/fail/delay shape as FakeLlmAdapter, for the stt
    node's Protocol (unit-tested without any HTTP-level audio transport —
    specs/flow-execution "STT/TTS nodes are unit-testable")."""

    def __init__(
        self,
        *,
        response: str = "transcribed text",
        fail_with: Exception | None = None,
        delay_s: float = 0.0,
    ) -> None:
        self.calls: list[bytes] = []
        self._response = response
        self._fail_with = fail_with
        self._delay_s = delay_s

    async def transcribe(self, audio: bytes, config: Any) -> str:
        self.calls.append(audio)
        if self._delay_s:
            await asyncio.sleep(self._delay_s)
        if self._fail_with:
            raise self._fail_with
        return self._response


class FakeTtsAdapter:
    """Same call-counting/fail/delay shape as FakeLlmAdapter, for the tts
    node's Protocol."""

    def __init__(
        self,
        *,
        response: bytes = b"fake-audio-bytes",
        fail_with: Exception | None = None,
        delay_s: float = 0.0,
    ) -> None:
        self.calls: list[str] = []
        self._response = response
        self._fail_with = fail_with
        self._delay_s = delay_s

    async def synthesize(self, text: str, config: Any) -> bytes:
        self.calls.append(text)
        if self._delay_s:
            await asyncio.sleep(self._delay_s)
        if self._fail_with:
            raise self._fail_with
        return self._response


def make_mock_transport(
    handler: Callable[[httpx.Request], httpx.Response],
) -> httpx.MockTransport:
    """Thin, named wrapper over `httpx.MockTransport` — kept as a function
    (not a bare re-export) so test modules import ONE thing from this file
    for both the provider fakes and the HTTP transport seam.
    """
    return httpx.MockTransport(handler)
