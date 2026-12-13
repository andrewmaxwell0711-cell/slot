#!/usr/bin/env python3
"""Crystal Customs: server-side cosmetic ownership, atomic idempotent purchases, grants, equip."""

from __future__ import annotations

import os
import sys
import tempfile
import threading
import unittest
import uuid
from pathlib import Path

SERVER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SERVER_DIR))
os.chdir(SERVER_DIR)

if not os.environ.get("CUSTOMS_TEST_PG"):
    for key in ("DATABASE_URL", "ALLOW_SCHEMA_MIGRATE"):
        os.environ.pop(key, None)
for key in ("SENTRY_DSN", "SENTRY_PUBLIC_DSN", "STRIPE_SECRET_KEY"):
    os.environ.pop(key, None)

import customs  # noqa: E402
import db as dbmod  # noqa: E402
import ledger  # noqa: E402
import prefs  # noqa: E402
import prizes  # noqa: E402
from game import COIN_ASSET  # noqa: E402

PG = bool(os.environ.get("CUSTOMS_TEST_PG"))


def fresh_db() -> None:
    if PG:
        ledger.DB_PATH = dbmod.DEFAULT_SQLITE_PATH
    else:
        ledger.DB_PATH = Path(tempfile.mkdtemp()) / "t.db"
    ledger._local.conn = None
    dbmod.reset_local()
    ledger.init_db()


def pid() -> str:
    return str(uuid.uuid4())


def key() -> str:
    return "k-" + uuid.uuid4().hex


def set_coins(player: str, coins: int) -> None:
    ledger.ensure_player(player)
    with ledger.transaction() as c:
        c.execute("UPDATE balances SET amount = ? WHERE player_id = ? AND asset = ?", (coins, player, COIN_ASSET))


def coins(player: str) -> int:
    return ledger._coin_balance(ledger.get_conn(), player)


def purchases(player: str) -> int:
    r = ledger.get_conn().execute(
        "SELECT COUNT(*) AS n FROM ledger_entries WHERE player_id = ? AND kind = 'cosmetic_purchase'", (player,)
    ).fetchone()
    return int(r["n"])


def owned_rows(player: str, item: str) -> int:
    r = ledger.get_conn().execute(
        "SELECT COUNT(*) AS n FROM cosmetic_owned WHERE player_id = ? AND item_id = ?", (player, item)
    ).fetchone()
    return int(r["n"])


def view(state: dict, item: str) -> dict:
    return next(i for i in state["items"] if i["id"] == item)


class CatalogTests(unittest.TestCase):
    def test_pack_prices_and_rarities(self):
        c = {i["id"]: i for i in customs.CATALOG}
        self.assertEqual(c["classic"]["price"], 0)
        self.assertEqual(c["royal"]["price"], 50_000)
        self.assertEqual(c["cyber"]["price"], 100_000)
        self.assertEqual(c["dragon"]["price"], 150_000)
        self.assertEqual(c["vintage"]["price"], 75_000)
        self.assertIsNone(c["diamond"]["price"])
        self.assertEqual(c["classic"]["rarity"], "common")
        for sid in ("royal", "cyber", "vintage", "dragon"):
            self.assertEqual(c[sid]["rarity"], "rare")
        self.assertEqual(c["diamond"]["rarity"], "epic")

    def test_rarity_matches_unlock_kind_and_types_are_known(self):
        for spec in customs.CATALOG:
            self.assertIn(spec["type"], customs.ITEM_TYPES)
            self.assertEqual(customs.RARITY_UNLOCK[spec["rarity"]], spec["unlock"]["kind"], spec["id"])
            if spec["unlock"]["kind"] == "shop":
                self.assertGreater(spec["price"], 0)
            else:
                self.assertFalse(customs.is_for_sale(spec))
            if spec["unlock"].get("trophy"):
                self.assertIn(spec["unlock"]["trophy"], {t["id"] for t in prizes.TROPHIES})

    def test_rarity_colours(self):
        colours = {r["id"]: r["color"] for r in customs.RARITIES}
        self.assertEqual(set(colours), {"common", "rare", "epic", "legendary", "mythic"})

    def test_no_randomness(self):
        import ast, inspect
        names = {n.id for n in ast.walk(ast.parse(inspect.getsource(customs))) if isinstance(n, ast.Name)}
        self.assertFalse(names & {"random", "secrets"})


class CustomsTests(unittest.TestCase):
    def setUp(self):
        self._allow = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: True
        fresh_db()

    def tearDown(self):
        prefs.schema_migrate_allowed = self._allow

    def test_purchase_debits_server_price_and_grants(self):
        p = pid()
        set_coins(p, 60_000)
        out = customs.buy(p, "royal", key())
        self.assertEqual(coins(p), 10_000)
        self.assertTrue(view(out, "royal")["owned"])
        self.assertEqual(purchases(p), 1)
        row = ledger.get_conn().execute(
            "SELECT amount, note FROM ledger_entries WHERE player_id = ? AND kind = 'cosmetic_purchase'", (p,)
        ).fetchone()
        self.assertEqual(int(row["amount"]), 50_000)
        self.assertIn("cosmetic", row["note"])

    def test_insufficient_funds(self):
        p = pid()
        set_coins(p, 49_999)
        with self.assertRaises(customs.CustomsError) as cm:
            customs.buy(p, "royal", key())
        self.assertEqual(cm.exception.code, "insufficient_coins")
        self.assertEqual(coins(p), 49_999)
        self.assertEqual(purchases(p), 0)
        self.assertFalse(view(customs.state(p), "royal")["owned"])

    def test_duplicate_idempotency_key_charges_once(self):
        p = pid()
        set_coins(p, 200_000)
        k = key()
        a = customs.buy(p, "cyber", k)
        b = customs.buy(p, "cyber", k)
        self.assertFalse(a["replayed"])
        self.assertTrue(b["replayed"])
        self.assertEqual(coins(p), 100_000)
        self.assertEqual(purchases(p), 1)

    def test_key_reused_for_other_item_rejected(self):
        p = pid()
        set_coins(p, 500_000)
        k = key()
        customs.buy(p, "cyber", k)
        with self.assertRaises(customs.CustomsError) as cm:
            customs.buy(p, "royal", k)
        self.assertEqual(cm.exception.code, "key_reused")
        self.assertEqual(coins(p), 400_000)

    def test_cannot_buy_twice_with_new_key(self):
        p = pid()
        set_coins(p, 200_000)
        customs.buy(p, "vintage", key())
        with self.assertRaises(customs.CustomsError) as cm:
            customs.buy(p, "vintage", key())
        self.assertEqual(cm.exception.code, "already_owned")
        self.assertEqual(coins(p), 125_000)

    def test_concurrent_double_buy(self):
        p = pid()
        set_coins(p, 1_000_000)
        results, errors = [], []

        def worker():
            ledger._local.conn = None
            dbmod.reset_local()
            try:
                results.append(customs.buy(p, "dragon", key()))
            except customs.CustomsError as exc:
                errors.append(exc.code)
            finally:
                dbmod.reset_local()
                ledger._local.conn = None

        threads = [threading.Thread(target=worker) for _ in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        ledger._local.conn = None
        self.assertEqual(len(results), 1)
        self.assertEqual(errors, ["already_owned"] * 5)
        self.assertEqual(coins(p), 850_000)
        self.assertEqual(purchases(p), 1)
        self.assertEqual(owned_rows(p, "dragon"), 1)

    def test_concurrent_same_key(self):
        p = pid()
        set_coins(p, 1_000_000)
        k = key()
        out = []

        def worker():
            ledger._local.conn = None
            try:
                out.append(customs.buy(p, "royal", k)["replayed"])
            finally:
                dbmod.reset_local()
                ledger._local.conn = None

        threads = [threading.Thread(target=worker) for _ in range(5)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        ledger._local.conn = None
        self.assertEqual(sorted(out), [False, True, True, True, True])
        self.assertEqual(coins(p), 950_000)
        self.assertEqual(purchases(p), 1)

    def test_not_for_sale_items(self):
        p = pid()
        set_coins(p, 10_000_000)
        for item in ("diamond", "classic", "felt_aurora", "felt_inferno"):
            with self.assertRaises(customs.CustomsError):
                customs.buy(p, item, key())
        with self.assertRaises(customs.CustomsError) as cm:
            customs.buy(p, "nope", key())
        self.assertEqual(cm.exception.code, "not_found")
        self.assertEqual(coins(p), 10_000_000)

    def test_bad_key_rejected(self):
        p = pid()
        set_coins(p, 100_000)
        for bad in ("", "short", "x" * 81, "bad key with spaces"):
            with self.assertRaises(customs.CustomsError):
                customs.buy(p, "royal", bad)
        self.assertEqual(coins(p), 100_000)

    def test_equip_unowned_rejected(self):
        p = pid()
        ledger.ensure_player(p)
        with self.assertRaises(customs.CustomsError) as cm:
            customs.equip(p, "royal")
        self.assertEqual(cm.exception.code, "not_owned")
        with self.assertRaises(customs.CustomsError):
            customs.equip(p, "diamond")
        st = customs.state(p)
        self.assertEqual(st["equipped"]["cabinet"], "classic")

    def test_equip_owned_and_default(self):
        p = pid()
        set_coins(p, 60_000)
        customs.buy(p, "royal", key())
        st = customs.equip(p, "royal")
        self.assertEqual(st["equipped"]["cabinet"], "royal")
        self.assertTrue(view(st, "royal")["equipped"])
        st = customs.equip(p, "classic")
        self.assertEqual(st["equipped"]["cabinet"], "classic")
        self.assertEqual(st["equipped"]["table_felt"], "felt_classic")

    def test_achievement_grant_fires_once(self):
        p = pid()
        ledger.ensure_player(p)
        self.assertFalse(view(customs.state(p), "diamond")["owned"])
        prizes.debug_set_level(p, 25)
        prizes.debug_set_level(p, 26)
        with ledger.transaction() as c:
            self.assertEqual(customs.on_trophies(c, p, ["level_25"]), [])
        self.assertEqual(owned_rows(p, "diamond"), 1)
        st = customs.equip(p, "diamond")
        self.assertEqual(st["equipped"]["cabinet"], "diamond")
        self.assertEqual(purchases(p), 0)

    def test_milestone_grant(self):
        p = pid()
        ledger.ensure_player(p)
        prizes.debug_set_level(p, 35)
        # vip_diamond is unlocked by the spin path; grant it directly like after_spin does.
        with ledger.transaction() as c:
            prizes._unlock_many(c, p, ["vip_diamond"], prizes._now_iso())
        with ledger.transaction() as c:
            prizes._unlock_many(c, p, ["vip_diamond"], prizes._now_iso())
        self.assertEqual(owned_rows(p, "felt_inferno"), 1)
        self.assertEqual(view(customs.state(p), "felt_inferno")["rarity"], "mythic")

    def test_reconcile_for_trophies_before_customs(self):
        p = pid()
        ledger.ensure_player(p)
        with ledger.transaction() as c:
            c.execute("INSERT INTO trophies (player_id, trophy_id, unlocked_at) VALUES (?, 'level_25', ?)", (p, prizes._now_iso()))
        self.assertEqual(owned_rows(p, "diamond"), 0)
        self.assertTrue(view(customs.state(p), "diamond")["owned"])
        customs.state(p)
        self.assertEqual(owned_rows(p, "diamond"), 1)

    def test_season_final_tier_grant_once(self):
        import season
        p = pid()
        ledger.ensure_player(p)
        when = season.current_season()["starts_at"] if False else None
        with ledger.transaction() as c:
            sid = season.current_season()["id"]
            season._ensure_progress(c, p, sid)
            c.execute("UPDATE season_progress SET xp = ? WHERE player_id = ? AND season_id = ?",
                      (season.cumulative_xp(season.TIER_COUNT), p, sid))
        season.claim_tier(p, 29)
        self.assertEqual(owned_rows(p, "felt_aurora"), 0)
        season.claim_tier(p, season.TIER_COUNT)
        again = season.claim_tier(p, season.TIER_COUNT)
        self.assertTrue(again["already_claimed"])
        self.assertEqual(owned_rows(p, "felt_aurora"), 1)
        self.assertEqual(customs.equip(p, "felt_aurora")["equipped"]["table_felt"], "felt_aurora")

    def test_cosmetics_do_not_touch_game_rules(self):
        import ast, inspect
        tree = ast.parse(inspect.getsource(customs))
        mods = set()
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                mods |= {a.name for a in node.names}
            elif isinstance(node, ast.ImportFrom):
                mods.add(node.module)
                if node.module == "game":
                    self.assertEqual([a.name for a in node.names], ["COIN_ASSET"])
        self.assertLessEqual(mods, {"__future__", "re", "datetime", "typing", "prefs", "ledger", "playtime", "game"})

    def test_delete_rows(self):
        p = pid()
        set_coins(p, 60_000)
        customs.buy(p, "royal", key())
        customs.equip(p, "royal")
        with ledger.transaction() as c:
            customs.delete_rows(c, p)
        self.assertEqual(owned_rows(p, "royal"), 0)

    def test_merge_keeps_guest_items(self):
        g, d = pid(), pid()
        set_coins(g, 60_000)
        ledger.ensure_player(d)
        customs.buy(g, "royal", key())
        with ledger.transaction() as c:
            customs.merge_rows(c, g, d)
            customs.merge_rows(c, g, d)
        self.assertEqual(owned_rows(d, "royal"), 1)

    def test_unavailable_without_migrate(self):
        prefs.schema_migrate_allowed = lambda: False
        p = pid()
        set_coins(p, 100_000)
        with self.assertRaises(customs.CustomsError):
            customs.buy(p, "royal", key())
        st = customs.state(p)
        self.assertFalse(st["available"])
        self.assertEqual(coins(p), 100_000)


class ApiTests(unittest.TestCase):
    def setUp(self):
        self._allow = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: True
        fresh_db()
        import app as appmod
        self.appmod = appmod
        self.client = appmod.app.test_client()

    def tearDown(self):
        prefs.schema_migrate_allowed = self._allow

    def _player(self):
        r = self.client.get("/api/customs")
        self.assertEqual(r.status_code, 200)
        cookie = self.client.get_cookie(self.appmod.PLAYER_COOKIE)
        return cookie.value

    def test_client_price_ignored(self):
        p = self._player()
        set_coins(p, 120_000)
        r = self.client.post("/api/customs/buy", json={"item": "cyber", "price": 1, "key": key()})
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(r.get_json()["price"], 100_000)
        self.assertEqual(coins(p), 20_000)
        r = self.client.post("/api/customs/buy", json={"item": "royal", "price": 0, "key": key()})
        self.assertEqual(r.status_code, 402)
        self.assertEqual(coins(p), 20_000)

    def test_equip_api(self):
        p = self._player()
        r = self.client.post("/api/customs/equip", json={"item": "dragon"})
        self.assertEqual(r.status_code, 403)
        set_coins(p, 150_000)
        self.client.post("/api/customs/buy", json={"item": "dragon", "key": key()})
        r = self.client.post("/api/customs/equip", json={"item": "dragon"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["equipped"]["cabinet"], "dragon")
        st = self.client.get("/api/customs").get_json()
        self.assertEqual(st["equipped"]["cabinet"], "dragon")
        self.assertNotIn("pool", str(st).lower().replace("cash", ""))


class PgSchemaGuardTests(unittest.TestCase):
    def test_guard_lists_every_created_object(self):
        import inspect, re
        src = inspect.getsource(customs.ensure_schema)
        made = set(re.findall(r"CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS (\w+)", src))
        self.assertEqual(made, set(customs._PG_OBJECTS))

    def test_existing_pg_schema_skips_ddl(self):
        class C:
            postgres = True
            def __init__(self):
                self.sql, self.scripts = [], 0
            def execute(self, sql, params=None):
                self.sql.append(sql)
                return type("X", (), {"fetchone": lambda _s: {"n": len(customs._PG_OBJECTS)}})()
            def executescript(self, s):
                self.scripts += 1
        orig = prefs.schema_migrate_allowed
        prefs.schema_migrate_allowed = lambda: True
        try:
            c = C()
            customs.ensure_schema(c)
            self.assertEqual(c.scripts, 0)
            self.assertIn("to_regclass", c.sql[0])
        finally:
            prefs.schema_migrate_allowed = orig


if __name__ == "__main__":
    unittest.main()
