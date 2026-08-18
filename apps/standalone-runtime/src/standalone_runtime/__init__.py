"""standalone_runtime — independently-deployable exported-bundle runner (ADR-0002)."""

from __future__ import annotations

__version__ = "0.1.0"

from .entrypoint import run_standalone
from .loader import LoadedBundle, load_bundle

__all__ = ["LoadedBundle", "__version__", "load_bundle", "run_standalone"]
