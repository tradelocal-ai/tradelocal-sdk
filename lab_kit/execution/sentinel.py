"""Deterministic Macro & Volatility Sentinel for TradeLocal Lab Kit.

Pure Python 3.11+ standard library core (`ai_execution: false`).
Monitors:
1. Macro Event Calendar (`data/macro_calendar.sample.json` fallback) for imminent FOMC/CPI/NFP events.
2. VIX / VIX3M Volatility Regime (contango vs backwardation, spot VIX >= 35, 1-day spike >= +35%).
3. Portfolio Headroom via strict read-only SQLite URI (`?mode=ro` + `PRAGMA query_only = ON`).

Offline-safe:
- Supports `--dry-run`, `--json`, and automatic deterministic offline sample mode
  when no volatility file/cache is present and network access is disabled or unavailable.
- Authority: ONE-WAY `ACTIVE -> PAUSED` ONLY (skipped in `--dry-run`). Never resumes `ACTIVE`.
"""

from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any

LAB_ROOT = Path(__file__).resolve().parent.parent
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from data.db_schema import record_heartbeat, utc_now_iso
from data.mcp_bridge import read_portfolio_snapshot
from execution.risk_cage import DEFAULT_TEMPLATE_PATH, RiskCage

AI_EXECUTION = False

OFFLINE_SAMPLE_VOL: dict[str, Any] = {
    "session_date": "2027-01-12",
    "vix_spot": 15.8,
    "vix_prev": 15.2,
    "vix3m": 18.1,
    "data_source": "offline_sample",
}


def check_macro_calendar(calendar_path: Path, session_date: str) -> dict[str, Any]:
    if not calendar_path.is_file():
        return {
            "status": "WARN",
            "calendar_path": str(calendar_path),
            "imminent_events": [],
            "tripwire_breached": False,
        }
    cal = json.loads(calendar_path.read_text(encoding="utf-8"))
    ref_d = date.fromisoformat(session_date[:10])
    imminent: list[dict[str, Any]] = []
    for ev in cal.get("events", []):
        ev_d = date.fromisoformat(str(ev["date"])[:10])
        diff = (ev_d - ref_d).days
        if 0 <= diff <= 1:
            imminent.append({**ev, "days_away": diff})
    return {
        "status": "ELEVATED" if imminent else "GREEN",
        "sample_fixture": bool(cal.get("sample", False)),
        "session_date": session_date[:10],
        "imminent_events": imminent,
        "tripwire_breached": False,
    }


def _load_volatility_snapshot(vol_data_path: Path | None, *, offline: bool) -> dict[str, Any]:
    if vol_data_path is not None and vol_data_path.is_file():
        payload = json.loads(vol_data_path.read_text(encoding="utf-8"))
        return {
            "session_date": str(payload.get("session_date") or utc_now_iso()[:10]),
            "vix_spot": float(payload["vix_spot"]),
            "vix_prev": float(payload.get("vix_prev", payload["vix_spot"])),
            "vix3m": float(payload["vix3m"]) if payload.get("vix3m") is not None else None,
            "data_source": str(vol_data_path.name),
        }
    if offline:
        return dict(OFFLINE_SAMPLE_VOL)
    try:
        import yfinance as yf  # type: ignore[import-not-found]

        vix = yf.download("^VIX", period="10d", progress=False)
        v3 = yf.download("^VIX3M", period="10d", progress=False)
        if vix is not None and len(vix) >= 2:
            v_spot = float(vix["Close"].iloc[-1].iloc[0] if hasattr(vix["Close"].iloc[-1], "iloc") else vix["Close"].iloc[-1])
            v_prev = float(vix["Close"].iloc[-2].iloc[0] if hasattr(vix["Close"].iloc[-2], "iloc") else vix["Close"].iloc[-2])
            v3_val = None
            if v3 is not None and len(v3) >= 1:
                v3_val = float(v3["Close"].iloc[-1].iloc[0] if hasattr(v3["Close"].iloc[-1], "iloc") else v3["Close"].iloc[-1])
            return {
                "session_date": str(vix.index[-1])[:10],
                "vix_spot": v_spot,
                "vix_prev": v_prev,
                "vix3m": v3_val,
                "data_source": "yfinance_live",
            }
    except Exception:
        pass
    return dict(OFFLINE_SAMPLE_VOL)


def evaluate_volatility_regime(vol: dict[str, Any], sentinel_cfg: dict[str, Any]) -> dict[str, Any]:
    vix_thresh = float(sentinel_cfg.get("vix_pause_threshold", 35.0))
    spike_thresh = float(sentinel_cfg.get("vix_1d_spike_pct_threshold", 35.0))
    ratio_warn = float(sentinel_cfg.get("vix_vix3m_backwardation_warn", 1.05))

    spot = float(vol["vix_spot"])
    prev = float(vol["vix_prev"])
    spike_pct = ((spot / prev) - 1.0) * 100.0 if prev > 0 else 0.0
    v3 = float(vol["vix3m"]) if vol.get("vix3m") is not None else None
    ratio = round(spot / v3, 4) if (v3 is not None and v3 > 0) else None

    if ratio is None:
        term_structure = "unknown"
    elif ratio > ratio_warn:
        term_structure = "backwardation_alert"
    elif ratio > 1.0:
        term_structure = "mild_backwardation"
    else:
        term_structure = "contango"

    breaches: list[str] = []
    if spot >= vix_thresh:
        breaches.append(f"Spot VIX {spot:.2f} >= pause threshold {vix_thresh:.1f}")
    if spike_pct >= spike_thresh:
        breaches.append(f"VIX 1-day spike {spike_pct:+.2f}% >= pause threshold +{spike_thresh:.1f}%")

    status = "TRIPPED_PAUSED" if breaches else ("ELEVATED" if term_structure == "backwardation_alert" else "GREEN")
    return {
        "status": status,
        "data_source": vol.get("data_source", "offline_sample"),
        "vix_spot": round(spot, 4),
        "vix_prev": round(prev, 4),
        "vix_1d_change_pct": round(spike_pct, 4),
        "vix3m": round(v3, 4) if v3 is not None else None,
        "vix_vix3m_ratio": ratio,
        "term_structure": term_structure,
        "tripwire_breached": bool(breaches),
        "breach_reasons": breaches,
    }


def check_portfolio_headroom(db_path: Path, risk_limits: dict[str, Any]) -> dict[str, Any]:
    snap = read_portfolio_snapshot(db_path)
    max_daily = float(risk_limits.get("max_daily_loss_pct", 0.015))
    max_dd = float(risk_limits.get("max_drawdown_pct", 0.15))
    recent = snap.get("recent_equity") or []
    daily_pnl_pct = float(recent[0]["daily_pnl_pct"]) if recent else 0.0
    dd_pct = float(recent[0]["drawdown_pct"]) if recent else 0.0
    elevated = (daily_pnl_pct <= -0.75 * max_daily) or (dd_pct >= 0.75 * max_dd)
    return {
        "status": "ELEVATED" if elevated else "GREEN",
        "read_only_verified": bool(snap.get("read_only_enforced", False)),
        "registered_sleeves": len(snap.get("sleeves") or []),
        "latest_daily_pnl_pct": round(daily_pnl_pct, 6),
        "latest_drawdown_pct": round(dd_pct, 6),
        "tripwire_breached": False,
    }


def run_sentinel(
    *,
    config_path: Path | str | None = None,
    db_path: Path | str | None = None,
    calendar_path: Path | str | None = None,
    vol_data_path: Path | str | None = None,
    session_date: str | None = None,
    dry_run: bool = False,
    offline: bool = False,
) -> dict[str, Any]:
    """Run all Sentinel pillars; mutate config/DB ONLY when `dry_run=False`."""
    resolved_cfg = Path(config_path).expanduser().resolve() if config_path else None
    if resolved_cfg is None:
        live_cfg = LAB_ROOT / "execution" / "config.json"
        resolved_cfg = live_cfg if live_cfg.is_file() else DEFAULT_TEMPLATE_PATH

    cfg = json.loads(resolved_cfg.read_text(encoding="utf-8"))
    if cfg.get("ai_execution", True) is not False:
        raise RuntimeError("LAW 1 VIOLATION: Sentinel refuses config with ai_execution != false.")

    sentinel_cfg = cfg.get("sentinel") if isinstance(cfg.get("sentinel"), dict) else {}
    limits = cfg.get("risk_limits") if isinstance(cfg.get("risk_limits"), dict) else {}
    cal_path = Path(calendar_path).expanduser().resolve() if calendar_path else (LAB_ROOT / str(sentinel_cfg.get("macro_calendar_path") or "data/macro_calendar.sample.json")).resolve()
    vpath = Path(vol_data_path).expanduser().resolve() if vol_data_path else None

    vol = _load_volatility_snapshot(vpath, offline=(offline or dry_run))
    eff_date = session_date or str(vol.get("session_date") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))

    p_vol = evaluate_volatility_regime(vol, sentinel_cfg)
    p_macro = check_macro_calendar(cal_path, eff_date)

    resolved_db = Path(db_path).expanduser().resolve() if db_path else (LAB_ROOT / str(cfg.get("database_path") or "data/trading.db")).resolve()
    p_headroom = (
        check_portfolio_headroom(resolved_db, limits)
        if resolved_db.is_file()
        else {
            "status": "GREEN",
            "read_only_verified": True,
            "registered_sleeves": 0,
            "latest_daily_pnl_pct": 0.0,
            "latest_drawdown_pct": 0.0,
            "note": "No local trading.db yet (dry-run/offline).",
            "tripwire_breached": False,
        }
    )

    breaches = list(p_vol.get("breach_reasons") or [])
    status_before = str(cfg.get("status", "PAUSED")).upper()
    now_utc = utc_now_iso()

    if breaches:
        overall = "TRIPPED_PAUSED"
        if dry_run:
            status_after = status_before
            action = "DRY_RUN_WOULD_PAUSE"
        else:
            cage = RiskCage(config_path=resolved_cfg, db_path=resolved_db)
            cage.pause_system(
                source="sentinel",
                rule_code="SENTINEL_VOL_PAUSE",
                reason="; ".join(breaches),
                metrics={"vix_spot": p_vol["vix_spot"], "vix_vix3m_ratio": p_vol["vix_vix3m_ratio"]},
            )
            status_after = "PAUSED"
            action = "SYSTEM_PAUSED_ONE_WAY"
    else:
        elevated = any(p["status"] == "ELEVATED" for p in (p_vol, p_macro, p_headroom))
        overall = "ELEVATED" if elevated else "GREEN"
        status_after = status_before
        action = "DRY_RUN_NO_MUTATION" if dry_run else f"HEARTBEAT_{overall}"
        if not dry_run and resolved_db.is_file():
            record_heartbeat(
                resolved_db,
                component="sentinel",
                status=overall,
                system_status=status_after,
                mode=str(cfg.get("mode", "paper")),
                details={"vix_spot": p_vol["vix_spot"], "vix_vix3m_ratio": p_vol["vix_vix3m_ratio"], "imminent_macro": len(p_macro["imminent_events"])},
            )

    return {
        "schema_version": "1.0.0",
        "checked_at_utc": now_utc,
        "session_date": eff_date,
        "ai_execution": False,
        "authority": "ONE_WAY_PAUSE_ONLY",
        "dry_run": bool(dry_run),
        "offline": bool(offline or dry_run),
        "overall_status": overall,
        "would_pause": bool(breaches),
        "tripwires_breached": breaches,
        "status_before": status_before,
        "status_after": status_after,
        "action_taken": action,
        "pillars": {
            "macro_calendar": p_macro,
            "volatility_regime": p_vol,
            "portfolio_headroom": p_headroom,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="TradeLocal Lab Kit — Macro & Volatility Sentinel")
    parser.add_argument("--config", default=None)
    parser.add_argument("--db", default=None)
    parser.add_argument("--calendar", default=None)
    parser.add_argument("--vol-data", default=None, help="Optional JSON file with vix_spot/vix_prev/vix3m")
    parser.add_argument("--session-date", default=None)
    parser.add_argument("--dry-run", action="store_true", help="Do not mutate config or database")
    parser.add_argument("--offline", action="store_true", help="Use local sample data with zero network calls")
    parser.add_argument("--json", action="store_true", help="Output machine-readable JSON")
    args = parser.parse_args()

    rep = run_sentinel(
        config_path=args.config,
        db_path=args.db,
        calendar_path=args.calendar,
        vol_data_path=args.vol_data,
        session_date=args.session_date,
        dry_run=args.dry_run,
        offline=args.offline,
    )
    print(json.dumps(rep, indent=2))
    return 0 if (args.dry_run or rep["overall_status"] != "TRIPPED_PAUSED") else 2


if __name__ == "__main__":
    raise SystemExit(main())
