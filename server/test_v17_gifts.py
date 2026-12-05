#!/usr/bin/env python3
"""v17 club gifts: fixed house-minted free coins, one per pair per Perth day,
receive cap, expiry, idempotent send/claim, immutable gift_free ledger rows."""

from __future__ import annotations

import os
import sqlite3
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

os.environ.pop("DATABASE_URL", None)
os.environ.pop("SENTRY_DSN", None)
os.environ.pop("SENTRY_PUBLIC_DSN", None)
os.environ.pop("GOOGLE_CLIENT_ID", None)
os.environ.pop("STRIPE_SECRET_KEY", None)
os.environ.pop("ALLOW_SCHEMA_MIGRATE", None)

import club_gifts as cg
import clubs
import db as dbmod
import errors
import ledger


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()
    errors._hits.clear()


def pid() -> str:
    return str(uuid.uuid4())


def coins(p: str) -> int:
    return int(ledger.snapshot(p)["coins"])


def house_pool() -> float:
    return float(ledger.get_conn().execute("SELECT pool_aud FROM house WHERE id = 1").fetchone()["pool_aud"])


def make_club(n_members: int = 3, name: str = "Gift Guild"):
    """Returns (club_id, [leader, m1, m2, ...])."""
    leader = pid()
    ledger.ensure_player(leader)
    st = clubs.create_club(leader, name, "ruby", "open")
    cid = st["club"]["id"]
    members = [leader]
    for _ in range(n_members - 1):
        m = pid()
        ledger.ensure_player(m)
        clubs.join_club(m, club_id=cid)
        members.append(m)
    return cid, members


def gift_rows(**where):
    sql = "SELECT * FROM club_gifts"
    if where:
        sql += " WHERE " + " AND ".join(f"{k} = ?" for k in where)
    return ledger.get_conn().execute(sql, tuple(where.values())).fetchall()


def ledger_gifts(player: str | None = None):
    sql = "SELECT * FROM ledger_entries WHERE kind = 'gift_free'"
    args: tuple = ()
    if player:
        sql += " AND player_id = ?"
        args = (player,)
    return ledger.get_conn().execute(sql, args).fetchall()


class TimeTravel:
    def __init__(self):
        self.now = datetime.now(timezone.utc)
        self._orig = cg._utcnow
        cg._utcnow = lambda: self.now

    def advance(self, **kw):
        self.now += timedelta(**kw)

    def restore(self):
        cg._utcnow = self._orig


class Base(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.tt = TimeTravel()
        self._cap = cg.DAILY_RECEIVE_CAP

    def tearDown(self):
        self.tt.restore()
        cg.DAILY_RECEIVE_CAP = self._cap


class SendRules(Base):
    def test_send_mints_fixed_amount_and_costs_sender_nothing(self):
        _, (a, b, c) = make_club()
        a0, b0, pool0 = coins(a), coins(b), house_pool()
        res = cg.send_gift(a, cg.member_ref(b))
        self.assertFalse(res["replayed"])
        self.assertEqual(res["gift"]["amount"], cg.GIFT_COINS)
        self.assertEqual(coins(a), a0)           # sender untouched
        self.assertEqual(coins(b), b0)           # nothing credited until claimed
        self.assertEqual(house_pool(), pool0)    # does not touch the game pool
        self.assertEqual(len(ledger_gifts()), 0)
        self.assertEqual(len(gift_rows()), 1)

    def test_double_send_same_day_rejected(self):
        _, (a, b, _c) = make_club()
        cg.send_gift(a, cg.member_ref(b))
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(a, cg.member_ref(b))
        self.assertEqual(ctx.exception.code, "already_sent")
        self.assertEqual(len(gift_rows()), 1)
        # A different key does not bypass the daily limit either.
        with self.assertRaises(cg.GiftError):
            cg.send_gift(a, cg.member_ref(b), key="another-key-123")
        self.assertEqual(len(gift_rows()), 1)

    def test_unique_index_blocks_duplicates_at_database_level(self):
        _, (a, b, _c) = make_club()
        cg.send_gift(a, cg.member_ref(b))
        row = gift_rows()[0]
        with self.assertRaises(Exception):
            ledger.get_conn().execute(
                "INSERT INTO club_gifts (id, club_id, sender_id, recipient_id, day_id, amount, status, created_at, expires_at) "
                "VALUES ('g_dup', ?, ?, ?, ?, 5, 'pending', 'x', 'y')",
                (row["club_id"], a, b, row["day_id"]),
            )

    def test_idempotency_key_replays_without_second_gift(self):
        _, (a, b, _c) = make_club()
        k = "send-key-0001"
        first = cg.send_gift(a, cg.member_ref(b), key=k)
        again = cg.send_gift(a, cg.member_ref(b), key=k)
        self.assertFalse(first["replayed"])
        self.assertTrue(again["replayed"])
        self.assertEqual(first["gift"]["id"], again["gift"]["id"])
        self.assertEqual(len(gift_rows()), 1)

    def test_idempotency_key_survives_next_day(self):
        _, (a, b, _c) = make_club()
        k = "send-key-0002"
        first = cg.send_gift(a, cg.member_ref(b), key=k)
        self.tt.advance(days=1)
        again = cg.send_gift(a, cg.member_ref(b), key=k)
        self.assertTrue(again["replayed"])
        self.assertEqual(again["gift"]["id"], first["gift"]["id"])
        self.assertEqual(len(gift_rows()), 1)

    def test_bad_key_rejected(self):
        _, (a, b, _c) = make_club()
        for bad in ("short", "has space in it", "x" * 65, "semi;colon-1234"):
            with self.assertRaises(cg.GiftError) as ctx:
                cg.send_gift(a, cg.member_ref(b), key=bad)
            self.assertEqual(ctx.exception.code, "bad_key")

    def test_self_gift_rejected(self):
        _, (a, _b, _c) = make_club()
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(a, cg.member_ref(a))
        self.assertEqual(ctx.exception.code, "self")
        self.assertEqual(len(gift_rows()), 0)

    def test_non_member_recipient_rejected(self):
        _, (a, _b, _c) = make_club()
        outsider = pid()
        ledger.ensure_player(outsider)
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(a, cg.member_ref(outsider))
        self.assertEqual(ctx.exception.code, "not_member")
        # Member of a *different* club is also not allowed.
        _, (x, _y) = make_club(2, "Other Guild")
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(a, cg.member_ref(x))
        self.assertEqual(ctx.exception.code, "not_member")
        # A raw player id is not a valid handle.
        with self.assertRaises(cg.GiftError):
            cg.send_gift(a, x)
        self.assertEqual(len(gift_rows()), 0)

    def test_sender_without_club_rejected(self):
        _, (_a, b, _c) = make_club()
        loner = pid()
        ledger.ensure_player(loner)
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(loner, cg.member_ref(b))
        self.assertEqual(ctx.exception.code, "no_club")

    def test_perth_day_boundary(self):
        # 15:59 UTC = 23:59 AWST; 16:01 UTC = 00:01 AWST next day.
        before = datetime(2026, 12, 5, 15, 59, tzinfo=timezone.utc)
        after = datetime(2026, 12, 5, 16, 1, tzinfo=timezone.utc)
        self.assertEqual(cg.day_id(before), "2026-12-05")
        self.assertEqual(cg.day_id(after), "2026-12-06")
        _, (a, b, _c) = make_club()
        self.tt.now = before
        cg.send_gift(a, cg.member_ref(b))
        with self.assertRaises(cg.GiftError):
            cg.send_gift(a, cg.member_ref(b))
        self.tt.now = after            # new Perth day: allowed again
        cg.send_gift(a, cg.member_ref(b))
        self.assertEqual(len(gift_rows()), 2)

    def test_concurrent_double_send_creates_one_gift(self):
        _, (a, b, _c) = make_club()
        ref = cg.member_ref(b)
        out: list[str] = []
        barrier = threading.Barrier(8)

        def worker():
            barrier.wait(timeout=10)
            dbmod.reset_local()
            ledger._local.conn = None
            try:
                cg.send_gift(a, ref)
                out.append("ok")
            except cg.GiftError as exc:
                out.append(exc.code)
            except Exception as exc:  # pragma: no cover
                out.append("err:" + repr(exc))

        ts = [threading.Thread(target=worker) for _ in range(8)]
        [t.start() for t in ts]
        [t.join(timeout=30) for t in ts]
        self.assertEqual(out.count("ok"), 1, out)
        self.assertEqual(out.count("already_sent"), 7, out)
        ledger._local.conn = None
        dbmod.reset_local()
        self.assertEqual(len(gift_rows()), 1)

    def test_send_to_all(self):
        _, (a, b, c, d) = make_club(4)
        res = cg.send_to_all(a)
        self.assertEqual(res["sent"], 3)
        self.assertEqual({r["recipient_id"] for r in gift_rows()}, {b, c, d})
        again = cg.send_to_all(a)
        self.assertEqual(again["sent"], 0)
        self.assertEqual(again["skipped_already_sent"], 3)
        self.assertEqual(len(gift_rows()), 3)

    def test_send_to_all_replay_with_key(self):
        _, (a, b, c) = make_club(3)
        k = "sendall-key-1"
        self.assertEqual(cg.send_to_all(a, k)["sent"], 2)
        r = cg.send_to_all(a, k)
        self.assertEqual((r["sent"], r["replayed"]), (0, 2))
        self.assertEqual(len(gift_rows()), 2)

    def test_client_cannot_choose_amount(self):
        import app as app_module
        _, (a, b, _c) = make_club()
        client = app_module.app.test_client()
        client.set_cookie("fr_player", a)
        ref = cg.member_ref(b)
        r = client.post("/api/clubs/gifts/send", json={"ref": ref, "amount": 9_999_999})
        self.assertEqual(r.status_code, 200, r.get_json())
        rows = gift_rows()
        self.assertEqual(len(rows), 1)
        self.assertEqual(int(rows[0]["amount"]), cg.GIFT_COINS)

    def test_rate_limit(self):
        _, members = make_club(30, "Big Guild")
        a = members[0]
        n_ok = 0
        with self.assertRaises(cg.GiftError) as ctx:
            for m in members[1:]:
                cg.send_gift(a, cg.member_ref(m))
                n_ok += 1
        self.assertEqual(ctx.exception.code, "rate_limited")
        self.assertEqual(ctx.exception.status, 429)
        self.assertEqual(n_ok, cg.SEND_RATE[0])

    def test_unavailable_when_schema_not_allowed(self):
        _, (a, b, _c) = make_club()
        os.environ["DATABASE_URL"] = "postgresql://example.invalid/none"
        try:
            with self.assertRaises(cg.GiftError) as ctx:
                cg.send_gift(a, cg.member_ref(b))
            self.assertEqual(ctx.exception.code, "unavailable")
            self.assertFalse(cg.gift_state(a)["available"])
        finally:
            os.environ.pop("DATABASE_URL", None)


class ReceiveCap(Base):
    def test_receive_cap_per_day(self):
        cg.DAILY_RECEIVE_CAP = 3
        _, members = make_club(6)
        target = members[0]
        senders = members[1:]
        for s in senders[:3]:
            cg.send_gift(s, cg.member_ref(target))
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(senders[3], cg.member_ref(target))
        self.assertEqual(ctx.exception.code, "recipient_cap")
        self.assertEqual(len(gift_rows(recipient_id=target)), 3)
        # The capped sender can still gift others, and the cap resets next day.
        cg.send_gift(senders[3], cg.member_ref(senders[4]))
        self.tt.advance(days=1)
        cg.send_gift(senders[3], cg.member_ref(target))
        self.assertEqual(len(gift_rows(recipient_id=target)), 4)

    def test_send_to_all_skips_capped_members(self):
        cg.DAILY_RECEIVE_CAP = 1
        _, (a, b, c, d) = make_club(4)
        cg.send_gift(b, cg.member_ref(c))     # c is now at cap
        res = cg.send_to_all(a)
        self.assertEqual(res["sent"], 2)      # b and d
        self.assertEqual(res["skipped_recipient_cap"], 1)
        self.assertEqual(len(gift_rows(recipient_id=c)), 1)

    def test_cap_enforced_under_concurrency(self):
        cg.DAILY_RECEIVE_CAP = 2
        _, members = make_club(7)
        target, senders = members[0], members[1:]
        out: list[str] = []
        barrier = threading.Barrier(len(senders))

        def worker(s):
            barrier.wait(timeout=10)
            dbmod.reset_local()
            ledger._local.conn = None
            try:
                cg.send_gift(s, cg.member_ref(target))
                out.append("ok")
            except cg.GiftError as exc:
                out.append(exc.code)

        ts = [threading.Thread(target=worker, args=(s,)) for s in senders]
        [t.start() for t in ts]
        [t.join(timeout=30) for t in ts]
        self.assertEqual(out.count("ok"), 2, out)
        self.assertEqual(out.count("recipient_cap"), 4, out)


class ClaimRules(Base):
    def _send(self, a, b, **kw):
        return cg.send_gift(a, cg.member_ref(b), **kw)["gift"]["id"]

    def test_claim_credits_free_coins_with_ledger_entry(self):
        _, (a, b, _c) = make_club()
        gid = self._send(a, b)
        b0, a0, pool0 = coins(b), coins(a), house_pool()
        res = cg.claim_gift(b, gid)
        self.assertEqual(res["awarded"], cg.GIFT_COINS)
        self.assertEqual(coins(b), b0 + cg.GIFT_COINS)
        self.assertEqual(coins(a), a0)
        self.assertEqual(house_pool(), pool0)
        rows = ledger_gifts(b)
        self.assertEqual(len(rows), 1)
        self.assertEqual(int(rows[0]["amount"]), cg.GIFT_COINS)
        self.assertEqual(rows[0]["stripe_session_id"], f"gift:{gid}")
        self.assertIn("no cash value", rows[0]["note"])
        self.assertEqual(len(ledger_gifts(a)), 0)   # nothing written for the sender
        self.assertEqual(gift_rows(id=gid)[0]["status"], "claimed")

    def test_second_claim_pays_nothing(self):
        _, (a, b, _c) = make_club()
        gid = self._send(a, b)
        cg.claim_gift(b, gid)
        b1 = coins(b)
        again = cg.claim_gift(b, gid)
        self.assertTrue(again["already_claimed"])
        self.assertEqual(again["awarded"], 0)
        self.assertEqual(coins(b), b1)
        self.assertEqual(len(ledger_gifts(b)), 1)

    def test_claim_idempotency_key_replay(self):
        _, (a, b, _c) = make_club()
        gid = self._send(a, b)
        k = "claim-key-0001"
        first = cg.claim_gift(b, gid, key=k)
        b1 = coins(b)
        again = cg.claim_gift(b, gid, key=k)
        self.assertTrue(again["replayed"])
        self.assertEqual(again["awarded"], first["awarded"])
        self.assertEqual(coins(b), b1)
        self.assertEqual(len(ledger_gifts(b)), 1)

    def test_only_recipient_can_claim(self):
        _, (a, b, c) = make_club()
        gid = self._send(a, b)
        for who in (a, c):
            with self.assertRaises(cg.GiftError) as ctx:
                cg.claim_gift(who, gid)
            self.assertEqual(ctx.exception.code, "not_found")
        self.assertEqual(len(ledger_gifts()), 0)

    def test_concurrent_claims_pay_once(self):
        _, (a, b, _c) = make_club()
        gid = self._send(a, b)
        b0 = coins(b)
        paid: list[int] = []
        errs: list[str] = []
        barrier = threading.Barrier(8)

        def worker():
            barrier.wait(timeout=10)
            dbmod.reset_local()
            ledger._local.conn = None
            try:
                paid.append(cg.claim_gift(b, gid)["awarded"])
            except Exception as exc:  # pragma: no cover
                errs.append(repr(exc))

        ts = [threading.Thread(target=worker) for _ in range(8)]
        [t.start() for t in ts]
        [t.join(timeout=30) for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual(sorted(paid), [0] * 7 + [cg.GIFT_COINS])
        ledger._local.conn = None
        dbmod.reset_local()
        self.assertEqual(coins(b), b0 + cg.GIFT_COINS)
        self.assertEqual(len(ledger_gifts(b)), 1)

    def test_concurrent_claim_all_pays_each_gift_once(self):
        _, (a, b, c, d) = make_club(4)
        for s in (a, c, d):
            self._send(s, b)
        b0 = coins(b)
        totals: list[int] = []
        barrier = threading.Barrier(6)

        def worker():
            barrier.wait(timeout=10)
            dbmod.reset_local()
            ledger._local.conn = None
            totals.append(cg.claim_all(b)["awarded"])

        ts = [threading.Thread(target=worker) for _ in range(6)]
        [t.start() for t in ts]
        [t.join(timeout=30) for t in ts]
        self.assertEqual(sum(totals), 3 * cg.GIFT_COINS, totals)
        ledger._local.conn = None
        dbmod.reset_local()
        self.assertEqual(coins(b), b0 + 3 * cg.GIFT_COINS)
        self.assertEqual(len(ledger_gifts(b)), 3)

    def test_claim_all_and_replay(self):
        _, (a, b, c) = make_club()
        self._send(a, b)
        self._send(c, b)
        k = "claimall-key-1"
        b0 = coins(b)
        r1 = cg.claim_all(b, key=k)
        self.assertEqual((r1["claimed"], r1["awarded"]), (2, 2 * cg.GIFT_COINS))
        r2 = cg.claim_all(b, key=k)
        self.assertTrue(r2["replayed"])
        self.assertEqual(r2["awarded"], 2 * cg.GIFT_COINS)
        self.assertEqual(coins(b), b0 + 2 * cg.GIFT_COINS)
        r3 = cg.claim_all(b)                      # nothing left
        self.assertEqual((r3["claimed"], r3["awarded"]), (0, 0))
        self.assertEqual(len(ledger_gifts(b)), 2)

    def test_unclaimed_gifts_do_not_count_toward_balance(self):
        _, (a, b, _c) = make_club()
        b0 = coins(b)
        self._send(a, b)
        self.assertEqual(coins(b), b0)
        st = cg.gift_state(b)
        self.assertEqual(len(st["inbox"]), 1)
        self.assertEqual(st["pending_total"], cg.GIFT_COINS)

    def test_leaving_club_keeps_pending_claims(self):
        _, (a, b, c) = make_club()
        gid = self._send(a, b)
        clubs.leave_club(a)          # sender leaves
        clubs.leave_club(b)          # recipient leaves too
        self.assertIsNone(clubs.my_club_id(b))
        self.assertEqual(len(cg.gift_state(b)["inbox"]), 1)
        b0 = coins(b)
        cg.claim_gift(b, gid)
        self.assertEqual(coins(b), b0 + cg.GIFT_COINS)
        # But a player who left cannot send.
        with self.assertRaises(cg.GiftError) as ctx:
            cg.send_gift(a, cg.member_ref(c))
        self.assertEqual(ctx.exception.code, "no_club")

    def test_club_hop_does_not_bypass_daily_pair_limit(self):
        cid, (a, b, c) = make_club()
        self._send(a, b)
        clubs.leave_club(a)
        clubs.join_club(a, club_id=cid)
        with self.assertRaises(cg.GiftError) as ctx:
            self._send(a, b)
        self.assertEqual(ctx.exception.code, "already_sent")


class Expiry(Base):
    def test_expired_gift_is_not_claimable(self):
        _, (a, b, _c) = make_club()
        gid = cg.send_gift(a, cg.member_ref(b))["gift"]["id"]
        self.tt.advance(days=cg.EXPIRY_DAYS, seconds=1)
        b0 = coins(b)
        self.assertEqual(cg.gift_state(b)["inbox"], [])
        with self.assertRaises(cg.GiftError) as ctx:
            cg.claim_gift(b, gid)
        self.assertEqual(ctx.exception.code, "expired")
        self.assertEqual(coins(b), b0)
        self.assertEqual(gift_rows(id=gid)[0]["status"], "expired")
        with self.assertRaises(cg.GiftError):
            cg.claim_gift(b, gid)       # still expired on retry
        self.assertEqual(len(ledger_gifts()), 0)

    def test_gift_claimable_just_before_expiry(self):
        _, (a, b, _c) = make_club()
        gid = cg.send_gift(a, cg.member_ref(b))["gift"]["id"]
        self.tt.advance(days=cg.EXPIRY_DAYS, seconds=-5)
        self.assertEqual(len(cg.gift_state(b)["inbox"]), 1)
        self.assertEqual(cg.claim_gift(b, gid)["awarded"], cg.GIFT_COINS)

    def test_claim_all_skips_and_marks_expired(self):
        _, (a, b, c) = make_club()
        old = cg.send_gift(a, cg.member_ref(b))["gift"]["id"]
        self.tt.advance(days=cg.EXPIRY_DAYS - 1)
        fresh = cg.send_gift(c, cg.member_ref(b))["gift"]["id"]
        self.tt.advance(days=1, seconds=1)       # old expired, fresh has ~6d left
        res = cg.claim_all(b)
        self.assertEqual((res["claimed"], res["awarded"]), (1, cg.GIFT_COINS))
        self.assertEqual(gift_rows(id=old)[0]["status"], "expired")
        self.assertEqual(gift_rows(id=fresh)[0]["status"], "claimed")


class LedgerIntegrity(Base):
    def test_gift_free_entries_are_immutable(self):
        _, (a, b, _c) = make_club()
        gid = cg.send_gift(a, cg.member_ref(b))["gift"]["id"]
        cg.claim_gift(b, gid)
        conn = ledger.get_conn()
        with self.assertRaises(sqlite3.Error):
            conn.execute("UPDATE ledger_entries SET amount = 1 WHERE kind = 'gift_free'")
        with self.assertRaises(sqlite3.Error):
            conn.execute("DELETE FROM ledger_entries WHERE kind = 'gift_free'")
        self.assertEqual(int(ledger_gifts(b)[0]["amount"]), cg.GIFT_COINS)
        # Other ledger kinds stay editable by the app as before.
        conn.execute("UPDATE ledger_entries SET note = note WHERE kind = 'welcome_grant'")

    def test_duplicate_gift_ledger_row_blocked_by_unique_index(self):
        _, (a, b, _c) = make_club()
        gid = cg.send_gift(a, cg.member_ref(b))["gift"]["id"]
        cg.claim_gift(b, gid)
        with self.assertRaises(sqlite3.IntegrityError):
            ledger.get_conn().execute(
                "INSERT INTO ledger_entries (player_id, kind, asset, amount, stripe_session_id, note, created_at) "
                "VALUES (?, 'gift_free', 'COIN', 1000, ?, 'dup', 'now')",
                (b, f"gift:{gid}"),
            )

    def test_ledger_sums_match_balances_across_many_gifts(self):
        _, members = make_club(5)
        before = {m: coins(m) for m in members}
        for s in members:
            cg.send_to_all(s)
        for m in members:
            cg.claim_all(m)
        n_each = len(members) - 1
        for m in members:
            self.assertEqual(coins(m), before[m] + n_each * cg.GIFT_COINS)
        total = sum(int(r["amount"]) for r in ledger_gifts())
        self.assertEqual(total, len(members) * n_each * cg.GIFT_COINS)
        self.assertEqual(len(ledger_gifts()), len(members) * n_each)
        # Every ledger row maps to exactly one claimed gift.
        claimed = {r["id"] for r in gift_rows(status="claimed")}
        self.assertEqual({r["stripe_session_id"] for r in ledger_gifts()}, {f"gift:{g}" for g in claimed})
        self.assertEqual(house_pool(), 0.0)


class ApiAndPrivacy(Base):
    def _client(self, player):
        import app as app_module
        c = app_module.app.test_client()
        c.set_cookie("fr_player", player)
        return c

    def test_club_payload_hides_raw_player_ids(self):
        cid, (a, b, _c) = make_club()
        clubs.post_chat(a, "gg")
        st = clubs.club_state(b)["club"]
        blob = repr(st)
        for p in (a, b, _c):
            self.assertNotIn(p, blob)
        self.assertNotIn("leader_id", st)
        self.assertEqual(sum(1 for m in st["members"] if m["is_me"]), 1)
        self.assertTrue(all(m["ref"] for m in st["members"]))

    def test_api_send_claim_flow(self):
        _, (a, b, c) = make_club()
        ca, cb = self._client(a), self._client(b)
        club = ca.get("/api/clubs").get_json()
        refs = {m["ref"] for m in club["club"]["members"] if not m["is_me"]}
        self.assertEqual(refs, {cg.member_ref(b), cg.member_ref(c)})
        self.assertEqual(club["gifts"]["me"], cg.member_ref(a))
        r = ca.post("/api/clubs/gifts/send", json={"ref": cg.member_ref(b)}, headers={"Idempotency-Key": "api-key-00001"})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertIn(cg.member_ref(b), r.get_json()["gifts"]["sent_today"])
        dup = ca.post("/api/clubs/gifts/send", json={"ref": cg.member_ref(b)})
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.get_json()["code"], "already_sent")
        inbox = cb.get("/api/clubs/gifts").get_json()["inbox"]
        self.assertEqual(len(inbox), 1)
        self.assertNotIn(a, repr(inbox))
        b0 = coins(b)
        got = cb.post("/api/clubs/gifts/claim", json={"gift_id": inbox[0]["id"]})
        self.assertEqual(got.status_code, 200)
        self.assertEqual(got.get_json()["awarded"], cg.GIFT_COINS)
        self.assertEqual(got.get_json()["coins"], b0 + cg.GIFT_COINS)
        miss = cb.post("/api/clubs/gifts/claim", json={"gift_id": "g_nope"})
        self.assertEqual(miss.status_code, 404)
        sa = ca.post("/api/clubs/gifts/send-all", json={})
        self.assertEqual(sa.get_json()["sent"], 1)         # c only; b already gifted
        ca2 = cb.post("/api/clubs/gifts/claim-all", json={})
        self.assertEqual(ca2.status_code, 200)

    def test_api_errors(self):
        _, (a, b, _c) = make_club()
        ca = self._client(a)
        self.assertEqual(ca.post("/api/clubs/gifts/send", json={"ref": cg.member_ref(a)}).status_code, 400)
        self.assertEqual(ca.post("/api/clubs/gifts/send", json={"ref": "deadbeef"}).status_code, 403)
        loner = self._client(pid())
        self.assertEqual(loner.post("/api/clubs/gifts/send", json={"ref": cg.member_ref(b)}).status_code, 403)
        for _ in range(cg.SEND_RATE[0] + 1):
            last = ca.post("/api/clubs/gifts/send", json={"ref": "deadbeef"})
        self.assertEqual(last.status_code, 429)


if __name__ == "__main__":
    unittest.main()
