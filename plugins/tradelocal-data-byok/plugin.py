"""Optional Free-Key BYOK Market Data Plugin (Strict Plugin-Scoped Allowlist).

All keys are read exclusively from environment variables or gitignored
data/secrets.local.json (never from trading.db). All outbound calls route
strictly through ctx.http_get().
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
from typing import Any
from urllib.parse import quote, urlencode

from core.secrets import get_secret_value


def register(ctx: Any) -> None:
    def fetch_alpaca(*, symbol: str, timeframe: str = "1D", limit: int = 200) -> list[dict[str, Any]]:
        api_key, _ = get_secret_value("ALPACA_API_KEY", db_path=ctx.db_path)
        api_secret, _ = get_secret_value("ALPACA_API_SECRET", db_path=ctx.db_path)
        if not api_key or not api_secret:
            raise ValueError("Configure ALPACA_API_KEY & ALPACA_API_SECRET in Plugins -> Data Providers first.")
        tf_map = {"1m": "1Min", "5m": "5Min", "15m": "15Min", "1H": "1Hour", "4H": "4Hour", "1D": "1Day"}
        tf = tf_map.get(timeframe, "1Day")
        start_dt = (datetime.now(timezone.utc) - timedelta(days=365 if tf == "1Day" else 30)).strftime("%Y-%m-%dT%H:%M:%SZ")
        end_dt = (datetime.now(timezone.utc) - timedelta(minutes=16)).strftime("%Y-%m-%dT%H:%M:%SZ")
        qs = urlencode({"timeframe": tf, "start": start_dt, "end": end_dt, "limit": max(10, min(1000, int(limit))), "adjustment": "split"})
        url = f"https://data.alpaca.markets/v2/stocks/{quote(symbol.upper())}/bars?{qs}"
        payload = json.loads(
            ctx.http_get(
                url,
                headers={"APCA-API-KEY-ID": api_key, "APCA-API-SECRET-KEY": api_secret},
                timeout=15.0,
            ).decode("utf-8")
        )
        bars = [
            {
                "ts_utc": str(b["t"])[:19] + "Z" if not str(b["t"]).endswith("Z") else str(b["t"]),
                "open": float(b["o"]),
                "high": float(b["h"]),
                "low": float(b["l"]),
                "close": float(b["c"]),
                "volume": float(b.get("v", 0.0)),
            }
            for b in (payload.get("bars") or [])
            if isinstance(b, dict)
        ]
        bars.sort(key=lambda b: b["ts_utc"])
        return bars

    def fetch_tiingo(*, symbol: str, timeframe: str = "1D", limit: int = 250) -> list[dict[str, Any]]:
        api_key, _ = get_secret_value("TIINGO_API_KEY", db_path=ctx.db_path)
        if not api_key:
            raise ValueError("Configure TIINGO_API_KEY in Plugins -> Data Providers first.")
        start_d = (datetime.now(timezone.utc) - timedelta(days=max(90, int(limit) * 2))).strftime("%Y-%m-%d")
        url = f"https://api.tiingo.com/tiingo/daily/{quote(symbol.upper())}/prices?startDate={start_d}&format=json"
        rows = json.loads(ctx.http_get(url, headers={"Authorization": f"Token {api_key}"}, timeout=15.0).decode("utf-8"))
        bars = [
            {
                "ts_utc": str(r["date"])[:10] + "T00:00:00Z",
                "open": float(r.get("adjOpen") or r["open"]),
                "high": float(r.get("adjHigh") or r["high"]),
                "low": float(r.get("adjLow") or r["low"]),
                "close": float(r.get("adjClose") or r["close"]),
                "volume": float(r.get("adjVolume") or r.get("volume", 0.0)),
            }
            for r in (rows if isinstance(rows, list) else [])
            if isinstance(r, dict) and r.get("date")
        ]
        bars.sort(key=lambda b: b["ts_utc"])
        return bars[-int(limit) :]

    ctx.register_hook(
        "data_provider",
        {
            "id": "alpaca-byok",
            "name": "Alpaca Market Data (Free BYOK — Stocks & ETFs)",
            "markets": ["stocks", "etfs"],
            "asset_classes": ["stocks_etfs"],
            "requires_api_key": True,
            "sample_symbols": ["SPY", "QQQ", "NVDA", "AAPL"],
            "fetch_ohlcv": fetch_alpaca,
        },
    )
    ctx.register_hook(
        "data_provider",
        {
            "id": "tiingo-byok",
            "name": "Tiingo Starter (Free BYOK — 30yr Daily EOD)",
            "markets": ["stocks", "etfs"],
            "asset_classes": ["stocks_etfs"],
            "requires_api_key": True,
            "sample_symbols": ["SPY", "QQQ", "AAPL", "MSFT"],
            "fetch_ohlcv": fetch_tiingo,
        },
    )
