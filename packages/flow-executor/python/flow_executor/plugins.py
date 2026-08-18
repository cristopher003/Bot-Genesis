"""Signed node plugins — load external NodeExecutor callables into NODE_EXECUTORS.

Plugins are operator-provided directories (not part of the 4-file export bundle).
Supports Ed25519 (preferred) and legacy HMAC-SHA256 signatures.
"""

from __future__ import annotations

import hashlib
import hmac
import importlib.util
import json
import os
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

from .nodes import NODE_EXECUTORS, NodeExecutor

PLUGIN_MANIFEST_NAME = "plugin.json"
PLUGIN_SIGNATURE_NAME = "signature.sig"
PLUGIN_MODULE_CANDIDATES = ("plugin.py", "__init__.py")

ENV_PLUGIN_DIRS = "BOT_GENESIS_PLUGIN_DIRS"
ENV_SIGNING_KEY = "BOT_GENESIS_PLUGIN_SIGNING_KEY"
ENV_PUBLIC_KEY = "BOT_GENESIS_PLUGIN_PUBLIC_KEY"
ENV_PRIVATE_KEY = "BOT_GENESIS_PLUGIN_PRIVATE_KEY"
ENV_ALLOW_UNSIGNED = "BOT_GENESIS_PLUGIN_ALLOW_UNSIGNED"

ED25519_PREFIX = "ed25519:"


class PluginLoadError(ValueError):
    """Fail-closed plugin load failure."""


def register_node_executor(
    node_type: str,
    fn: NodeExecutor,
    *,
    overwrite: bool = False,
) -> None:
    """Register ``fn`` for ``node_type`` on the shared ``NODE_EXECUTORS`` dict."""
    if not node_type or not isinstance(node_type, str):
        raise PluginLoadError("node type must be a non-empty string")
    if node_type in NODE_EXECUTORS and not overwrite:
        raise PluginLoadError(
            f"refusing to register node type {node_type!r}: already registered"
        )
    NODE_EXECUTORS[node_type] = fn


def canonical_plugin_payload(plugin_json_bytes: bytes, module_bytes: bytes) -> bytes:
    return plugin_json_bytes + b"\n" + module_bytes


def parse_ed25519_public_key_hex(raw: str) -> Ed25519PublicKey:
    text = raw.strip().lower()
    if text.startswith("0x"):
        text = text[2:]
    try:
        key_bytes = bytes.fromhex(text)
    except ValueError as exc:
        raise PluginLoadError(
            f"{ENV_PUBLIC_KEY} must be hex-encoded 32-byte Ed25519 public key"
        ) from exc
    if len(key_bytes) != 32:
        raise PluginLoadError(
            f"{ENV_PUBLIC_KEY} must be hex-encoded 32-byte Ed25519 public key"
        )
    return Ed25519PublicKey.from_public_bytes(key_bytes)


def parse_ed25519_private_key_hex(raw: str) -> Ed25519PrivateKey:
    text = raw.strip().lower()
    if text.startswith("0x"):
        text = text[2:]
    try:
        key_bytes = bytes.fromhex(text)
    except ValueError as exc:
        raise PluginLoadError(
            f"{ENV_PRIVATE_KEY} must be hex-encoded 32-byte Ed25519 private seed"
        ) from exc
    if len(key_bytes) != 32:
        raise PluginLoadError(
            f"{ENV_PRIVATE_KEY} must be hex-encoded 32-byte Ed25519 private seed"
        )
    return Ed25519PrivateKey.from_private_bytes(key_bytes)


def compute_plugin_signature_hmac(
    plugin_json_bytes: bytes,
    module_bytes: bytes,
    *,
    signing_key: bytes,
) -> str:
    digest = hmac.new(
        signing_key,
        canonical_plugin_payload(plugin_json_bytes, module_bytes),
        hashlib.sha256,
    ).hexdigest()
    return digest


def compute_plugin_signature_ed25519(
    plugin_json_bytes: bytes,
    module_bytes: bytes,
    *,
    private_key: Ed25519PrivateKey,
) -> str:
    signature = private_key.sign(canonical_plugin_payload(plugin_json_bytes, module_bytes))
    return f"{ED25519_PREFIX}{signature.hex()}"


def compute_plugin_signature(
    plugin_json_bytes: bytes,
    module_bytes: bytes,
    *,
    signing_key: bytes | None = None,
    private_key: Ed25519PrivateKey | None = None,
) -> str:
    """Compute signature. Prefer Ed25519 when ``private_key`` is provided."""
    if private_key is not None:
        return compute_plugin_signature_ed25519(
            plugin_json_bytes, module_bytes, private_key=private_key
        )
    if signing_key is not None:
        return compute_plugin_signature_hmac(
            plugin_json_bytes, module_bytes, signing_key=signing_key
        )
    raise PluginLoadError("signing_key or private_key is required to compute a signature")


def verify_plugin_signature(
    plugin_json_bytes: bytes,
    module_bytes: bytes,
    signature_text: str,
    *,
    signing_key: bytes | None = None,
    public_key: Ed25519PublicKey | None = None,
) -> None:
    raw = signature_text.strip()
    lowered = raw.lower()
    payload = canonical_plugin_payload(plugin_json_bytes, module_bytes)

    if lowered.startswith(ED25519_PREFIX):
        if public_key is None:
            raise PluginLoadError(
                f"Ed25519 signature requires {ENV_PUBLIC_KEY} to be configured"
            )
        sig_hex = lowered[len(ED25519_PREFIX) :]
        try:
            signature = bytes.fromhex(sig_hex)
        except ValueError as exc:
            raise PluginLoadError("invalid Ed25519 signature hex") from exc
        try:
            public_key.verify(signature, payload)
        except InvalidSignature as exc:
            raise PluginLoadError("plugin signature verification failed") from exc
        return

    if signing_key is None:
        raise PluginLoadError(
            f"HMAC signature requires {ENV_SIGNING_KEY} to be configured"
        )
    expected = compute_plugin_signature_hmac(
        plugin_json_bytes, module_bytes, signing_key=signing_key
    )
    if not hmac.compare_digest(expected, lowered):
        raise PluginLoadError("plugin signature verification failed")


def _resolve_module_path(directory: Path, entry: str) -> Path:
    module_name, _, _attr = entry.partition(":")
    if not module_name or not _attr:
        raise PluginLoadError(f"invalid entry {entry!r}; expected 'module:attr'")
    if module_name == "plugin":
        for candidate in PLUGIN_MODULE_CANDIDATES:
            path = directory / candidate
            if path.is_file():
                return path
        raise PluginLoadError(f"plugin module not found in {directory}")
    path = directory / f"{module_name}.py"
    if not path.is_file():
        raise PluginLoadError(f"plugin module {path} not found")
    return path


def _load_callable(module_path: Path, entry: str) -> Callable[..., Any]:
    _module_name, _, attr = entry.partition(":")
    spec = importlib.util.spec_from_file_location(
        f"bot_genesis_plugin_{module_path.stem}_{abs(hash(module_path))}",
        module_path,
    )
    if spec is None or spec.loader is None:
        raise PluginLoadError(f"cannot import plugin module {module_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    fn = getattr(module, attr, None)
    if fn is None or not callable(fn):
        raise PluginLoadError(f"entry attribute {attr!r} missing or not callable in {module_path}")
    return fn


def _parse_manifest(raw: object) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise PluginLoadError("plugin.json must be an object")
    nodes = raw.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        raise PluginLoadError("plugin.json.nodes must be a non-empty array")
    return raw


def load_plugin_directory(
    directory: Path | str,
    *,
    signing_key: bytes | None = None,
    public_key: Ed25519PublicKey | None = None,
    allow_unsigned: bool = False,
) -> list[dict[str, Any]]:
    """Load one plugin directory. Returns list of registered node descriptors."""
    path = Path(directory).resolve()
    manifest_path = path / PLUGIN_MANIFEST_NAME
    if not manifest_path.is_file():
        raise PluginLoadError(f"missing {PLUGIN_MANIFEST_NAME} in {path}")

    plugin_json_bytes = manifest_path.read_bytes()
    try:
        manifest = _parse_manifest(json.loads(plugin_json_bytes.decode("utf-8")))
    except json.JSONDecodeError as exc:
        raise PluginLoadError(f"invalid plugin.json: {exc}") from exc

    require_signature = signing_key is not None or public_key is not None
    registered: list[dict[str, Any]] = []
    for node_def in manifest["nodes"]:
        if not isinstance(node_def, dict):
            raise PluginLoadError("each nodes[] entry must be an object")
        node_type = node_def.get("type")
        entry = node_def.get("entry")
        inputs = node_def.get("inputs")
        outputs = node_def.get("outputs")
        if not isinstance(node_type, str) or not node_type:
            raise PluginLoadError("nodes[].type must be a non-empty string")
        if not isinstance(entry, str) or ":" not in entry:
            raise PluginLoadError("nodes[].entry must be 'module:attr'")
        if not isinstance(inputs, list) or not isinstance(outputs, list):
            raise PluginLoadError("nodes[].inputs and outputs must be arrays")

        module_path = _resolve_module_path(path, entry)
        module_bytes = module_path.read_bytes()

        sig_path = path / PLUGIN_SIGNATURE_NAME
        if require_signature:
            if not sig_path.is_file():
                raise PluginLoadError(f"missing {PLUGIN_SIGNATURE_NAME} (signing required)")
            verify_plugin_signature(
                plugin_json_bytes,
                module_bytes,
                sig_path.read_text(encoding="utf-8"),
                signing_key=signing_key,
                public_key=public_key,
            )
        elif not allow_unsigned:
            raise PluginLoadError(
                "plugin signing not configured; set "
                f"{ENV_PUBLIC_KEY} (Ed25519) or {ENV_SIGNING_KEY} (HMAC legacy) "
                f"or {ENV_ALLOW_UNSIGNED}=1 for development"
            )

        fn = _load_callable(module_path, entry)
        register_node_executor(node_type, fn)
        registered.append(
            {
                "type": node_type,
                "inputs": [str(item) for item in inputs],
                "outputs": [str(item) for item in outputs],
                "pluginId": manifest.get("id"),
                "path": str(path),
            }
        )
    return registered


def iter_plugin_directories(roots: list[Path]) -> list[Path]:
    found: list[Path] = []
    for root in roots:
        if not root.exists():
            raise PluginLoadError(f"plugin path does not exist: {root}")
        if (root / PLUGIN_MANIFEST_NAME).is_file():
            found.append(root.resolve())
            continue
        if not root.is_dir():
            raise PluginLoadError(f"plugin path is not a directory: {root}")
        for child in sorted(root.iterdir()):
            if child.is_dir() and (child / PLUGIN_MANIFEST_NAME).is_file():
                found.append(child.resolve())
    return found


def load_plugins_from_env(
    environ: Mapping[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Load all plugins declared in ``BOT_GENESIS_PLUGIN_DIRS``."""
    env = environ if environ is not None else os.environ
    raw_dirs = (env.get(ENV_PLUGIN_DIRS) or "").strip()
    if not raw_dirs:
        return []

    roots = [Path(part.strip()) for part in raw_dirs.split(":") if part.strip()]
    signing_key_raw = env.get(ENV_SIGNING_KEY)
    signing_key = signing_key_raw.encode("utf-8") if signing_key_raw else None
    public_key_raw = (env.get(ENV_PUBLIC_KEY) or "").strip()
    public_key = parse_ed25519_public_key_hex(public_key_raw) if public_key_raw else None
    allow_unsigned = (env.get(ENV_ALLOW_UNSIGNED) or "").strip() == "1"

    registered: list[dict[str, Any]] = []
    for directory in iter_plugin_directories(roots):
        registered.extend(
            load_plugin_directory(
                directory,
                signing_key=signing_key,
                public_key=public_key,
                allow_unsigned=allow_unsigned,
            )
        )
    return registered
