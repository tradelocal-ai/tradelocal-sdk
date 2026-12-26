"""TradeLocal.ai Starter Scanner: Momentum Regime Scanner (50–10,000 symbols)."""

from __future__ import annotations

from typing import Any


def _ema_last(closes: list[float], period: int = 20) -> float | None:
    if len(closes) < period or period < 1:
        return None
    val = sum(closes[:period]) / period
    k = 2.0 / (period + 1)
    for c in closes[period:]:
        val = c * k + val * (1.0 - k)
    return val


def _rsi_last(closes: list[float], period: int = 14) -> float | None:
    n = len(closes)
    if n <= period or period < 1:
        return None
    g_sum = 0.0
    l_sum = 0.0
    for i in range(1, period + 1):
        d = closes[i] - closes[i - 1]
        if d > 0.0:
            g_sum += d
        elif d < 0.0:
            l_sum += -d
    avg_g = g_sum / period
    avg_l = l_sum / period
    for i in range(period + 1, n):
        d = closes[i] - closes[i - 1]
        avg_g = (avg_g * (period - 1) + (d if d > 0.0 else 0.0)) / period
        avg_l = (avg_l * (period - 1) + (-d if d < 0.0 else 0.0)) / period
    if avg_g == 0.0 and avg_l == 0.0:
        return 50.0
    if avg_l == 0.0:
        return 100.0
    return 100.0 - (100.0 / (1.0 + avg_g / avg_l))


def score_symbol(symbol: str, bars: list[dict[str, Any]], params: dict[str, Any] | None = None) -> dict[str, Any] | None:
    if len(bars) < 21:
        return None
    p = params or {}
    closes = [float(b["close"]) for b in bars]
    close = closes[-1]
    prev_close = closes[-2] or 1.0
    ema20 = _ema_last(closes, 20)
    rsi14 = _rsi_last(closes, 14)
    if ema20 is None or rsi14 is None:
        return None

    vol_window = [float(b.get("volume", 0.0)) for b in bars[-21:-1]]
    avg_vol = sum(vol_window) / len(vol_window) if vol_window else 0.0
    vol = float(bars[-1].get("volume", 0.0))
    rvol = (vol / avg_vol) if avg_vol > 0.0 else 1.0

    if close <= ema20 or rsi14 < float(p.get("rsi_min", 50.0)) or rvol < float(p.get("min_rvol", 1.0)):
        return None

    change_pct = ((close - prev_close) / prev_close) * 100.0
    ema_dist_pct = ((close - ema20) / ema20) * 100.0
    score = round(ema_dist_pct * 2.0 + (rsi14 - 50.0) * 0.4 + rvol * 5.0, 2)
    return {
        "symbol": symbol,
        "match": True,
        "score": score,
        "change_pct": round(change_pct, 2),
        "last_close": close,
        "volume": vol,
        "signal_label": "Momentum + RVOL" if rvol >= 1.5 else "Trend Regime",
        "metrics": {
            "ema_20": round(ema20, 4),
            "rsi_14": round(rsi14, 2),
            "rvol": round(rvol, 2),
            "dollar_volume": round(close * vol, 2),
        },
    }


def evaluate_scanner_batch(
    _ctx: Any,
    symbol_bars_map: dict[str, list[dict[str, Any]]],
    params: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    rows = [r for sym, sb in symbol_bars_map.items() if (r := score_symbol(sym, sb, params)) is not None]
    rows.sort(key=lambda r: (-float(r["score"]), str(r["symbol"])))
    return rows


def register(ctx: Any) -> None:
    ctx.register_hook(
        "scanner",
        {
            "id": "momentum-regime-scanner",
            "name": "Momentum Regime Scanner",
            "score_symbol": score_symbol,
            "evaluate_scanner_batch": evaluate_scanner_batch,
        },
    )
