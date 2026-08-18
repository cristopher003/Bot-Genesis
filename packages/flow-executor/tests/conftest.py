"""tests/conftest.py — makes `tests/fakes.py` importable as a plain,
top-level `fakes` module from every test file in this directory.

Needed because this repo's root `pyproject.toml` pins
`--import-mode=importlib` (to let same-named `test_*.py` files coexist
across different packages' `tests/` directories without an `__init__.py`
in any of them — see that file's own comment). Under `importlib` mode, a
test module with no `__init__.py` anywhere above it is imported as a bare,
package-less module, so a RELATIVE import (`from .fakes import ...`) fails
with "attempted relative import with no known parent package" regardless
of which directory pytest is invoked from. Adding an `__init__.py` here
instead would fix the relative import, but would also make this directory
importable as the bare top-level package name `tests` — a name any other
package could collide on in a repo-root, all-packages pytest run. A
conftest.py-based sys.path insertion sidesteps both problems: it is always
collected first (regardless of import mode or invocation directory), and
`fakes.py` becomes importable via a plain, un-prefixed `import fakes`.
"""

from __future__ import annotations

import sys
from pathlib import Path

_TESTS_DIR = Path(__file__).resolve().parent
if str(_TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(_TESTS_DIR))
