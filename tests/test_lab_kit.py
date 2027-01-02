"""Comprehensive tests for the MIT-licensed TradeLocal Lab Kit (`lab_kit/`)."""

from __future__ import annotations

import json
from pathlib import Path
import re
import sqlite3
import subprocess
import sys

import pytest

SDK_ROOT = Path(__file__).resolve().parent.parent
LAB_KIT = SDK_ROOT / "lab_kit"
if str(LAB_KIT) not in sys.path:
    sys.path.insert(0, str(LAB_KIT))

from audits.audit_engine import run_blind_code_audit, run_stat_audit  # noqa: E402
from data.cost_tracker import add_usage_entry, build_cost_snapshot, init_ledger  # noqa: E402
from data.db_schema import init_lab_db, register_sleeve  # noqa: E402
from data.market_data import CostConfirmationRequiredError, fetch_databento_cme  # noqa: E402
from data.mcp_bridge import build_all_client_configs, build_mcp_cli_args  # noqa: E402
from execution.risk_cage import (  # noqa: E402
    AIExecutionForbiddenError,
    ConstitutionViolationError,
    RiskCage,
)
from execution.sentinel import run_sentinel  # noqa: E402


def _make_config(tmp_path: Path, **overrides) -> Path:
    base = json.loads((LAB_KIT / "execution" / "config.template.json").read_text(encoding="utf-8"))
    base["lab_name"] = "UnitTest Lab"
    base["tier"] = "starter_free"
    base["database_path"] = str(tmp_path / "data" / "trading.db")
    base.update(overrides)
    cfg_path = tmp_path / "execution" / "config.json"
    cfg_path.parent.mkdir(parents=True, exist_ok=True)
    cfg_path.write_text(json.dumps(base, indent=2) + "\n", encoding="utf-8")
    return cfg_path


def test_manifest_and_constitution_placeholders() -> None:
    manifest = json.loads((LAB_KIT / "lab_kit_manifest.json").read_text(encoding="utf-8"))
    assert manifest["license"] == "MIT"
    assert manifest["version"] == "2.5.0"
    assert manifest["ai_execution"] is False
    assert manifest["auto_promote_to_stage_2_live"] is False
    assert manifest["oauth_proxy_allowed"] is False
    assert manifest["tradelocal_software_monthly_usd"] == 0.0
    for entry in manifest["files"]:
        assert (LAB_KIT / entry["path"]).is_file(), f"Missing manifest file: {entry['path']}"

    # Verify North Star v2.5 template structure & hard locks
    ns = json.loads((LAB_KIT / "north_star.template.json").read_text(encoding="utf-8"))
    assert ns["north_star_version"] == "2.5.0"
    assert ns["starting_equity_usd"] == 10000.0
    assert ns["ai_execution"] is False
    assert len(ns["capital_tiers"]) == 3
    assert ns["automation_policy"]["auto_promote_to_stage_1_paper"] is True
    assert ns["automation_policy"]["auto_promote_to_stage_2_live"] is False
    assert ns["automation_policy"]["ai_execution"] is False
    assert ns["automation_policy"]["max_oos_unseals_per_week"] == 5

    # Verify all 7 North Star agent prompts exist
    for agent_file in (
        "north_star_strategist.md",
        "hypothesis_architect.md",
        "builder_coder.md",
        "adversarial_auditor.md",
        "stress_tester.md",
        "ic_chair.md",
        "risk_sentinel.md",
    ):
        assert (LAB_KIT / "agents" / agent_file).is_file()

    constitution = (LAB_KIT / "CONSTITUTION.md").read_text(encoding="utf-8")
    for placeholder in (
        "{{LAB_NAME}}",
        "{{STARTING_EQUITY_USD}}",
        "{{DAILY_LOSS_PCT}}",
        "{{MAX_DRAWDOWN_PCT}}",
        "{{PAPER_MIN_DAYS}}",
        "{{SGOV_SWEEP}}",
        "{{TIER}}",
    ):
        assert placeholder in constitution
    assert "ai_execution: false" in constitution
    assert "QUEUED_FOR_OOS" in constitution
    assert "R1" in constitution and "R5" in constitution
    assert "REFINE" in constitution and "PIVOT" in constitution
    assert "auto_promote_to_stage_2_live: false" in constitution


def test_db_schema_fresh_and_coexistence(tmp_path: Path) -> None:
    # 1. Fresh DB
    fresh_db = tmp_path / "fresh" / "trading.db"
    res = init_lab_db(fresh_db, account_label="Fresh Lab", starting_equity=25000.0)
    assert res["ok"] is True
    assert res["ai_execution"] is False
    expected = {
        "algo_sleeves",
        "algo_sleeve_targets",
        "algo_net_orders",
        "algo_risk_events",
        "algo_heartbeats",
        "lab_runs",
        "lab_knowledge",
        "lab_knowledge_fts",
        "lab_research_papers",
        "lab_oos_queue",
        "lab_oos_unseals",
    }
    assert expected.issubset(set(res["tables"]))

    # Re-running init_lab_db must be 100% idempotent
    res_again = init_lab_db(fresh_db, account_label="Fresh Lab", starting_equity=25000.0)
    assert res_again["ok"] is True
    assert expected.issubset(set(res_again["tables"]))

    # Verify lab_knowledge FTS5 sync trigger & lab_runs ai_execution CHECK constraint
    conn = sqlite3.connect(fresh_db)
    try:
        conn.execute(
            """
            INSERT INTO lab_knowledge (
                hyp_id, algo_id, mechanism_family, outcome, signal_verdict,
                principle, failure_diagnosis, next_experiment_cue, created_at_utc
            ) VALUES (
                'HYP_001', 'ALGO_TEST', 'momentum', 'ARCHIVED_IS_FAIL', 'PROMISING_NEEDS_REFINEMENT',
                'Gross edge positive but turnover drag too high', 'High rt cost', 'Extend holding window',
                '2027-01-01T00:00:00Z'
            )
            """
        )
        fts_hits = conn.execute(
            "SELECT hyp_id FROM lab_knowledge_fts WHERE lab_knowledge_fts MATCH 'turnover'"
        ).fetchall()
        assert fts_hits == [("HYP_001",)]
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO lab_runs (run_id, hyp_id, ai_execution, started_at_utc)
                VALUES ('run_bad', 'HYP_001', 1, '2027-01-01T00:00:00Z')
                """
            )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO algo_sleeves (sleeve_id, name, ai_execution, created_at_utc, updated_at_utc)
                VALUES ('bad', 'Bad Sleeve', 1, '2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z')
                """
            )
    finally:
        conn.close()

    # 2. Existing DB with dummy `trades` table MUST NOT be clobbered
    existing_db = tmp_path / "existing" / "trading.db"
    existing_db.parent.mkdir(parents=True, exist_ok=True)
    conn2 = sqlite3.connect(existing_db)
    conn2.execute("CREATE TABLE trades (id INTEGER PRIMARY KEY, symbol TEXT, net_pnl REAL)")
    conn2.execute("INSERT INTO trades (symbol, net_pnl) VALUES ('SPY', 123.45)")
    conn2.commit()
    conn2.close()

    res2 = init_lab_db(existing_db)
    assert expected.issubset(set(res2["tables"]))
    conn3 = sqlite3.connect(existing_db)
    try:
        rows = conn3.execute("SELECT symbol, net_pnl FROM trades").fetchall()
        assert rows == [("SPY", 123.45)]
    finally:
        conn3.close()


def test_audit_engine_catches_lookahead_and_passes_fixture(tmp_path: Path) -> None:
    fixture = LAB_KIT / "examples" / "calibration_sma_paper.py"
    rep_clean = run_blind_code_audit(backtest_path=fixture)
    assert rep_clean["verdict"] == "PASS"
    assert rep_clean["pnl_viewed_before_audit"] is False
    assert rep_clean["checks"]["future_bar_perturbation"]["status"] == "PASS"
    assert rep_clean["checks"]["future_bar_perturbation"]["max_delta"] == 0.0

    # Ensure stat audit runs cleanly with pure stdlib and records DSR + cost stress + walk-forward
    stat_rep = run_stat_audit(backtest_path=fixture, trials=2, oos_ratio=0.30, rf_annual_pct=4.0)
    assert stat_rep["audit_type"] == "STAT_GAUNTLET_AUDIT"
    assert "dsr_prob" in stat_rep["deflated_sharpe_ratio"]
    assert "2x_friction" in stat_rep["cost_stress_oos"]
    assert "3x_friction" in stat_rep["cost_stress_oos"]
    assert stat_rep["walk_forward"]["evaluated"] is True

    # Catch lookahead + forbidden import
    bad_bt = tmp_path / "bad_strategy.py"
    bad_bt.write_text(
        "import openai\n"
        "AI_EXECUTION = True\n"
        "def compute_signals(df):\n"
        "    x = df['close'].shift(-1)\n"
        "    y = df['close'].rolling(5, center=True).mean()\n"
        "    z = df['close'].bfill()\n"
        "    return x, y, z\n"
        "def run_backtest(bars, **kw):\n"
        "    return {}\n",
        encoding="utf-8",
    )
    rep_bad = run_blind_code_audit(backtest_path=bad_bt)
    assert rep_bad["verdict"] == "FAIL"
    assert rep_bad["checks"]["zero_llm_execution"]["status"] == "FAIL"
    assert "openai" in rep_bad["checks"]["zero_llm_execution"]["forbidden_imports"]
    ast_chk = rep_bad["checks"]["static_lookahead_ast"]
    assert ast_chk["status"] == "FAIL"
    assert ast_chk["negative_shift_lines"]
    assert ast_chk["center_true_lines"]
    assert ast_chk["bfill_lines"]


def test_risk_cage_kill_switch_dd_sgov_resume_remote_and_ai_block(tmp_path: Path) -> None:
    cfg_path = _make_config(tmp_path, status="PAUSED")
    cage = RiskCage(config_path=cfg_path)

    # Bad config ai_execution: true rejected immediately
    bad_cfg = _make_config(tmp_path / "bad_ai", ai_execution=True)
    with pytest.raises(AIExecutionForbiddenError):
        RiskCage(config_path=bad_cfg)

    # Bad daily loss looser than -1.5% rejected
    bad_loss_cfg = _make_config(tmp_path / "bad_loss", daily_loss_kill_switch_pct=-2.5)
    with pytest.raises(ConstitutionViolationError):
        RiskCage(config_path=bad_loss_cfg)

    # Typed RESUME rejects wrong casing / string
    assert cage.request_resume("resume")["ok"] is False
    assert cage.request_resume("YES")["ok"] is False
    assert cage.status == "PAUSED"
    assert cage.request_resume("RESUME", actor="human_owner", reason="Start paper test")["ok"] is True
    assert cage.status == "ACTIVE"

    # Blocks AI/LLM-originated order calls and resume calls
    with pytest.raises(AIExecutionForbiddenError):
        cage.validate_net_targets(
            net_weights={"SPY": 0.2},
            session_date="2027-01-12",
            sod_equity=10000.0,
            current_equity=10000.0,
            peak_equity=10000.0,
            origin="llm_agent_mcp",
        )
    with pytest.raises(AIExecutionForbiddenError):
        cage.request_resume("RESUME", actor="claude_agent")

    # SGOV idle cash sweep math + position cap (0.50 max single non-sweep symbol)
    dec = cage.validate_net_targets(
        net_weights={"SPY": 0.70, "QQQ": 0.10},
        session_date="2027-01-12",
        sod_equity=10000.0,
        current_equity=10050.0,
        peak_equity=10050.0,
    )
    assert dec.approved is True
    assert dec.approved_weights["SPY"] == pytest.approx(0.50)
    assert dec.approved_weights["QQQ"] == pytest.approx(0.10)
    assert dec.cash_sweep_symbol == "SGOV"
    assert dec.approved_weights["SGOV"] == pytest.approx(0.38)  # 1.0 - 0.02 buffer - 0.60 active

    # -1.5% daily loss kill-switch flips to PAUSED & requests emergency flatten
    dec_ks = cage.validate_net_targets(
        net_weights={"SPY": 0.10},
        session_date="2027-01-12",
        sod_equity=10000.0,
        current_equity=9850.0,
        peak_equity=10000.0,
    )
    assert dec_ks.approved is False
    assert dec_ks.kill_switch_triggered is True
    assert dec_ks.emergency_flatten is True
    assert cage.status == "PAUSED"

    # Resume then trigger 15% max drawdown breaker
    assert cage.request_resume("RESUME", actor="human_owner")["ok"] is True
    dec_dd = cage.validate_net_targets(
        net_weights={"SPY": 0.10},
        session_date="2027-01-13",
        sod_equity=8600.0,
        current_equity=8500.0,
        peak_equity=10000.0,
    )
    assert dec_dd.approved is False
    assert dec_dd.kill_switch_triggered is True
    assert cage.status == "PAUSED"

    # One-way remote_pause_requested honoring
    assert cage.request_resume("RESUME", actor="human_owner")["ok"] is True
    cfg_raw = json.loads(cfg_path.read_text(encoding="utf-8"))
    cfg_raw["remote_pause_requested"] = True
    cfg_path.write_text(json.dumps(cfg_raw, indent=2) + "\n", encoding="utf-8")
    assert cage.status == "PAUSED"
    assert cage.request_resume("RESUME", actor="human_owner")["ok"] is False
    assert cage.request_resume("RESUME", actor="human_owner", clear_remote_pause=True)["ok"] is True

    # Calibration fixture blocked from live mode
    live_cfg = _make_config(tmp_path / "live", mode="live", status="ACTIVE")
    live_cage = RiskCage(config_path=live_cfg)
    register_sleeve(
        live_cage.db_path,
        sleeve_id="calib_sma",
        name="Calibration SMA",
        lifecycle_stage="STARTER_LIVE",
        tier="calibration_only",
        allocation_pct=0.05,
        code_audit_verdict="PASS",
        stat_audit_verdict="PASS",
        is_calibration_fixture=True,
    )
    ok, alloc, msg = live_cage.validate_sleeve_eligibility("calib_sma", 0.05)
    assert ok is False and alloc == 0.0 and "calibration fixture" in msg.lower()


def test_sentinel_dry_run_json_offline(tmp_path: Path) -> None:
    proc = subprocess.run(
        [
            sys.executable,
            str(LAB_KIT / "execution" / "sentinel.py"),
            "--config",
            str(LAB_KIT / "execution" / "config.template.json"),
            "--dry-run",
            "--json",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    rep = json.loads(proc.stdout)
    assert rep["ai_execution"] is False
    assert rep["dry_run"] is True
    assert rep["offline"] is True
    assert rep["authority"] == "ONE_WAY_PAUSE_ONLY"
    assert rep["pillars"]["volatility_regime"]["term_structure"] == "contango"
    assert rep["pillars"]["macro_calendar"]["status"] == "ELEVATED"  # 2027-01-12 is 1 day before sample CPI

    # High VIX JSON triggers would_pause without mutating during dry_run
    vol_file = tmp_path / "high_vix.json"
    vol_file.write_text(json.dumps({"session_date": "2027-02-01", "vix_spot": 40.0, "vix_prev": 25.0, "vix3m": 30.0}), encoding="utf-8")
    cfg_path = _make_config(tmp_path, status="ACTIVE")
    rep_hi = run_sentinel(config_path=cfg_path, vol_data_path=vol_file, dry_run=True)
    assert rep_hi["overall_status"] == "TRIPPED_PAUSED"
    assert rep_hi["would_pause"] is True
    assert json.loads(cfg_path.read_text(encoding="utf-8"))["status"] == "ACTIVE"


def test_cost_tracker_zero_software_and_credits(tmp_path: Path) -> None:
    lab_root = tmp_path / "lab"
    (lab_root / "execution").mkdir(parents=True)
    (lab_root / "execution" / "config.json").write_text(
        (LAB_KIT / "execution" / "config.template.json").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    init_res = init_ledger(lab_root)
    assert init_res["tradelocal_software_monthly_usd"] == 0.0

    # Log Databento credit-covered usage + paid usage
    add_usage_entry(lab_root, {"provider_id": "databento", "amount_usd": 25.0, "description": "CME test", "credit_applied": True})
    add_usage_entry(lab_root, {"provider_id": "tiingo", "amount_usd": 10.0, "description": "Power monthly", "credit_applied": False})

    snap = build_cost_snapshot(lab_root)
    assert snap["tradelocal_software_monthly_usd"] == 0.0
    assert snap["tradelocal_software_label"] == "TradeLocal Software: $0/mo"
    assert snap["summary"]["usage_all_time_gross_usd"] == pytest.approx(35.0)
    assert snap["summary"]["usage_all_time_net_usd"] == pytest.approx(10.0)
    db_sub = next(s for s in snap["subscriptions"] if s["id"] == "databento-cme")
    assert db_sub["credit_limit_usd"] == pytest.approx(125.0)
    assert db_sub["credit_used_usd"] == pytest.approx(25.0)
    assert db_sub["credit_remaining_usd"] == pytest.approx(100.0)
    assert snap["hurdle"]["sgov_sweep_enabled"] is True
    assert len(snap["hurdle"]["scale_tiers"]) >= 4


def test_market_data_databento_cost_guard() -> None:
    with pytest.raises(CostConfirmationRequiredError):
        fetch_databento_cme(["ES.c.0"], start_date="2025-01-01", end_date="2025-06-01", confirm_cost=False)


def test_mcp_bridge_readonly_and_clients(tmp_path: Path) -> None:
    db_path = tmp_path / "data" / "trading.db"
    args = build_mcp_cli_args(db_path, "tradelocal.py", privacy_r_only=True)
    assert args == ["tradelocal.py", "mcp", "--db", str(db_path.resolve()), "--privacy-r-only"]

    cfg = build_all_client_configs(db_path, "tradelocal.py", privacy_r_only=True)
    assert cfg["ai_execution"] is False
    assert cfg["oauth_proxy_enabled"] is False
    assert cfg["read_only"] is True
    for client in ("claude_code", "codex", "gemini_cli", "antigravity"):
        assert client in cfg["clients"]
    assert "TRADELOCAL_AI_EXECUTION" in cfg["clients"]["codex"]["toml"]
    assert "claude mcp add" in cfg["clients"]["claude_code"]["cli_command"]
    assert "--privacy-r-only" in cfg["clients"]["claude_code"]["cli_command"]


def test_lab_kit_anonymization_and_secret_scan() -> None:
    forbidden_patterns = [
        r"PA3D58BPB",
        r"/Users/bot",
        r"AlgoHedgeFund",
        r"Life\s+OS",
        r"StoicEdge",
        r"Stoic\s+Edge",
        r"StoicTA",
        r"ALGO_007",
        r"ALGO_001",
        r"prop[- ]?firm",
        r"prop[- ]?fund",
        r"AKIA[0-9A-Z]{16}",
        r"sk-[A-Za-z0-9]{20,}",
        r"ghp_[A-Za-z0-9]{20,}",
    ]
    compiled = [(pat, re.compile(pat, re.IGNORECASE)) for pat in forbidden_patterns]
    hits: list[str] = []
    for path in sorted(LAB_KIT.rglob("*")):
        if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        if path.name == ".env":
            hits.append(f"{path.relative_to(LAB_KIT)}: forbidden .env file")
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for pat, rx in compiled:
            if rx.search(text):
                hits.append(f"{path.relative_to(LAB_KIT)}: matched `{pat}`")
    assert hits == [], f"Privacy/secret leakage detected in lab_kit/: {hits}"
