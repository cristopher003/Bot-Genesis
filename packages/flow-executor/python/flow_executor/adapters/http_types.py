from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class HttpToolResponse:
    status_code: int
    body: bytes
    headers: dict[str, str]
    url: str

    @property
    def text(self) -> str:
        content_type = self.headers.get("content-type", "")
        charset = "utf-8"
        for part in content_type.split(";")[1:]:
            key, separator, value = part.strip().partition("=")
            if separator and key.lower() == "charset":
                charset = value.strip("\"'")
                break
        try:
            return self.body.decode(charset, errors="replace")
        except LookupError:
            return self.body.decode("utf-8", errors="replace")
