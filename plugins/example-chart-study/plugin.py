"""Reference Tier B `chart_study` plugin: EMA / SMA Ribbon (MIT License)."""

from __future__ import annotations

from typing import Any


def _ema(closes: list[float], period: int) -> list[float | None]:
    if period < 1 or not closes:
        return [None] * len(closes)
    out: list[float | None] = [None] * len(closes)
    if len(closes) < period:
        return out
    seed = sum(closes[:period]) / period
    out[period - 1] = round(seed, 6)
    alpha = 2.0 / (period + 1.0)
    prev = seed
    for idx in range(period, len(closes)):
        prev = (closes[idx] * alpha) + (prev * (1.0 - alpha))
        out[idx] = round(prev, 6)
    return out


def _sma(closes: list[float], period: int) -> list[float | None]:
    if period < 1 or not closes:
        return [None] * len(closes)
    out: list[float | None] = [None] * len(closes)
    running = 0.0
    for idx, val in enumerate(closes):
        running += val
        if idx >= period:
            running -= closes[idx - period]
        if idx >= period - 1:
            out[idx] = round(running / period, 6)
    return out


def compute_ribbon(
    *,
    symbol: str,
    timeframe: str,
    candles: list[dict[str, Any]],
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute a three-line EMA/SMA ribbon aligned to input candle timestamps."""
    cfg = params or {}
    fast_len = max(2, int(cfg.get("fast_ema", 9)))
    mid_len = max(fast_len + 1, int(cfg.get("mid_ema", 21)))
    slow_len = max(mid_len + 1, int(cfg.get("slow_sma", 50)))

    closes = [float(bar.get("close", 0.0)) for bar in candles]
    times = [bar.get("ts_utc") or bar.get("time") for bar in candles]

    fast_vals = _ema(closes, fast_len)
    mid_vals = _ema(closes, mid_len)
    slow_vals = _sma(closes, slow_len)

    def _series(name: str, values: list[float | None], color: str) -> dict[str, Any]:
        points = [
            {"time": times[i], "value": values[i]}
            for i in range(len(values))
            if values[i] is not None
        ]
        return {"name": name, "color": color, "points": points}

    return {
        "study": "ema-sma-ribbon",
        "symbol": symbol,
        "timeframe": timeframe,
        "placement": "overlay",
        "series": [
            _series(f"EMA {fast_len}", fast_vals, "#E4E4E7"),
            _series(f"EMA {mid_len}", mid_vals, "#A1A1AA"),
            _series(f"SMA {slow_len}", slow_vals, "#52525B"),
        ],
    }


def register(ctx: Any) -> None:
    ctx.register_hook(
        "chart_study",
        {
            "id": "ema-sma-ribbon",
            "name": "EMA / SMA Ribbon",
            "placement": "overlay",
            "compute": compute_ribbon,
        },
    )
