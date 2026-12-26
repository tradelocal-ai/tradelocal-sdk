"""TradeLocal.ai Starter Grader: Revenge Risk & Playbook Grade Rule."""

from __future__ import annotations

from datetime import datetime
from typing import Any


def _scope_key(trade: dict[str, Any]) -> tuple[Any, int, str]:
    return (
        trade.get("account_id"),
        int(trade.get("is_paper") or 0),
        str(trade.get("backtest_session_id") or ""),
    )


def _parse_ts(ts: Any) -> float:
    if not ts:
        return 0.0
    try:
        return datetime.fromisoformat(str(ts).strip().replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


def grade_trade(
    _ctx: Any,
    trade: dict[str, Any],
    context_trades: list[dict[str, Any]],
    playbooks: list[dict[str, Any]],
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    p = params or {}
    window_sec = max(1.0, float(p.get("revenge_window_minutes", 15))) * 60.0
    loss_streak_threshold = max(1, int(p.get("loss_streak_threshold", 2)))
    max_risk_r = max(0.25, float(p.get("max_risk_r", 1.5)))

    my_scope = _scope_key(trade)
    entry_ts = _parse_ts(trade.get("entry_time") or trade.get("ts_utc"))

    prior_scoped = [
        t
        for t in (context_trades or [])
        if isinstance(t, dict)
        and t.get("id") != trade.get("id")
        and _scope_key(t) == my_scope
        and (entry_ts == 0.0 or _parse_ts(t.get("exit_time") or t.get("entry_time") or t.get("ts_utc")) <= entry_ts)
    ]
    prior_scoped.sort(key=lambda t: _parse_ts(t.get("exit_time") or t.get("entry_time") or t.get("ts_utc")))

    tags: list[str] = []
    violations: list[str] = []

    for prev in reversed(prior_scoped):
        prev_r = float(prev.get("r_multiple") or 0.0)
        prev_exit = _parse_ts(prev.get("exit_time") or prev.get("entry_time") or prev.get("ts_utc"))
        if prev_r < 0.0 and entry_ts > 0.0 and prev_exit > 0.0 and (entry_ts - prev_exit) <= window_sec:
            tags.append("Revenge Risk")
            violations.append("rapid_reentry_after_loss")
            break

    loss_streak = 0
    for prev in reversed(prior_scoped):
        if float(prev.get("r_multiple") or 0.0) < 0.0:
            loss_streak += 1
        else:
            break
    if loss_streak >= loss_streak_threshold and "Revenge Risk" not in tags:
        tags.append("Revenge Risk")
        violations.append("loss_streak_reentry")

    r_mult = float(trade.get("r_multiple") or 0.0)
    if r_mult < -max_risk_r:
        tags.append("Oversized")
        violations.append("exceeded_max_risk_r")

    followed = bool(trade.get("followed_plan", False))
    pb_ids = {pb.get("id") for pb in (playbooks or []) if isinstance(pb, dict) and pb.get("id")}
    has_playbook = bool(trade.get("playbook_id")) and (not pb_ids or trade.get("playbook_id") in pb_ids)

    if followed and not violations and has_playbook and r_mult >= 1.0:
        grade = "A+"
    elif followed and not violations and r_mult >= 0.0:
        grade = "A"
    elif len(violations) <= 1 and r_mult >= -1.0 and "Revenge Risk" not in tags:
        grade = "B"
    else:
        grade = "C"

    return {
        "grade": grade,
        "tags": tags,
        "adherence_delta": round(-0.2 * len(violations), 2) if violations else 0.1,
        "violations": violations,
        "notes": f"Auto-tagged: {', '.join(tags)}" if tags else "Within plan boundaries",
    }


def register(ctx: Any) -> None:
    ctx.register_hook(
        "grader",
        {
            "id": "revenge-risk-and-grade-rule",
            "name": "Revenge Risk & Playbook Grade Rule",
            "grade_trade": grade_trade,
        },
    )
