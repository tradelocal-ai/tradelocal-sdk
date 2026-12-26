"""TradeLocal.ai Starter Strategy: EMA Crossover + ATR Risk (Zero-Lookahead)."""

from __future__ import annotations

from typing import Any


def _ema(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    if len(values) < period or period < 1:
        return out
    seed = sum(values[:period]) / period
    out[period - 1] = seed
    k = 2.0 / (period + 1)
    prev = seed
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1.0 - k)
        out[i] = prev
    return out


def _atr(bars: list[dict[str, Any]], period: int = 14) -> list[float | None]:
    n = len(bars)
    out: list[float | None] = [None] * n
    if n < period or period < 1:
        return out
    trs: list[float] = []
    prev_close: float | None = None
    for b in bars:
        h = float(b["high"])
        l = float(b["low"])
        c = float(b["close"])
        hl = abs(h - l)
        if prev_close is None:
            trs.append(hl)
        else:
            trs.append(max(hl, abs(h - prev_close), abs(l - prev_close)))
        prev_close = c
    avg = sum(trs[:period]) / period
    out[period - 1] = avg
    for i in range(period, n):
        avg = (avg * (period - 1) + trs[i]) / period
        out[i] = avg
    return out


def generate_signal(_ctx: Any, bar_window: list[dict[str, Any]], params: dict[str, Any] | None = None) -> dict[str, Any] | None:
    p = params or {}
    slow_len = max(3, int(p.get("slow_ema", 21)))
    fast_len = max(2, min(slow_len - 1, int(p.get("fast_ema", 9))))
    atr_len = max(2, int(p.get("atr_period", 14)))
    if len(bar_window) < max(slow_len, atr_len) + 2:
        return None

    closes = [float(b["close"]) for b in bar_window]
    fast = _ema(closes, fast_len)
    slow = _ema(closes, slow_len)
    atr_vals = _atr(bar_window, atr_len)
    i = len(bar_window) - 1
    if fast[i - 1] is None or slow[i - 1] is None or fast[i] is None or slow[i] is None or atr_vals[i] is None:
        return None

    stop_dist = max(float(atr_vals[i]) * float(p.get("atr_stop_mult", 1.5)), 1e-6)
    reward_r = max(0.25, float(p.get("reward_r", 2.0)))
    close = closes[i]
    if fast[i - 1] <= slow[i - 1] and fast[i] > slow[i]:
        return {
            "action": "enter_long",
            "side": "long",
            "stop_price": round(close - stop_dist, 6),
            "target_price": round(close + stop_dist * reward_r, 6),
            "reason": "ema_bull_cross",
        }
    if fast[i - 1] >= slow[i - 1] and fast[i] < slow[i]:
        return {
            "action": "enter_short",
            "side": "short",
            "stop_price": round(close + stop_dist, 6),
            "target_price": round(close - stop_dist * reward_r, 6),
            "reason": "ema_bear_cross",
        }
    return None


def run_strategy(bars: list[dict[str, Any]], params: dict[str, Any] | None = None, _config: dict[str, Any] | None = None) -> dict[str, Any]:
    signals = [generate_signal(None, bars[: i + 1], params=params) for i in range(len(bars))]
    return {"signals": signals, "causal_verified": True}


def register(ctx: Any) -> None:
    ctx.register_hook(
        "strategy",
        {
            "id": "ema-crossover-atr-strategy",
            "name": "EMA Crossover + ATR Risk",
            "generate_signal": generate_signal,
            "run_strategy": run_strategy,
        },
    )
