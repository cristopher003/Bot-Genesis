#!/usr/bin/env python3
"""Studio E2E smoke via Playwright (Firefox) for Bot Genesis.

Args:
  base_url: Studio origin (default http://localhost:3000)
  email: Register/login email
  password: Password (min 12 chars for register)
  org_name: Organization name on register
  run_dir: Output folder for screenshots + log
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright


def log(run_dir: Path, step: int, message: str) -> None:
    line = f"step {step} action: {message}"
    print(line)
    with (run_dir / "final_script_log.txt").open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def shot(page, run_dir: Path, step: int, name: str) -> None:
    path = run_dir / "screenshots" / f"final_execution_{step:02d}_{name}.png"
    page.screenshot(path=str(path))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://localhost:3000")
    parser.add_argument("--email", default=f"qa-{int(time.time())}@example.com")
    parser.add_argument("--password", default="qa-strong-password-12")
    parser.add_argument("--org-name", default="QA Org Playwright")
    parser.add_argument("--run-dir", default="")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent
    run_id = 1
    existing = sorted(root.glob("final_runs/run_*"))
    if existing:
        run_id = max(int(p.name.split("_")[-1]) for p in existing) + 1
    run_dir = Path(args.run_dir) if args.run_dir else root / "final_runs" / f"run_{run_id}"
    (run_dir / "screenshots").mkdir(parents=True, exist_ok=True)
    (run_dir / "final_script_log.txt").write_text("", encoding="utf-8")

    results: dict[str, object] = {"email": args.email, "ok": False, "checks": {}}

    with sync_playwright() as p:
        browser = p.firefox.launch(headless=True)
        context = browser.new_context(viewport={"width": 1280, "height": 1800})
        page = context.new_page()
        console_errors: list[str] = []
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
        )

        step = 1
        log(run_dir, step, f"open login {args.base_url}/login")
        page.goto(f"{args.base_url}/login", wait_until="networkidle")
        shot(page, run_dir, step, "login")
        results["checks"]["login_loaded"] = "Iniciar sesión" in page.content()

        step = 2
        log(run_dir, step, "switch to register tab")
        page.get_by_role("tab", name="Registro").click()
        page.wait_for_timeout(300)
        shot(page, run_dir, step, "register_tab")

        step = 3
        log(run_dir, step, f"register {args.email}")
        page.locator('input[name="organizationName"]').fill(args.org_name)
        page.locator('input[name="email"]').fill(args.email)
        page.locator('input[name="password"]').fill(args.password)
        page.get_by_role("button", name=re.compile("Crear cuenta|Registr|Iniciar", re.I)).click()
        page.wait_for_url("**/projects**", timeout=30_000)
        page.get_by_role("heading", name="Proyectos").wait_for(timeout=15_000)
        # Wait until loading skeletons are gone
        page.wait_for_function(
            "() => !document.body.innerText.includes('Cargando proyecto')",
            timeout=15_000,
        )
        shot(page, run_dir, step, "projects")
        results["checks"]["register_redirect"] = "/projects" in page.url

        step = 4
        log(run_dir, step, "create project")
        page.get_by_role("button", name="Nuevo proyecto").click()
        page.get_by_role("dialog").wait_for()
        page.locator("form.dialog input[name='name']").fill("Proyecto QA")
        page.locator("form.dialog").get_by_role("button", name="Crear proyecto").click()
        page.get_by_role("link", name="Proyecto QA").wait_for(timeout=15_000)
        shot(page, run_dir, step, "after_project")
        results["checks"]["project_list"] = page.get_by_role("link", name="Proyecto QA").count() > 0

        step = 5
        log(run_dir, step, "open project page")
        page.get_by_role("link", name="Proyecto QA").click()
        page.wait_for_url("**/projects/**", timeout=15_000)
        page.get_by_role("heading", name="Bots").wait_for(timeout=15_000)
        page.wait_for_function(
            "() => document.body.innerText.includes('Bases de conocimiento')",
            timeout=15_000,
        )
        shot(page, run_dir, step, "project_page")
        body = page.content()
        results["checks"]["kb_section"] = "Bases de conocimiento" in body
        results["checks"]["bots_section"] = "Bots" in body

        step = 6
        log(run_dir, step, "create knowledge base")
        page.get_by_label(re.compile("Nombre de la knowledge base", re.I)).fill("FAQ QA")
        page.get_by_role("button", name="Crear base").click()
        page.locator("button.button.secondary", has_text="FAQ QA").first.wait_for(timeout=15_000)
        shot(page, run_dir, step, "kb_created")
        results["checks"]["kb_created"] = (
            page.locator("button.button.secondary", has_text="FAQ QA").count() > 0
        )

        step = 7
        log(run_dir, step, "create bot and open studio")
        page.get_by_role("button", name=re.compile("Nuevo bot|Crear bot", re.I)).first.click()
        page.get_by_role("dialog").wait_for()
        page.locator('input[name="name"]').fill("Bot QA")
        page.locator("form.dialog").get_by_role("button", name=re.compile("^Crear", re.I)).click()
        page.get_by_role("link", name=re.compile("Bot QA", re.I)).wait_for(timeout=15_000)
        page.get_by_role("link", name=re.compile("Bot QA", re.I)).click()
        page.wait_for_url("**/bots/**", timeout=15_000)
        page.wait_for_timeout(1500)
        shot(page, run_dir, step, "studio")
        studio_body = page.content()
        results["checks"]["studio_open"] = "/bots/" in page.url
        results["checks"]["rag_node_in_palette"] = (
            "Recuperar conocimiento" in studio_body or "RAG Retrieve" in studio_body
        )

        step = 8
        log(run_dir, step, f"console errors count={len(console_errors)}")
        results["checks"]["console_errors"] = console_errors[:10]
        results["checks"]["no_blocking_console"] = len(console_errors) == 0
        shot(page, run_dir, step, "final")

        browser.close()

    results["ok"] = all(
        bool(v) for k, v in results["checks"].items() if k not in {"console_errors"}
    )
    (run_dir / "results.json").write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))
    return 0 if results["checks"].get("register_redirect") else 1


if __name__ == "__main__":
    sys.exit(main())
