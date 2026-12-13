#!/usr/bin/env python3
"""Responsible play: session reminder, cool-off enforcement, timing edges, settings persistence."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

SERVER_DIR = Path(__file__).resolve().parent
ROOT = SERVER_DIR.parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

for key in ("DATABASE_URL", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "STRIPE_SECRET_KEY", "ALLOW_SCHEMA_MIGRATE"):
    os.environ.pop(key, None)
os.environ["GOOGLE_CLIENT_ID"] = "test-client.apps.googleusercontent.com"

import auth
import db as dbmod
import game
import ledger
import playtime
import side

T0 = datetime(2026, 12, 5, 4, 0, 0, tzinfo=timezone.utc)


class Clock:
    def __init__(self, start: datetime = T0):
        self.t = start

    def __call__(self) -> datetime:
        return self.t

    def advance(self, **kw) -> None:
        self.t += timedelta(**kw)


def fresh_db() -> None:
    ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


def pid() -> str:
    return str(uuid.uuid4())


def stake(player: str, bet: int = 1000, win: int = 0) -> None:
    """Record a settled game round straight in the ledger (bet then optional win)."""
    with ledger.transaction() as conn:
        ledger.lock_player(conn, player)
        ledger._take_coins(conn, player, bet, "side_bet", f"test {bet}")
        if win:
            ledger._pay_coins(conn, player, win, "side_win", f"test {win}")


def give(player: str, coins: int) -> None:
    ledger.ensure_player(player)
    with ledger.transaction() as conn:
        conn.execute(
            "UPDATE balances SET amount = ? WHERE player_id = ? AND asset = ?",
            (coins, player, game.COIN_ASSET),
        )


class Base(unittest.TestCase):
    def setUp(self):
        fresh_db()
        self.clock = Clock()
        self._orig = playtime.now_fn
        playtime.now_fn = self.clock
        import app as appmod

        self.appmod = appmod
        appmod.app.config["TESTING"] = True
        self.client = appmod.app.test_client()
        self.client.get("/api/balance")  # mint a guest cookie
        self.pid = self.client.get_cookie("fr_player").value
        give(self.pid, 5_000_000)

    def tearDown(self):
        playtime.now_fn = self._orig

    def status(self):
        return self.client.get("/api/playtime").get_json()

    def post(self, path, **body):
        return self.client.post(path, json=body)

    def start_break(self, duration="24h"):
        r = self.post("/api/playtime/break", duration=duration, confirm=True)
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()

    def play(self):
        """One real game action through the API (classic slot spin)."""
        return self.post("/api/spin", mode="classic", lines=1, bet_per_line_index=0)

    def play_until(self, minutes: int, seconds: int = 0, step: int = 20):
        """Keep playing (an action every `step` minutes) until `minutes:seconds` after the first action."""
        end = self.clock.t + timedelta(minutes=minutes, seconds=seconds)
        while self.clock.t + timedelta(minutes=step) < end:
            self.clock.advance(minutes=step)
            self.play()
        self.clock.t = end
        self.play()


# ------------------------------------------------------------------ settings persistence
class SettingsTests(Base):
    def test_default_is_sixty_and_options_offered(self):
        s = self.status()
        self.assertTrue(s["available"])
        self.assertEqual(s["reminder_minutes"], 60)
        self.assertEqual(s["reminder_options"], [0, 30, 60, 120])
        self.assertEqual([o["id"] for o in s["break_options"]], ["24h", "7d"])
        self.assertFalse(s["on_break"])
        self.assertIsNone(s["session"])
        self.assertFalse(s["reminder_due"])

    def test_each_option_persists_server_side_across_reconnect(self):
        for minutes in (30, 120, 0, 60):
            r = self.post("/api/playtime/settings", reminder_minutes=minutes)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.get_json()["reminder_minutes"], minutes)
            path = ledger.DB_PATH
            ledger._local.conn = None  # drop the connection like a restart would
            dbmod.reset_local()
            ledger.DB_PATH = path
            self.assertEqual(self.status()["reminder_minutes"], minutes)
            # a brand new browser session for the same player sees it too
            other = self.appmod.app.test_client()
            other.set_cookie("fr_player", self.pid, path="/")
            self.assertEqual(other.get("/api/playtime").get_json()["reminder_minutes"], minutes)

    def test_invalid_values_rejected_and_nothing_changes(self):
        self.post("/api/playtime/settings", reminder_minutes=30)
        for bad in (45, 15, -1, 61, "abc", None, True, [], {}, 3.5 * 1000):
            r = self.post("/api/playtime/settings", reminder_minutes=bad)
            self.assertEqual(r.status_code, 400, bad)
        self.assertEqual(self.status()["reminder_minutes"], 30)

    def test_settings_are_per_player(self):
        self.post("/api/playtime/settings", reminder_minutes=120)
        other = self.appmod.app.test_client()
        other.get("/api/balance")
        self.assertEqual(other.get("/api/playtime").get_json()["reminder_minutes"], 60)

    def test_string_numbers_from_forms_are_accepted(self):
        r = self.post("/api/playtime/settings", reminder_minutes="30")
        self.assertEqual(r.get_json()["reminder_minutes"], 30)

    def test_unmigrated_database_fails_open_and_writes_say_503(self):
        playtime._ready = False
        try:
            s = self.status()
            self.assertFalse(s["available"])
            self.assertFalse(s["on_break"])
            self.assertEqual(self.post("/api/playtime/settings", reminder_minutes=30).status_code, 503)
            self.assertEqual(self.post("/api/playtime/break", duration="24h", confirm=True).status_code, 503)
            self.assertEqual(self.play().status_code, 200)  # nothing is blocked before the migration
        finally:
            playtime._ready = True


# ------------------------------------------------------------------ session reminder
class ReminderTests(Base):
    def test_not_due_before_n_minutes_and_due_exactly_at_n(self):
        self.play()
        self.play_until(59, 59)
        self.assertFalse(self.status()["reminder_due"])
        self.clock.advance(seconds=1)
        s = self.status()
        self.assertTrue(s["reminder_due"])
        self.assertEqual(s["session"]["minutes"], 60)

    def test_activity_inside_the_gap_keeps_the_same_session(self):
        self.play()
        for _ in range(7):  # a game action every 10 minutes for 70 minutes
            self.clock.advance(minutes=10)
            self.play()
        s = self.status()
        self.assertEqual(s["session"]["minutes"], 70)
        self.assertTrue(s["reminder_due"])

    def test_thirty_minute_gap_ends_the_session_edge(self):
        self.play()
        self.clock.advance(minutes=29, seconds=59)
        self.assertIsNotNone(self.status()["session"], "29:59 idle is still the same session")
        self.clock.advance(seconds=1)
        self.assertIsNone(self.status()["session"], "30:00 idle ends the session")
        self.play()
        s = self.status()
        self.assertEqual(s["session"]["seconds"], 0)
        self.assertFalse(s["reminder_due"])

    def test_gap_resets_the_clock_toward_the_reminder(self):
        self.play()
        self.clock.advance(minutes=29)
        self.play()
        self.clock.advance(minutes=29)
        self.play()
        self.clock.advance(minutes=21)
        self.play()
        self.assertTrue(self.status()["reminder_due"])  # 79 minutes in one session
        self.clock.advance(minutes=31)  # idle gap
        self.play()
        s = self.status()
        self.assertFalse(s["reminder_due"])
        self.assertEqual(s["session"]["minutes"], 0)

    def test_keep_playing_snoozes_for_another_n_minutes(self):
        self.post("/api/playtime/settings", reminder_minutes=30)
        self.play()
        self.play_until(29, 59)
        self.assertFalse(self.status()["reminder_due"])
        self.clock.advance(seconds=1)
        self.assertTrue(self.status()["reminder_due"])
        self.clock.advance(seconds=5)
        self.play()
        r = self.post("/api/playtime/ack", action="continue")
        self.assertEqual(r.status_code, 200)
        self.assertFalse(r.get_json()["reminder_due"])
        acked = self.clock.t
        self.clock.t = acked + timedelta(minutes=29, seconds=59)
        self.play()
        self.assertFalse(self.status()["reminder_due"])
        self.clock.t = acked + timedelta(minutes=30)  # exactly N minutes after the acknowledgement
        self.assertTrue(self.status()["reminder_due"])

    def test_take_a_break_answer_also_dismisses_the_check_in(self):
        self.play()
        self.play_until(61)
        self.assertTrue(self.status()["reminder_due"])
        self.assertFalse(self.post("/api/playtime/ack", action="break").get_json()["reminder_due"])

    def test_off_never_reminds(self):
        self.post("/api/playtime/settings", reminder_minutes=0)
        self.play()
        for _ in range(8):
            self.clock.advance(minutes=20)
            self.play()
        s = self.status()
        self.assertFalse(s["reminder_due"])
        self.assertEqual(s["reminder_minutes"], 0)

    def test_changing_the_interval_takes_effect_and_clears_the_snooze(self):
        self.play()
        self.clock.advance(minutes=20)
        self.play()
        self.clock.advance(minutes=25)
        self.play()
        self.assertFalse(self.status()["reminder_due"])  # 45 minutes in, default 60
        self.post("/api/playtime/settings", reminder_minutes=30)
        self.assertTrue(self.status()["reminder_due"])
        self.post("/api/playtime/ack", action="continue")
        self.assertFalse(self.status()["reminder_due"])
        self.post("/api/playtime/settings", reminder_minutes=120)
        self.assertFalse(self.status()["reminder_due"])

    def test_unknown_ack_action_is_rejected(self):
        self.assertEqual(self.post("/api/playtime/ack", action="snooze-forever").status_code, 400)
        self.assertEqual(self.post("/api/playtime/ack").status_code, 400)

    def test_reading_state_is_not_activity(self):
        for _ in range(5):
            self.clock.advance(minutes=20)
            self.client.get("/api/balance")
            self.status()
        self.assertIsNone(self.status()["session"])

    def test_session_result_comes_from_the_ledger_since_session_start(self):
        stake(self.pid, 7000, 0)  # before the session: must not count
        self.play()  # starts the session (its own bet/win also counts; neutralise below)
        base = self.status()["session"]["net_coins"]
        stake(self.pid, 1000, 0)
        stake(self.pid, 500, 2000)
        self.assertEqual(self.status()["session"]["net_coins"], base - 1000 + 1500)

    def test_grants_bonuses_and_purchases_are_not_part_of_the_result(self):
        self.play()
        base = self.status()["session"]["net_coins"]
        self.assertEqual(self.post("/api/bonus/daily").status_code, 200)
        ledger.credit_coin_pack("cs_test_" + uuid.uuid4().hex, self.pid, "pack_5", 50_000, 4.99)
        self.assertEqual(self.status()["session"]["net_coins"], base)

    def test_net_can_be_negative_zero_or_positive(self):
        self.play()
        n0 = self.status()["session"]["net_coins"]
        stake(self.pid, 2500, 0)
        self.assertEqual(self.status()["session"]["net_coins"], n0 - 2500)
        stake(self.pid, 100, 2600)
        self.assertEqual(self.status()["session"]["net_coins"], n0)
        stake(self.pid, 100, 5000)
        self.assertEqual(self.status()["session"]["net_coins"], n0 + 4900)

    def test_new_session_starts_from_a_fresh_baseline(self):
        self.play()
        stake(self.pid, 4000, 0)
        self.clock.advance(minutes=45)  # idle gap
        self.play()
        s = self.status()["session"]
        self.assertEqual(s["seconds"], 0)
        self.assertGreater(s["net_coins"], -4000)  # the earlier loss belongs to the old session

    def test_no_reminder_is_due_while_on_break(self):
        self.play()
        self.play_until(61)
        self.start_break()
        self.assertFalse(self.status()["reminder_due"])


# ------------------------------------------------------------------ cool-off
class BreakStartTests(Base):
    def test_requires_explicit_confirmation(self):
        for body in ({"duration": "24h"}, {"duration": "24h", "confirm": False}, {"duration": "24h", "confirm": "yes"},
                     {"duration": "24h", "confirm": 1}):
            r = self.client.post("/api/playtime/break", json=body)
            self.assertEqual(r.status_code, 400, body)
        self.assertFalse(self.status()["on_break"])

    def test_only_24h_or_7d(self):
        for bad in ("1h", "48h", "30d", "", None, 24, "forever", "7D"):
            self.assertEqual(self.post("/api/playtime/break", duration=bad, confirm=True).status_code, 400, bad)
        self.assertFalse(self.status()["on_break"])

    def test_24_hours_and_7_days_end_times(self):
        s = self.start_break("24h")
        self.assertTrue(s["on_break"])
        self.assertEqual(s["break_until"], (T0 + timedelta(hours=24)).isoformat().replace("+00:00", "Z"))
        self.assertEqual(s["break_remaining_seconds"], 24 * 3600)

    def test_seven_days(self):
        s = self.start_break("7d")
        self.assertEqual(s["break_until"], (T0 + timedelta(days=7)).isoformat().replace("+00:00", "Z"))

    def test_end_time_is_a_utc_instant_the_browser_can_localise(self):
        s = self.start_break("24h")
        self.assertTrue(s["break_until"].endswith("Z"))
        datetime.fromisoformat(s["break_until"].replace("Z", "+00:00"))

    def test_break_survives_reconnect_and_new_browser(self):
        until = self.start_break("7d")["break_until"]
        path = ledger.DB_PATH
        ledger._local.conn = None
        dbmod.reset_local()
        ledger.DB_PATH = path
        other = self.appmod.app.test_client()
        other.set_cookie("fr_player", self.pid, path="/")
        s = other.get("/api/playtime").get_json()
        self.assertTrue(s["on_break"])
        self.assertEqual(s["break_until"], until)


class BreakCannotBeShortenedTests(Base):
    def test_there_is_no_cancel_route(self):
        rules = [r.rule for r in self.appmod.app.url_map.iter_rules() if r.rule.startswith("/api/playtime")]
        self.assertEqual(sorted(rules), ["/api/playtime", "/api/playtime/ack", "/api/playtime/break", "/api/playtime/settings"])
        for r in self.appmod.app.url_map.iter_rules():
            if r.rule.startswith("/api/playtime"):
                self.assertFalse({"DELETE", "PUT", "PATCH"} & set(r.methods), r.rule)
        for verb in ("delete", "put", "patch"):
            self.assertEqual(getattr(self.client, verb)("/api/playtime/break").status_code, 405)

    def test_shorter_choice_never_shortens(self):
        long_end = self.start_break("7d")["break_until"]
        self.clock.advance(hours=1)
        s = self.start_break("24h")
        self.assertEqual(s["break_until"], long_end)

    def test_other_endpoints_cannot_clear_a_break(self):
        end = self.start_break("24h")["break_until"]
        self.post("/api/playtime/settings", reminder_minutes=0)
        self.post("/api/playtime/ack", action="continue")
        self.post("/api/playtime/break", duration="24h", confirm=False)
        self.post("/api/prefs", tutorial={"status": "done"})
        self.assertEqual(self.status()["break_until"], end)
        self.assertTrue(self.status()["on_break"])

    def test_extending_moves_the_end_later_only(self):
        self.start_break("24h")
        self.clock.advance(hours=20)  # 4 hours left
        s = self.start_break("24h")  # extends to now + 24h
        self.assertEqual(s["break_until"], (T0 + timedelta(hours=44)).isoformat().replace("+00:00", "Z"))
        s = self.start_break("7d")
        self.assertEqual(s["break_until"], (T0 + timedelta(hours=20) + timedelta(days=7)).isoformat().replace("+00:00", "Z"))

    def test_extend_repeatedly_is_monotonic(self):
        ends = []
        for d in ("24h", "7d", "24h", "7d", "24h"):
            ends.append(self.start_break(d)["break_until"])
            self.clock.advance(minutes=5)
        self.assertEqual(ends, sorted(ends))


class EnforcementTests(Base):
    """Every game / bet endpoint, the shop and bonus claims refuse during a break."""

    def blocked_requests(self):
        reqs = [
            ("/api/spin", {"mode": "classic", "lines": 1, "bet_per_line_index": 0}),
            ("/api/spin", {"mode": "megaways", "bet_index": 0}),
            ("/api/gamble", {"choice": "red"}),
            ("/api/shop/checkout", {"pack_id": "pack_5"}),
            ("/api/bonus/daily", {}),
            ("/api/bonus/hourly", {}),
            ("/api/missions/claim", {"mission_id": "x"}),
            ("/api/clubs/claim", {}),
            ("/api/clubs/league/claim", {}),
            ("/api/season/claim", {"tier": 1, "track": "free"}),
            ("/api/events/claim", {"event_id": "x"}),
            ("/api/clubs/gifts/claim", {"gift_id": "x"}),
            ("/api/clubs/gifts/claim-all", {}),
            ("/api/albums/daily", {}),
            ("/api/albums/claim", {"reward_id": "set:gems-ruby"}),
            ("/api/albums/swaps/offer", {"give": "ruby-chip", "want": "ruby-garnet"}),
            ("/api/albums/swaps/accept", {"swap_id": "sw_0123456789abcdef0123"}),
            ("/api/customs/buy", {"item": "royal", "key": "break-test-key-1"}),
        ]
        for g in side.GAMES:
            reqs.append((f"/api/side/{g}", {"bet": 100, "coins": 100, "bets": [{"type": "red", "coins": 100}], "action": "deal"}))
            reqs.append((f"/api/side/{g}", {"action": "hit"}))
        return reqs

    def snapshot_state(self):
        with ledger.transaction() as conn:
            n = conn.execute("SELECT COUNT(*) AS c FROM ledger_entries WHERE player_id = ?", (self.pid,)).fetchone()["c"]
        return ledger.snapshot(self.pid)["coins"], n

    def test_every_blocked_request_is_refused_with_a_clear_message(self):
        self.start_break("24h")
        before = self.snapshot_state()
        until = self.status()["break_until"]
        for path, body in self.blocked_requests():
            r = self.client.post(path, json=body)
            self.assertEqual(r.status_code, 403, (path, body))
            d = r.get_json()
            self.assertTrue(d["on_break"], path)
            self.assertEqual(d["break_until"], until, path)
            self.assertIn("break", d["error"].lower(), path)
            self.assertIn("coin shop", d["error"], path)
        self.assertEqual(self.snapshot_state(), before, "nothing was debited, credited or recorded")

    def test_every_route_in_the_blocked_set_is_covered_by_the_test_list(self):
        covered = set()
        for path, _ in self.blocked_requests():
            rule, _args = self.appmod.app.url_map.bind("localhost").match(path, method="POST", return_rule=True)
            covered.add(rule.rule)
        self.assertEqual(covered, set(self.appmod.BREAK_BLOCKED_RULES))

    def test_new_post_routes_must_be_classified(self):
        classified = set(self.appmod.BREAK_BLOCKED_RULES) | set(self.appmod.BREAK_ALLOWED_POST_RULES)
        actual = {
            r.rule for r in self.appmod.app.url_map.iter_rules()
            if "POST" in r.methods and r.rule.startswith("/api/")
        }
        self.assertEqual(actual - classified, set(), "decide whether a break blocks these routes")
        self.assertEqual(classified - actual, set(), "stale entries in the break route lists")

    def test_everything_works_again_the_moment_the_break_ends(self):
        self.start_break("24h")
        self.assertEqual(self.play().status_code, 403)
        self.clock.advance(hours=24, seconds=-1)
        self.assertEqual(self.play().status_code, 403, "still blocked one second before the end")
        self.assertTrue(self.status()["on_break"])
        self.clock.advance(seconds=1)  # exactly break_until
        s = self.status()
        self.assertFalse(s["on_break"])
        self.assertEqual(s["break_remaining_seconds"], 0)
        self.assertEqual(self.play().status_code, 200)
        self.assertEqual(self.post("/api/bonus/daily").status_code, 200)

    def test_seven_day_break_edges(self):
        self.start_break("7d")
        self.clock.advance(days=7, seconds=-1)
        self.assertEqual(self.play().status_code, 403)
        self.clock.advance(seconds=1)
        self.assertEqual(self.play().status_code, 200)

    def test_daily_and_hourly_bonuses_blocked_then_still_claimable_after(self):
        self.start_break("24h")
        self.assertEqual(self.post("/api/bonus/daily").status_code, 403)
        self.assertEqual(self.post("/api/bonus/hourly").status_code, 403)
        snap = ledger.snapshot(self.pid)["bonuses"]
        self.assertTrue(snap["daily_available"], "a refused claim must not use up the bonus")
        self.clock.advance(hours=24)
        self.assertEqual(self.post("/api/bonus/daily").status_code, 200)

    def test_reads_and_responsible_play_controls_still_work_on_a_break(self):
        self.start_break("24h")
        self.assertEqual(self.client.get("/api/balance").status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me").status_code, 200)
        self.assertEqual(self.client.get("/api/playtime").status_code, 200)
        self.assertEqual(self.post("/api/playtime/settings", reminder_minutes=30).status_code, 200)
        self.assertEqual(self.client.get("/responsible-play").status_code, 200)
        self.assertEqual(self.client.get("/api/leaderboard").status_code, 200)

    def test_collecting_an_existing_gamble_win_and_abandoning_a_hand_stay_possible(self):
        self.start_break("24h")
        self.assertEqual(self.post("/api/gamble/collect").status_code, 200)
        self.assertEqual(self.post("/api/side/cancel").status_code, 200)

    def test_an_already_completed_stripe_payment_is_still_credited_once(self):
        self.start_break("24h")
        coins_before = ledger.snapshot(self.pid)["coins"]
        session = {
            "id": "cs_test_" + uuid.uuid4().hex, "payment_status": "paid", "currency": "aud",
            "amount_total": 499, "client_reference_id": self.pid,
            "metadata": {"player_id": self.pid, "pack_id": "pack_5"},
        }
        ok, _msg, _snap = self.appmod._credit_from_stripe_session(session)
        self.assertTrue(ok)
        self.assertGreater(ledger.snapshot(self.pid)["coins"], coins_before)
        ok2, _m, _s = self.appmod._credit_from_stripe_session(session)
        self.assertFalse(ok2)  # idempotent

    def test_not_on_break_nothing_is_blocked(self):
        for path, body in self.blocked_requests()[:2]:
            self.assertNotEqual(self.client.post(path, json=body).status_code, 403)
        self.assertEqual(self.post("/api/bonus/daily").status_code, 200)

    def test_one_players_break_does_not_affect_another(self):
        self.start_break("7d")
        other = self.appmod.app.test_client()
        other.get("/api/balance")
        self.assertEqual(other.post("/api/spin", json={"mode": "classic", "lines": 1, "bet_per_line_index": 0}).status_code, 200)


class LedgerGuardTests(Base):
    """The check also lives inside the ledger transactions, so no code path can bypass the routes."""

    def test_stakes_and_claims_raise_on_break_below_the_http_layer(self):
        self.start_break("24h")
        with self.assertRaises(playtime.OnBreak):
            ledger.settle_round(self.pid, 0.2, game.play_classic(0.2, 1), "COIN")
        with self.assertRaises(playtime.OnBreak):
            ledger.play_side(self.pid, "dice", {"bet": 100})
        with ledger.transaction() as conn:
            conn.execute("UPDATE players SET gamble_aud = 0.2 WHERE id = ?", (self.pid,))
        with self.assertRaises(playtime.OnBreak):
            ledger.gamble(self.pid, "red", game.draw_card)
        with self.assertRaises(playtime.OnBreak):
            ledger.claim_daily(self.pid)
        with self.assertRaises(playtime.OnBreak):
            ledger.claim_hourly(self.pid)

    def test_a_break_that_started_after_the_route_check_still_stops_the_bet(self):
        # simulate the race: the route-level check passed, then the break began before the debit
        stake(self.pid, 100, 0)  # fine before the break
        self.start_break("24h")
        with self.assertRaises(playtime.OnBreak):
            stake(self.pid, 100, 0)

    def test_guard_releases_exactly_at_the_end(self):
        self.start_break("24h")
        self.clock.advance(hours=24)
        stake(self.pid, 100, 0)  # no exception


# ------------------------------------------------------------------ guest / account switching
class AccountSwitchTests(Base):
    PROFILE = {"sub": "sub-pt-1", "email": "pt@example.com", "name": "Pat Tester", "picture": None, "email_verified": True}

    def sign_in(self):
        with patch.object(auth, "verify_google_token", return_value=dict(self.PROFILE)):
            return self.client.post("/api/auth/google", json={"credential": "x"})

    def csrf(self):
        return {"X-CSRF-Token": self.client.get_cookie(auth.CSRF_COOKIE).value}

    def test_a_guest_break_follows_the_player_into_an_account_and_back_out(self):
        self.start_break("24h")
        r = self.sign_in()
        self.assertEqual(r.status_code, 200)
        s = self.status()
        self.assertTrue(s["on_break"], "signing in must not end a break")
        self.assertEqual(self.play().status_code, 403)
        out = self.client.post("/api/auth/logout", headers=self.csrf())
        self.assertEqual(out.status_code, 200)
        s2 = self.status()
        self.assertTrue(s2["on_break"], "signing out must not end a break")
        self.assertEqual(self.play().status_code, 403)

    def test_an_account_on_break_stays_on_break_for_a_new_guest_who_signs_in(self):
        self.sign_in()
        end = self.start_break("7d")["break_until"]
        self.client.post("/api/auth/logout", headers=self.csrf())
        self.sign_in()
        self.assertEqual(self.status()["break_until"], end)

    def test_deleting_the_account_removes_its_playtime_row_but_not_the_break(self):
        self.sign_in()
        acct_player = self.client.get("/api/auth/me").get_json()["account"]["player_id"]
        self.start_break("24h")
        r = self.client.post("/api/auth/delete", headers=self.csrf())
        self.assertEqual(r.status_code, 200, r.get_json())
        with ledger.transaction() as conn:
            gone = conn.execute("SELECT COUNT(*) AS c FROM player_playtime WHERE player_id = ?", (acct_player,)).fetchone()["c"]
        self.assertEqual(gone, 0)
        self.assertTrue(self.status()["on_break"])


# ------------------------------------------------------------------ pages and assets
class PageTests(Base):
    def test_responsible_play_page_and_links(self):
        r = self.client.get("/responsible-play")
        self.assertEqual(r.status_code, 200)
        html = r.get_data(as_text=True)
        self.assertIn("Responsible Play", html)
        self.assertIn(game.SIMULATED_GAMBLING, html)
        self.assertIn("cannot be cancelled early", html)
        self.assertIn("1800 858 858", html)
        for page in ("/privacy", "/terms", "/responsible-play"):
            body = self.client.get(page).get_data(as_text=True)
            self.assertIn('href="/responsible-play"', body, page)

    def test_privacy_policy_mentions_the_stored_settings(self):
        self.assertIn("responsible-play settings", self.client.get("/privacy").get_data(as_text=True))

    def test_app_footer_and_settings_link_to_it_and_script_is_served(self):
        index = (ROOT / "index.html").read_text()
        self.assertIn('<p id="footer-rp-link"><a href="/responsible-play">', index)
        self.assertIn('<section class="casino-graphics-settings responsible-settings"', index)
        settings = index.split('id="rp-settings"')[1].split("</section>")[0]
        self.assertIn('href="/responsible-play"', settings)
        self.assertIn('src="playtime.js"', index)
        r = self.client.get("/playtime.js")
        self.assertEqual(r.status_code, 200)
        self.assertIn("javascript", r.mimetype)
        self.assertIn('"/playtime.js"', (ROOT / "sw.js").read_text())

    def test_no_dark_patterns_in_the_copy(self):
        js = (ROOT / "playtime.js").read_text().lower()
        html = (ROOT / "index.html").read_text().lower()
        for word in ("bonus", "buy ", "shop now", "limited time", "hurry", "countdown", "last chance"):
            self.assertNotIn(word, js.split("// ---- reminder ----")[1].split("// ---- break confirmation ----")[0], word)
        reminder = html.split('id="modal-playtime-reminder"')[1].split('id="modal-playtime-confirm"')[0]
        for word in ("bonus", "buy", "offer", "deal", "hurry"):
            self.assertNotIn(word, reminder, word)
        self.assertIn("keep playing", reminder)
        self.assertIn("take a break", reminder)


if __name__ == "__main__":
    unittest.main()
