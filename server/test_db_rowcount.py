#!/usr/bin/env python3
"""Regression: Cursor.rowcount must keep 0 as 0.

Callers treat rowcount == 0 as "ON CONFLICT DO NOTHING skipped a duplicate".
The old wrapper used `int(rc or -1)`, which turned a successful no-op insert
into -1 and made those idempotency guards look like a fresh insert.
"""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))

import db  # noqa: E402


class _FakeCur:
    def __init__(self, rowcount):
        self.rowcount = rowcount


def test_rowcount_zero_stays_zero() -> None:
    assert db.Cursor(_FakeCur(0)).rowcount == 0


def test_rowcount_none_is_minus_one() -> None:
    assert db.Cursor(_FakeCur(None)).rowcount == -1


def test_rowcount_missing_attr_is_minus_one() -> None:
    class Empty:
        pass

    assert db.Cursor(Empty()).rowcount == -1


def test_rowcount_positive() -> None:
    assert db.Cursor(_FakeCur(1)).rowcount == 1
    assert db.Cursor(_FakeCur(3)).rowcount == 3


def test_on_conflict_do_nothing_reports_zero_on_duplicate() -> None:
    raw = sqlite3.connect(":memory:")
    conn = db.CompatConn(raw, postgres=False)
    conn.execute("CREATE TABLE t (id TEXT PRIMARY KEY, v INTEGER)")
    first = conn.execute(
        "INSERT INTO t (id, v) VALUES (?, ?) ON CONFLICT DO NOTHING",
        ("a", 1),
    )
    assert first.rowcount == 1
    duplicate = conn.execute(
        "INSERT INTO t (id, v) VALUES (?, ?) ON CONFLICT DO NOTHING",
        ("a", 2),
    )
    assert duplicate.rowcount == 0
    row = conn.execute("SELECT v FROM t WHERE id = ?", ("a",)).fetchone()
    assert row["v"] == 1
    raw.close()
