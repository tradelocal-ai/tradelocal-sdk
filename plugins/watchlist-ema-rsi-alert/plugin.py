"""TradeLocal.ai Starter Alert Plugin: Watchlist EMA Cross + RSI Filter."""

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


def _rsi(values: list[float], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    if len(values) <= period or period < 1:
        return out
    gains = [0.0] * len(values)
    losses = [0.0] * len(values)
    for i in range(1, len(values)):
        diff = values[i] - values[i - 1]
        if diff > 0:
            gains[i] = diff
        elif diff < 0:
            losses[i] = -diff
    avg_gain = sum(gains[1 : period + 1]) / period
    avg_loss = sum(losses[1 : period + 1]) / period
    if avg_loss == 0.0 and avg_gain == 0.0:
        out[period] = 50.0
    elif avg_loss == 0.0:
        out[period] = 100.0
    else:
        out[period] = 100.0 - (100.0 / (1.0 + avg_gain / avg_loss))
    for i in range(period + 1, len(values)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        if avg_loss == 0.0 and avg_gain == 0.0:
            out[i] = 50.0
        elif avg_loss == 0.0:
            out[i] = 100.0
        else:
            out[i] = 100.0 - (100.0 / (1.0 + avg_gain / avg_loss))
    return out


def build_webhook_payloads(event: dict[str, Any]) -> dict[str, dict[str, Any]]:
    symbol = str(event.get("symbol") or "SYM")
    timeframe = str(event.get("timeframe") or "1H")
    price_val = event.get("price")
    price = f"{float(price_val):.2f}" if price_val is not None else "—"
    reason = str(event.get("reason") or "alert_triggered")
    ts = str(event.get("ts_utc") or "")
    text = f"[TradeLocal] {symbol} ({timeframe}) {reason} @ {price} {ts}".strip()
    return {
        "discord": {
            "content": text,
            "embeds": [
                {
                    "title": f"{symbol} · {timeframe}",
                    "description": reason,
                    "fields": [
                        {"name": "Price", "value": price, "inline": True},
                        {"name": "Time (UTC)", "value": ts or "latest", "inline": True},
                    ],
                }
            ],
        },
        "slack": {"text": text},
        "telegram": {"text": text, "disable_web_page_preview": True},
        "ntfy": {"topic": "tradelocal-alerts", "title": f"{symbol} {timeframe}", "message": text},
    }


def evaluate_alert(_ctx: Any, payload: dict[str, Any]) -> dict[str, Any]:
    bars = payload.get("bars") or []
    params = dict(payload.get("params") or {})
    slow_len = max(3, int(params.get("slow_period", 21)))
    fast_len = max(2, min(slow_len - 1, int(params.get("fast_period", 9))))
    rsi_len = max(2, int(params.get("period", 14)))
    if len(bars) < max(slow_len, rsi_len) + 2:
        return {"triggered": False, "reason": "insufficient_bars"}

    closes = [float(b["close"]) for b in bars]
    fast = _ema(closes, fast_len)
    slow = _ema(closes, slow_len)
    rsi_vals = _rsi(closes, rsi_len)
    last = len(bars) - 1
    if fast[last - 1] is None or slow[last - 1] is None or fast[last] is None or slow[last] is None or rsi_vals[last] is None:
        return {"triggered": False, "reason": "warmup"}

    direction = str(params.get("direction") or "cross_over")
    if direction == "cross_under":
        crossed = fast[last - 1] >= slow[last - 1] and fast[last] < slow[last]
        rsi_ok = rsi_vals[last] <= float(params.get("rsi_min", 50)) and rsi_vals[last] >= 100.0 - float(params.get("rsi_max", 78))
    else:
        crossed = fast[last - 1] <= slow[last - 1] and fast[last] > slow[last]
        rsi_ok = float(params.get("rsi_min", 50)) <= rsi_vals[last] <= float(params.get("rsi_max", 78))

    triggered = bool(crossed and rsi_ok)
    symbol = str(payload.get("symbol") or "SYM")
    timeframe = str(payload.get("timeframe") or "1H")
    bar_ts = str(bars[last].get("ts_utc") or bars[last].get("time") or last)
    reason = f"ema_{fast_len}_{slow_len}_{direction}_rsi_{rsi_vals[last]:.1f}" if triggered else "no_trigger"
    return {
        "triggered": triggered,
        "reason": reason,
        "price": closes[last],
        "metric_value": round(float(rsi_vals[last]), 2),
        "dedupe_key": f"{symbol}:{timeframe}:{direction}:{bar_ts}",
    }


def register(ctx: Any) -> None:
    ctx.register_hook(
        "alert",
        {
            "id": "watchlist-ema-rsi-alert",
            "name": "Watchlist EMA Cross + RSI Alert",
            "evaluate_alert": evaluate_alert,
            "build_webhook_payloads": build_webhook_payloads,
            "default_params": {
                "fast_period": 9,
                "slow_period": 21,
                "period": 14,
                "rsi_min": 50,
                "rsi_max": 78,
                "direction": "cross_over",
            },
        },
    )
