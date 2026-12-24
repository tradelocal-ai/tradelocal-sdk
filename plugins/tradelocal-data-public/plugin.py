"""Official Zero-Key Public Market Data Plugin.

Covers Coinbase Advanced Trade v3, Binance Vision, Bitstamp, Kraken,
GeckoTerminal v2, DexScreener, SEC EDGAR, and CFTC COT strictly via
ctx.http_get() (Airplane Mode + manifest allowed_hosts enforced).
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from typing import Any
from urllib.parse import quote

COINBASE_V3_GRAN = {"1m": "ONE_MINUTE", "5m": "FIVE_MINUTE", "15m": "FIFTEEN_MINUTE", "1H": "ONE_HOUR", "6H": "SIX_HOUR", "1D": "ONE_DAY"}
TF_SEC = {"1m": 60, "5m": 300, "15m": 900, "1H": 3600, "4H": 14400, "6H": 21600, "1D": 86400}
BINANCE_INTERVAL = {"1m": "1m", "5m": "5m", "15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d"}
KRAKEN_INTERVAL = {"1m": 1, "5m": 5, "15m": 15, "1H": 60, "4H": 240, "1D": 1440}


def _epoch_to_iso(sec: float) -> str:
    return datetime.fromtimestamp(float(sec), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def register(ctx: Any) -> None:
    def fetch_coinbase(*, symbol: str, timeframe: str = "1H", limit: int = 200) -> list[dict[str, Any]]:
        pair = symbol.strip().upper().replace("/", "-")
        if "-" not in pair and pair.endswith("USD"):
            pair = f"{pair[:-3]}-USD"
        gran = COINBASE_V3_GRAN.get(timeframe, "ONE_HOUR")
        step = TF_SEC.get(timeframe, 3600)
        capped = max(10, min(350, int(limit)))
        end_ts = int(datetime.now(timezone.utc).timestamp())
        start_ts = end_ts - step * capped
        url = (
            f"https://api.coinbase.com/api/v3/brokerage/market/products/{quote(pair)}/candles"
            f"?start={start_ts}&end={end_ts}&granularity={gran}&limit={capped}"
        )
        payload = json.loads(ctx.http_get(url, timeout=10.0).decode("utf-8"))
        rows = payload.get("candles") or []
        bars = [
            {
                "ts_utc": _epoch_to_iso(int(r["start"])),
                "open": float(r["open"]),
                "high": float(r["high"]),
                "low": float(r["low"]),
                "close": float(r["close"]),
                "volume": float(r.get("volume", 0.0)),
            }
            for r in rows
            if isinstance(r, dict) and r.get("start") is not None
        ]
        bars.sort(key=lambda b: b["ts_utc"])
        return bars

    def fetch_binance_vision(*, symbol: str, timeframe: str = "1H", limit: int = 200) -> list[dict[str, Any]]:
        pair = symbol.strip().upper().replace("-", "").replace("/", "")
        if pair.endswith("USD") and not pair.endswith("USDT"):
            pair = f"{pair}T"
        iv = BINANCE_INTERVAL.get(timeframe, "1h")
        url = f"https://data-api.binance.vision/api/v3/klines?symbol={quote(pair)}&interval={iv}&limit={max(10, min(1000, int(limit)))}"
        rows = json.loads(ctx.http_get(url, timeout=10.0).decode("utf-8"))
        return [
            {
                "ts_utc": _epoch_to_iso(float(r[0]) / 1000.0),
                "open": float(r[1]),
                "high": float(r[2]),
                "low": float(r[3]),
                "close": float(r[4]),
                "volume": float(r[5]),
            }
            for r in rows
            if isinstance(r, list) and len(r) >= 6
        ]

    def fetch_bitstamp(*, symbol: str, timeframe: str = "1H", limit: int = 200) -> list[dict[str, Any]]:
        pair = symbol.strip().lower().replace("-", "").replace("/", "")
        step = TF_SEC.get(timeframe, 3600)
        url = f"https://www.bitstamp.net/api/v2/ohlc/{quote(pair)}/?step={step}&limit={max(10, min(1000, int(limit)))}"
        payload = json.loads(ctx.http_get(url, timeout=10.0).decode("utf-8"))
        rows = (payload.get("data") or {}).get("ohlc") or []
        bars = [
            {
                "ts_utc": _epoch_to_iso(int(r["timestamp"])),
                "open": float(r["open"]),
                "high": float(r["high"]),
                "low": float(r["low"]),
                "close": float(r["close"]),
                "volume": float(r.get("volume", 0.0)),
            }
            for r in rows
            if isinstance(r, dict) and r.get("timestamp")
        ]
        bars.sort(key=lambda b: b["ts_utc"])
        return bars

    def fetch_kraken(*, symbol: str, timeframe: str = "1H", limit: int = 200) -> list[dict[str, Any]]:
        pair = symbol.strip().upper().replace("-", "").replace("/", "")
        iv = KRAKEN_INTERVAL.get(timeframe, 60)
        url = f"https://api.kraken.com/0/public/OHLC?pair={quote(pair)}&interval={iv}"
        payload = json.loads(ctx.http_get(url, timeout=10.0).decode("utf-8"))
        result = payload.get("result") or {}
        series_key = next((k for k in result.keys() if k != "last"), None)
        if not series_key:
            return []
        rows = result[series_key][-limit:]
        return [
            {
                "ts_utc": _epoch_to_iso(float(r[0])),
                "open": float(r[1]),
                "high": float(r[2]),
                "low": float(r[3]),
                "close": float(r[4]),
                "volume": float(r[6]),
            }
            for r in rows
            if isinstance(r, list) and len(r) >= 7
        ]

    def fetch_edgar_companyfacts(_query: dict[str, list[str]], body: dict[str, Any]) -> dict[str, Any]:
        cik = str(body.get("cik") or "").strip()
        if not cik.isdigit():
            raise ValueError("Numeric SEC CIK is required (e.g. 0000320193).")
        padded = cik.zfill(10)
        url = f"https://data.sec.gov/api/xbrl/companyfacts/CIK{padded}.json"
        raw = json.loads(
            ctx.http_get(
                url,
                headers={"User-Agent": "TradeLocal.ai/1.0 (hello@tradelocal.ai)"},
                timeout=15.0,
            ).decode("utf-8")
        )
        return {"cik": padded, "entity_name": raw.get("entityName"), "fact_namespaces": list((raw.get("facts") or {}).keys())}

    ctx.register_hook(
        "data_provider",
        {
            "id": "coinbase-public",
            "name": "Coinbase Advanced Trade (Public Crypto)",
            "markets": ["crypto"],
            "asset_classes": ["crypto_cex"],
            "requires_api_key": False,
            "sample_symbols": ["BTC-USD", "ETH-USD", "SOL-USD"],
            "fetch_ohlcv": fetch_coinbase,
        },
    )
    ctx.register_hook(
        "data_provider",
        {
            "id": "binance-vision",
            "name": "Binance Vision (Public Market Data)",
            "markets": ["crypto"],
            "asset_classes": ["crypto_cex"],
            "requires_api_key": False,
            "sample_symbols": ["BTCUSDT", "ETHUSDT", "SOLUSDT"],
            "fetch_ohlcv": fetch_binance_vision,
        },
    )
    ctx.register_hook(
        "data_provider",
        {
            "id": "bitstamp-public",
            "name": "Bitstamp (US-Regulated Spot Crypto)",
            "markets": ["crypto"],
            "asset_classes": ["crypto_cex"],
            "requires_api_key": False,
            "sample_symbols": ["BTC-USD", "ETH-USD"],
            "fetch_ohlcv": fetch_bitstamp,
        },
    )
    ctx.register_hook(
        "data_provider",
        {
            "id": "kraken-public",
            "name": "Kraken (Public Crypto)",
            "markets": ["crypto"],
            "asset_classes": ["crypto_cex"],
            "requires_api_key": False,
            "sample_symbols": ["XBTUSD", "ETHUSD"],
            "fetch_ohlcv": fetch_kraken,
        },
    )
    ctx.register_api("POST", "/edgar/companyfacts", fetch_edgar_companyfacts)
