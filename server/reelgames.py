"""Crystal Casino next-generation reel games (V53-V57).

Every outcome is drawn here, on the server, with secrets.SystemRandom. The client only animates the
grid and wins this module returns. Each game has its own symbols, weights, pay table and feature;
none reuses the Crystal Slots engine in game.py.

Return to player (RTP) is computed exactly with integer/Fraction arithmetic, not estimated:
  * every visible cell is an independent weighted draw from its reel's table, so a line's EV is an
    exact enumeration of symbol sequences weighted by the product of reel weights;
  * scatter counts follow an exact Poisson-binomial distribution over all cells;
  * free spins and the pick bonus have closed-form expectations (no retriggers);
  * Reactor X ways use E[product] = product of E[per-reel counts] (reels are independent).
tests/test_reelgames_unit.py checks these numbers against brute force and Monte Carlo.

Payouts are whole coins: every stake in side.BETS is a multiple of 100, line bets divide it exactly
and every pay is an integer multiple of the line bet (or of a 1/100 coin unit for Reactor X).
Coins are virtual, have no cash value and cannot be redeemed.
"""

from __future__ import annotations

import secrets
from fractions import Fraction
from functools import lru_cache
from itertools import product
from typing import Any

_rng = secrets.SystemRandom()

# ---------------------------------------------------------------------------
# Game definitions
# ---------------------------------------------------------------------------

# Paylines are row indices per reel (0 = top).
LINES_3 = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]]
LINES_5 = [
    [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
    [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0],
    [2, 1, 1, 1, 2], [1, 0, 1, 2, 1], [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
    [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
]

BARS = ("bar1", "bar2", "bar3")

GAMES: dict[str, dict[str, Any]] = {
    # V53 — three-reel mechanical classic. No wilds; cherries pay from the left; mixed bars pay.
    "lucky777": {
        "name": "Lucky 777 Classic",
        "kind": "classic",
        "reels": 3,
        "rows": 3,
        "lines": LINES_3,
        "symbols": ["seven", "bar3", "bar2", "bar1", "bell", "plum", "orange", "lemon", "cherry", "blank"],
        "names": {"seven": "Red Seven", "bar3": "Triple BAR", "bar2": "Double BAR", "bar1": "BAR", "bell": "Bell",
                  "plum": "Plum", "orange": "Orange", "lemon": "Lemon", "cherry": "Cherry", "blank": "Blank"},
        # weights per reel, same order as symbols
        "weights": [
            [2, 3, 4, 6, 6, 8, 9, 10, 8, 23],
            [2, 3, 4, 6, 6, 8, 9, 10, 8, 23],
            [2, 3, 4, 6, 6, 8, 9, 10, 8, 23],
        ],
        # pays in line-bet multiples for three of a kind
        "pays3": {"seven": 1000, "bar3": 400, "bar2": 200, "bar1": 100, "bell": 75, "plum": 50, "orange": 40, "lemon": 30},
        "any_bar": 25,
        "cherry": {1: 4, 2: 12, 3: 60},
    },
    # V54 — five-reel Egyptian video slot: wild on reels 2-4, temple-gate scatter, free spins x3.
    "pharaohfortune": {
        "name": "Pharaoh's Fortune",
        "kind": "lines",
        "reels": 5,
        "rows": 3,
        "lines": LINES_5[:10],
        "symbols": ["mask", "falcon", "cat", "ankh", "scarab", "lotus", "papyrus", "wild", "scatter"],
        "names": {"mask": "Golden Mask", "falcon": "Sun Falcon", "cat": "Temple Cat", "ankh": "Ankh", "scarab": "Scarab",
                  "lotus": "Lotus", "papyrus": "Papyrus", "wild": "Sun Disc Wild", "scatter": "Temple Gate"},
        "weights": [
            [3, 4, 5, 7, 8, 10, 12, 0, 3],
            [3, 4, 5, 7, 8, 10, 12, 2, 3],
            [3, 4, 5, 7, 8, 10, 12, 2, 3],
            [3, 4, 5, 7, 8, 10, 12, 2, 3],
            [3, 4, 5, 7, 8, 10, 12, 0, 3],
        ],
        "pays": {"mask": {3: 20, 4: 80, 5: 400}, "falcon": {3: 12, 4: 50, 5: 200}, "cat": {3: 8, 4: 30, 5: 120},
                 "ankh": {3: 5, 4: 15, 5: 60}, "scarab": {3: 4, 4: 12, 5: 50}, "lotus": {3: 3, 4: 9, 5: 30},
                 "papyrus": {3: 2, 4: 6, 5: 25}},
        "wild": "wild",
        "scatter": "scatter",
        "scatter_pays": {3: 2, 4: 10, 5: 40},     # total-bet multiples, 5+ pays the 5 value
        "free_spins": {3: 8, 4: 10, 5: 14},       # free spins awarded, 5+ uses the 5 value
        "free_mult": 3,
    },
    # V55 — Crown Jewels Progressive (id crystalcrown): 20 lines, prism wild, server-managed shared progressive.
    # Shown as "Crown Jewels" because the existing Crystal Slots jackpot is already called "Crystal Crown".
    "crystalcrown": {
        "name": "Crown Jewels Progressive",
        "kind": "lines",
        "reels": 5,
        "rows": 3,
        "lines": LINES_5,
        "symbols": ["crown", "diamond", "ruby", "emerald", "sapphire", "amethyst", "topaz", "wild"],
        "names": {"crown": "Jewelled Crown", "diamond": "Diamond", "ruby": "Ruby", "emerald": "Emerald", "sapphire": "Sapphire",
                  "amethyst": "Amethyst", "topaz": "Topaz", "wild": "Prism Wild"},
        "weights": [
            [2, 4, 6, 7, 8, 10, 12, 0],
            [2, 4, 6, 7, 8, 10, 12, 2],
            [2, 4, 6, 7, 8, 10, 12, 2],
            [2, 4, 6, 7, 8, 10, 12, 2],
            [2, 4, 6, 7, 8, 10, 12, 0],
        ],
        "pays": {"crown": {3: 70, 4: 400, 5: 1500}, "diamond": {3: 40, 4: 160, 5: 800}, "ruby": {3: 25, 4: 100, 5: 400},
                 "emerald": {3: 20, 4: 70, 5: 280}, "sapphire": {3: 15, 4: 40, 5: 160}, "amethyst": {3: 10, 4: 25, 5: 100},
                 "topaz": {3: 6, 4: 15, 5: 70}},
        "wild": "wild",
        # five natural crowns (no wild) on an active line award the progressive instead of a fixed pay
        "jackpot_symbol": "crown",
    },
    # V56 — dark metropolitan slot: neon wild, safehouse scatter starts a vault pick bonus.
    "underworld": {
        "name": "Underworld Empire",
        "kind": "lines",
        "reels": 5,
        "rows": 3,
        "lines": LINES_5,
        "symbols": ["boss", "detective", "singer", "car", "diamondring", "dice", "chips", "wild", "scatter"],
        "names": {"boss": "The Boss", "detective": "The Detective", "singer": "Club Singer", "car": "Night Coupe",
                  "diamondring": "Ring", "dice": "Dice", "chips": "Chips", "wild": "Neon Wild", "scatter": "Safehouse"},
        "weights": [
            [3, 4, 5, 6, 8, 10, 12, 0, 3],
            [3, 4, 5, 6, 8, 10, 12, 2, 3],
            [3, 4, 5, 6, 8, 10, 12, 2, 3],
            [3, 4, 5, 6, 8, 10, 12, 2, 3],
            [3, 4, 5, 6, 8, 10, 12, 0, 3],
        ],
        "pays": {"boss": {3: 15, 4: 60, 5: 300}, "detective": {3: 12, 4: 40, 5: 150}, "singer": {3: 8, 4: 25, 5: 100},
                 "car": {3: 6, 4: 15, 5: 60}, "diamondring": {3: 4, 4: 10, 5: 40}, "dice": {3: 3, 4: 6, 5: 25},
                 "chips": {3: 2, 4: 4, 5: 15}},
        "wild": "wild",
        "scatter": "scatter",
        "scatter_pays": {3: 1, 4: 4, 5: 20},
        # vault pick: total-bet multiple and its weight (published)
        "vault": [(4, 40), (8, 30), (15, 18), (40, 9), (80, 3)],
    },
    # V57 — six-reel variable-height ways slot. Reel heights 2-7 each spin; core wild on reels 2-5.
    "reactorx": {
        "name": "Reactor X",
        "kind": "ways",
        "reels": 6,
        "heights": [2, 3, 4, 5, 6, 7],
        "height_weights": [1, 2, 3, 3, 2, 1],
        "symbols": ["omega", "plasma", "isotope", "fusion", "coil", "bolt", "gear", "wild"],
        "names": {"omega": "Omega Core", "plasma": "Plasma Cell", "isotope": "Isotope", "fusion": "Fusion Ring",
                  "coil": "Tesla Coil", "bolt": "Bolt", "gear": "Gear", "wild": "Core Wild"},
        "weights": [
            [3, 5, 7, 9, 12, 15, 18, 0],
            [3, 5, 7, 9, 12, 15, 18, 3],
            [3, 5, 7, 9, 12, 15, 18, 3],
            [3, 5, 7, 9, 12, 15, 18, 3],
            [3, 5, 7, 9, 12, 15, 18, 3],
            [3, 5, 7, 9, 12, 15, 18, 0],
        ],
        # pays per way in coin units (1 unit = bet / UNIT_DIV)
        "pays": {"omega": {3: 6, 4: 15, 5: 45, 6: 150}, "plasma": {3: 5, 4: 12, 5: 30, 6: 90},
                 "isotope": {3: 3, 4: 8, 5: 18, 6: 60}, "fusion": {3: 2, 4: 6, 5: 12, 6: 36},
                 "coil": {3: 2, 4: 4, 5: 8, 6: 24}, "bolt": {3: 1, 4: 2, 5: 5, 6: 15},
                 "gear": {3: 1, 4: 2, 5: 3, 6: 9}},
        "wild": "wild",
        "unit_div": 100,
    },
}

GAME_IDS = tuple(GAMES)

# Progressive jackpot (Crystal Crown). Published rules, also returned by catalogue_block().
JACKPOT_CONTRIBUTION = Fraction(1, 100)   # 1% of every Crystal Crown stake goes into the pool
JACKPOT_SEED = 500_000                     # house-funded starting value after each award
JACKPOT_BET_REF = 10_000                   # a stake of 10,000+ wins the whole pool; smaller stakes win stake/10,000 of it


class ReelError(ValueError):
    pass


def _weights(game: dict[str, Any], reel: int) -> dict[str, int]:
    return dict(zip(game["symbols"], game["weights"][reel]))


def _pick(weights: dict[str, int]) -> str:
    total = sum(weights.values())
    r = _rng.randrange(total)
    for sym, w in weights.items():
        if r < w:
            return sym
        r -= w
    return sym  # not reached: r < total always lands inside a weight


def _pick_weighted(pairs: list[tuple[Any, int]]) -> Any:
    total = sum(w for _, w in pairs)
    r = _rng.randrange(total)
    for value, w in pairs:
        if r < w:
            return value
        r -= w
    return value  # not reached: r < total always lands inside a weight


# ---------------------------------------------------------------------------
# Evaluation (pure, deterministic: tests feed fixed grids)
# ---------------------------------------------------------------------------

def classic_line_pay(game: dict[str, Any], syms: list[str]) -> tuple[int, str | None]:
    """Lucky 777 pay for one line, in line-bet multiples. Highest single award only."""
    a, b, c = syms
    if a == b == c and a in game["pays3"]:
        return game["pays3"][a], f"3 {a}"
    if a == b == c == "cherry":
        return game["cherry"][3], "3 cherry"
    if all(s in BARS for s in syms):
        return game["any_bar"], "any bar"
    if a == "cherry":
        n = 2 if b == "cherry" else 1
        return game["cherry"][n], f"{n} cherry"
    return 0, None


def line_pay(game: dict[str, Any], syms: list[str]) -> tuple[int, str | None, int]:
    """Left-to-right line pay with wild substitution. Returns (multiple, symbol, count).

    The line symbol is the first non-wild, non-scatter symbol; wilds before and after it extend the run.
    An all-wild line pays as the top symbol. Scatters never pay on lines.
    """
    wild = game.get("wild")
    scatter = game.get("scatter")
    target = None
    for s in syms:
        if s == scatter:
            break
        if s != wild:
            target = s
            break
    if target is None:
        if syms and syms[0] == wild:
            run = 0
            for s in syms:
                if s != wild:
                    break
                run += 1
            target = game["symbols"][0]
            return game["pays"][target].get(run, 0), target, run
        return 0, None, 0
    run = 0
    for s in syms:
        if s == target or s == wild:
            run += 1
        else:
            break
    return game["pays"].get(target, {}).get(run, 0), target, run


def is_natural_jackpot_line(game: dict[str, Any], syms: list[str]) -> bool:
    return bool(game.get("jackpot_symbol")) and all(s == game["jackpot_symbol"] for s in syms)


def evaluate_lines(game: dict[str, Any], grid: list[list[str]]) -> list[dict[str, Any]]:
    """grid[reel][row]. Returns winning lines with their line-bet multiples."""
    wins = []
    for i, line in enumerate(game["lines"]):
        syms = [grid[r][row] for r, row in enumerate(line)]
        if game["kind"] == "classic":
            mult, label = classic_line_pay(game, syms)
            if mult:
                n = 3 if label and label.startswith("3") or label == "any bar" else int(label.split()[0])
                wins.append({"line": i, "mult": mult, "label": label, "cells": [[r, line[r]] for r in range(n)]})
            continue
        if is_natural_jackpot_line(game, syms):
            wins.append({"line": i, "mult": 0, "symbol": game["jackpot_symbol"], "count": len(syms), "jackpot": True,
                         "cells": [[r, line[r]] for r in range(len(syms))]})
            continue
        mult, sym, run = line_pay(game, syms)
        if mult:
            wins.append({"line": i, "mult": mult, "symbol": sym, "count": run, "cells": [[r, line[r]] for r in range(run)]})
    return wins


def count_symbol(grid: list[list[str]], sym: str | None) -> int:
    return sum(1 for reel in grid for s in reel if s == sym) if sym else 0


def evaluate_ways(game: dict[str, Any], grid: list[list[str]]) -> list[dict[str, Any]]:
    """Reactor X ways: for each symbol, multiply per-reel counts (symbol or wild) left to right."""
    wild = game["wild"]
    wins = []
    for sym, table in game["pays"].items():
        ways = 1
        reels = 0
        for reel in grid:
            c = sum(1 for s in reel if s == sym or s == wild)
            if c == 0:
                break
            ways *= c
            reels += 1
        if reels and reels in table:
            cells = [[r, row] for r in range(reels) for row, s in enumerate(grid[r]) if s == sym or s == wild]
            wins.append({"symbol": sym, "reels": reels, "ways": ways, "pay": table[reels], "units": table[reels] * ways, "cells": cells})
    return wins


# ---------------------------------------------------------------------------
# Exact expected values
# ---------------------------------------------------------------------------

def _scatter_distribution(game: dict[str, Any]) -> list[Fraction]:
    """P(exactly k scatters) over every visible cell, cells independent."""
    sc = game.get("scatter")
    dist = [Fraction(1)]
    for reel in range(game["reels"]):
        w = _weights(game, reel)
        p = Fraction(w.get(sc, 0), sum(w.values())) if sc else Fraction(0)
        for _ in range(game["rows"]):
            nxt = [Fraction(0)] * (len(dist) + 1)
            for k, pk in enumerate(dist):
                nxt[k] += pk * (1 - p)
                nxt[k + 1] += pk * p
            dist = nxt
    return dist


def _line_ev(game: dict[str, Any]) -> tuple[Fraction, Fraction]:
    """Exact EV of one line in line-bet multiples, and P(natural jackpot line)."""
    tables = [_weights(game, r) for r in range(game["reels"])]
    totals = [sum(t.values()) for t in tables]
    denom = 1
    for t in totals:
        denom *= t
    acc = 0
    jack = 0
    for syms in product(*[list(t) for t in tables]):
        w = 1
        for r, s in enumerate(syms):
            w *= tables[r][s]
        if not w:
            continue
        syms = list(syms)
        if game["kind"] == "classic":
            acc += w * classic_line_pay(game, syms)[0]
        elif is_natural_jackpot_line(game, syms):
            jack += w
        else:
            acc += w * line_pay(game, syms)[0]
    return Fraction(acc, denom), Fraction(jack, denom)


def _ways_ev(game: dict[str, Any]) -> Fraction:
    """Exact EV per spin in coin units (multiply by bet/unit_div for coins)."""
    hs = list(zip(game["heights"], game["height_weights"]))
    htot = sum(w for _, w in hs)
    wild = game["wild"]
    ev = Fraction(0)
    for sym, table in game["pays"].items():
        mean_count = []
        p_zero = []
        for reel in range(game["reels"]):
            w = _weights(game, reel)
            q = Fraction(w.get(sym, 0) + w.get(wild, 0), sum(w.values()))
            mean_count.append(sum(Fraction(hw, htot) * h * q for h, hw in hs))
            p_zero.append(sum(Fraction(hw, htot) * (1 - q) ** h for h, hw in hs))
        for k, pay in table.items():
            term = Fraction(pay)
            for i in range(k):
                term *= mean_count[i]
            if k < game["reels"]:
                term *= p_zero[k]
            ev += term
    return ev


@lru_cache(maxsize=None)
def exact_rtp(game_id: str) -> dict[str, Fraction]:
    """Exact long-run return per coin staked, by component."""
    game = GAMES[game_id]
    out: dict[str, Fraction] = {}
    if game["kind"] == "ways":
        out["ways"] = _ways_ev(game) / game["unit_div"]
        out["total"] = out["ways"]
        return out
    n_lines = len(game["lines"])
    line_ev, p_jack_line = _line_ev(game)
    out["lines"] = line_ev  # per line, in line-bet multiples == per coin of total bet
    base = line_ev
    if game.get("scatter"):
        dist = _scatter_distribution(game)
        sp = game.get("scatter_pays", {})
        top = max(sp) if sp else 0
        scatter_ev = sum(p * sp[min(k, top)] for k, p in enumerate(dist) if sp and k >= min(sp))
        out["scatter"] = scatter_ev
        base += scatter_ev
        if game.get("free_spins"):
            fs = game["free_spins"]
            ftop = max(fs)
            exp_spins = sum(p * fs[min(k, ftop)] for k, p in enumerate(dist) if k >= min(fs))
            out["free_spins"] = exp_spins * game["free_mult"] * base
            out["p_free"] = sum(p for k, p in enumerate(dist) if k >= min(fs))
        if game.get("vault"):
            vtot = sum(w for _, w in game["vault"])
            vault_mean = sum(Fraction(m * w, vtot) for m, w in game["vault"])
            p3 = sum(p for k, p in enumerate(dist) if k >= 3)
            out["vault"] = p3 * vault_mean
            out["p_vault"] = p3
    out["base"] = base
    out["total"] = base + out.get("free_spins", 0) + out.get("vault", 0)
    if game.get("jackpot_symbol"):
        # P(at least one natural jackpot line) per spin, union bound is exact enough to publish as odds;
        # every contributed coin is eventually paid back out of the pool, so the long-run return adds it.
        out["p_jackpot_line"] = p_jack_line
        out["jackpot_contribution"] = JACKPOT_CONTRIBUTION
        out["total"] = out["total"] + JACKPOT_CONTRIBUTION
    _ = n_lines
    return out


# ---------------------------------------------------------------------------
# Spins
# ---------------------------------------------------------------------------

def _grid(game: dict[str, Any], heights: list[int] | None = None) -> list[list[str]]:
    grid = []
    for reel in range(game["reels"]):
        w = _weights(game, reel)
        rows = heights[reel] if heights else game["rows"]
        grid.append([_pick(w) for _ in range(rows)])
    return grid


def _line_spin(game: dict[str, Any], line_bet: int, mult: int = 1) -> dict[str, Any]:
    grid = _grid(game)
    wins = evaluate_lines(game, grid)
    line_win = sum(w["mult"] for w in wins) * line_bet * mult
    for w in wins:
        w["coins"] = w["mult"] * line_bet * mult
    out = {"grid": grid, "wins": wins, "line_win": line_win, "scatter_win": 0, "scatters": 0}
    sc = game.get("scatter")
    if sc:
        n = count_symbol(grid, sc)
        out["scatters"] = n
        sp = game.get("scatter_pays", {})
        if sp and n >= min(sp):
            total_bet = line_bet * len(game["lines"])
            out["scatter_win"] = sp[min(n, max(sp))] * total_bet * mult
            out["scatter_cells"] = [[r, row] for r, reel in enumerate(grid) for row, s in enumerate(reel) if s == sc]
    out["win"] = out["line_win"] + out["scatter_win"]
    return out


def valid_stake(bet: Any) -> int:
    from side import BETS

    try:
        n = int(bet)
    except (TypeError, ValueError) as exc:
        raise ReelError("Choose one of the listed coin stakes") from exc
    if n not in BETS:
        raise ReelError("Choose one of the listed coin stakes")
    return n


def play(game_id: str, bet: Any, jackpot_pool: int | None = None) -> dict[str, Any]:
    """One paid spin, fully resolved (features included). Caller debits `bet` and credits `payout`.

    For Crystal Crown the caller passes the current pool (after this stake's contribution) and applies
    `jackpot_award` to the pool in the same transaction.
    """
    if game_id not in GAMES:
        raise ReelError("Unknown game")
    game = GAMES[game_id]
    bet = valid_stake(bet)
    result: dict[str, Any] = {"game": game_id, "done": True, "bet": bet}

    if game["kind"] == "ways":
        heights = [_pick_weighted(list(zip(game["heights"], game["height_weights"]))) for _ in range(game["reels"])]
        grid = _grid(game, heights)
        wins = evaluate_ways(game, grid)
        unit = bet // game["unit_div"]
        for w in wins:
            w["coins"] = w["units"] * unit
        payout = sum(w["coins"] for w in wins)
        ways_total = 1
        for h in heights:
            ways_total *= h
        result.update({"heights": heights, "ways_total": ways_total, "grid": grid, "wins": wins, "payout": payout})
    else:
        line_bet = bet // len(game["lines"])
        base = _line_spin(game, line_bet)
        result.update({"grid": base["grid"], "wins": base["wins"], "scatters": base["scatters"],
                       "scatter_win": base["scatter_win"], "line_bet": line_bet})
        if "scatter_cells" in base:
            result["scatter_cells"] = base["scatter_cells"]
        payout = base["win"]
        fs = game.get("free_spins")
        if fs and base["scatters"] >= min(fs):
            n = fs[min(base["scatters"], max(fs))]
            spins = [_line_spin(game, line_bet, game["free_mult"]) for _ in range(n)]
            free_total = sum(s["win"] for s in spins)
            result["free_spins"] = {"count": n, "mult": game["free_mult"], "total": free_total,
                                    "spins": [{k: s[k] for k in ("grid", "wins", "win", "scatters")} for s in spins]}
            payout += free_total
        if game.get("vault") and base["scatters"] >= 3:
            m = _pick_weighted(list(game["vault"]))
            prize = m * bet
            # the three doors the player sees: the server's prize is behind the chosen one, the others are shown
            # only as "other possible prizes" (published list), never as a near miss
            result["vault"] = {"mult": m, "coins": prize, "table": [v for v, _ in game["vault"]]}
            payout += prize
        if game.get("jackpot_symbol"):
            hit = any(w.get("jackpot") for w in base["wins"])
            result["jackpot_hit"] = hit
            if hit and jackpot_pool is not None:
                share = min(Fraction(1), Fraction(bet, JACKPOT_BET_REF))
                award = int(jackpot_pool * share)
                result["jackpot_award"] = award
                payout += award
    result["payout"] = int(payout)
    result["net"] = result["payout"] - bet
    # Presentation contract for clients: only a net gain is a win. A payout below the stake is a
    # partial return and must not be celebrated.
    result["outcome"] = "win" if result["payout"] > bet else ("push" if result["payout"] == bet else
                                                              ("partial" if result["payout"] > 0 else "loss"))
    result["win"] = result["payout"] > bet
    return result


def jackpot_contribution(bet: int) -> int:
    return int(Fraction(bet) * JACKPOT_CONTRIBUTION)


# ---------------------------------------------------------------------------
# Published information
# ---------------------------------------------------------------------------

def _pct(x: Fraction) -> float:
    return round(float(x) * 100, 3)


def catalogue_block(game_id: str) -> dict[str, Any]:
    g = GAMES[game_id]
    rtp = exact_rtp(game_id)
    out: dict[str, Any] = {
        "name": g["name"],
        "kind": g["kind"],
        "reels": g["reels"],
        "symbols": [{"id": s, "name": g["names"][s]} for s in g["symbols"]],
        "rtp_percent": _pct(rtp["total"]),
        "rtp_note": "Exact long-run return computed from the published weights and pays (simulate: tests/test_reelgames_unit.py).",
    }
    if g["kind"] == "ways":
        out.update({"heights": g["heights"], "pays_per_way_units": g["pays"], "unit": f"1 unit = stake / {g['unit_div']}"})
    else:
        out["rows"] = g["rows"]
        out["lines"] = g["lines"]
    if g["kind"] == "classic":
        out.update({"pays3": g["pays3"], "any_bar": g["any_bar"], "cherry": g["cherry"], "pay_unit": "line bet = stake / 5"})
    elif g["kind"] == "lines":
        out.update({"pays": g["pays"], "wild": g.get("wild"), "pay_unit": f"line bet = stake / {len(g['lines'])}"})
        if g.get("scatter"):
            out.update({"scatter": g["scatter"], "scatter_pays_total_bet": g.get("scatter_pays")})
        if g.get("free_spins"):
            out.update({"free_spins": g["free_spins"], "free_mult": g["free_mult"], "p_free_spins": float(rtp["p_free"])})
        if g.get("vault"):
            vt = sum(w for _, w in g["vault"])
            out["vault"] = [{"mult": m, "chance_percent": round(100 * w / vt, 2)} for m, w in g["vault"]]
            out["p_vault"] = float(rtp["p_vault"])
        if g.get("jackpot_symbol"):
            out["jackpot_rules"] = {
                "contribution_percent": _pct(JACKPOT_CONTRIBUTION),
                "seed": JACKPOT_SEED,
                "trigger": "Five Jewelled Crowns on one line (no wilds).",
                "award": f"Stakes of {JACKPOT_BET_REF:,} coins or more win the whole progressive; smaller stakes win stake / {JACKPOT_BET_REF:,} of it.",
                "after_award": "Any remainder stays in the progressive; if it is below the seed, the house tops it up to the seed.",
                "chance_per_line": float(rtp["p_jackpot_line"]),
                "coins_note": "Virtual coins only. No cash value.",
            }
    return out
