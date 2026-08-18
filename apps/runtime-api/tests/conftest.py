"""tests/conftest.py — makes `tests/run_test_fakes.py` importable as a
plain, top-level `run_test_fakes` module from every test file in this
directory.

Needed for the exact same reason `packages/flow-executor/tests/conftest.py`
exists (see that file's docstring): this repo's root `pyproject.toml` pins
`--import-mode=importlib`, so a package-less test module cannot use a
relative import. A conftest.py-based `sys.path` insertion is always
collected first regardless of invocation directory, making a plain,
un-prefixed `import run_test_fakes` work whether pytest is invoked scoped
to this package or from the repo root discovering everything.

Named `run_test_fakes`, not the more obvious `fakes`: `uv run pytest` from
the repo root also collects `packages/flow-executor/tests/`, which inserts
its OWN directory onto `sys.path` and defines a module also named `fakes`
via the identical shim pattern. Reusing that bare name here would risk
`sys.modules` caching whichever one is imported first and silently
shadowing the other in a whole-repo run — a real collision, not a
hypothetical one, since both directories are on `sys.path` simultaneously
in that invocation style.
"""

from __future__ import annotations

import sys
from pathlib import Path

_TESTS_DIR = Path(__file__).resolve().parent
if str(_TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(_TESTS_DIR))
