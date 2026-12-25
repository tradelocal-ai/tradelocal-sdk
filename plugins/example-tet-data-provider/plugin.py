"""MIT Reference TET (`transform_query -> extract_raw -> normalize_records`) Data Provider Plugin.

Follows the OpenBB-V5 inspired 3-stage Transform-Extract-Transform (TET) contract:
1. `transform_query(...)` — validates & normalizes symbol, timeframe, limit, and `as_of_ts_utc`.
2. `extract_raw(query, ctx=None)` — fetches raw vendor records (offline deterministic fixture by
   default; when customizing for an external API, set `"network": true`, declare exact
   `"allowed_hosts"`, and call ONLY `ctx.http_get(url)`).
3. `normalize_records(raw_records, query)` — maps raw payloads into canonical TradeLocal OHLCV bars,
   validates OHLC bounds, deduplicates & sorts chronologically, and enforces strict
   `bar["ts_utc"] <= query["as_of_ts_utc"]` anti-lookahead hygiene.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import math
from typing import Any

PROVIDER_ID = "example-tet-data-provider"
CONTRACT_VERSION = "tet_v1"

TIMEFRAME_SECONDS: dict[str, int] = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1H": 3600,
    "4H": 14400,
    "1D": 86400,
}

DEFAULT_ANCHOR_EPOCH_SEC = 1766188800  # 2025-12-20T00:00:00Z


def _normalize_as_of_ts_utc(raw: str | int | float | None) -> str | None:
    """Normalize an optional ISO-8601 string or epoch sec/ms cutoff to `YYYY-MM-DDTHH:MM:SSZ`."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        if not math.isfinite(val) or val <= 0:
            raise ValueError(f"Invalid numeric as_of_ts_utc: {raw!r}")
        sec = val / 1000.0 if val >= 1e12 else val
        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    text = str(raw).strip()
    if not text:
        return None
    if text.isdigit():
        num = float(text)
        sec = num / 1000.0 if num >= 1e12 else num
        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if len(text) == 10 and text[4:5] == "-" and text[7:8] == "-":
        return f"{text}T23:59:59Z"
    dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def transform_query(
    symbol: str,
    timeframe: str = "1H",
    limit: int = 120,
    *,
    as_of_ts_utc: str | int | float | None = None,
    **_extra: Any,
) -> dict[str, Any]:
    """Stage 1 (Transform): Validate and canonicalize query parameters."""
    clean_symbol = str(symbol or "").strip().upper()
    if not clean_symbol:
        raise ValueError("symbol must be a non-empty ticker string.")

    tf_raw = str(timeframe or "1H").strip()
    tf_lookup = {k.lower(): k for k in TIMEFRAME_SECONDS}
    clean_tf = tf_lookup.get(tf_raw.lower())
    if not clean_tf:
        raise ValueError(f"Unsupported timeframe {timeframe!r}. Allowed: {', '.join(TIMEFRAME_SECONDS)}")

    try:
        clean_limit = int(limit)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"limit must be an integer, got {limit!r}") from exc
    clean_limit = max(1, min(500, clean_limit))

    norm_as_of = _normalize_as_of_ts_utc(as_of_ts_utc)
    return {
        "provider": PROVIDER_ID,
        "contract": CONTRACT_VERSION,
        "symbol": clean_symbol,
        "timeframe": clean_tf,
        "step_seconds": TIMEFRAME_SECONDS[clean_tf],
        "limit": clean_limit,
        "as_of_ts_utc": norm_as_of,
    }


def extract_raw(query: dict[str, Any], ctx: Any = None) -> list[dict[str, Any]]:
    """Stage 2 (Extract): Produce raw provider records deterministically offline (or mockable in tests).

    To adapt this template for a live HTTPS API:
    1. Set `"network": true` and exact `"allowed_hosts": ["api.vendor.example"]` in `manifest.json`.
    2. Read optional keys with `ctx.get_secret("MY_VENDOR_API_KEY")` (never hardcode keys).
    3. Fetch bytes strictly through `ctx.http_get(url)` so Airplane Mode stays enforced.
    """
    _ = ctx
    symbol = str(query["symbol"])
    step_sec = int(query["step_seconds"])
    # Generate a slightly wider deterministic window so `as_of_ts_utc` filtering is testable.
    sample_count = max(int(query["limit"]) + 24, 144)

    seed_int = int(hashlib.sha256(symbol.encode("utf-8")).hexdigest()[:8], 16)
    base_price = 50.0 + (seed_int % 450)
    phase = (seed_int % 360) * (math.pi / 180.0)

    raw_rows: list[dict[str, Any]] = []
    prev_close = base_price
    for i in range(sample_count):
        ts_sec = DEFAULT_ANCHOR_EPOCH_SEC + i * step_sec
        drift = i * 0.06
        osc = math.sin(phase + i / 5.5) * 2.1
        open_px = round(prev_close, 4)
        close_px = round(max(1.0, base_price + drift + osc), 4)
        wick_up = 0.45 + abs(math.cos(phase + i)) * 0.35
        wick_dn = 0.45 + abs(math.sin(phase + i)) * 0.35
        high_px = round(max(open_px, close_px) + wick_up, 4)
        low_px = round(max(0.5, min(open_px, close_px) - wick_dn), 4)
        vol = round(850.0 + ((seed_int + i * 97) % 1400), 2)
        raw_rows.append(
            {
                "raw_ts_ms": ts_sec * 1000,
                "o": open_px,
                "h": high_px,
                "l": low_px,
                "c": close_px,
                "v": vol,
                "source": PROVIDER_ID,
            }
        )
        prev_close = close_px
    return raw_rows


def normalize_records(raw_records: list[dict[str, Any]], query: dict[str, Any]) -> list[dict[str, Any]]:
    """Stage 3 (Transform): Normalize raw rows to canonical TradeLocal OHLCV with as_of_ts_utc hygiene."""
    cutoff_iso: str | None = query.get("as_of_ts_utc")
    symbol = str(query["symbol"])
    timeframe = str(query["timeframe"])
    limit = int(query["limit"])

    dedup: dict[int, dict[str, Any]] = {}
    for row in raw_records or []:
        if not isinstance(row, dict):
            continue
        raw_ms = row.get("raw_ts_ms", row.get("time"))
        if raw_ms is None:
            continue
        ts_num = float(raw_ms)
        if not math.isfinite(ts_num) or ts_num <= 0:
            continue
        ts_ms = int(ts_num if ts_num >= 1e12 else ts_num * 1000.0)
        ts_utc = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        # Strict anti-lookahead guard: never emit bars strictly after `as_of_ts_utc`.
        if cutoff_iso is not None and ts_utc > cutoff_iso:
            continue

        o = float(row.get("o", row.get("open", 0.0)))
        h = float(row.get("h", row.get("high", 0.0)))
        l = float(row.get("l", row.get("low", 0.0)))
        c = float(row.get("c", row.get("close", 0.0)))
        v = max(0.0, float(row.get("v", row.get("volume", 0.0))))
        if not all(math.isfinite(x) for x in (o, h, l, c, v)):
            continue

        high_clamped = max(h, o, c, l)
        low_clamped = min(l, o, c, h)
        dedup[ts_ms] = {
            "time": ts_ms,
            "ts_utc": ts_utc,
            "open": round(o, 6),
            "high": round(high_clamped, 6),
            "low": round(low_clamped, 6),
            "close": round(c, 6),
            "volume": round(v, 4),
            "symbol": symbol,
            "timeframe": timeframe,
            "provider": PROVIDER_ID,
            "as_of_ts_utc": cutoff_iso or ts_utc,
        }

    ordered = [dedup[k] for k in sorted(dedup.keys())]
    return ordered[-limit:]


def fetch_ohlcv(
    *,
    symbol: str,
    timeframe: str = "1H",
    limit: int = 120,
    as_of_ts_utc: str | int | float | None = None,
    ctx: Any = None,
    **extra: Any,
) -> list[dict[str, Any]]:
    """Execute the full TET pipeline (`transform_query -> extract_raw -> normalize_records`)."""
    query = transform_query(
        symbol=symbol,
        timeframe=timeframe,
        limit=limit,
        as_of_ts_utc=as_of_ts_utc,
        **extra,
    )
    raw_rows = extract_raw(query, ctx=ctx)
    return normalize_records(raw_rows, query)


def register(ctx: Any) -> None:
    """Register the TET data provider hook and a read-only diagnostic endpoint."""
    ctx.register_hook(
        "data",
        {
            "id": PROVIDER_ID,
            "name": "TET Data Provider Reference (Offline Sample)",
            "contract": CONTRACT_VERSION,
            "markets": ["crypto", "equities", "futures"],
            "sample_symbols": ["BTC-USD", "AAPL", "NQ=F"],
            "transform_query": transform_query,
            "extract_raw": lambda q: extract_raw(q, ctx=ctx),
            "normalize_records": normalize_records,
            "fetch_ohlcv": lambda symbol, timeframe="1H", limit=120, as_of_ts_utc=None: fetch_ohlcv(
                symbol=symbol,
                timeframe=timeframe,
                limit=limit,
                as_of_ts_utc=as_of_ts_utc,
                ctx=ctx,
            ),
        },
    )

    def handle_bars(query_params: dict[str, list[str]], _body: dict[str, Any]) -> dict[str, Any]:
        sym = (query_params.get("symbol") or ["BTC-USD"])[0]
        tf = (query_params.get("timeframe") or ["1H"])[0]
        lim = int((query_params.get("limit") or ["20"])[0])
        as_of = (query_params.get("as_of_ts_utc") or [None])[0]
        q = transform_query(symbol=sym, timeframe=tf, limit=lim, as_of_ts_utc=as_of)
        bars = normalize_records(extract_raw(q, ctx=ctx), q)
        return {
            "provider": PROVIDER_ID,
            "contract": CONTRACT_VERSION,
            "query": q,
            "count": len(bars),
            "bars": bars,
        }

    ctx.register_api("GET", "/bars", handle_bars)
