"""EDUCATIONAL CALIBRATION FIXTURE — NOT A LIVE TRADING STRATEGY.

Purpose:
- Pure Python 3.11+ stdlib textbook SMA + Internal Bar Strength (IBS) demo used
  strictly to verify and calibrate your local `audit_engine.py`, `risk_cage.py`,
  and paper-mode bookkeeping pipeline.
- Runs exclusively on deterministic synthetic bars offline (`load_market_data()`).
- Permanently marked `IS_CALIBRATION_FIXTURE = True` and `AI_EXECUTION = False`.
  `execution/risk_cage.py` hard-blocks calibration fixtures from live mode forever.
- Makes ZERO performance claims and is NOT investment advice or a live trading bot.
"""

from __future__ import annotations

import argparse
from datetime import date, timedelta
import json
import math
import random
from typing import Any

BANNER = "EDUCATIONAL CALIBRATION FIXTURE — NOT A LIVE TRADING STRATEGY"
AI_EXECUTION = False
IS_CALIBRATION_FIXTURE = True
INSTRUMENT_TYPE = "SPOT"
DEFAULT_SLIPPAGE_BPS = 2.5
DEFAULT_COMMISSION_BPS = 0.5
DEFAULT_PARAMS: dict[str, Any] = {
    "sma_window": 20,
    "ibs_entry_max": 0.25,
    "ibs_exit_min": 0.75,
}


def generate_synthetic_calibration_bars(n_bars: int = 400, seed: int = 42) -> list[dict[str, Any]]:
    """Generate deterministic synthetic OHLCV bars solely for offline pipeline calibration."""
    rng = random.Random(seed)
    price = 100.0
    cur_date = date(2024, 1, 2)
    bars: list[dict[str, Any]] = []
    while len(bars) < n_bars:
        if cur_date.weekday() < 5:
            drift = 0.00025
            shock = rng.gauss(0.0, 0.009)
            open_p = price
            close_p = max(1.0, open_p * math.exp(drift + shock))
            hi = max(open_p, close_p) * (1.0 + abs(rng.gauss(0.003, 0.002)))
            lo = min(open_p, close_p) * (1.0 - abs(rng.gauss(0.003, 0.002)))
            lo = max(0.5, lo)
            bars.append(
                {
                    "date": cur_date.isoformat(),
                    "open": round(open_p, 4),
                    "high": round(hi, 4),
                    "low": round(lo, 4),
                    "close": round(close_p, 4),
                    "volume": round(1_000_000.0 * (0.7 + rng.random() * 0.6), 0),
                }
            )
            price = close_p
        cur_date += timedelta(days=1)
    return bars


def load_market_data() -> list[dict[str, Any]]:
    """Return synthetic calibration bars (offline, zero network calls)."""
    return generate_synthetic_calibration_bars(n_bars=400, seed=42)


def compute_signals(bars: list[dict[str, Any]], params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Compute strictly causal 3-rule SMA + IBS signals (`.shift(1)` equivalent).

    Rules (3 total):
    1. Regime filter: previous close > SMA(sma_window) using bars up to `t - 1`.
    2. Entry trigger: previous IBS = (close - low) / (high - low) <= ibs_entry_max.
    3. Exit trigger: previous IBS >= ibs_exit_min (or previous close <= SMA).
    """
    p = {**DEFAULT_PARAMS, **(params or {})}
    win = max(2, int(p["sma_window"]))
    entry_max = float(p["ibs_entry_max"])
    exit_min = float(p["ibs_exit_min"])

    closes: list[float] = []
    out: list[dict[str, Any]] = []
    in_pos = 0.0
    prev_raw_target = 0.0

    for i, bar in enumerate(bars):
        # Strictly causal: weight held over bar `i` comes solely from signal decided at bar `i - 1`.
        weight_today = prev_raw_target
        c = float(bar["close"])
        h = float(bar["high"])
        lo = float(bar["low"])
        closes.append(c)

        raw_ibs: float | None = None
        raw_sma: float | None = None
        if h > lo:
            raw_ibs = (c - lo) / (h - lo)
        if len(closes) >= win:
            raw_sma = sum(closes[-win:]) / win

        # Update decision for bar `i + 1` using information available at close of bar `i`.
        if raw_sma is not None and raw_ibs is not None:
            if in_pos == 0.0 and c > raw_sma and raw_ibs <= entry_max:
                in_pos = 1.0
            elif in_pos == 1.0 and (raw_ibs >= exit_min or c <= raw_sma):
                in_pos = 0.0
        prev_raw_target = in_pos

        out.append(
            {
                "date": str(bar["date"]),
                "raw_ibs": round(raw_ibs, 6) if raw_ibs is not None else None,
                "raw_sma": round(raw_sma, 6) if raw_sma is not None else None,
                "raw_signal": in_pos,
                "weight": weight_today,
            }
        )
    return out


def run_backtest(
    bars: list[dict[str, Any]],
    *,
    params: dict[str, Any] | None = None,
    slippage_bps: float = DEFAULT_SLIPPAGE_BPS,
    commission_bps: float = DEFAULT_COMMISSION_BPS,
    initial_capital: float = 10000.0,
) -> dict[str, Any]:
    """Run deterministic paper-only calibration backtest with mandatory friction-floor guards."""
    if float(slippage_bps) < 2.0:
        raise ValueError(f"Spot slippage_bps must be >= 2.0 bps (got {slippage_bps}).")
    if float(commission_bps) < 0.0:
        raise ValueError(f"commission_bps must be >= 0.0 bps (got {commission_bps}).")
    if float(initial_capital) <= 0.0:
        raise ValueError(f"initial_capital must be > 0 (got {initial_capital}).")

    if not bars:
        return {
            "banner": BANNER,
            "is_calibration_fixture": True,
            "ai_execution": False,
            "daily_returns": [],
            "gross_exposure": [],
            "trades": [],
            "final_equity": float(initial_capital),
        }

    sigs = compute_signals(bars, params)
    cost_rate = (float(slippage_bps) + float(commission_bps)) / 10_000.0
    equity = float(initial_capital)
    prev_w = 0.0
    daily_returns: list[float] = []
    gross_exposure: list[float] = []
    trades: list[dict[str, Any]] = []
    entry_eq = 0.0
    entry_date = ""

    for i in range(1, len(bars)):
        prev_c = float(bars[i - 1]["close"])
        cur_c = float(bars[i]["close"])
        w = float(sigs[i]["weight"])
        turnover = abs(w - prev_w)
        tx_cost = turnover * cost_rate
        bar_ret = (cur_c / prev_c) - 1.0 if prev_c > 0 else 0.0
        net_ret = w * bar_ret - tx_cost
        equity *= max(1e-9, 1.0 + net_ret)
        daily_returns.append(net_ret)
        gross_exposure.append(abs(w))

        if prev_w == 0.0 and w > 0.0:
            entry_eq = equity
            entry_date = str(bars[i]["date"])
        elif prev_w > 0.0 and w == 0.0 and entry_eq > 0.0:
            trades.append(
                {
                    "entry_date": entry_date,
                    "exit_date": str(bars[i]["date"]),
                    "net_pnl": round(equity - entry_eq, 4),
                    "return_pct": round((equity / entry_eq - 1.0) * 100.0, 4),
                }
            )
            entry_eq = 0.0
        prev_w = w

    return {
        "banner": BANNER,
        "is_calibration_fixture": True,
        "ai_execution": False,
        "paper_only": True,
        "slippage_bps_per_side": float(slippage_bps),
        "commission_bps_per_side": float(commission_bps),
        "daily_returns": daily_returns,
        "gross_exposure": gross_exposure,
        "trades": trades,
        "final_equity": round(equity, 2),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=BANNER)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    bars = load_market_data()
    res = run_backtest(bars)
    summary = {
        "banner": BANNER,
        "is_calibration_fixture": True,
        "ai_execution": False,
        "bars": len(bars),
        "trades_count": len(res["trades"]),
        "final_equity": res["final_equity"],
    }
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
