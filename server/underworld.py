"""Underworld Empire: a stand-alone multi-line video slot with free spins and a progressive jackpot.

This module is Underworld Empire's own game engine. It shares no reel, pay or feature code with the
other slots (game.py, reelgames.py); the ledger only provides the transaction, the stake debit, the
payout credit and the jackpot pool rows.

Game
  * 5 reels x 4 rows. The player plays 10, 25 or 50 fixed paylines at a chosen line bet; the stake is
    lines x line bet. Line wins pay left to right from reel 1, at least 3 in a row, the highest win per
    line only, as a whole multiple of the line bet. Neon Wild (reels 2-5) substitutes for every
    symbol except the Safehouse and the Empire token.
  * Safehouse scatters anywhere: 3/4/5+ pay 2x/10x/50x the stake and start 10/15/20 free spins.
    Free spins replay the same stake and lines at no cost; every free-spin win is doubled; 3+ Safehouses
    in a free spin add the same number of spins again, up to 100 free spins per trigger.
  * Empire tokens land only on reels 1, 3 and 5. A token on all three reels in a paid spin opens the
    vault bonus: one prize is drawn from the published VAULT table (fixed stake multiples, or the Mini,
    Major or Grand progressive). The vault scene's box pick only chooses which lid opens.
  * Empire Jackpots: every paid stake adds JACKPOT_RATE to the three pools. A jackpot pays the pool
    scaled by stake / MAX_STAKE (the full pool at the top stake); what is not paid stays in the pool.
    After an award the house tops the pool back up to its published seed.

Every draw uses secrets.SystemRandom on the server; every visible cell is an independent weighted draw
from its reel's table, so the return to player is computed exactly (exact_rtp), not estimated.
Coins are virtual, have no cash value and cannot be redeemed.
"""

from __future__ import annotations

import secrets
from fractions import Fraction
from functools import lru_cache
from itertools import product
from typing import Any

_rng = secrets.SystemRandom()

GAME_ID = "underworld"
NAME = "Underworld Empire"
REELS = 5
ROWS = 4

SYMBOLS = ("boss", "detective", "singer", "car", "ring", "dice", "chips", "wild", "safehouse", "token")
NAMES = {
    "boss": "The Boss", "detective": "The Detective", "singer": "Club Singer", "car": "Night Coupe",
    "ring": "Diamond Ring", "dice": "Loaded Dice", "chips": "Club Chips", "wild": "Neon Wild",
    "safehouse": "Safehouse", "token": "Empire Token",
}
WILD, SCATTER, TOKEN = "wild", "safehouse", "token"
LINE_SYMBOLS = ("boss", "detective", "singer", "car", "ring", "dice", "chips")
TOKEN_REELS = (0, 2, 4)

# Line pays as whole multiples of the line bet, for 3/4/5 in a row. Five Neon Wilds pay as The Boss.
PAYS = {
    "boss": {3: 40, 4: 150, 5: 750},
    "detective": {3: 25, 4: 90, 5: 375},
    "singer": {3: 20, 4: 60, 5: 225},
    "car": {3: 15, 4: 45, 5: 150},
    "ring": {3: 7, 4: 25, 5: 90},
    "dice": {3: 6, 4: 15, 5: 60},
    "chips": {3: 4, 4: 12, 5: 45},
}
SCATTER_PAYS = {3: 2, 4: 10, 5: 50}          # stake multiples; 5 or more pay the 5 value
FREE_SPINS = {3: 10, 4: 15, 5: 20}           # 5 or more give the 5 value
FREE_MULT = 2
FREE_CAP = 100

# Per-reel symbol weights, in SYMBOLS order. Wild never on reel 1; tokens only on reels 1, 3, 5.
BASE_WEIGHTS = (
    (5, 8, 11, 14, 19, 24, 29, 0, 3, 6),
    (5, 8, 11, 14, 19, 24, 29, 6, 3, 0),
    (5, 8, 11, 14, 19, 24, 29, 6, 3, 6),
    (5, 8, 11, 14, 19, 24, 29, 6, 3, 0),
    (5, 8, 11, 14, 19, 24, 29, 6, 3, 6),
)
# Free spins use the same reels without Empire tokens (the vault opens from paid spins only).
FREE_WEIGHTS = tuple(tuple(0 if s == TOKEN else w for s, w in zip(SYMBOLS, reel)) for reel in BASE_WEIGHTS)

# Paylines: the row (0 = top) on each of the 5 reels. Lines 1-10 are the 10-line game, 1-25 the 25-line game.
PAYLINES = (
    (1, 1, 1, 1, 1), (2, 2, 2, 2, 2), (0, 0, 0, 0, 0), (3, 3, 3, 3, 3), (0, 1, 2, 1, 0),
    (3, 2, 1, 2, 3), (1, 2, 3, 2, 1), (2, 1, 0, 1, 2), (0, 1, 0, 1, 0), (3, 2, 3, 2, 3),
    (1, 0, 1, 0, 1), (2, 3, 2, 3, 2), (0, 0, 1, 2, 3), (3, 3, 2, 1, 0), (1, 1, 2, 3, 3),
    (2, 2, 1, 0, 0), (0, 1, 1, 1, 0), (3, 2, 2, 2, 3), (1, 2, 2, 2, 1), (2, 1, 1, 1, 2),
    (0, 0, 1, 0, 0), (3, 3, 2, 3, 3), (1, 1, 0, 1, 1), (2, 2, 3, 2, 2), (0, 2, 0, 2, 0),
    (3, 1, 3, 1, 3), (1, 3, 1, 3, 1), (2, 0, 2, 0, 2), (0, 1, 2, 3, 3), (3, 2, 1, 0, 0),
    (1, 0, 0, 0, 1), (2, 3, 3, 3, 2), (0, 2, 2, 2, 0), (3, 1, 1, 1, 3), (1, 2, 1, 2, 1),
    (2, 1, 2, 1, 2), (0, 3, 0, 3, 0), (3, 0, 3, 0, 3), (1, 0, 2, 0, 1), (2, 3, 1, 3, 2),
    (0, 1, 3, 1, 0), (3, 2, 0, 2, 3), (1, 3, 3, 3, 1), (2, 0, 0, 0, 2), (0, 0, 2, 0, 0),
    (3, 3, 1, 3, 3), (1, 2, 0, 2, 1), (2, 1, 3, 1, 2), (0, 3, 3, 3, 0), (3, 0, 0, 0, 3),
)
LINE_OPTIONS = (10, 25, 50)
LINE_BETS = (2, 4, 10, 20, 40, 100, 200)
MAX_STAKE = max(LINE_OPTIONS) * max(LINE_BETS)

# Vault bonus prizes: (label, stake multiple or jackpot tier, weight). Published in the rules.
VAULT = (
    ("10x", 10, 50),
    ("20x", 20, 28),
    ("50x", 50, 10),
    ("MINI", "mini", 8),
    ("MAJOR", "major", 3),
    ("GRAND", "grand", 1),
)
JACKPOTS = {
    # tier: (pool id, seed coins, contribution per stake as a Fraction)
    "mini": ("underworld_mini", 20_000, Fraction(4, 1000)),
    "major": ("underworld_major", 100_000, Fraction(6, 1000)),
    "grand": ("underworld_grand", 1_000_000, Fraction(10, 1000)),
}
JACKPOT_RATE = sum(rate for _, _, rate in JACKPOTS.values())


class UnderworldError(ValueError):
    pass


# ---------------------------------------------------------------------------
# Stakes
# ---------------------------------------------------------------------------

def valid_bet(lines: Any, line_bet: Any) -> tuple[int, int, int]:
    """(lines, line bet, stake) for a published line count and line bet; anything else is refused."""
    try:
        n, b = int(lines), int(line_bet)
    except (TypeError, ValueError) as exc:
        raise UnderworldError("Choose 10, 25 or 50 lines and a listed line bet") from exc
    if n not in LINE_OPTIONS or b not in LINE_BETS:
        raise UnderworldError("Choose 10, 25 or 50 lines and a listed line bet")
    return n, b, n * b


def contributions(stake: int) -> dict[str, int]:
    """Whole coins each pool receives from a paid stake (rounded down; no fractions are kept)."""
    return {tier: int(Fraction(stake) * rate) for tier, (_, _, rate) in JACKPOTS.items()}


def jackpot_share(pool: int, stake: int) -> int:
    """A jackpot pays the pool in proportion to the stake: the whole pool at MAX_STAKE."""
    return int(Fraction(int(pool)) * min(Fraction(stake, MAX_STAKE), Fraction(1)))


# ---------------------------------------------------------------------------
# Drawing and evaluation
# ---------------------------------------------------------------------------

def _draw(weights: tuple[int, ...]) -> str:
    total = sum(weights)
    r = _rng.randrange(total)
    for sym, w in zip(SYMBOLS, weights):
        if r < w:
            return sym
        r -= w
    return sym  # not reached


def _grid(table: tuple[tuple[int, ...], ...]) -> list[list[str]]:
    return [[_draw(table[r]) for _ in range(ROWS)] for r in range(REELS)]


def line_win(symbols: tuple[str, ...] | list[str]) -> tuple[str | None, int, int]:
    """(paying symbol, run length, line-bet multiple) for one line read from reel 1."""
    first = next((s for s in symbols if s != WILD), WILD)
    if first in (SCATTER, TOKEN):
        return None, 0, 0
    pay_sym = "boss" if first == WILD else first
    run = 0
    for s in symbols:
        if s == first or s == WILD:
            run += 1
        else:
            break
    mult = PAYS[pay_sym].get(run, 0) if run >= 3 else 0
    return (pay_sym if mult else None), (run if mult else 0), mult


def evaluate(grid: list[list[str]], lines: int, line_bet: int, mult: int = 1) -> dict[str, Any]:
    """Pure: line and scatter wins of one grid (tests feed fixed grids)."""
    wins = []
    line_total = 0
    for i, rows in enumerate(PAYLINES[:lines]):
        sym, run, m = line_win([grid[r][rows[r]] for r in range(REELS)])
        if m:
            amount = m * line_bet * mult
            line_total += amount
            wins.append({"line": i + 1, "symbol": sym, "count": run, "amount": amount,
                         "cells": [[r, rows[r]] for r in range(run)]})
    stake = lines * line_bet
    scatters = sum(row == SCATTER for reel in grid for row in reel)
    scatter_win = SCATTER_PAYS[min(scatters, 5)] * stake * mult if scatters >= 3 else 0
    tokens = sum(any(c == TOKEN for c in grid[r]) for r in TOKEN_REELS)
    out = {"grid": grid, "wins": wins, "line_win": line_total, "scatters": scatters,
           "scatter_win": scatter_win, "tokens": tokens, "win": line_total + scatter_win}
    if scatters >= 3:
        out["scatter_cells"] = [[r, row] for r, reel in enumerate(grid) for row, s in enumerate(reel) if s == SCATTER]
    if tokens == len(TOKEN_REELS):
        out["token_cells"] = [[r, row] for r in TOKEN_REELS for row, s in enumerate(grid[r]) if s == TOKEN]
    return out


def _pick_vault() -> tuple[str, Any]:
    total = sum(w for _, _, w in VAULT)
    r = _rng.randrange(total)
    for label, prize, w in VAULT:
        if r < w:
            return label, prize
        r -= w
    return label, prize  # not reached


def spin(lines: Any, line_bet: Any, pools: dict[str, int] | None = None) -> dict[str, Any]:
    """One paid spin with its free spins and vault bonus fully resolved.

    `pools` are the jackpot pools after this stake's contributions; the result's `jackpot` names the
    tier and award, which the caller pays out of that pool in the same transaction.
    """
    n, b, stake = valid_bet(lines, line_bet)
    base = evaluate(_grid(BASE_WEIGHTS), n, b)
    result: dict[str, Any] = {"game": GAME_ID, "done": True, "bet": stake, "lines": n, "line_bet": b,
                              "base": base, "free_spins": [], "free_win": 0, "vault": None, "jackpot": None}
    payout = base["win"]

    if base["scatters"] >= 3:
        left = FREE_SPINS[min(base["scatters"], 5)]
        awarded = left
        while left > 0:
            left -= 1
            fs = evaluate(_grid(FREE_WEIGHTS), n, b, FREE_MULT)
            if fs["scatters"] >= 3 and awarded < FREE_CAP:
                extra = min(FREE_SPINS[min(fs["scatters"], 5)], FREE_CAP - awarded)
                fs["retrigger"] = extra
                awarded += extra
                left += extra
            result["free_spins"].append(fs)
            result["free_win"] += fs["win"]
        result["free_awarded"] = awarded
        payout += result["free_win"]

    if base["tokens"] == len(TOKEN_REELS):
        label, prize = _pick_vault()
        if isinstance(prize, int):
            coins = prize * stake
            result["vault"] = {"prize": label, "mult": prize, "coins": coins, "table": vault_table()}
        else:
            pool = int((pools or {}).get(prize, JACKPOTS[prize][1]))
            coins = jackpot_share(pool, stake)
            result["vault"] = {"prize": label, "jackpot": prize, "coins": coins, "table": vault_table()}
            result["jackpot"] = {"tier": prize, "award": coins, "pool_before": pool}
        payout += coins

    result["payout"] = payout
    result["net"] = payout - stake
    return result


# ---------------------------------------------------------------------------
# Exact return to player
# ---------------------------------------------------------------------------

def _probs(table: tuple[tuple[int, ...], ...]) -> list[dict[str, Fraction]]:
    return [{s: Fraction(w, sum(reel)) for s, w in zip(SYMBOLS, reel)} for reel in table]


@lru_cache(maxsize=None)
def _line_ev(free: bool) -> Fraction:
    """Expected line-bet multiple of one line (every line has the same EV: cells are independent)."""
    p = _probs(FREE_WEIGHTS if free else BASE_WEIGHTS)
    ev = Fraction(0)
    for combo in product(SYMBOLS, repeat=REELS):
        pr = Fraction(1)
        for r, s in enumerate(combo):
            pr *= p[r][s]
            if not pr:
                break
        if pr:
            ev += pr * line_win(combo)[2]
    return ev


@lru_cache(maxsize=None)
def scatter_distribution(free: bool) -> tuple[Fraction, ...]:
    """P(exactly k Safehouses) over all 20 cells (Poisson-binomial)."""
    p = _probs(FREE_WEIGHTS if free else BASE_WEIGHTS)
    dist = [Fraction(1)]
    for r in range(REELS):
        q = p[r][SCATTER]
        for _ in range(ROWS):
            nxt = [Fraction(0)] * (len(dist) + 1)
            for k, v in enumerate(dist):
                nxt[k] += v * (1 - q)
                nxt[k + 1] += v * q
            dist = nxt
    return tuple(dist)


def _scatter_ev(free: bool) -> Fraction:
    return sum((pr * SCATTER_PAYS[min(k, 5)] for k, pr in enumerate(scatter_distribution(free)) if k >= 3), Fraction(0))


def _spins_ev(free: bool) -> Fraction:
    return sum((pr * FREE_SPINS[min(k, 5)] for k, pr in enumerate(scatter_distribution(free)) if k >= 3), Fraction(0))


def p_vault() -> Fraction:
    p = _probs(BASE_WEIGHTS)
    out = Fraction(1)
    for r in TOKEN_REELS:
        out *= 1 - (1 - p[r][TOKEN]) ** ROWS
    return out


def vault_table() -> list[dict[str, Any]]:
    total = sum(w for _, _, w in VAULT)
    return [{"prize": label, "mult": prize if isinstance(prize, int) else None,
             "jackpot": None if isinstance(prize, int) else prize, "chance": float(Fraction(w, total))}
            for label, prize, w in VAULT]


@lru_cache(maxsize=None)
def exact_rtp() -> dict[str, Fraction]:
    """Long-run return as a fraction of the stake, by part.

    Free spins: each free spin is worth FREE_MULT x (line + scatter EV on the free reels) and adds
    `retrigger` more spins on average, so a trigger is worth n / (1 - retrigger) spins (the 100-spin
    cap is ignored here; it can only lower the free-spin part, by far less than 0.01%).
    Jackpots return every contribution in the long run (plus the house seeds), so their part is
    JACKPOT_RATE; the vault table's fixed prizes are exact.
    """
    lines = _line_ev(False)
    scatter = _scatter_ev(False)
    per_free_spin = FREE_MULT * (_line_ev(True) + _scatter_ev(True))
    retrigger = _spins_ev(True)
    expected_spins = _spins_ev(False) / (1 - retrigger)
    free = expected_spins * per_free_spin
    total_w = sum(w for _, _, w in VAULT)
    vault_fixed = p_vault() * sum((Fraction(prize * w, total_w) for _, prize, w in VAULT if isinstance(prize, int)), Fraction(0))
    out = {"lines": lines, "scatter": scatter, "free_spins": free, "vault": vault_fixed,
           "jackpots": JACKPOT_RATE, "p_free_spins": sum(scatter_distribution(False)[3:]), "p_vault": p_vault(),
           "expected_free_spins": expected_spins}
    out["base_game"] = lines + scatter + free + vault_fixed
    out["total"] = out["base_game"] + JACKPOT_RATE
    return out


def rules() -> dict[str, Any]:
    """Everything the client shows in the pay table and jackpot rules (no secrets: all published)."""
    rtp = exact_rtp()
    return {
        "game": GAME_ID, "name": NAME, "reels": REELS, "rows": ROWS,
        "lines": LINE_OPTIONS, "line_bets": LINE_BETS, "max_stake": MAX_STAKE,
        "paylines": [list(p) for p in PAYLINES],
        "symbols": [{"id": s, "name": NAMES[s]} for s in SYMBOLS],
        "pays": {s: {str(k): v for k, v in t.items()} for s, t in PAYS.items()},
        "scatter_pays": {str(k): v for k, v in SCATTER_PAYS.items()},
        "free_spins": {str(k): v for k, v in FREE_SPINS.items()}, "free_mult": FREE_MULT, "free_cap": FREE_CAP,
        "vault": vault_table(),
        "jackpots": {tier: {"seed": seed, "contribution": float(rate)} for tier, (_, seed, rate) in JACKPOTS.items()},
        "rtp": {"total": round(float(rtp["total"]) * 100, 2), "base_game": round(float(rtp["base_game"]) * 100, 2),
                "jackpots": round(float(JACKPOT_RATE) * 100, 2)},
        "odds": {"free_spins": round(1 / float(rtp["p_free_spins"])), "vault": round(1 / float(rtp["p_vault"]))},
    }
