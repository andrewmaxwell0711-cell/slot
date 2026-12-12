import ledger
from datetime import datetime, timezone

def festive_available():
    return datetime.now(timezone.utc).month == 12

CATALOG = {"classic":0,"royal":50000,"cyber":100000,"dragon":150000,"diamond":None,"vintage":75000,"obsidian":125000,"emerald":90000,"sapphire":None,"frost":None}

def ensure_schema(conn):
    conn.execute("CREATE TABLE IF NOT EXISTS cosmetic_owned (player_id TEXT NOT NULL REFERENCES players(id), skin TEXT NOT NULL, PRIMARY KEY(player_id, skin))")
    conn.execute("CREATE TABLE IF NOT EXISTS cosmetic_equipped (player_id TEXT PRIMARY KEY REFERENCES players(id), skin TEXT NOT NULL)")

def state(conn, player):
    owned = ["classic"] + [r["skin"] for r in conn.execute("SELECT skin FROM cosmetic_owned WHERE player_id = ?", (player,)).fetchall()]
    row = conn.execute("SELECT skin FROM cosmetic_equipped WHERE player_id = ?", (player,)).fetchone()
    return {"owned":owned,"equipped":row["skin"] if row else "classic","catalog":{k:v for k,v in CATALOG.items() if k != "frost" or festive_available() or k in owned},"coins":ledger._coin_balance(conn,player)}

def change(player, action, skin):
    if skin not in CATALOG or action not in ("buy","equip","claim"):
        raise ValueError("Invalid cosmetic request")
    with ledger.transaction() as conn:
        ledger.lock_player(conn,player)
        ledger.lock_balance(conn,player)
        current = state(conn,player)
        if action == "buy" and skin not in current["owned"]:
            price = CATALOG[skin]
            if price is None:
                raise ValueError("Achievement exclusive")
            ledger._take_coins(conn,player,price,"cosmetic_purchase",skin)
            conn.execute("INSERT INTO cosmetic_owned (player_id,skin) VALUES (?,?)",(player,skin))
        elif action == "claim" and skin not in current["owned"]:
            if not (skin == "sapphire" or (skin == "frost" and festive_available()) or (skin == "diamond" and ledger._player_stats(conn,player)["spins"] >= 100)):
                raise ValueError("Achievement not unlocked")
            conn.execute("INSERT INTO cosmetic_owned (player_id,skin) VALUES (?,?)",(player,skin))
        elif action == "equip":
            if skin not in current["owned"]:
                raise ValueError("Skin not owned")
            conn.execute("INSERT INTO cosmetic_equipped (player_id,skin) VALUES (?,?) ON CONFLICT (player_id) DO UPDATE SET skin=excluded.skin",(player,skin))
        return state(conn,player)
