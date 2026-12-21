#!/usr/bin/env python3
"""Card Albums: catalogue/odds, server-side drops, daily drop, once-only set/album payouts (free coins),
clubmate swaps (atomic, like-for-like, capped), concurrency (duplicate payout, racing swaps, rapid taps,
dropped connection mid-claim), cool-off, deletion, Postgres schema guard and Chrome-83-safe front end."""

from __future__ import annotations

import os
import re
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

for key in ("DATABASE_URL", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "STRIPE_SECRET_KEY", "ALLOW_SCHEMA_MIGRATE"):
    os.environ.pop(key, None)

import albums  # noqa: E402
import clubs  # noqa: E402
import db as dbmod  # noqa: E402
import errors  # noqa: E402
import events  # noqa: E402
import ledger  # noqa: E402
import playtime  # noqa: E402
import prefs  # noqa: E402
from prizes import PERTH  # noqa: E402

# Wednesday 9 Dec 2026, 12:00 Perth (season S20261123 runs to 21 Dec).
T0 = datetime(2026, 12, 9, 12, 0, 0, tzinfo=PERTH)


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "albums.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


def pid() -> str:
    p = str(uuid.uuid4())
    ledger.ensure_player(p)
    return p


def coins(p: str) -> int:
    return int(ledger.snapshot(p)["coins"])


def q(sql: str, *args):
    return ledger.get_conn().execute(sql, args).fetchall()


def give(p: str, *cards: str, season: str | None = None) -> None:
    sid = season or albums.season_info()["id"]
    now = albums._now()
    with ledger.transaction() as conn:
        for c in cards:
            albums._add_card(conn, p, sid, c, "test", now)


def count(p: str, card: str) -> int:
    with ledger.transaction() as conn:
        return albums._count(conn, p, albums.season_info()["id"], card)


def total_cards(*players: str) -> int:
    n = 0
    for p in players:
        n += sum(int(r["count"]) for r in q("SELECT count FROM album_cards WHERE player_id = ?", p))
    return n


class Base(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.t = T0
        self._orig_now = albums.now_fn
        albums.now_fn = lambda: self.t
        errors._hits.clear()

    def tearDown(self):
        albums.now_fn = self._orig_now
        errors._hits.clear()

    def club_pair(self):
        a, b = pid(), pid()
        cid = clubs.create_club(a, "Album Club " + a[:4], "ruby", "open")["club"]["id"]
        clubs.join_club(b, club_id=cid)
        return a, b, cid


class CatalogueTests(Base):
    def test_shape_and_rarities(self):
        self.assertEqual(len(albums.ALBUMS), 3)
        self.assertEqual(len(albums.SETS), 9)
        self.assertEqual(len(albums.CARDS), 54)
        for s in albums.SETS.values():
            rs = [albums.CARDS[c]["rarity"] for c in s["cards"]]
            self.assertEqual((rs.count("common"), rs.count("rare"), rs.count("epic")), (3, 2, 1))
        for c in albums.CARDS.values():
            self.assertTrue((ROOT / c["art"].lstrip("/")).exists(), c["art"])

    def test_published_odds_add_up(self):
        o = albums.odds()
        self.assertAlmostEqual(sum(r["percent"] for r in o["rarities"]), 100.0)
        self.assertEqual(o["play_drop_one_in"], albums.PLAY_DROP_ONE_IN)
        self.assertIn("whatever the bet size", o["note"])

    def test_draws_use_secrets_module(self):
        src = Path(albums.__file__).read_text()
        self.assertIn("secrets.randbelow", src)
        self.assertNotRegex(src, r"\bimport random\b|random\.random\(")

    def test_draw_distribution_is_roughly_published(self):
        n = 20000
        got = {"common": 0, "rare": 0, "epic": 0}
        for _ in range(n):
            got[albums.CARDS[albums.draw_card()]["rarity"]] += 1
        self.assertAlmostEqual(got["common"] / n, 0.70, delta=0.02)
        self.assertAlmostEqual(got["rare"] / n, 0.25, delta=0.02)
        self.assertAlmostEqual(got["epic"] / n, 0.05, delta=0.01)


class DropTests(Base):
    def test_play_hook_drops_on_staked_rounds_only(self):
        p = pid()
        orig = albums.roll_play_drop
        albums.roll_play_drop = lambda: True
        try:
            events.on_play(p, "slots", 0, 0)
            self.assertEqual(total_cards(p), 0, "free/zero-stake rounds never drop")
            events.on_play(p, "slots", 375, 0)
            self.assertEqual(total_cards(p), 1)
            events.on_play(p, "blackjack", 100_000, 999_999)
            self.assertEqual(total_cards(p), 2, "one card per round whatever the bet or win")
        finally:
            albums.roll_play_drop = orig

    def test_no_drop_means_no_write(self):
        p = pid()
        orig = albums.roll_play_drop
        albums.roll_play_drop = lambda: False
        try:
            for _ in range(50):
                events.on_play(p, "slots", 375, 0)
        finally:
            albums.roll_play_drop = orig
        self.assertEqual(q("SELECT COUNT(*) AS n FROM album_days WHERE player_id = ?", p)[0]["n"], 0)

    def test_daily_play_cap_and_reset(self):
        p = pid()
        orig = albums.roll_play_drop
        albums.roll_play_drop = lambda: True
        try:
            for _ in range(albums.PLAY_DROP_DAILY_CAP + 8):
                albums.record_play(p, 375)
            self.assertEqual(total_cards(p), albums.PLAY_DROP_DAILY_CAP)
            self.t = T0 + timedelta(days=1)
            albums.record_play(p, 375)
            self.assertEqual(total_cards(p), albums.PLAY_DROP_DAILY_CAP + 1)
        finally:
            albums.roll_play_drop = orig

    def test_daily_drop_once_per_perth_day(self):
        p = pid()
        r1 = albums.claim_daily(p)
        self.assertEqual(len(r1["granted"]), albums.DAILY_DROP_CARDS)
        self.assertFalse(r1["daily"]["available"])
        r2 = albums.claim_daily(p)
        self.assertTrue(r2["already_claimed"])
        self.assertEqual(total_cards(p), albums.DAILY_DROP_CARDS)
        self.t = T0 + timedelta(days=1)
        self.assertEqual(len(albums.claim_daily(p)["granted"]), albums.DAILY_DROP_CARDS)

    def test_rapid_taps_on_daily_drop(self):
        p = pid()
        errs = []

        def tap():
            try:
                albums.claim_daily(p)
            except Exception as exc:  # pragma: no cover
                errs.append(exc)
        ts = [threading.Thread(target=tap) for _ in range(8)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual(total_cards(p), albums.DAILY_DROP_CARDS)

    def test_unseen_and_seen(self):
        p = pid()
        albums.claim_daily(p)
        st = albums.album_state(p)
        self.assertEqual(len(st["unseen"]), albums.DAILY_DROP_CARDS)
        self.assertEqual(albums.badge(p)["unseen"], albums.DAILY_DROP_CARDS)
        albums.mark_seen(p, st["unseen"][0]["id"])
        self.assertEqual(albums.badge(p)["unseen"], albums.DAILY_DROP_CARDS - 1)
        albums.mark_seen(p)
        self.assertEqual(albums.badge(p)["unseen"], 0)


class RewardTests(Base):
    def set_cards(self, set_id):
        return albums.SETS[set_id]["cards"]

    def test_incomplete_set_cannot_be_claimed(self):
        p = pid()
        give(p, *self.set_cards("gems-ruby")[:-1])
        with self.assertRaises(albums.AlbumError):
            albums.claim_reward(p, "set:gems-ruby")
        with self.assertRaises(albums.AlbumError):
            albums.claim_reward(p, "set:nope")

    def test_set_and_album_pay_free_coins_once(self):
        p = pid()
        start = coins(p)
        for s in ("gems-ruby", "gems-emerald", "gems-sapphire"):
            give(p, *self.set_cards(s))
        r = albums.claim_reward(p, "set:gems-ruby")
        self.assertEqual(r["awarded"], albums.SET_REWARD_COINS)
        self.assertEqual(coins(p), start + albums.SET_REWARD_COINS)
        again = albums.claim_reward(p, "set:gems-ruby")
        self.assertTrue(again["already_claimed"])
        self.assertEqual(again["awarded"], 0)
        self.assertEqual(albums.claim_reward(p, "album:gems")["awarded"], albums.ALBUM_REWARD_COINS)
        self.assertEqual(coins(p), start + albums.SET_REWARD_COINS + albums.ALBUM_REWARD_COINS)
        rows = q("SELECT kind, amount, note FROM ledger_entries WHERE player_id = ? AND kind = 'album_reward'", p)
        self.assertEqual(len(rows), 2)
        for row in rows:
            self.assertIn("free", row["note"])
            self.assertIn("no cash value", row["note"])
        self.assertEqual(q("SELECT COUNT(*) AS n FROM ledger_entries WHERE player_id = ? AND kind = 'purchased'", p)[0]["n"], 0)

    def test_concurrent_claims_pay_exactly_once(self):
        p = pid()
        give(p, *self.set_cards("crystals-prism"))
        start = coins(p)
        results, errs = [], []

        def claim():
            try:
                results.append(albums.claim_reward(p, "set:crystals-prism")["awarded"])
            except Exception as exc:  # pragma: no cover
                errs.append(exc)
        ts = [threading.Thread(target=claim) for _ in range(10)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual(sorted(results).count(albums.SET_REWARD_COINS), 1)
        self.assertEqual(coins(p), start + albums.SET_REWARD_COINS)
        self.assertEqual(len(q("SELECT * FROM album_rewards WHERE player_id = ?", p)), 1)

    def test_ledger_key_is_unique_even_if_reward_row_is_lost(self):
        p = pid()
        give(p, *self.set_cards("tables-chips"))
        albums.claim_reward(p, "set:tables-chips")
        with ledger.transaction() as conn:
            conn.execute("DELETE FROM album_rewards WHERE player_id = ?", (p,))
        before = coins(p)
        with self.assertRaises(Exception):
            albums.claim_reward(p, "set:tables-chips")
        self.assertEqual(coins(p), before)

    def test_dropped_connection_before_commit_rolls_back(self):
        p = pid()
        give(p, *self.set_cards("tables-cards"))
        start = coins(p)
        orig_credit = ledger._credit

        def boom(conn, player_id, asset, amount):
            orig_credit(conn, player_id, asset, amount)
            raise ConnectionError("connection dropped mid-claim")
        ledger._credit = boom
        try:
            with self.assertRaises(ConnectionError):
                albums.claim_reward(p, "set:tables-cards")
        finally:
            ledger._credit = orig_credit
        self.assertEqual(coins(p), start)
        self.assertEqual(q("SELECT COUNT(*) AS n FROM album_rewards WHERE player_id = ?", p)[0]["n"], 0)
        self.assertEqual(albums.claim_reward(p, "set:tables-cards")["awarded"], albums.SET_REWARD_COINS)
        self.assertEqual(coins(p), start + albums.SET_REWARD_COINS)

    def test_dropped_response_after_commit_then_retry(self):
        p = pid()
        give(p, *self.set_cards("tables-wheel"))
        start = coins(p)
        orig_state = albums.album_state
        albums.album_state = lambda _p: (_ for _ in ()).throw(ConnectionError("response lost"))
        try:
            with self.assertRaises(ConnectionError):
                albums.claim_reward(p, "set:tables-wheel")
        finally:
            albums.album_state = orig_state
        retry = albums.claim_reward(p, "set:tables-wheel")
        self.assertTrue(retry["already_claimed"])
        self.assertEqual(coins(p), start + albums.SET_REWARD_COINS)

    def test_new_season_starts_a_fresh_album(self):
        p = pid()
        give(p, *self.set_cards("gems-ruby"))
        albums.claim_reward(p, "set:gems-ruby")
        self.t = T0 + timedelta(days=28)
        st = albums.album_state(p)
        self.assertEqual(st["collected"], 0)
        self.assertFalse(st["rewards"]["set:gems-ruby"]["claimed"])
        with self.assertRaises(albums.AlbumError):
            albums.claim_reward(p, "set:gems-ruby")
        give(p, *self.set_cards("gems-ruby"))
        self.assertEqual(albums.claim_reward(p, "set:gems-ruby")["awarded"], albums.SET_REWARD_COINS)

    def test_claims_refused_during_break(self):
        p = pid()
        give(p, *self.set_cards("gems-ruby"))
        playtime.start_break(p, "24h", True)
        start = coins(p)
        with self.assertRaises(playtime.OnBreak):
            albums.claim_reward(p, "set:gems-ruby")
        with self.assertRaises(playtime.OnBreak):
            albums.claim_daily(p)
        self.assertEqual(coins(p), start)


class SwapTests(Base):
    def test_offer_accept_moves_both_sides(self):
        a, b, _cid = self.club_pair()
        give(a, "ruby-chip", "ruby-chip")
        give(b, "ruby-garnet", "ruby-garnet")
        before = total_cards(a, b)
        sid = albums.offer_swap(a, "ruby-chip", "ruby-garnet", "k-offer-0001")["swap_id"]
        st_b = albums.album_state(b)
        self.assertEqual(st_b["swaps"]["club"][0]["id"], sid)
        self.assertTrue(st_b["swaps"]["club"][0]["can_accept"])
        albums.accept_swap(b, sid)
        self.assertEqual((count(a, "ruby-chip"), count(a, "ruby-garnet")), (1, 1))
        self.assertEqual((count(b, "ruby-chip"), count(b, "ruby-garnet")), (1, 1))
        self.assertEqual(total_cards(a, b), before, "a swap never creates or destroys cards")
        self.assertEqual(q("SELECT status FROM album_swaps WHERE id = ?", sid)[0]["status"], "accepted")

    def test_offer_is_idempotent_by_key(self):
        a, _b, _ = self.club_pair()
        give(a, "ruby-chip", "ruby-chip")
        s1 = albums.offer_swap(a, "ruby-chip", "ruby-garnet", "k-offer-0002")
        s2 = albums.offer_swap(a, "ruby-chip", "ruby-garnet", "k-offer-0002")
        self.assertEqual(s1["swap_id"], s2["swap_id"])
        self.assertTrue(s2["replayed"])
        self.assertEqual(len(q("SELECT * FROM album_swaps WHERE from_player = ?", a)), 1)

    def test_rules(self):
        a, b, _ = self.club_pair()
        outsider = pid()
        give(a, "ruby-chip", "ruby-chip", "ruby-star", "ruby-star")
        with self.assertRaises(albums.AlbumError) as e:
            albums.offer_swap(a, "ruby-star", "ruby-garnet")
        self.assertEqual(e.exception.code, "rarity")
        with self.assertRaises(albums.AlbumError) as e:
            albums.offer_swap(a, "ruby-garnet", "ruby-spinel")
        self.assertEqual(e.exception.code, "no_spare")
        with self.assertRaises(albums.AlbumError) as e:
            albums.offer_swap(outsider, "ruby-chip", "ruby-garnet")
        self.assertEqual(e.exception.code, "no_club")
        sid = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        with self.assertRaises(albums.AlbumError) as e:
            albums.accept_swap(a, sid)
        self.assertEqual(e.exception.code, "own_offer")
        with self.assertRaises(albums.AlbumError) as e:
            albums.accept_swap(b, sid)
        self.assertEqual(e.exception.code, "no_spare", "accepter needs a spare of the wanted card")
        give(outsider, "ruby-garnet", "ruby-garnet")
        with self.assertRaises(albums.AlbumError) as e:
            albums.accept_swap(outsider, sid)
        self.assertEqual(e.exception.code, "not_clubmates")
        with self.assertRaises(albums.AlbumError) as e:
            albums.offer_swap(a, "ruby-chip", "ruby-spinel")
        self.assertEqual(e.exception.code, "duplicate_offer")

    def test_open_offer_cap_and_cancel(self):
        a, _b, _ = self.club_pair()
        give(a, *["ruby-chip", "ruby-garnet", "ruby-spinel", "emerald-chip"] * 2)
        ids = [albums.offer_swap(a, c, "sapphire-chip")["swap_id"] for c in ("ruby-chip", "ruby-garnet", "ruby-spinel")]
        with self.assertRaises(albums.AlbumError) as e:
            albums.offer_swap(a, "emerald-chip", "sapphire-chip")
        self.assertEqual(e.exception.code, "open_cap")
        albums.cancel_swap(a, ids[0])
        albums.cancel_swap(a, ids[0])  # idempotent
        albums.offer_swap(a, "emerald-chip", "sapphire-chip")

    def test_daily_swap_cap(self):
        a, b, _ = self.club_pair()
        commons = [c for c in albums.BY_RARITY["common"]]
        for i in range(albums.SWAP_DAILY_CAP + 1):
            g_card, w_card = commons[2 * i], commons[2 * i + 1]
            give(a, g_card, g_card)
            give(b, w_card, w_card)
            sid = albums.offer_swap(a, g_card, w_card)["swap_id"]
            if i < albums.SWAP_DAILY_CAP:
                albums.accept_swap(b, sid)
            else:
                with self.assertRaises(albums.AlbumError) as e:
                    albums.accept_swap(b, sid)
                self.assertEqual(e.exception.code, "swap_cap")
            errors._hits.clear()

    def test_expired_offer(self):
        a, b, _ = self.club_pair()
        give(a, "ruby-chip", "ruby-chip")
        give(b, "ruby-garnet", "ruby-garnet")
        sid = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        self.t = T0 + timedelta(hours=albums.SWAP_EXPIRY_HOURS + 1)
        with self.assertRaises(albums.AlbumError) as e:
            albums.accept_swap(b, sid)
        self.assertEqual(e.exception.code, "expired")
        self.assertEqual(q("SELECT status FROM album_swaps WHERE id = ?", sid)[0]["status"], "expired")

    def test_offer_dies_if_spare_is_gone(self):
        a, b, _ = self.club_pair()
        c = pid()
        clubs.join_club(c, club_id=_)
        give(a, "ruby-chip", "ruby-chip", "ruby-garnet", "ruby-garnet")
        give(b, "ruby-garnet", "ruby-garnet")
        give(c, "ruby-spinel", "ruby-spinel")
        s1 = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        # a gives the spare chip away through another path (simulated) -> offer must fail cleanly
        with ledger.transaction() as conn:
            albums._take_card(conn, a, albums.season_info()["id"], "ruby-chip")
        with self.assertRaises(albums.AlbumError) as e:
            albums.accept_swap(b, s1)
        self.assertEqual(e.exception.code, "no_spare")
        self.assertEqual(q("SELECT status FROM album_swaps WHERE id = ?", s1)[0]["status"], "cancelled")
        self.assertEqual(count(a, "ruby-chip"), 1, "the last copy is never taken")

    def test_racing_accepts_only_one_wins(self):
        a, b, cid = self.club_pair()
        others = [pid() for _ in range(5)]
        for o in others:
            clubs.join_club(o, club_id=cid)
            give(o, "ruby-garnet", "ruby-garnet")
        give(a, "ruby-chip", "ruby-chip")
        sid = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        before = total_cards(a, *others)
        wins, errs = [], []

        def accept(p):
            try:
                albums.accept_swap(p, sid)
                wins.append(p)
            except albums.AlbumError as exc:
                errs.append(exc.code)
        ts = [threading.Thread(target=accept, args=(o,)) for o in others]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(len(wins), 1)
        self.assertEqual(set(errs), {"closed"})
        self.assertEqual(count(a, "ruby-chip"), 1)
        self.assertEqual(count(a, "ruby-garnet"), 1)
        self.assertEqual(total_cards(a, *others), before)

    def test_rapid_taps_on_accept_same_player(self):
        a, b, _ = self.club_pair()
        give(a, "ruby-chip", "ruby-chip")
        give(b, "ruby-garnet", "ruby-garnet", "ruby-garnet")
        sid = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        out, errs = [], []

        def tap():
            try:
                out.append(albums.accept_swap(b, sid)["replayed"])
            except albums.AlbumError as exc:
                errs.append(exc.code)
        ts = [threading.Thread(target=tap) for _ in range(8)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual(out.count(False), 1)
        self.assertEqual(count(b, "ruby-garnet"), 2)
        self.assertEqual(count(b, "ruby-chip"), 1)

    def test_crossing_swaps_do_not_deadlock(self):
        a, b, _ = self.club_pair()
        give(a, "ruby-chip", "ruby-chip", "emerald-chip", "emerald-chip")
        give(b, "ruby-garnet", "ruby-garnet", "emerald-jade", "emerald-jade")
        s1 = albums.offer_swap(a, "ruby-chip", "ruby-garnet")["swap_id"]
        s2 = albums.offer_swap(b, "emerald-jade", "emerald-chip")["swap_id"]
        errs = []

        def run(fn, *args):
            try:
                fn(*args)
            except Exception as exc:  # pragma: no cover
                errs.append(exc)
        ts = [threading.Thread(target=run, args=(albums.accept_swap, b, s1)),
              threading.Thread(target=run, args=(albums.accept_swap, a, s2))]
        [t.start() for t in ts]
        [t.join(timeout=30) for t in ts]
        self.assertEqual(errs, [])
        self.assertEqual(count(a, "ruby-garnet"), 1)
        self.assertEqual(count(b, "emerald-chip"), 1)

    def test_rate_limit(self):
        a, _b, _ = self.club_pair()
        hits = 0
        for _ in range(albums.OFFER_RATE[0] + 2):
            try:
                albums.offer_swap(a, "ruby-chip", "ruby-garnet")
            except albums.AlbumError as exc:
                if exc.code == "rate_limited":
                    hits += 1
        self.assertGreaterEqual(hits, 1)


class DeletionAndGateTests(Base):
    def test_account_rows_deleted(self):
        import auth
        a, b, _ = self.club_pair()
        give(a, "ruby-chip", "ruby-chip")
        albums.offer_swap(a, "ruby-chip", "ruby-garnet")
        albums.claim_daily(a)
        with ledger.transaction() as conn:
            auth._delete_player_rows(conn, a)
        for t, col in (("album_cards", "player_id"), ("album_drops", "player_id"), ("album_days", "player_id"),
                       ("album_rewards", "player_id"), ("album_swaps", "from_player")):
            self.assertEqual(q(f"SELECT COUNT(*) AS n FROM {t} WHERE {col} = ?", a)[0]["n"], 0, t)

    def test_gate_closed(self):
        orig = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: False
        try:
            self.assertFalse(albums.album_state(pid())["available"])
            with self.assertRaises(albums.AlbumError) as e:
                albums.claim_daily(pid())
            self.assertEqual(e.exception.status, 503)
            self.assertIsNone(albums.record_play(pid(), 375))
        finally:
            prefs.schema_migrate_allowed = orig


class ApiTests(Base):
    def setUp(self):
        super().setUp()
        import app as appmod
        self.appmod = appmod
        self.client = appmod.app.test_client()

    def test_api_flow(self):
        r = self.client.get("/api/albums")
        self.assertEqual(r.status_code, 200)
        d = r.get_json()
        self.assertTrue(d["available"])
        self.assertEqual(d["total"], 54)
        self.assertIn("odds", d["catalog"])
        r = self.client.post("/api/albums/daily", json={})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.get_json()["granted"]), albums.DAILY_DROP_CARDS)
        me = self.client.get("/api/auth/me").get_json()
        self.assertEqual(me["albums"]["unseen"], albums.DAILY_DROP_CARDS)
        self.assertFalse(me["albums"]["daily"])
        r = self.client.post("/api/albums/claim", json={"reward_id": "set:gems-ruby"})
        self.assertEqual(r.status_code, 409)
        r = self.client.post("/api/albums/seen", json={})
        self.assertEqual(r.get_json()["unseen"], 0)

    def test_client_cannot_choose_cards_or_amounts(self):
        r = self.client.post("/api/albums/daily", json={"card_id": "cavern-heart", "cards": 99, "amount": 10**9})
        d = r.get_json()
        self.assertEqual(len(d["granted"]), albums.DAILY_DROP_CARDS)

    def test_static_files_served(self):
        self.assertEqual(self.client.get("/albums.js").status_code, 200)
        self.assertEqual(self.client.get("/css/albums.css").status_code, 200)
        self.assertEqual(self.client.get("/albums").status_code, 200)

    def test_no_way_to_buy_cards(self):
        rules = [r.rule for r in self.appmod.app.url_map.iter_rules() if "album" in r.rule]
        for rule in rules:
            self.assertNotRegex(rule, r"buy|shop|purchase|pack|checkout|sell|gift")
        src = Path(albums.__file__).read_text()
        for word in ("stripe", "play_billing", "_debit", "_take_coins", "price"):
            self.assertNotIn(word, src.lower().replace("stripe_session_id", ""), word)


class PgSchemaGuardTests(unittest.TestCase):
    class FakePg:
        postgres = True

        def __init__(self, present):
            self.present, self.sql, self.scripts = present, [], 0

        def execute(self, sql, params=None):
            self.sql.append(sql)
            n = len(albums._PG_OBJECTS) if self.present else 2
            return type("C", (), {"fetchone": lambda _s: {"n": n}})()

        def executescript(self, script):
            self.scripts += 1

    def setUp(self):
        self._orig = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: True

    def tearDown(self):
        prefs.schema_migrate_allowed = self._orig

    def test_existing_schema_skips_ddl(self):
        c = self.FakePg(True)
        albums.ensure_schema(c)
        self.assertEqual(c.scripts, 0)
        self.assertTrue(all("CREATE" not in s.upper() for s in c.sql))
        self.assertIn("to_regclass", c.sql[0])

    def test_missing_schema_creates(self):
        c = self.FakePg(False)
        albums.ensure_schema(c)
        self.assertEqual(c.scripts, 1)

    def test_guard_lists_every_created_object(self):
        import inspect
        src = inspect.getsource(albums.ensure_schema)
        made = set(re.findall(r"CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS (\w+)", src))
        self.assertEqual(made, set(albums._PG_OBJECTS))

    def test_schema_is_additive(self):
        import inspect
        src = inspect.getsource(albums.ensure_schema).upper()
        for bad in ("ALTER TABLE", "DROP ", "TRUNCATE"):
            self.assertNotIn(bad, src)

    def test_delete_rows_never_touches_missing_tables_on_pg(self):
        c = self.FakePg(False)
        albums.delete_rows(c, "p")
        self.assertTrue(all("DELETE" not in s.upper() for s in c.sql))


class FrontEndTests(unittest.TestCase):
    def test_chrome83_safe(self):
        js = (ROOT / "albums.js").read_text()
        css = re.sub(r"/\*.*?\*/", "", (ROOT / "css" / "albums.css").read_text(), flags=re.S)
        self.assertNotRegex(css, r"(^|[;{\s])inset\s*:")
        self.assertNotIn("aspect-ratio", css)
        self.assertNotRegex(css, r":is\(|:where\(")
        js = re.sub(r"/\*.*?\*/", "", js, flags=re.S)
        self.assertNotRegex(js, r"\?\?=|\|\|=|&&=|replaceChildren|\.at\(|structuredClone")
        self.assertNotRegex(js, r"^\s*await\s", "no top-level await")
        self.assertIn("reduce-motion", js)
        self.assertIn("crystalQuality", js)

    def test_disclosures_in_ui(self):
        # Album copy lives in the i18n catalog (albums.* keys); albums.js looks it up with tr().
        import json as _json
        en = _json.loads((ROOT / "i18n" / "en.json").read_text(encoding="utf-8"))
        js = (ROOT / "albums.js").read_text() + "\n" + "\n".join(
            str(v) for k, v in en.items() if k.startswith("albums.") or k in ("ui.albums_page_hint", "ui.collect_free_cards_from_play"))
        self.assertIn('tr("albums.odds_summary")', js)
        self.assertIn("odds", js.lower())
        self.assertIn("no cash value", js.lower())
        self.assertNotRegex(js.lower(), r"hurry|only \d+ left|last chance|limited time|buy cards|buy (a )?card pack|open a pack")

    def test_wiring(self):
        sw = (ROOT / "sw.js").read_text()
        self.assertIn('const CACHE = "crystal-graphics-v18";', sw)
        self.assertIn('"/albums.js"', sw)
        self.assertRegex(sw, r"SHELL_ROUTE = .*\|albums\)")
        html = (ROOT / "index.html").read_text()
        self.assertIn('src="albums.js"', html)
        self.assertIn('id="albums-page"', html)
        self.assertIn('href="#/albums"', html)
        self.assertIn("does not imply future success at real money gambling", html)
        casino = (ROOT / "casino.js").read_text()
        self.assertIn('path === "/albums"', casino)


if __name__ == "__main__":
    unittest.main()
