"""Headless zero-knowledge Sync v3 client for TradeLocal.ai bots & VPS runners.

Guarantees:
- Pure Python 3.11+ standard library ONLY (zero runtime pip dependencies).
- Permanent `ai_execution: false` enforcement (refuses any payload/manifest with `ai_execution: true`).
- Client-side `TL-E2E-v1` encryption for all `full_vault` rows and `SYNC_R2` cold blobs.
- Hot/cold payload discipline: `plugin_summary:<plugin_id>` <= 4,096 B plaintext / <= 6,144 B wire,
  bulky memos/details/bundles offloaded to content-addressed cold blobs (`/api/sync/blobs`).
- Durable-state-only pushes: strips volatile MTM/price tick keys and skips unchanged hashes.
- Strict dust (< $1.00 USD), invalid closed-trade, and duplicate closing-fill suppression.
- Respects Airplane Mode (`airplane_mode=True` or `TRADELOCAL_AIRPLANE_MODE=1`).
- Never logs or leaks device tokens or E2E passphrases.
"""

from __future__ import annotations

import base64
from collections.abc import Callable
from datetime import datetime, timezone
import hashlib
import json
import math
import os
import re
from typing import Any
import urllib.error
import urllib.parse
import urllib.request
import uuid

from tradelocal_sdk.e2e_crypto import (
    decrypt_envelope,
    encrypt_envelope,
    is_valid_envelope,
    maybe_gunzip,
    maybe_gzip,
)

DEFAULT_RELAY_URL = "https://tradelocal.ai"
PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES = 4_096
PLUGIN_SUMMARY_MAX_WIRE_BYTES = 6_144
COLD_BLOB_MAX_BYTES = 4_000_000
COLD_BLOB_THRESHOLD_BYTES = 16_384
DUST_NOTIONAL_THRESHOLD_USD = 1.0
MAX_PUSH_BATCH_ROWS = 50
MAX_PUSH_BATCH_BYTES = 450 * 1024

VOLATILE_TICK_KEYS: frozenset[str] = frozenset(
    {
        "generated_at_utc",
        "captured_at_utc",
        "synced_from_desktop_utc",
        "exported_at_utc",
        "next_cycle_in_minutes",
        "next_cycle_countdown",
        "age_seconds",
        "age_minutes",
        "age_hours",
        "uptime_seconds",
        "current_price",
        "mark_price",
        "last_price",
        "unrealized_pnl",
        "unrealized_pnl_usd",
        "unrealized_r",
        "market_value",
        "notional_usd",
        "mtm_updated_at_utc",
        "live_mtm_updated_at_utc",
        "current_equity",
        "daily_pnl_usd",
        "intraday_curve",
        "mtm_curve",
        "price_updated_at_utc",
        "quote_ts_utc",
        "bid",
        "ask",
        "spread",
    }
)

_SUMMARY_STRIP_TICK_KEYS: frozenset[str] = frozenset(
    {
        "generated_at_utc",
        "synced_from_desktop_utc",
        "exported_at_utc",
        "next_cycle_in_minutes",
        "next_cycle_countdown",
        "age_seconds",
        "age_minutes",
        "age_hours",
        "uptime_seconds",
        "current_price",
        "mark_price",
        "last_price",
        "unrealized_pnl",
        "unrealized_pnl_usd",
        "unrealized_r",
        "mtm_updated_at_utc",
        "live_mtm_updated_at_utc",
        "intraday_curve",
        "mtm_curve",
        "price_updated_at_utc",
        "quote_ts_utc",
        "bid",
        "ask",
        "spread",
    }
)

_SUMMARY_BULKY_ARRAY_KEYS: frozenset[str] = frozenset(
    {
        "executions",
        "net_orders",
        "trades",
        "orders",
        "timeline",
        "equity_curve",
        "intraday_curve",
        "mtm_curve",
        "live_quotes",
        "raw_bars",
        "bars",
    }
)

_SUMMARY_BUNDLE_KEYS: frozenset[str] = frozenset({"panel_js", "source", "bundle"})
_STRIP_STATE_KEYS: frozenset[str] = frozenset(
    {"read_only_remote", "awaiting_desktop_sync", "synced_from_desktop_utc", "source_device_id"}
)
COLD_BLOB_POINTER_KEYS: frozenset[str] = frozenset({"detail_blob", "memo_blob", "bundle_blob"})
ALLOWED_COLD_BLOB_KINDS: frozenset[str] = frozenset(
    {"plugin_bundle", "plugin_memo", "plugin_detail", "generic"}
)
_BLOB_KIND_ALIASES: dict[str, str] = {
    "bundle": "plugin_bundle",
    "memo": "plugin_memo",
    "detail": "plugin_detail",
    "plugin_bundle": "plugin_bundle",
    "plugin_memo": "plugin_memo",
    "plugin_detail": "plugin_detail",
    "generic": "generic",
}
_BLOB_POINTER_KEY_FOR_KIND: dict[str, str] = {
    "plugin_detail": "detail_blob",
    "plugin_memo": "memo_blob",
    "plugin_bundle": "bundle_blob",
}

VAULT_ENTITY_TYPES: frozenset[str] = frozenset(
    {
        "trade",
        "position",
        "account",
        "playbook",
        "daily_journal_entry",
        "daily_risk_session",
        "price_alert",
        "alert_rule",
        "paper_deployment",
        "trade_grade",
        "trade_recording",
        "plugin_summary",
        "vault_meta",
        "cockpit_telemetry",
    }
)

STANDARD_ENTITY_TYPES: frozenset[str] = frozenset(
    {
        "watchlist",
        "custom_watchlist",
        "symbol_flags",
        "chart_drawing",
        "chart_layout",
        "chart_tabs",
        "time_anchor",
        "chart_prefs",
        "custom_plugin",
        "paper_account",
        "paper_position",
        "paper_order",
        "paper_order_history",
    }
)

_VALID_INSTRUMENT_TYPES: frozenset[str] = frozenset(
    {"future", "equity", "etf", "crypto", "fx", "option"}
)
_ASSET_CLASS_MAP: dict[str, str] = {
    "stock": "equity",
    "stocks": "equity",
    "equities": "equity",
    "equity": "equity",
    "etf": "etf",
    "etfs": "etf",
    "future": "future",
    "futures": "future",
    "crypto": "crypto",
    "spot": "crypto",
    "perp": "crypto",
    "forex": "fx",
    "fx": "fx",
    "currency": "fx",
    "option": "option",
    "options": "option",
}
_SHA256_LOWER_RE = re.compile(r"^[0-9a-f]{64}$")
_TOKEN_VALID_RE = re.compile(r"^(?:tlbot_|tls_)[A-Za-z0-9._~+/=-]+$")
_TRADELOCAL_UID_NS = uuid.UUID("8f5c7b40-2a9d-5a1f-9c24-000000000001")
_LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1"})

TransportFn = Callable[
    [str, str, dict[str, str], bytes | None, float],
    tuple[int, dict[str, str], bytes],
]


class SyncError(RuntimeError):
    """Base error raised by TradeLocalSyncClient."""

    def __init__(self, message: str, *, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class SyncOfflineError(SyncError):
    """Raised when outbound sync is blocked by Airplane Mode."""


class SyncAuthError(SyncError):
    """Raised on missing, revoked, expired, or unauthorized sync tokens (401/403)."""


class SyncValidationError(SyncError):
    """Raised when a payload violates ai_execution: false, size, or schema invariants."""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalize_iso_utc(raw: Any, *, fallback: str = "") -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return fallback
    candidate = cleaned[:-1] + "+00:00" if cleaned.endswith("Z") else cleaned
    try:
        dt = datetime.fromisoformat(candidate)
    except ValueError:
        return fallback
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _is_truthy_ai_exec(val: Any) -> bool:
    if val is True:
        return True
    if isinstance(val, bool):
        return False
    if isinstance(val, (int, float)):
        return val != 0
    if isinstance(val, str):
        return val.strip().lower() in {"true", "1", "yes", "on", "enabled"}
    return False


def assert_ai_execution_disabled(obj: Any, *, context: str = "payload", _depth: int = 0) -> None:
    """Recursively reject any manifest or payload attempting to set `ai_execution: true`."""
    if _depth > 16:
        return
    if isinstance(obj, dict):
        for k, v in obj.items():
            if str(k).strip().lower() == "ai_execution" and _is_truthy_ai_exec(v):
                raise SyncValidationError(
                    f"Refused {context}: ai_execution must remain false."
                )
            if isinstance(v, (dict, list)):
                assert_ai_execution_disabled(v, context=context, _depth=_depth + 1)
    elif isinstance(obj, list):
        for item in obj:
            if isinstance(item, (dict, list)):
                assert_ai_execution_disabled(item, context=context, _depth=_depth + 1)


def _finite_float(val: Any) -> float | None:
    if val is None or val == "" or isinstance(val, bool):
        return None
    try:
        num = float(val)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _normalize_direction(raw: Any) -> str | None:
    s = str(raw or "").strip().upper()
    if s in {"LONG", "BUY", "B", "BOT"}:
        return "LONG"
    if s in {"SHORT", "SELL", "S", "SLD"}:
        return "SHORT"
    return None


def _normalize_instrument_type(raw: Any, symbol: str) -> str:
    s = str(raw or "").strip().lower()
    mapped = _ASSET_CLASS_MAP.get(s, s)
    if mapped in _VALID_INSTRUMENT_TYPES:
        return mapped
    sym_u = symbol.upper()
    if sym_u.endswith(("1!", "=F")):
        return "future"
    if "/" in sym_u or sym_u.endswith(("-USD", "-USDT", "-USDC")):
        return "crypto"
    return "equity"


def _deterministic_uid(kind: str, *parts: Any) -> str:
    key = "|".join([kind, *(str(p) for p in parts)])
    return str(uuid.uuid5(_TRADELOCAL_UID_NS, key))


def _valid_or_deterministic_uid(raw_uid: Any, kind: str, *parts: Any) -> str:
    cleaned = str(raw_uid or "").strip()
    if cleaned:
        try:
            return str(uuid.UUID(cleaned))
        except ValueError:
            pass
    return _deterministic_uid(kind, *parts)


def is_dust_notional(
    qty: Any,
    price: Any,
    multiplier: Any = 1.0,
    explicit_notional_usd: Any = None,
) -> bool:
    """Return True when absolute notional value is strictly below $1.00 USD."""
    n = _finite_float(explicit_notional_usd)
    if n is not None:
        return abs(n) < DUST_NOTIONAL_THRESHOLD_USD
    q = _finite_float(qty)
    p = _finite_float(price)
    m = _finite_float(multiplier if multiplier not in (None, "") else 1.0)
    if q is None or p is None or m is None:
        return True
    return abs(q * p * m) < DUST_NOTIONAL_THRESHOLD_USD


def strip_volatile_fields(value: Any, _depth: int = 0) -> Any:
    """Recursively remove volatile MTM/price tick keys for durable-state hashing."""
    if _depth > 12:
        return value
    if isinstance(value, dict):
        return {
            str(k): strip_volatile_fields(v, _depth + 1)
            for k, v in value.items()
            if str(k) not in VOLATILE_TICK_KEYS
        }
    if isinstance(value, list):
        return [strip_volatile_fields(item, _depth + 1) for item in value]
    return value


def _strip_summary_tick_fields(value: Any, _depth: int = 0) -> Any:
    if _depth > 12:
        return value
    if isinstance(value, dict):
        return {
            str(k): _strip_summary_tick_fields(v, _depth + 1)
            for k, v in value.items()
            if str(k) not in _SUMMARY_STRIP_TICK_KEYS
        }
    if isinstance(value, list):
        return [_strip_summary_tick_fields(item, _depth + 1) for item in value]
    return value


def sanitize_cold_blob_pointer(raw: Any) -> dict[str, Any] | None:
    """Validate and normalize a content-addressed SYNC_R2 cold-blob pointer."""
    if not isinstance(raw, dict):
        return None
    sha = str(raw.get("sha256") or "").strip().lower()
    if not _SHA256_LOWER_RE.match(sha):
        return None
    r2_key = str(raw.get("r2_key") or "").replace("\x00", "").strip()[:256]
    if not r2_key or ".." in r2_key.split("/"):
        r2_key = f"blobs/{sha}.bin"
    raw_bytes = raw.get("bytes")
    try:
        byte_len = (
            max(0, int(raw_bytes))
            if raw_bytes is not None and not isinstance(raw_bytes, bool)
            else 0
        )
    except (TypeError, ValueError):
        byte_len = 0
    updated_at = str(raw.get("updated_at_utc") or "").strip()[:40]
    return {
        "sha256": sha,
        "r2_key": r2_key,
        "bytes": byte_len,
        "updated_at_utc": updated_at,
    }


def _normalize_blob_kind(kind: str) -> str:
    cleaned = str(kind or "plugin_detail").strip().lower()
    mapped = _BLOB_KIND_ALIASES.get(cleaned)
    if mapped and mapped in ALLOWED_COLD_BLOB_KINDS:
        return mapped
    raise SyncValidationError(
        f"Unsupported cold blob kind {kind!r}. Use one of: "
        + ", ".join(sorted(ALLOWED_COLD_BLOB_KINDS))
    )


def _validate_relay_url(raw_url: str) -> str:
    cleaned = str(raw_url or "").strip().rstrip("/")
    if not cleaned:
        cleaned = DEFAULT_RELAY_URL
    parsed = urllib.parse.urlparse(cleaned)
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("relay_url must be a valid HTTP(S) URL.")
    if parsed.scheme == "https":
        return cleaned
    if parsed.scheme == "http" and host in _LOOPBACK_HOSTS:
        return cleaned
    raise ValueError(
        "relay_url must use https:// (http:// is allowed only for loopback test hosts)."
    )


def _validate_device_token(token: str) -> str:
    cleaned = str(token or "").strip()
    if not cleaned or not _TOKEN_VALID_RE.match(cleaned):
        raise ValueError("device_token must be a non-empty tlbot_ or tls_ token.")
    return cleaned


def _validate_passphrase(passphrase: str) -> str:
    if not isinstance(passphrase, str) or not passphrase or not passphrase.strip():
        raise ValueError("e2e_passphrase must be a non-empty string.")
    return passphrase


def _canonical_row_hash(entity_type: str, obj: dict[str, Any]) -> str:
    clean = strip_volatile_fields(dict(obj))
    if entity_type in {"position", "account", "trade", "plugin_summary"}:
        clean.pop("updated_at_utc", None)
        clean.pop("captured_at_utc", None)
    raw = json.dumps(clean, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:24]


def normalize_account(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize an external read-only account record (`account_mode = 'external_readonly'`)."""
    if not isinstance(raw, dict):
        raise SyncValidationError("Account payload must be a JSON object.")
    assert_ai_execution_disabled(raw, context="account")

    broker = str(raw.get("broker") or "external").strip().lower()[:64] or "external"
    label = str(raw.get("label") or raw.get("name") or raw.get("external_id") or "").strip()[:120]
    if not label:
        label = f"External ({broker})"
    base_currency = str(raw.get("base_currency") or "USD").strip().upper()[:12] or "USD"
    risk_unit_mode = str(raw.get("risk_unit_mode") or "fixed_usd").strip().lower()
    if risk_unit_mode not in {"fixed_usd", "pct_equity"}:
        risk_unit_mode = "fixed_usd"
    raw_risk = _finite_float(
        raw.get("risk_unit_value") if raw.get("risk_unit_value") not in (None, "") else raw.get("risk_1r_usd")
    )
    risk_unit_value = max(1.0, raw_risk) if raw_risk is not None and raw_risk > 0 else 250.0
    starting_equity = _finite_float(
        raw.get("starting_equity") if "starting_equity" in raw else raw.get("starting_balance")
    )
    raw_dml = _finite_float(raw.get("daily_max_loss_r"))
    daily_max_loss_r = raw_dml if raw_dml is not None else -2.0

    uid = _valid_or_deterministic_uid(raw.get("uid"), "account", broker, label)
    now = _utc_now_iso()
    updated_at = _normalize_iso_utc(raw.get("updated_at_utc"), fallback=now)
    created_at = _normalize_iso_utc(raw.get("created_at_utc"), fallback=updated_at)

    return {
        "uid": uid,
        "label": label,
        "broker": broker,
        "account_mode": "external_readonly",
        "base_currency": base_currency,
        "risk_unit_mode": risk_unit_mode,
        "risk_unit_value": risk_unit_value,
        "starting_equity": starting_equity,
        "daily_max_loss_r": daily_max_loss_r,
        "is_archived": 0,
        "created_at_utc": created_at,
        "updated_at_utc": updated_at,
    }


def normalize_position(raw: dict[str, Any], account_uid: str) -> dict[str, Any] | None:
    """Normalize an external position row; strips volatile MTM keys and suppresses <$1 dust."""
    if not isinstance(raw, dict):
        return None
    assert_ai_execution_disabled(raw, context="position")

    symbol = str(raw.get("symbol") or "").strip().upper()[:32]
    if not symbol:
        return None
    qty = _finite_float(raw.get("qty"))
    avg_entry = _finite_float(
        raw.get("avg_entry_price") if raw.get("avg_entry_price") not in (None, "") else raw.get("entry_price")
    )
    if qty is None or qty <= 0 or avg_entry is None or avg_entry <= 0:
        return None
    mult = _finite_float(raw.get("multiplier"))
    multiplier = mult if (mult is not None and mult > 0) else 1.0
    explicit_notional = (
        raw.get("notional_usd") if raw.get("notional_usd") not in (None, "") else raw.get("market_value")
    )
    if is_dust_notional(qty, avg_entry, multiplier, explicit_notional):
        return None
    direction = _normalize_direction(raw.get("direction") or raw.get("side"))
    if direction is None:
        return None

    inst_type = _normalize_instrument_type(raw.get("instrument_type") or raw.get("asset_class"), symbol)
    root_sym = str(raw.get("root_symbol") or symbol).strip().upper()[:32] or symbol
    stop_px = _finite_float(raw.get("stop_loss_price"))
    tp_px = _finite_float(raw.get("take_profit_price"))
    if stop_px is not None and stop_px <= 0:
        stop_px = None
    if tp_px is not None and tp_px <= 0:
        tp_px = None

    now = _utc_now_iso()
    opened_at = _normalize_iso_utc(raw.get("opened_at_utc") or raw.get("entry_ts_utc"), fallback=now)
    updated_at = _normalize_iso_utc(raw.get("updated_at_utc"), fallback=opened_at)
    acct_uid = str(account_uid or "").strip()
    pos_uid = _valid_or_deterministic_uid(raw.get("uid"), "position", acct_uid, symbol)
    source_plugin_id = str(raw.get("source_plugin_id") or "").strip()[:80] or None

    rec: dict[str, Any] = {
        "uid": pos_uid,
        "account_uid": acct_uid,
        "symbol": symbol,
        "root_symbol": root_sym,
        "instrument_type": inst_type,
        "direction": direction,
        "qty": qty,
        "avg_entry_price": avg_entry,
        "multiplier": multiplier,
        "stop_loss_price": stop_px,
        "take_profit_price": tp_px,
        "source_plugin_id": source_plugin_id,
        "opened_at_utc": opened_at,
        "updated_at_utc": updated_at,
    }
    return strip_volatile_fields(rec)


def normalize_trade(raw: dict[str, Any], account_uid: str) -> dict[str, Any] | None:
    """Normalize a trade row; suppresses <$1 dust, closing fills, and invalid closed trades."""
    if not isinstance(raw, dict):
        return None
    assert_ai_execution_disabled(raw, context="trade")
    if bool(raw.get("is_closing_fill")):
        return None

    symbol = str(raw.get("symbol") or "").strip().upper()[:32]
    direction = _normalize_direction(raw.get("direction") or raw.get("side"))
    if not symbol or direction is None:
        return None

    qty = _finite_float(raw.get("qty"))
    avg_entry = _finite_float(
        raw.get("avg_entry_price") if raw.get("avg_entry_price") not in (None, "") else raw.get("entry_price")
    )
    if qty is None or qty <= 0 or avg_entry is None or avg_entry <= 0:
        return None

    mult = _finite_float(raw.get("multiplier"))
    multiplier = mult if (mult is not None and mult > 0) else 1.0

    entry_ts = _normalize_iso_utc(raw.get("entry_ts_utc") or raw.get("opened_at_utc"), fallback="")
    if not entry_ts:
        return None

    raw_status = str(raw.get("status") or "").strip().lower()
    raw_exit_ts = raw.get("exit_ts_utc") or raw.get("closed_at_utc")
    raw_exit_px = (
        raw.get("avg_exit_price") if raw.get("avg_exit_price") not in (None, "") else raw.get("exit_price")
    )
    if raw_status not in {"open", "closed"}:
        raw_status = "open" if (not raw_exit_ts and raw_exit_px in (None, "")) else "closed"

    avg_exit: float | None = None
    exit_ts: str | None = None
    if raw_status == "closed":
        avg_exit = _finite_float(raw_exit_px)
        exit_ts = _normalize_iso_utc(raw_exit_ts, fallback="") or None
        if avg_exit is None or avg_exit <= 0 or not exit_ts:
            return None
    else:
        if raw_exit_ts:
            exit_ts = _normalize_iso_utc(raw_exit_ts, fallback="") or None
        if raw_exit_px not in (None, ""):
            cand_exit = _finite_float(raw_exit_px)
            avg_exit = cand_exit if (cand_exit is not None and cand_exit > 0) else None

    if is_dust_notional(qty, avg_entry, multiplier, raw.get("notional_usd")):
        return None

    fees_val = _finite_float(raw.get("fees"))
    fees = round(fees_val, 6) if fees_val is not None else 0.0
    gross_pnl = _finite_float(raw.get("gross_pnl"))
    net_pnl_in = _finite_float(raw.get("net_pnl"))
    if net_pnl_in is not None:
        net_pnl: float | None = round(net_pnl_in, 6)
    elif gross_pnl is not None:
        net_pnl = round(gross_pnl - fees, 6)
    else:
        net_pnl = None
    if gross_pnl is not None:
        gross_pnl = round(gross_pnl, 6)

    risk_1r_usd = _finite_float(raw.get("risk_1r_usd"))
    r_multiple = _finite_float(raw.get("r_multiple"))
    if r_multiple is None and net_pnl is not None and risk_1r_usd is not None and risk_1r_usd > 0:
        r_multiple = round(net_pnl / risk_1r_usd, 4)

    inst_type = _normalize_instrument_type(raw.get("instrument_type") or raw.get("asset_class"), symbol)
    root_sym = str(raw.get("root_symbol") or symbol).strip().upper()[:32] or symbol
    acct_uid = str(account_uid or "").strip()
    qty_key = round(qty, 8)
    trade_uid = _valid_or_deterministic_uid(
        raw.get("uid"),
        "trade",
        acct_uid,
        symbol,
        direction,
        entry_ts[:19],
        (exit_ts or "")[:19],
        qty_key,
    )
    updated_at = _normalize_iso_utc(raw.get("updated_at_utc"), fallback=exit_ts or entry_ts)
    created_at = _normalize_iso_utc(raw.get("created_at_utc"), fallback=entry_ts)
    stop_px = _finite_float(raw.get("initial_stop_price"))
    if stop_px is not None and stop_px <= 0:
        stop_px = None

    return {
        "uid": trade_uid,
        "account_uid": acct_uid,
        "symbol": symbol,
        "root_symbol": root_sym,
        "instrument_type": inst_type,
        "direction": direction,
        "status": raw_status,
        "entry_ts_utc": entry_ts,
        "exit_ts_utc": exit_ts,
        "session_date": str(raw.get("session_date") or entry_ts[:10]).strip()[:10],
        "avg_entry_price": avg_entry,
        "avg_exit_price": avg_exit,
        "qty": qty,
        "multiplier": multiplier,
        "gross_pnl": gross_pnl,
        "fees": fees,
        "net_pnl": net_pnl,
        "initial_stop_price": stop_px,
        "risk_1r_usd": risk_1r_usd,
        "r_multiple": r_multiple,
        "setup_tag": str(raw.get("setup_tag") or "").strip()[:80] or None,
        "review_notes_md": str(raw.get("review_notes_md") or ""),
        "is_paper": 1 if bool(raw.get("is_paper", False)) else 0,
        "paper_source": str(raw.get("paper_source") or "").strip()[:80] or None,
        "created_at_utc": created_at,
        "updated_at_utc": updated_at,
    }


def dedupe_trades(trades: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deduplicate trades by uid, canonical tuple, and closing-fill phantom markers."""
    closed_exit_markers: set[tuple[str, str, str, float]] = set()
    for t in trades:
        if not isinstance(t, dict):
            continue
        if str(t.get("status") or "").lower() == "closed" and t.get("exit_ts_utc"):
            closed_exit_markers.add(
                (
                    str(t.get("symbol") or "").upper(),
                    str(t.get("direction") or "").upper(),
                    str(t.get("exit_ts_utc") or "")[:19],
                    round(float(t.get("qty") or 0.0), 8),
                )
            )

    seen_uids: set[str] = set()
    seen_keys: set[tuple[str, str, str, str, str, float]] = set()
    out: list[dict[str, Any]] = []
    for t in trades:
        if not isinstance(t, dict):
            continue
        uid = str(t.get("uid") or "").strip()
        sym = str(t.get("symbol") or "").upper()
        direction = str(t.get("direction") or "").upper()
        entry_ts = str(t.get("entry_ts_utc") or "")
        exit_ts = str(t.get("exit_ts_utc") or "")
        qty_key = round(float(t.get("qty") or 0.0), 8)
        acct_uid = str(t.get("account_uid") or "")

        if str(t.get("status") or "").lower() == "open":
            opp = "LONG" if direction == "SHORT" else "SHORT"
            if (sym, opp, entry_ts[:19], qty_key) in closed_exit_markers:
                continue

        canon_key = (acct_uid, sym, direction, entry_ts[:19], exit_ts[:19], qty_key)
        if (uid and uid in seen_uids) or canon_key in seen_keys:
            continue
        if uid:
            seen_uids.add(uid)
        seen_keys.add(canon_key)
        out.append(t)
    return out


def _plugin_summary_inner_bytes(pid: str, rec: dict[str, Any], ts: str) -> int:
    inner = {
        "entity_type": "plugin_summary",
        "entity_id": pid,
        "op_kind": "upsert",
        "deleted": False,
        "record": rec,
        "deleted_at_utc": None,
        "client_ts_utc": ts,
    }
    return len(
        json.dumps(inner, separators=(",", ":"), sort_keys=True, default=str).encode("utf-8")
    )


def _trim_summary_recursive(value: Any, *, max_list: int, max_str: int, depth: int = 0) -> Any:
    if depth >= 6:
        return value if isinstance(value, (bool, int, float)) or value is None else str(value)[:max_str]
    if isinstance(value, str):
        return value if len(value) <= max_str else value[:max_str]
    if isinstance(value, list):
        return [
            _trim_summary_recursive(v, max_list=max_list, max_str=max_str, depth=depth + 1)
            for v in value[:max_list]
        ]
    if isinstance(value, dict):
        return {
            str(k): _trim_summary_recursive(v, max_list=max_list, max_str=max_str, depth=depth + 1)
            for k, v in list(value.items())[:16]
        }
    return value


def extract_plugin_summary_and_offloads(
    plugin_id: str,
    payload: dict[str, Any],
    *,
    max_plaintext_bytes: int = PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
    detail_blob: dict[str, Any] | None = None,
    memo_blob: dict[str, Any] | None = None,
    bundle_blob: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], dict[str, bytes]]:
    """Compact a plugin snapshot into a hot `plugin_summary` (<= 4,096 B) + cold blob offloads.

    Returns `(summary_record, offloads)` where `offloads` maps canonical blob kind
    (`plugin_detail`, `plugin_memo`, `plugin_bundle`) to raw UTF-8 bytes.
    """
    if not isinstance(payload, dict):
        raise SyncValidationError("Plugin summary payload must be a JSON object.")
    assert_ai_execution_disabled(payload, context=f"plugin_summary:{plugin_id}")

    pid = str(payload.get("plugin_id") or plugin_id or "").strip().lower()
    if not pid:
        raise SyncValidationError("plugin_id is required for plugin_summary.")

    if isinstance(payload.get("state"), dict):
        raw_state = dict(payload["state"])
        entry_meta = payload
    else:
        entry_meta = payload
        raw_state = {
            k: v
            for k, v in payload.items()
            if k
            not in {
                "plugin_id",
                "name",
                "version",
                "captured_at_utc",
                "updated_at_utc",
                "device_id",
                "content_sha256",
                "is_summary",
                *COLD_BLOB_POINTER_KEYS,
            }
        }

    clean_state = {str(k): v for k, v in raw_state.items() if str(k) not in _STRIP_STATE_KEYS}
    ts = (
        _normalize_iso_utc(
            entry_meta.get("captured_at_utc") or entry_meta.get("updated_at_utc"),
            fallback="1970-01-01T00:00:00Z",
        )
        or "1970-01-01T00:00:00Z"
    )
    content_sha = str(entry_meta.get("content_sha256") or "").strip().lower()
    if not _SHA256_LOWER_RE.match(content_sha):
        durable_encoded = json.dumps(
            strip_volatile_fields(clean_state),
            sort_keys=True,
            separators=(",", ":"),
            default=str,
        ).encode("utf-8")
        content_sha = hashlib.sha256(durable_encoded).hexdigest()

    offloads: dict[str, bytes] = {}
    already_summary = bool(entry_meta.get("is_summary"))

    pointers: dict[str, dict[str, Any]] = {}
    for key_name, override_ptr in (
        ("detail_blob", detail_blob),
        ("memo_blob", memo_blob),
        ("bundle_blob", bundle_blob),
    ):
        cand = sanitize_cold_blob_pointer(override_ptr)
        if cand is None:
            cand = sanitize_cold_blob_pointer(entry_meta.get(key_name))
        if cand is None:
            cand = sanitize_cold_blob_pointer(clean_state.get(key_name))
        if cand is not None:
            pointers[key_name] = cand

    bundle_stripped = dict(clean_state)
    for bkey in _SUMMARY_BUNDLE_KEYS:
        bval = bundle_stripped.pop(bkey, None)
        if isinstance(bval, str) and bval and "plugin_bundle" not in offloads:
            offloads["plugin_bundle"] = bval.encode("utf-8")

    def _build_base(state_obj: dict[str, Any], *, is_sum: bool) -> dict[str, Any]:
        rec: dict[str, Any] = {
            "plugin_id": pid,
            "name": str(entry_meta.get("name") or pid).strip()[:120],
            "version": str(entry_meta.get("version") or "1.0.0").strip()[:32],
            "captured_at_utc": ts,
            "device_id": str(entry_meta.get("device_id") or "").strip()[:80],
            "content_sha256": content_sha,
            "state": state_obj,
        }
        if is_sum:
            rec["is_summary"] = True
        for pkey, pval in pointers.items():
            rec[pkey] = pval
        return rec

    tick_free = _strip_summary_tick_fields(bundle_stripped)
    base_rec = _build_base(tick_free, is_sum=already_summary)
    if _plugin_summary_inner_bytes(pid, base_rec, ts) <= max_plaintext_bytes:
        return base_rec, offloads

    if not already_summary:
        durable_detail = strip_volatile_fields(bundle_stripped)
        offloads["plugin_detail"] = json.dumps(
            durable_detail, separators=(",", ":"), sort_keys=True, default=str
        ).encode("utf-8")

    memo_val = tick_free.get("memo")
    compact_memo: Any = None
    if isinstance(memo_val, str) and memo_val:
        offloads.setdefault("plugin_memo", memo_val.encode("utf-8"))
        compact_memo = {"truncated": True, "bytes": len(memo_val.encode("utf-8"))}
    elif isinstance(memo_val, dict):
        cm: dict[str, Any] = {}
        if isinstance(memo_val.get("available"), list):
            cm["available"] = [str(x)[:80] for x in memo_val["available"][:16]]
        active_m = memo_val.get("active_memo")
        if isinstance(active_m, dict):
            raw_md = active_m.get("content_md") or active_m.get("content") or ""
            if isinstance(raw_md, str) and raw_md:
                offloads.setdefault("plugin_memo", raw_md.encode("utf-8"))
            cm["active_memo"] = {
                "filename": str(active_m.get("filename") or "")[:80],
                "truncated": True,
            }
        raw_contents = memo_val.get("contents")
        if isinstance(raw_contents, (dict, list)) and raw_contents and "plugin_memo" not in offloads:
            offloads["plugin_memo"] = json.dumps(
                raw_contents, separators=(",", ":"), sort_keys=True, default=str
            ).encode("utf-8")
        compact_memo = cm

    compact_state: dict[str, Any] = {}
    for k, v in tick_free.items():
        if k in _SUMMARY_BULKY_ARRAY_KEYS or k in _SUMMARY_BUNDLE_KEYS or k in COLD_BLOB_POINTER_KEYS:
            continue
        if k == "memo" and compact_memo is not None:
            compact_state["memo"] = compact_memo
        elif k == "portfolio" and isinstance(v, dict):
            pf: dict[str, Any] = {}
            for pk, pv in v.items():
                if pk in _SUMMARY_BULKY_ARRAY_KEYS:
                    continue
                if pk == "positions" and isinstance(pv, list):
                    pf["position_count"] = len(pv)
                    pf["positions"] = [
                        {
                            sk: sv
                            for sk, sv in pos.items()
                            if sk in {"symbol", "sleeve", "qty", "avg_entry_price", "weight_pct"}
                        }
                        for pos in pv[:12]
                        if isinstance(pos, dict)
                    ]
                elif isinstance(pv, (bool, int, float, str)) or pv is None:
                    pf[pk] = pv
            compact_state["portfolio"] = pf
        elif isinstance(v, str) and len(v.encode("utf-8")) > 512:
            if "memo" in k.lower() and "plugin_memo" not in offloads:
                offloads["plugin_memo"] = v.encode("utf-8")
            compact_state[k] = v[:120]
        else:
            compact_state[k] = v

    summary_rec = _build_base(compact_state, is_sum=True)
    if _plugin_summary_inner_bytes(pid, summary_rec, ts) <= max_plaintext_bytes:
        return summary_rec, offloads

    # Pass 1: drop bulky nested preview lists
    if isinstance(compact_state.get("portfolio"), dict):
        compact_state["portfolio"].pop("positions", None)
    if isinstance(compact_state.get("memo"), dict):
        compact_state["memo"].pop("available", None)
    summary_rec = _build_base(compact_state, is_sum=True)
    if _plugin_summary_inner_bytes(pid, summary_rec, ts) <= max_plaintext_bytes:
        return summary_rec, offloads

    # Pass 2: recursive trim
    trimmed = _trim_summary_recursive(compact_state, max_list=3, max_str=96)
    summary_rec = _build_base(trimmed if isinstance(trimmed, dict) else {}, is_sum=True)
    if _plugin_summary_inner_bytes(pid, summary_rec, ts) <= max_plaintext_bytes:
        return summary_rec, offloads

    # Pass 3: guaranteed minimal summary shell preserving all cold-blob pointers
    minimal_state: dict[str, Any] = {
        "ok": bool(raw_state.get("ok", True)),
        "plugin_id": pid,
        "summary_truncated": True,
    }
    return _build_base(minimal_state, is_sum=True), offloads


def compact_plugin_summary(
    plugin_id: str,
    payload: dict[str, Any],
    *,
    max_plaintext_bytes: int = PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
    detail_blob: dict[str, Any] | None = None,
    memo_blob: dict[str, Any] | None = None,
    bundle_blob: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Return a compact `plugin_summary` record strictly <= 4,096 B plaintext."""
    summary_rec, _ = extract_plugin_summary_and_offloads(
        plugin_id,
        payload,
        max_plaintext_bytes=max_plaintext_bytes,
        detail_blob=detail_blob,
        memo_blob=memo_blob,
        bundle_blob=bundle_blob,
    )
    return summary_rec


def _urllib_transport(
    method: str,
    url: str,
    headers: dict[str, str],
    body: bytes | None,
    timeout_s: float,
) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, data=body, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return int(resp.status), resp_headers, resp.read()
    except urllib.error.HTTPError as exc:
        resp_headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
        err_body = exc.read() if hasattr(exc, "read") else b""
        return int(exc.code), resp_headers, err_body


class TradeLocalSyncClient:
    """Zero-knowledge Sync v3 pusher for self-hosted bots and 24/7 VPS runners."""

    def __init__(
        self,
        relay_url: str = DEFAULT_RELAY_URL,
        device_token: str = "",
        e2e_passphrase: str = "",
        device_id: str | None = None,
        airplane_mode: bool = False,
        timeout_s: float = 15.0,
        transport: TransportFn | None = None,
        conn_id: str | None = None,
    ) -> None:
        self.relay_url = _validate_relay_url(relay_url)
        self._device_token = _validate_device_token(device_token)
        self._e2e_passphrase = _validate_passphrase(e2e_passphrase)
        raw_dev = str(device_id or "").strip()[:64]
        self.device_id = raw_dev if raw_dev else f"bot_{uuid.uuid4().hex[:12]}"
        raw_conn = str(conn_id or "").strip()[:64]
        self.conn_id = raw_conn if raw_conn else f"sdk_{os.getpid()}_{uuid.uuid4().hex[:8]}"
        self.airplane_mode = bool(airplane_mode)
        self.timeout_s = max(1.0, float(timeout_s))
        self._transport: TransportFn = transport or _urllib_transport
        self._last_row_hashes: dict[str, str] = {}
        self._cold_blob_cache_by_key: dict[str, tuple[str, dict[str, Any]]] = {}
        self._cold_blob_cache_by_plain_sha: dict[str, dict[str, Any]] = {}

    def __repr__(self) -> str:
        return (
            f"TradeLocalSyncClient(relay_url={self.relay_url!r}, "
            f"device_id={self.device_id!r}, airplane_mode={self.airplane_mode!r})"
        )

    def _check_online(self) -> None:
        env_flag = os.environ.get("TRADELOCAL_AIRPLANE_MODE", "").strip().lower()
        if self.airplane_mode or env_flag in {"1", "true", "yes", "on"}:
            raise SyncOfflineError("Outbound sync blocked: Airplane Mode is enabled.")

    def _auth_headers(self, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "Authorization": f"Bearer {self._device_token}",
            "User-Agent": "tradelocal-sdk/1.1.0",
        }
        if extra:
            headers.update(extra)
        return headers

    def _request(
        self,
        method: str,
        path_and_query: str,
        *,
        body: bytes | None = None,
        extra_headers: dict[str, str] | None = None,
    ) -> tuple[int, dict[str, str], bytes]:
        self._check_online()
        url = f"{self.relay_url}{path_and_query}"
        headers = self._auth_headers(extra_headers)
        try:
            status, resp_headers, resp_body = self._transport(
                method.upper(), url, headers, body, self.timeout_s
            )
        except SyncError:
            raise
        except Exception as exc:
            raise SyncError(f"Sync transport failed ({type(exc).__name__}).") from None

        if status in {401, 403}:
            raise SyncAuthError(
                f"Sync authorization rejected (HTTP {status}): token revoked, expired, or insufficient scope.",
                status_code=status,
            )
        return status, resp_headers, resp_body

    def _parse_json_response(self, resp_body: bytes) -> dict[str, Any]:
        if not resp_body:
            return {}
        try:
            parsed = json.loads(resp_body.decode("utf-8"))
            return parsed if isinstance(parsed, dict) else {"value": parsed}
        except Exception:
            return {}

    def check_status(self) -> dict[str, Any]:
        """Call GET /api/sync/v3/status and return the relay status JSON."""
        status, _, body = self._request("GET", "/api/sync/v3/status")
        parsed = self._parse_json_response(body)
        if status >= 400:
            msg = str(parsed.get("error") or f"Sync v3 status check failed (HTTP {status}).")
            raise SyncError(msg, status_code=status)
        return parsed

    def _encrypt_vault_row(
        self,
        entity_type: str,
        entity_id: str,
        record: dict[str, Any] | None,
        *,
        deleted: bool,
        client_ts_utc: str,
    ) -> dict[str, Any]:
        inner = {
            "entity_type": entity_type,
            "entity_id": entity_id,
            "op_kind": "delete" if deleted else "upsert",
            "deleted": deleted,
            "record": None if deleted else record,
            "deleted_at_utc": client_ts_utc if deleted else None,
            "client_ts_utc": client_ts_utc,
        }
        raw_inner = json.dumps(inner, separators=(",", ":"), sort_keys=True, default=str).encode("utf-8")
        if entity_type == "plugin_summary" and len(raw_inner) > PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES:
            raise SyncValidationError(
                f"plugin_summary:{entity_id} plaintext ({len(raw_inner)} B) exceeds "
                f"{PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES} B limit."
            )
        env_bytes = encrypt_envelope(maybe_gzip(raw_inner), self._e2e_passphrase)
        payload_b64 = base64.b64encode(env_bytes).decode("ascii")
        if entity_type == "plugin_summary" and len(payload_b64) > PLUGIN_SUMMARY_MAX_WIRE_BYTES:
            raise SyncValidationError(
                f"plugin_summary:{entity_id} encrypted wire payload ({len(payload_b64)} B) exceeds "
                f"{PLUGIN_SUMMARY_MAX_WIRE_BYTES} B limit."
            )
        return {
            "entity_type": entity_type,
            "entity_id": entity_id,
            "scope": "full_vault",
            "encryption_mode": "e2e",
            "deleted": deleted,
            "payload_json": "",
            "payload_b64": payload_b64,
            "client_ts_utc": client_ts_utc,
        }

    def push_rows(self, rows: list[dict[str, Any]]) -> dict[str, Any]:
        """Encrypt `full_vault` rows client-side and push in bounded batches to Sync v3."""
        self._check_online()
        if not isinstance(rows, list):
            raise SyncValidationError("rows must be a list of Sync v3 row objects.")

        wire_rows: list[dict[str, Any]] = []
        now = _utc_now_iso()

        for idx, row in enumerate(rows):
            if not isinstance(row, dict):
                raise SyncValidationError(f"Row at index {idx} must be a dict.")
            assert_ai_execution_disabled(row, context=f"row[{idx}]")

            entity_type = str(row.get("entity_type") or "").strip().lower()
            entity_id = str(row.get("entity_id") or "").strip()[:128]
            if not entity_type or not entity_id:
                raise SyncValidationError(f"Row at index {idx} missing entity_type or entity_id.")

            raw_scope = str(row.get("scope") or "").strip().lower()
            is_vault = raw_scope in {"full_vault", "vault"} or entity_type in VAULT_ENTITY_TYPES
            deleted = bool(row.get("deleted")) or str(row.get("op_kind") or "").lower() == "delete"
            client_ts = _normalize_iso_utc(row.get("client_ts_utc"), fallback=now) or now

            if is_vault:
                if entity_type not in VAULT_ENTITY_TYPES:
                    raise SyncValidationError(f"Unsupported full_vault entity_type: {entity_type}.")
                if row.get("payload_b64"):
                    b64 = str(row["payload_b64"]).strip()
                    try:
                        decoded = base64.b64decode(b64.encode("ascii"), validate=True)
                    except Exception:
                        raise SyncValidationError(
                            f"Invalid Base64 payload_b64 for {entity_type}:{entity_id}."
                        ) from None
                    if not is_valid_envelope(decoded):
                        raise SyncValidationError(
                            f"Pre-encrypted payload_b64 for {entity_type}:{entity_id} is not TL-E2E-v1."
                        )
                    if entity_type == "plugin_summary" and len(b64) > PLUGIN_SUMMARY_MAX_WIRE_BYTES:
                        raise SyncValidationError(
                            f"plugin_summary:{entity_id} wire payload ({len(b64)} B) exceeds "
                            f"{PLUGIN_SUMMARY_MAX_WIRE_BYTES} B limit."
                        )
                    wire_rows.append(
                        {
                            "entity_type": entity_type,
                            "entity_id": entity_id,
                            "scope": "full_vault",
                            "encryption_mode": "e2e",
                            "deleted": deleted,
                            "payload_json": "",
                            "payload_b64": b64,
                            "client_ts_utc": client_ts,
                        }
                    )
                else:
                    rec = row.get("record")
                    if rec is None and "payload" in row:
                        rec = row["payload"]
                    if not deleted and not isinstance(rec, dict):
                        raise SyncValidationError(
                            f"Upsert row {entity_type}:{entity_id} requires a dict record/payload."
                        )
                    wire_rows.append(
                        self._encrypt_vault_row(
                            entity_type,
                            entity_id,
                            rec if isinstance(rec, dict) else None,
                            deleted=deleted,
                            client_ts_utc=client_ts,
                        )
                    )
            else:
                if entity_type not in STANDARD_ENTITY_TYPES:
                    raise SyncValidationError(f"Unsupported charts entity_type: {entity_type}.")
                payload_obj = row.get("payload") if "payload" in row else row.get("record")
                if not deleted and not isinstance(payload_obj, dict):
                    raise SyncValidationError(
                        f"Charts row {entity_type}:{entity_id} requires a dict payload."
                    )
                wire_rows.append(
                    {
                        "entity_type": entity_type,
                        "entity_id": entity_id,
                        "scope": "charts",
                        "encryption_mode": "standard",
                        "deleted": deleted,
                        "payload": payload_obj if isinstance(payload_obj, dict) else {},
                        "payload_b64": "",
                        "client_ts_utc": client_ts,
                    }
                )

        if not wire_rows:
            return {
                "ok": True,
                "applied": 0,
                "deduped": 0,
                "stale": 0,
                "latest_rev": 0,
                "room_epoch": "",
                "conflicts": [],
                "batches": 0,
                "pushed_rows": 0,
            }

        batches: list[list[dict[str, Any]]] = []
        cur_batch: list[dict[str, Any]] = []
        cur_bytes = 128
        for wrow in wire_rows:
            sz = len(json.dumps(wrow, separators=(",", ":"), default=str).encode("utf-8")) + 2
            if cur_batch and (len(cur_batch) >= MAX_PUSH_BATCH_ROWS or cur_bytes + sz > MAX_PUSH_BATCH_BYTES):
                batches.append(cur_batch)
                cur_batch = []
                cur_bytes = 128
            cur_batch.append(wrow)
            cur_bytes += sz
        if cur_batch:
            batches.append(cur_batch)

        total_applied = 0
        total_deduped = 0
        total_stale = 0
        latest_rev = 0
        room_epoch = ""
        conflicts: list[dict[str, Any]] = []

        for batch in batches:
            body_bytes = json.dumps(
                {
                    "device_id": self.device_id,
                    "conn_id": self.conn_id,
                    "rows": batch,
                },
                separators=(",", ":"),
                default=str,
            ).encode("utf-8")
            status, _, resp_body = self._request(
                "POST",
                "/api/sync/v3/push",
                body=body_bytes,
                extra_headers={"Content-Type": "application/json"},
            )
            parsed = self._parse_json_response(resp_body)
            if status >= 400 or not parsed.get("ok"):
                err_msg = str(parsed.get("error") or f"Sync v3 push failed (HTTP {status}).")
                raise SyncError(err_msg, status_code=status)
            total_applied += int(parsed.get("applied") or 0)
            total_deduped += int(parsed.get("deduped") or 0)
            total_stale += int(parsed.get("stale") or 0)
            if int(parsed.get("latest_rev") or 0) > latest_rev:
                latest_rev = int(parsed.get("latest_rev") or 0)
            if parsed.get("room_epoch"):
                room_epoch = str(parsed["room_epoch"])
            if isinstance(parsed.get("conflicts"), list):
                conflicts.extend(parsed["conflicts"])

        return {
            "ok": True,
            "applied": total_applied,
            "deduped": total_deduped,
            "stale": total_stale,
            "latest_rev": latest_rev,
            "room_epoch": room_epoch,
            "conflicts": conflicts,
            "batches": len(batches),
            "pushed_rows": len(wire_rows),
        }

    def push_cold_blob(
        self,
        plaintext_bytes: bytes | bytearray | memoryview | str,
        kind: str = "plugin_detail",
        logical_id: str = "",
    ) -> dict[str, Any]:
        """Encrypt and upload a content-addressed cold blob to `/api/sync/blobs` with hash dedupe."""
        self._check_online()
        norm_kind = _normalize_blob_kind(kind)
        if isinstance(plaintext_bytes, str):
            raw_plain = plaintext_bytes.encode("utf-8")
        elif isinstance(plaintext_bytes, (bytes, bytearray, memoryview)):
            raw_plain = bytes(plaintext_bytes)
        else:
            raise TypeError("plaintext_bytes must be bytes or str.")

        plain_sha = hashlib.sha256(raw_plain).hexdigest()
        clean_id = str(logical_id or "").strip()[:128]
        cache_key = f"{norm_kind}:{clean_id}" if clean_id else ""

        if cache_key:
            cached_entry = self._cold_blob_cache_by_key.get(cache_key)
            if cached_entry and cached_entry[0] == plain_sha:
                return {**cached_entry[1], "uploaded": False, "cache_hit": True, "local_hit": True}
        elif plain_sha in self._cold_blob_cache_by_plain_sha:
            ptr = self._cold_blob_cache_by_plain_sha[plain_sha]
            return {**ptr, "uploaded": False, "cache_hit": True, "local_hit": True}

        env_bytes = encrypt_envelope(maybe_gzip(raw_plain), self._e2e_passphrase)
        if len(env_bytes) > COLD_BLOB_MAX_BYTES:
            raise SyncValidationError(
                f"Encrypted cold blob ({len(env_bytes)} B) exceeds {COLD_BLOB_MAX_BYTES} B limit."
            )
        blob_sha = hashlib.sha256(env_bytes).hexdigest()

        head_status, head_headers, _ = self._request(
            "HEAD", f"/api/sync/blobs?sha256={blob_sha}"
        )
        uploaded = False
        cache_hit = False
        r2_key = f"blobs/{blob_sha}.bin"
        size_bytes = len(env_bytes)
        updated_at = _utc_now_iso()

        if head_status == 200:
            cache_hit = True
            if head_headers.get("x-r2-key"):
                r2_key = str(head_headers["x-r2-key"])[:256]
            if head_headers.get("x-blob-bytes"):
                try:
                    size_bytes = int(head_headers["x-blob-bytes"])
                except ValueError:
                    pass
        elif head_status == 404:
            q_kind = urllib.parse.quote(norm_kind, safe="")
            put_status, _, put_body = self._request(
                "PUT",
                f"/api/sync/blobs?sha256={blob_sha}&kind={q_kind}",
                body=env_bytes,
                extra_headers={"Content-Type": "application/octet-stream"},
            )
            put_json = self._parse_json_response(put_body)
            if put_status >= 400 or (put_json and put_json.get("ok") is False):
                err_msg = str(put_json.get("error") or f"Cold blob upload failed (HTTP {put_status}).")
                raise SyncError(err_msg, status_code=put_status)
            uploaded = True
            if put_json.get("r2_key"):
                r2_key = str(put_json["r2_key"])[:256]
            if put_json.get("bytes") is not None:
                try:
                    size_bytes = int(put_json["bytes"])
                except (TypeError, ValueError):
                    pass
            if put_json.get("updated_at_utc"):
                updated_at = str(put_json["updated_at_utc"])[:40]
        else:
            raise SyncError(
                f"Cold blob existence check failed (HTTP {head_status}).",
                status_code=head_status,
            )

        pointer = {
            "sha256": blob_sha,
            "r2_key": r2_key,
            "bytes": size_bytes,
            "updated_at_utc": updated_at,
        }
        self._cold_blob_cache_by_plain_sha[plain_sha] = dict(pointer)
        if cache_key:
            self._cold_blob_cache_by_key[cache_key] = (plain_sha, dict(pointer))
        return {**pointer, "uploaded": uploaded, "cache_hit": cache_hit, "local_hit": False}

    def push_snapshot(
        self,
        snapshot_dict: dict[str, Any],
        *,
        plugin_id: str | None = None,
        dry_run: bool = False,
    ) -> dict[str, Any]:
        """Normalize, deduplicate, offload cold blobs, skip volatile-only updates, and push."""
        if not isinstance(snapshot_dict, dict):
            raise SyncValidationError("snapshot_dict must be a JSON object.")
        assert_ai_execution_disabled(snapshot_dict, context="snapshot")
        if not dry_run:
            self._check_online()

        now = _utc_now_iso()
        pending_entities: list[tuple[str, str, dict[str, Any], str]] = []
        skipped_dust_positions = 0
        skipped_invalid_or_dust_trades = 0
        cold_blobs_uploaded = 0
        cold_blobs_cached = 0

        account_uid = ""
        if isinstance(snapshot_dict.get("account"), dict):
            acct_rec = normalize_account(snapshot_dict["account"])
            account_uid = acct_rec["uid"]
            pending_entities.append(("account", acct_rec["uid"], acct_rec, acct_rec["updated_at_utc"]))

        raw_positions = snapshot_dict.get("positions")
        if isinstance(raw_positions, list):
            seen_pos: set[str] = set()
            for raw_p in raw_positions:
                pos_rec = normalize_position(raw_p, account_uid)
                if pos_rec is None:
                    skipped_dust_positions += 1
                    continue
                if pos_rec["uid"] in seen_pos:
                    continue
                seen_pos.add(pos_rec["uid"])
                pending_entities.append(
                    ("position", pos_rec["uid"], pos_rec, pos_rec["updated_at_utc"])
                )

        raw_trades = snapshot_dict.get("trades")
        if isinstance(raw_trades, list):
            normalized_trades: list[dict[str, Any]] = []
            for raw_t in raw_trades:
                tr_rec = normalize_trade(raw_t, account_uid)
                if tr_rec is None:
                    skipped_invalid_or_dust_trades += 1
                    continue
                normalized_trades.append(tr_rec)
            deduped = dedupe_trades(normalized_trades)
            skipped_invalid_or_dust_trades += max(0, len(normalized_trades) - len(deduped))
            for tr_rec in deduped:
                pending_entities.append(("trade", tr_rec["uid"], tr_rec, tr_rec["updated_at_utc"]))

        # Optional explicit cold blobs passed alongside snapshot
        explicit_ptrs: dict[str, dict[str, Any]] = {}
        raw_cold_blobs = snapshot_dict.get("cold_blobs")
        if isinstance(raw_cold_blobs, dict):
            default_logical = str(plugin_id or snapshot_dict.get("plugin_id") or "default").strip().lower()
            for raw_kind, raw_val in sorted(raw_cold_blobs.items()):
                norm_kind = _normalize_blob_kind(raw_kind)
                if isinstance(raw_val, (bytes, bytearray, memoryview, str)):
                    blob_bytes = raw_val.encode("utf-8") if isinstance(raw_val, str) else bytes(raw_val)
                else:
                    blob_bytes = json.dumps(raw_val, separators=(",", ":"), sort_keys=True, default=str).encode("utf-8")
                if not dry_run:
                    b_res = self.push_cold_blob(blob_bytes, kind=norm_kind, logical_id=default_logical)
                    if b_res.get("uploaded"):
                        cold_blobs_uploaded += 1
                    else:
                        cold_blobs_cached += 1
                    ptr = sanitize_cold_blob_pointer(b_res)
                    pkey = _BLOB_POINTER_KEY_FOR_KIND.get(norm_kind)
                    if ptr and pkey:
                        explicit_ptrs[pkey] = ptr

        # Plugin summary(ies) — accept either `plugin_summary` (single) or `plugin_snapshots` (map)
        summary_entries: list[tuple[str, dict[str, Any]]] = []
        if isinstance(snapshot_dict.get("plugin_summary"), dict):
            ps = snapshot_dict["plugin_summary"]
            eff_pid = str(plugin_id or ps.get("plugin_id") or snapshot_dict.get("plugin_id") or "default").strip().lower()
            summary_entries.append((eff_pid, ps))
        if isinstance(snapshot_dict.get("plugin_snapshots"), dict):
            for k_pid, raw_entry in sorted(snapshot_dict["plugin_snapshots"].items()):
                if isinstance(raw_entry, dict):
                    eff_pid = str(raw_entry.get("plugin_id") or k_pid).strip().lower()
                    summary_entries.append((eff_pid, raw_entry))

        skipped_unchanged = 0
        summary_hashes: dict[str, str] = {}
        for eff_pid, raw_entry in summary_entries:
            pre_summary, offloads = extract_plugin_summary_and_offloads(
                eff_pid,
                raw_entry,
                max_plaintext_bytes=PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
                detail_blob=explicit_ptrs.get("detail_blob"),
                memo_blob=explicit_ptrs.get("memo_blob"),
                bundle_blob=explicit_ptrs.get("bundle_blob"),
            )
            rkey = f"plugin_summary:{eff_pid}"
            pre_hash = _canonical_row_hash(
                "plugin_summary",
                {"summary": pre_summary, "explicit_ptrs": explicit_ptrs},
            )
            if not dry_run and self._last_row_hashes.get(rkey) == pre_hash:
                skipped_unchanged += 1
                continue
            summary_hashes[rkey] = pre_hash
            ptrs = dict(explicit_ptrs)
            if not dry_run:
                for off_kind, off_bytes in sorted(offloads.items()):
                    if not off_bytes:
                        continue
                    b_res = self.push_cold_blob(off_bytes, kind=off_kind, logical_id=eff_pid)
                    if b_res.get("uploaded"):
                        cold_blobs_uploaded += 1
                    else:
                        cold_blobs_cached += 1
                    ptr = sanitize_cold_blob_pointer(b_res)
                    pkey = _BLOB_POINTER_KEY_FOR_KIND.get(off_kind)
                    if ptr and pkey:
                        ptrs[pkey] = ptr
            summary_rec = compact_plugin_summary(
                eff_pid,
                raw_entry,
                max_plaintext_bytes=PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
                detail_blob=ptrs.get("detail_blob"),
                memo_blob=ptrs.get("memo_blob"),
                bundle_blob=ptrs.get("bundle_blob"),
            )
            pts = _normalize_iso_utc(summary_rec.get("captured_at_utc"), fallback=now) or now
            pending_entities.append(("plugin_summary", eff_pid, summary_rec, pts))

        rows_to_push: list[dict[str, Any]] = []
        new_hashes: dict[str, str] = {}
        for etype, eid, rec, ts in pending_entities:
            rkey = f"{etype}:{eid}"
            rhash = summary_hashes[rkey] if etype == "plugin_summary" else _canonical_row_hash(etype, rec)
            if not dry_run and self._last_row_hashes.get(rkey) == rhash:
                skipped_unchanged += 1
                continue
            new_hashes[rkey] = rhash
            rows_to_push.append(
                {
                    "entity_type": etype,
                    "entity_id": eid,
                    "scope": "full_vault",
                    "record": rec,
                    "client_ts_utc": ts,
                }
            )

        if dry_run:
            return {
                "ok": True,
                "dry_run": True,
                "ai_execution": False,
                "pushed_rows": 0,
                "would_push_rows": len(rows_to_push),
                "skipped_unchanged": skipped_unchanged,
                "skipped_dust_positions": skipped_dust_positions,
                "skipped_invalid_or_dust_trades": skipped_invalid_or_dust_trades,
                "cold_blobs_uploaded": cold_blobs_uploaded,
                "cold_blobs_cached": cold_blobs_cached,
                "row_keys": [f"{r['entity_type']}:{r['entity_id']}" for r in rows_to_push],
                "latest_rev": 0,
                "room_epoch": "",
            }

        if not rows_to_push:
            return {
                "ok": True,
                "dry_run": False,
                "ai_execution": False,
                "pushed_rows": 0,
                "applied": 0,
                "deduped": 0,
                "stale": 0,
                "skipped_unchanged": skipped_unchanged,
                "skipped_dust_positions": skipped_dust_positions,
                "skipped_invalid_or_dust_trades": skipped_invalid_or_dust_trades,
                "cold_blobs_uploaded": cold_blobs_uploaded,
                "cold_blobs_cached": cold_blobs_cached,
                "latest_rev": 0,
                "room_epoch": "",
            }

        push_res = self.push_rows(rows_to_push)
        self._last_row_hashes.update(new_hashes)
        return {
            **push_res,
            "dry_run": False,
            "ai_execution": False,
            "skipped_unchanged": skipped_unchanged,
            "skipped_dust_positions": skipped_dust_positions,
            "skipped_invalid_or_dust_trades": skipped_invalid_or_dust_trades,
            "cold_blobs_uploaded": cold_blobs_uploaded,
            "cold_blobs_cached": cold_blobs_cached,
        }


__all__ = [
    "ALLOWED_COLD_BLOB_KINDS",
    "COLD_BLOB_MAX_BYTES",
    "COLD_BLOB_POINTER_KEYS",
    "COLD_BLOB_THRESHOLD_BYTES",
    "DEFAULT_RELAY_URL",
    "DUST_NOTIONAL_THRESHOLD_USD",
    "PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES",
    "PLUGIN_SUMMARY_MAX_WIRE_BYTES",
    "STANDARD_ENTITY_TYPES",
    "SyncAuthError",
    "SyncError",
    "SyncOfflineError",
    "SyncValidationError",
    "TradeLocalSyncClient",
    "VAULT_ENTITY_TYPES",
    "VOLATILE_TICK_KEYS",
    "assert_ai_execution_disabled",
    "compact_plugin_summary",
    "dedupe_trades",
    "extract_plugin_summary_and_offloads",
    "is_dust_notional",
    "normalize_account",
    "normalize_position",
    "normalize_trade",
    "sanitize_cold_blob_pointer",
    "strip_volatile_fields",
]
