"""Minimal CLI for Ed25519 plugin keygen and signing.

Usage:
  uv run python -m flow_executor.plugin_cli keygen
  uv run python -m flow_executor.plugin_cli sign /path/to/plugin-dir
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from .plugins import (
    ENV_PRIVATE_KEY,
    PLUGIN_MANIFEST_NAME,
    PLUGIN_MODULE_CANDIDATES,
    PLUGIN_SIGNATURE_NAME,
    PluginLoadError,
    compute_plugin_signature,
    parse_ed25519_private_key_hex,
)


def _resolve_module(directory: Path, entry: str) -> Path:
    module_name, _, _attr = entry.partition(":")
    if module_name == "plugin":
        for candidate in PLUGIN_MODULE_CANDIDATES:
            path = directory / candidate
            if path.is_file():
                return path
    path = directory / f"{module_name}.py"
    if path.is_file():
        return path
    raise PluginLoadError(f"plugin module not found for entry {entry!r}")


def cmd_keygen() -> int:
    private_key = Ed25519PrivateKey.generate()
    private_hex = private_key.private_bytes_raw().hex()
    public_hex = private_key.public_key().public_bytes_raw().hex()
    print(f"BOT_GENESIS_PLUGIN_PRIVATE_KEY={private_hex}")
    print(f"BOT_GENESIS_PLUGIN_PUBLIC_KEY={public_hex}")
    return 0


def cmd_sign(directory: Path) -> int:
    private_raw = (os.environ.get(ENV_PRIVATE_KEY) or "").strip()
    if not private_raw:
        raise PluginLoadError(f"set {ENV_PRIVATE_KEY} to the hex private seed before signing")
    private_key = parse_ed25519_private_key_hex(private_raw)

    manifest_path = directory / PLUGIN_MANIFEST_NAME
    if not manifest_path.is_file():
        raise PluginLoadError(f"missing {PLUGIN_MANIFEST_NAME} in {directory}")
    import json

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    nodes = manifest.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        raise PluginLoadError("plugin.json.nodes must be a non-empty array")
    entry = nodes[0].get("entry")
    if not isinstance(entry, str):
        raise PluginLoadError("nodes[0].entry must be a string")
    module_path = _resolve_module(directory, entry)
    signature = compute_plugin_signature(
        manifest_path.read_bytes(),
        module_path.read_bytes(),
        private_key=private_key,
    )
    (directory / PLUGIN_SIGNATURE_NAME).write_text(signature + "\n", encoding="utf-8")
    print(f"wrote {directory / PLUGIN_SIGNATURE_NAME}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="flow_executor.plugin_cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("keygen", help="Generate Ed25519 keypair (hex)")
    sign_parser = sub.add_parser("sign", help="Sign a plugin directory (Ed25519)")
    sign_parser.add_argument("directory", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == "keygen":
            return cmd_keygen()
        if args.command == "sign":
            return cmd_sign(args.directory.resolve())
    except PluginLoadError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
