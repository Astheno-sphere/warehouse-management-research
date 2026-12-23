"""State-transition tables with compare-and-set checks (blueprint section 8)."""
from __future__ import annotations

import json
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any

TABLES_DIR = Path(__file__).resolve().parent
TABLE_NAMES = ("mission", "incident", "engineering_job")


class TransitionError(ValueError):
    """A state transition is illegal for this table."""


class TransitionConflict(TransitionError):
    """Compare-and-set ``if_state`` did not match the current state."""


@lru_cache(maxsize=None)
def table(name: str) -> dict[str, Any]:
    if name not in TABLE_NAMES:
        raise TransitionError(f"unknown state table {name!r}")
    return json.loads((TABLES_DIR / f"{name}.json").read_text(encoding="utf-8"))


def initial(name: str) -> str:
    return table(name)["initial"]


def states(name: str) -> list[str]:
    return list(table(name)["transitions"])


def allowed(name: str, current: str | None) -> list[str]:
    data = table(name)
    if current is None:
        return [data["initial"]]
    if current not in data["transitions"]:
        raise TransitionError(f"unknown {name} state {current!r}")
    return list(data["transitions"][current])


def is_terminal(name: str, current: str) -> bool:
    return current in table(name)["terminal"]


def transition(name: str, current: str | None, target: str,
               if_state: str | None = None) -> str:
    """Return ``target`` or raise. ``if_state`` is the compare-and-set token."""
    data = table(name)
    if if_state is not None and if_state != current:
        raise TransitionConflict(
            f"{name} compare-and-set mismatch: if_state={if_state!r}, current={current!r}")
    if target not in data["transitions"]:
        raise TransitionError(f"unknown {name} target state {target!r}")
    if current is None:
        if target != data["initial"]:
            raise TransitionError(
                f"{name} starts in {data['initial']!r}, cannot start in {target!r}")
        return target
    if current not in data["transitions"]:
        raise TransitionError(f"unknown {name} state {current!r}")
    if target not in data["transitions"][current]:
        raise TransitionError(f"illegal {name} transition {current!r} -> {target!r}")
    return target


class CasState:
    """A single compare-and-set state cell. One winner under concurrent retries."""

    def __init__(self, name: str, start: bool = False) -> None:
        self.name = name
        self._lock = threading.Lock()
        self._state: str | None = None
        if start:
            self._state = transition(name, None, initial(name))

    @property
    def state(self) -> str | None:
        return self._state

    def advance(self, target: str, if_state: str | None = None) -> str:
        with self._lock:
            new_state = transition(self.name, self._state, target, if_state)
            self._state = new_state
            return new_state
