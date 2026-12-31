"""Deterministic Risk Cage for TradeLocal Lab Kit (`ai_execution: false`).

Pure Python 3.11+ standard library only — zero LLM calls, zero broker order placement.
Enforces:
1. Permanent `ai_execution: false` invariant AND hard rejection of any automated
   LLM/AI/agent/MCP-originated order request.
2. Daily loss kill-switch (default `-1.5%`, never looser than `-1.5%`).
3. Maximum portfolio drawdown halt (default `15.0%`, ceiling `15.0%`).
4. Single-symbol position cap (exempting configured T-bill sweep symbol) & gross leverage `<= 1.0x`.
5. Deterministic `SGOV` (short-duration T-bill ETF) idle cash-sweep allocator.
6. One-way `PAUSE` & `remote_pause_requested` honoring (`ACTIVE -> PAUSED` only).
7. Strict human-only typed `RESUME` confirmation validation (`confirmation == "RESUME"`).
8. Sleeve lifecycle checks (blocks `is_calibration_fixture == 1` and `< 30` paper days from live mode).
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import json
from pathlib import Path
import sys
from typing import Any

LAB_ROOT = Path(__file__).resolve().parent.parent
if str(LAB_ROOT) not in sys.path:
    sys.path.insert(0, str(LAB_ROOT))

from data.db_schema import connect_db, init_lab_db, record_heartbeat, record_risk_event, utc_now_iso

AI_EXECUTION = False
DEFAULT_CONFIG_PATH = LAB_ROOT / "execution" / "config.json"
DEFAULT_TEMPLATE_PATH = LAB_ROOT / "execution" / "config.template.json"

_AI_ORIGIN_TOKENS = frozenset(
    {
        "ai",
        "llm",
        "agent",
        "mcp",
        "prompt",
        "claude",
        "gpt",
        "openai",
        "gemini",
        "anthropic",
        "grok",
        "ollama",
        "copilot",
        "chatbot",
        "autonomous_ai",
    }
)


class ConstitutionViolationError(RuntimeError):
    """Raised when a config or action violates a non-negotiable Lab Constitution law."""


class AIExecutionForbiddenError(ConstitutionViolationError):
    """Raised whenever `ai_execution` is enabled or an LLM/AI origin attempts an order."""


@dataclass(frozen=True)
class RiskDecision:
    approved: bool
    status: str
    approved_weights: dict[str, float]
    cash_sweep_symbol: str | None = None
    cash_sweep_weight: float = 0.0
    reasons: list[str] = field(default_factory=list)
    kill_switch_triggered: bool = False
    emergency_flatten: bool = False


def _looks_like_ai_origin(origin: str) -> bool:
    clean = str(origin or "").strip().lower().replace("-", "_").replace(" ", "_")
    if not clean:
        return False
    tokens = set(clean.split("_"))
    return bool(tokens & _AI_ORIGIN_TOKENS) or any(tok in clean for tok in ("llm", "chatgpt", "claude", "gemini", "openai", "mcp"))


class RiskCage:
    """Deterministic pre-trade and portfolio-level risk enforcement engine."""

    def __init__(self, config_path: Path | str = DEFAULT_CONFIG_PATH, db_path: Path | str | None = None) -> None:
        self.config_path = Path(config_path).expanduser().resolve()
        self.config = self._load_config()
        self._assert_invariants(self.config)
        if db_path is not None:
            self.db_path = Path(db_path).expanduser().resolve()
        else:
            rel_db = str(self.config.get("database_path") or "data/trading.db")
            p = Path(rel_db)
            self.db_path = p if p.is_absolute() else (self.config_path.parent.parent / p).resolve()
        init_lab_db(
            self.db_path,
            account_label=f"{self.config.get('lab_name', 'Local Lab')} Paper Account",
            starting_equity=float(self.config.get("starting_equity_usd", 10000.0)),
        )

    def _load_config(self) -> dict[str, Any]:
        if not self.config_path.exists():
            raise FileNotFoundError(f"Execution config not found: {self.config_path}")
        return json.loads(self.config_path.read_text(encoding="utf-8"))

    def _save_config(self) -> None:
        self._assert_invariants(self.config)
        tmp = self.config_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self.config, indent=2) + "\n", encoding="utf-8")
        tmp.replace(self.config_path)

    @staticmethod
    def _assert_invariants(cfg: dict[str, Any]) -> None:
        if cfg.get("ai_execution", True) is not False:
            raise AIExecutionForbiddenError("LAW 1 VIOLATION: `ai_execution` MUST be strictly boolean false.")

        limits = cfg.get("risk_limits") if isinstance(cfg.get("risk_limits"), dict) else {}
        daily_pct_top = float(cfg.get("daily_loss_kill_switch_pct", -1.5))
        daily_loss_frac = float(limits.get("max_daily_loss_pct", abs(daily_pct_top) / 100.0))
        if daily_pct_top < -1.5 - 1e-9 or daily_loss_frac > 0.015 + 1e-12:
            raise ConstitutionViolationError(
                "LAW 6 VIOLATION: Daily loss kill-switch cannot be looser than -1.5% (0.015)."
            )

        max_dd_pct_top = float(cfg.get("max_drawdown_pct", 15.0))
        max_dd_frac = float(limits.get("max_drawdown_pct", max_dd_pct_top / 100.0))
        if max_dd_pct_top > 15.0 + 1e-9 or max_dd_frac > 0.15 + 1e-12:
            raise ConstitutionViolationError(
                "LAW 4/6 VIOLATION: Max drawdown ceiling cannot exceed 15.0% (0.15)."
            )

        if float(limits.get("max_gross_leverage", 1.0)) > 1.0 + 1e-12:
            raise ConstitutionViolationError("LAW 6 VIOLATION: `max_gross_leverage` cannot exceed 1.0x.")

        if float(limits.get("min_slippage_bps", 2.0)) < 2.0 - 1e-12:
            raise ConstitutionViolationError("LAW 3 VIOLATION: `min_slippage_bps` must be >= 2.0 bps for spot.")

        if int(cfg.get("paper_min_days", limits.get("paper_min_days", 30))) < 30:
            raise ConstitutionViolationError("LAW 6 VIOLATION: `paper_min_days` must be >= 30 calendar days.")

        if float(limits.get("max_starter_allocation_pct", 0.05)) > 0.05 + 1e-12:
            raise ConstitutionViolationError("LAW 6 VIOLATION: `max_starter_allocation_pct` cannot exceed 5.0% (0.05).")

    def reload(self) -> dict[str, Any]:
        self.config = self._load_config()
        self._assert_invariants(self.config)
        return self.config

    def _effective_status_and_remote_pause(self) -> str:
        """Honor one-way `remote_pause_requested` immediately whenever true."""
        self.reload()
        current = str(self.config.get("status", "PAUSED")).upper()
        if bool(self.config.get("remote_pause_requested", False)):
            if current != "PAUSED":
                self.config["status"] = "PAUSED"
                sentinel = self.config.setdefault("sentinel", {})
                sentinel["last_check_utc"] = utc_now_iso()
                sentinel["last_status"] = "PAUSED"
                sentinel["last_pause_reason"] = "remote_pause_requested=true"
                sentinel["last_paused_by"] = "remote_pause"
                self._save_config()
                record_risk_event(
                    self.db_path,
                    severity="CRITICAL",
                    source="remote_pause",
                    status_before=current,
                    status_after="PAUSED",
                    rule_code="REMOTE_PAUSE_REQUESTED",
                    message="Honored one-way remote_pause_requested=true; transitioned to PAUSED.",
                )
            return "PAUSED"
        return current

    @property
    def status(self) -> str:
        return self._effective_status_and_remote_pause()

    @property
    def mode(self) -> str:
        self.reload()
        return str(self.config.get("mode", "paper")).lower()

    @property
    def cash_sweep_symbol(self) -> str | None:
        if not bool(self.config.get("sgov_sweep_enabled", True)):
            return None
        sym = str(self.config.get("sgov_symbol", "SGOV")).strip().upper()
        return sym or None

    def guard_origin(self, origin: str, *, context: str = "order_submission") -> None:
        """Permanently block any LLM/AI/agent/MCP-originated order call."""
        if self.config.get("ai_execution", True) is not False or _looks_like_ai_origin(origin):
            msg = f"AI_EXECUTION_BLOCKED: Rejected `{context}` from origin `{origin}` (ai_execution is permanently false)."
            record_risk_event(
                self.db_path,
                severity="CRITICAL",
                source=str(origin or "unknown"),
                status_before=str(self.config.get("status", "PAUSED")).upper(),
                status_after=str(self.config.get("status", "PAUSED")).upper(),
                rule_code="AI_EXECUTION_BLOCKED",
                message=msg,
                metrics={"context": context, "origin": origin},
            )
            raise AIExecutionForbiddenError(msg)

    def pause_system(
        self,
        *,
        source: str,
        rule_code: str,
        reason: str,
        metrics: dict[str, Any] | None = None,
    ) -> str:
        """One-way circuit breaker: flips `status` -> PAUSED and logs immutably."""
        self.reload()
        before = str(self.config.get("status", "PAUSED")).upper()
        self.config["status"] = "PAUSED"
        sentinel = self.config.setdefault("sentinel", {})
        sentinel["last_check_utc"] = utc_now_iso()
        sentinel["last_status"] = "PAUSED"
        sentinel["last_pause_reason"] = reason
        sentinel["last_paused_by"] = source
        self._save_config()
        record_risk_event(
            self.db_path,
            severity="CRITICAL",
            source=source,
            status_before=before,
            status_after="PAUSED",
            rule_code=rule_code,
            message=reason,
            metrics=metrics,
        )
        record_heartbeat(
            self.db_path,
            component="risk_cage",
            status="PAUSED",
            system_status="PAUSED",
            mode=self.mode,
            details={"rule_code": rule_code, "source": source},
        )
        return "PAUSED"

    def request_remote_pause(self, *, reason: str = "Remote pause requested") -> dict[str, Any]:
        """Set one-way `remote_pause_requested: true` and immediately halt."""
        self.reload()
        self.config["remote_pause_requested"] = True
        self._save_config()
        after = self.pause_system(
            source="remote_pause",
            rule_code="REMOTE_PAUSE_REQUESTED",
            reason=reason,
        )
        return {"ok": True, "status": after, "remote_pause_requested": True}

    def request_resume(
        self,
        confirmation_text: str,
        *,
        actor: str = "human_owner",
        clear_remote_pause: bool = False,
        reason: str = "",
    ) -> dict[str, Any]:
        """Resume `PAUSED -> ACTIVE` ONLY with exact typed `RESUME` from a human actor."""
        self.guard_origin(actor, context="resume_system")
        self.reload()
        before = str(self.config.get("status", "PAUSED")).upper()
        if confirmation_text != "RESUME":
            record_risk_event(
                self.db_path,
                severity="WARN",
                source=actor,
                status_before=before,
                status_after=before,
                rule_code="RESUME_CONFIRMATION_INVALID",
                message="Rejected resume attempt: exact uppercase confirmation text 'RESUME' is required.",
            )
            return {
                "ok": False,
                "status": before,
                "error": "Exact uppercase confirmation string 'RESUME' is required.",
            }
        if bool(self.config.get("remote_pause_requested", False)) and not clear_remote_pause:
            return {
                "ok": False,
                "status": before,
                "error": "remote_pause_requested is still true; pass clear_remote_pause=True after incident review.",
            }
        self.config["remote_pause_requested"] = False
        self.config["status"] = "ACTIVE"
        self._save_config()
        record_risk_event(
            self.db_path,
            severity="INFO",
            source=actor,
            status_before=before,
            status_after="ACTIVE",
            rule_code="HUMAN_TYPED_RESUME",
            message=reason or "Human operator confirmed typed RESUME.",
        )
        return {"ok": True, "status": "ACTIVE", "remote_pause_requested": False}

    def check_portfolio_circuit_breakers(
        self,
        *,
        account_id: int = 1,
        session_date: str,
        sod_equity: float,
        current_equity: float,
        peak_equity: float,
    ) -> tuple[bool, list[str]]:
        """Evaluate daily `-1.5%` kill-switch and `15.0%` max drawdown circuit breaker."""
        self.reload()
        limits = self.config["risk_limits"]
        max_daily_loss = float(limits["max_daily_loss_pct"])
        max_dd = float(limits["max_drawdown_pct"])

        if sod_equity <= 0 or current_equity <= 0 or peak_equity <= 0:
            self.pause_system(
                source="risk_cage",
                rule_code="INVALID_EQUITY_STATE",
                reason=f"Invalid equity state: sod={sod_equity}, current={current_equity}, peak={peak_equity}",
            )
            return False, ["INVALID_EQUITY_STATE"]

        daily_pnl_usd = current_equity - sod_equity
        daily_pnl_pct = daily_pnl_usd / sod_equity
        eff_peak = max(peak_equity, current_equity)
        drawdown_pct = max(0.0, (eff_peak - current_equity) / eff_peak)

        with connect_db(self.db_path, readonly=False) as conn:
            conn.execute(
                """
                INSERT INTO algo_daily_equity (
                  account_id, session_date, sod_equity, current_equity, peak_equity,
                  daily_pnl_usd, daily_pnl_pct, drawdown_pct, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(account_id, session_date) DO UPDATE SET
                  current_equity = excluded.current_equity,
                  peak_equity = MAX(algo_daily_equity.peak_equity, excluded.peak_equity),
                  daily_pnl_usd = excluded.daily_pnl_usd,
                  daily_pnl_pct = excluded.daily_pnl_pct,
                  drawdown_pct = excluded.drawdown_pct,
                  updated_at_utc = excluded.updated_at_utc
                """,
                (
                    int(account_id),
                    session_date,
                    round(sod_equity, 2),
                    round(current_equity, 2),
                    round(eff_peak, 2),
                    round(daily_pnl_usd, 2),
                    round(daily_pnl_pct, 6),
                    round(drawdown_pct, 6),
                    utc_now_iso(),
                ),
            )

        breaches: list[str] = []
        if daily_pnl_pct <= -max_daily_loss + 1e-12:
            msg = (
                f"Daily loss kill-switch breached: {daily_pnl_pct * 100:.2f}% "
                f"<= -{max_daily_loss * 100:.2f}% (PnL ${daily_pnl_usd:,.2f})."
            )
            self.pause_system(
                source="risk_cage",
                rule_code="DAILY_LOSS_KILL_SWITCH",
                reason=msg,
                metrics={"daily_pnl_pct": round(daily_pnl_pct, 6), "limit": -max_daily_loss},
            )
            breaches.append(msg)

        if drawdown_pct >= max_dd - 1e-12:
            msg = (
                f"Max drawdown circuit breaker breached: {drawdown_pct * 100:.2f}% "
                f">= {max_dd * 100:.2f}% ceiling."
            )
            self.pause_system(
                source="risk_cage",
                rule_code="MAX_DRAWDOWN_BREAKER",
                reason=msg,
                metrics={"drawdown_pct": round(drawdown_pct, 6), "limit": max_dd},
            )
            breaches.append(msg)

        return len(breaches) == 0, breaches

    def compute_cash_sweep_allocation(
        self,
        active_weights: dict[str, float],
        *,
        cash_buffer_pct: float | None = None,
        sweep_symbol: str | None = None,
        enabled: bool | None = None,
    ) -> dict[str, Any]:
        """Compute deterministic SGOV idle cash sweep weight preserving gross leverage <= 1.0x."""
        self.reload()
        is_enabled = bool(self.config.get("sgov_sweep_enabled", True)) if enabled is None else bool(enabled)
        sym = (sweep_symbol or self.config.get("sgov_symbol", "SGOV")).strip().upper()
        buf = max(0.0, min(0.5, float(self.config.get("cash_buffer_pct", 0.02) if cash_buffer_pct is None else cash_buffer_pct)))

        non_sweep = {k.upper(): float(v) for k, v in active_weights.items() if k.upper() != sym}
        active_gross = sum(abs(v) for v in non_sweep.values())
        sweep_weight = max(0.0, round(1.0 - buf - active_gross, 6)) if is_enabled else 0.0
        total_gross = round(active_gross + sweep_weight, 6)
        return {
            "enabled": is_enabled,
            "symbol": sym if is_enabled else None,
            "active_gross_weight": round(active_gross, 6),
            "cash_buffer_pct": round(buf, 6),
            "sweep_weight": sweep_weight,
            "total_gross_weight": total_gross,
        }

    def validate_sleeve_eligibility(self, sleeve_id: str, requested_allocation_pct: float) -> tuple[bool, float, str]:
        """Enforce calibration lock, audit gates, paper day minimum, and starter live cap."""
        self.reload()
        limits = self.config["risk_limits"]
        min_days = int(self.config.get("paper_min_days", limits.get("paper_min_days", 30)))
        starter_cap = float(limits["max_starter_allocation_pct"])

        with connect_db(self.db_path, readonly=True) as conn:
            row = conn.execute("SELECT * FROM algo_sleeves WHERE sleeve_id = ?", (sleeve_id,)).fetchone()
        if row is None:
            return False, 0.0, f"Sleeve `{sleeve_id}` is not registered in `algo_sleeves`."
        if int(row["ai_execution"]) != 0:
            return False, 0.0, f"LAW 1 BLOCK: `{sleeve_id}` has non-zero ai_execution."
        if self.mode == "live" and int(row["is_calibration_fixture"]) == 1:
            return False, 0.0, f"LIVE BLOCKED: `{sleeve_id}` is an educational calibration fixture (paper-only)."
        if row["code_audit_verdict"] != "PASS" or row["stat_audit_verdict"] != "PASS":
            return False, 0.0, f"Sleeve `{sleeve_id}` requires CODE_AUDIT=PASS and STAT_AUDIT=PASS."
        stage = str(row["lifecycle_stage"])
        if stage in {"CANDIDATE", "PAUSED", "RETIRED"}:
            return False, 0.0, f"Sleeve `{sleeve_id}` is in non-tradable stage `{stage}`."
        if self.mode == "live":
            if stage == "PAPER_TESTING":
                return False, 0.0, f"LIVE BLOCKED: `{sleeve_id}` is still in PAPER_TESTING."
            if int(row["paper_days_completed"]) < min_days:
                return False, 0.0, f"LIVE BLOCKED: `{sleeve_id}` has {row['paper_days_completed']}/{min_days} paper days."
        alloc = min(max(0.0, float(requested_allocation_pct)), max(0.0, float(row["allocation_pct"])), 1.0)
        if stage == "STARTER_LIVE" and alloc > starter_cap:
            alloc = starter_cap
        return True, round(alloc, 6), "OK"

    def validate_net_targets(
        self,
        *,
        net_weights: dict[str, float],
        session_date: str,
        sod_equity: float,
        current_equity: float,
        peak_equity: float,
        account_id: int = 1,
        origin: str = "deterministic_sleeve",
        include_cash_sweep: bool = True,
    ) -> RiskDecision:
        """Gate netted weights through AI guard, status/remote pause, circuit breakers, caps, and SGOV sweep."""
        self.guard_origin(origin, context="validate_net_targets")
        st = self.status
        if st != "ACTIVE":
            reason = f"Execution halted: status={st} (must be ACTIVE)."
            record_risk_event(
                self.db_path,
                severity="WARN",
                source="risk_cage",
                status_before=st,
                status_after=st,
                rule_code="STATUS_HALT",
                message=reason,
            )
            return RiskDecision(approved=False, status=st, approved_weights={}, reasons=[reason])

        healthy, breaches = self.check_portfolio_circuit_breakers(
            account_id=account_id,
            session_date=session_date,
            sod_equity=sod_equity,
            current_equity=current_equity,
            peak_equity=peak_equity,
        )
        if not healthy:
            return RiskDecision(
                approved=False,
                status="PAUSED",
                approved_weights={},
                reasons=breaches,
                kill_switch_triggered=True,
                emergency_flatten=True,
            )

        limits = self.config["risk_limits"]
        max_sym = float(limits["max_single_symbol_weight_pct"])
        max_gross = float(limits["max_gross_leverage"])
        sweep_sym = self.cash_sweep_symbol

        clamped: dict[str, float] = {}
        reasons: list[str] = []
        for sym, raw_w in net_weights.items():
            sym_u = sym.strip().upper()
            w = float(raw_w)
            if sym_u != sweep_sym and abs(w) > max_sym:
                new_w = max_sym if w > 0 else -max_sym
                reasons.append(f"Clamped {sym_u} weight {w:.4f} -> {new_w:.4f} (position cap {max_sym:.2f}).")
                w = new_w
            clamped[sym_u] = round(w, 6)

        gross_exp = sum(abs(v) for v in clamped.values())
        if gross_exp > max_gross + 1e-12 and gross_exp > 0:
            scale = max_gross / gross_exp
            reasons.append(f"Scaled gross exposure {gross_exp:.4f} -> {max_gross:.4f} (leverage cap).")
            clamped = {k: round(v * scale, 6) for k, v in clamped.items()}

        sweep_alloc = self.compute_cash_sweep_allocation(clamped)
        sw_weight = 0.0
        if include_cash_sweep and sweep_alloc["enabled"] and sweep_alloc["symbol"] and sweep_alloc["sweep_weight"] > 0:
            sw_sym = str(sweep_alloc["symbol"])
            sw_weight = float(sweep_alloc["sweep_weight"])
            clamped[sw_sym] = round(sw_weight, 6)

        return RiskDecision(
            approved=True,
            status="ACTIVE",
            approved_weights=clamped,
            cash_sweep_symbol=sweep_alloc["symbol"],
            cash_sweep_weight=sw_weight,
            reasons=reasons or ["ALL_RISK_CHECKS_PASSED"],
            kill_switch_triggered=False,
            emergency_flatten=False,
        )


def main() -> int:
    parser = argparse.ArgumentParser(description="TradeLocal Lab Kit — Deterministic Risk Cage CLI")
    parser.add_argument("--config", default=str(DEFAULT_CONFIG_PATH))
    parser.add_argument("--db", default=None)
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--pause", action="store_true")
    parser.add_argument("--reason", default="")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--confirm", default="", help="Must be exact uppercase RESUME")
    parser.add_argument("--clear-remote-pause", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    cage = RiskCage(config_path=args.config, db_path=args.db)
    if args.pause:
        if not args.reason.strip():
            raise SystemExit("ERROR: --pause requires --reason.")
        cage.pause_system(source="cli_operator", rule_code="MANUAL_PAUSE", reason=args.reason.strip())
        print(json.dumps({"ok": True, "ai_execution": False, "status": cage.status}, indent=2))
        return 0
    if args.resume:
        res = cage.request_resume(
            args.confirm,
            actor="human_owner",
            clear_remote_pause=bool(args.clear_remote_pause),
            reason=args.reason.strip(),
        )
        print(json.dumps(res, indent=2))
        return 0 if res["ok"] else 1

    print(
        json.dumps(
            {
                "ok": True,
                "ai_execution": False,
                "lab_name": cage.config.get("lab_name"),
                "mode": cage.mode,
                "status": cage.status,
                "remote_pause_requested": bool(cage.config.get("remote_pause_requested", False)),
                "sgov_sweep_enabled": bool(cage.config.get("sgov_sweep_enabled", True)),
                "risk_limits": cage.config["risk_limits"],
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
