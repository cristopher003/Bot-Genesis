"""CLI entry points: `bot-genesis-run validate|run|serve` — no CP, no database."""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict, is_dataclass
from pathlib import Path
from typing import Any

from flow_executor import PluginLoadError, execute

from .errors import BundleLoadError
from .loader import load_bundle
from .plugins import ensure_plugins_loaded


def _print_error(error: BundleLoadError | PluginLoadError | Exception) -> None:
    if isinstance(error, BundleLoadError):
        print(json.dumps(error.to_dict(), indent=2, ensure_ascii=False), file=sys.stderr)
    else:
        print(json.dumps({"message": str(error)}, ensure_ascii=False), file=sys.stderr)


def _prepare(bundle_dir: Path):
    ensure_plugins_loaded()
    return load_bundle(bundle_dir)


def cmd_validate(bundle_dir: Path) -> int:
    try:
        _prepare(bundle_dir)
    except (BundleLoadError, PluginLoadError) as error:
        _print_error(error)
        return 1
    print(json.dumps({"ok": True, "bundle": str(bundle_dir.resolve())}, ensure_ascii=False))
    return 0


def cmd_serve(bundle_dir: Path, host: str, port: int) -> int:
    """Validate, then serve `/`, `/health` and `/run` over HTTP (uvicorn).

    Pre-validates synchronously so a broken bundle fails fast with the exact
    same structured diagnostics `validate`/`run` print — before uvicorn ever
    binds a socket — rather than only surfacing inside the ASGI lifespan
    (`server.create_app`'s lifespan re-validates too, so this stays true even
    for callers that build the app directly, e.g. tests using TestClient).
    """
    try:
        _prepare(bundle_dir)
    except (BundleLoadError, PluginLoadError) as error:
        _print_error(error)
        return 1

    import uvicorn

    from .server import create_app

    uvicorn.run(create_app(bundle_dir), host=host, port=port)
    return 0


def cmd_run(bundle_dir: Path, input_path: Path) -> int:
    try:
        bundle = _prepare(bundle_dir)
    except (BundleLoadError, PluginLoadError) as error:
        _print_error(error)
        return 1

    try:
        payload: Any = json.loads(input_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(json.dumps({"message": f"Invalid --input JSON: {exc}"}, ensure_ascii=False), file=sys.stderr)
        return 1

    text = ""
    if isinstance(payload, dict):
        if isinstance(payload.get("text"), str):
            text = payload["text"]
        elif isinstance(payload.get("input"), dict) and isinstance(payload["input"].get("text"), str):
            text = payload["input"]["text"]

    result = execute(bundle.flow_ir, input_text=text or None)
    payload_out = asdict(result) if is_dataclass(result) else getattr(result, "__dict__", {"result": str(result)})
    print(json.dumps(payload_out, indent=2, default=str, ensure_ascii=False))
    return 0 if getattr(result, "status", None) == "success" else 2


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="bot-genesis-run", description="Validate or run an exported Bot Genesis bundle.")
    sub = parser.add_subparsers(dest="command", required=True)

    validate = sub.add_parser("validate", help="Validate a bundle directory")
    validate.add_argument("bundle_dir", type=Path)

    run = sub.add_parser("run", help="Validate env + execute a bundle")
    run.add_argument("bundle_dir", type=Path)
    run.add_argument("--input", dest="input_path", type=Path, required=True, help="JSON file with {\"text\": \"...\"}")

    serve = sub.add_parser("serve", help="Validate + serve a bundle over HTTP (API + webchat)")
    serve.add_argument("bundle_dir", type=Path)
    serve.add_argument("--host", default="0.0.0.0")
    serve.add_argument("--port", type=int, default=8080)

    return parser


def main(argv: list[str] | None = None) -> None:
    """Console-script entry point — exits with the command status code."""
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "validate":
        raise SystemExit(cmd_validate(args.bundle_dir))
    if args.command == "run":
        raise SystemExit(cmd_run(args.bundle_dir, args.input_path))
    if args.command == "serve":
        raise SystemExit(cmd_serve(args.bundle_dir, args.host, args.port))
    parser.error(f"Unknown command {args.command}")


if __name__ == "__main__":
    main()
