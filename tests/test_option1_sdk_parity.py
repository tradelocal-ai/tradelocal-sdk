"""Option 1 Parity Tests for TradeLocal MIT SDK (`tradelocal-sdk`).

Covers:
- Additive schema preservation (`additionalProperties: false` + 100% backward compatibility)
- Multi-leg partial take-profits (`takeProfitLegs`) validation & causal simulation
- Realistic slippage, spread, commissions (`executionDefaults`) & latency (`extraDelayBars`)
- Sortino, Calmar, `leg_hits`, causal `regime_breakdown`, and 5-Gate Kill-Test verdicts
- Opt-in `webhook` alert channel & `webhookConfig` JSON template / HMAC validation
- Permanent `ai_execution: false` enforcement across schemas, validator, templates, and tester
"""

from __future__ import annotations

import json
from pathlib import Path
import shutil

import pytest

from tradelocal_sdk.tester import (
    _classify_bar_regimes,
    _run_js_strategy_kill_test,
    _simulate_sdk_signals,
    make_fixture_bars,
    test_plugin,
)
from tradelocal_sdk.validator import (
    ALERT_CHANNELS,
    validate_alert_spec,
    validate_plugin,
    validate_strategy_spec,
)

SDK_ROOT = Path(__file__).resolve().parents[1]
PLUGINS_DIR = SDK_ROOT / "plugins"
SCHEMAS_DIR = SDK_ROOT / "schemas"


def _make_strategy_plugin(
    tmp_path: Path,
    slug: str,
    strategy_spec: dict,
    strategy_js: str | None = None,
) -> Path:
    pdir = tmp_path / slug
    pdir.mkdir(parents=True, exist_ok=True)
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": slug,
                "name": f"Test {slug}",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "TradeLocal SDK Test",
                "license": "MIT",
                "kind": "plugin",
                "tier": "code",
                "runtime": "js",
                "runs_on": "web_desktop",
                "slots": ["strategy"],
                "entrypoint_ui": "strategy.js",
                "strategy_spec": "strategy.json",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (pdir / "strategy.json").write_text(json.dumps(strategy_spec), encoding="utf-8")
    if strategy_js is None:
        strategy_js = (PLUGINS_DIR / "ema-crossover-atr-strategy" / "strategy.js").read_text(encoding="utf-8")
    (pdir / "strategy.js").write_text(strategy_js, encoding="utf-8")
    return pdir


def _make_alert_plugin(tmp_path: Path, slug: str, alert_spec: dict) -> Path:
    pdir = tmp_path / slug
    pdir.mkdir(parents=True, exist_ok=True)
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": slug,
                "name": f"Test {slug}",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "TradeLocal SDK Test",
                "license": "MIT",
                "kind": "plugin",
                "tier": "code",
                "runtime": "js",
                "runs_on": "web_desktop",
                "slots": ["alert"],
                "entrypoint_ui": "alert.js",
                "alert_spec": "alert.json",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (pdir / "alert.json").write_text(json.dumps(alert_spec), encoding="utf-8")
    (pdir / "alert.js").write_text(
        (PLUGINS_DIR / "watchlist-ema-rsi-alert" / "alert.js").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    return pdir


def _base_strategy_spec() -> dict:
    return {
        "schemaVersion": "1.0",
        "name": "Multi-Leg Strategy Spec",
        "description": "Tests additive Option 1 strategy fields.",
        "timeframe": "1H",
        "warmupBars": 25,
        "defaultParams": {"fast_ema": 9, "slow_ema": 21, "atr_period": 14},
        "paramSchema": {
            "fast_ema": {"type": "integer", "default": 9, "min": 2, "max": 50, "step": 1},
            "slow_ema": {"type": "integer", "default": 21, "min": 5, "max": 200, "step": 1},
        },
        "riskDefaults": {
            "sizingMode": "risk_r",
            "riskPerTradePct": 1.0,
            "initialCapital": 25000,
            "commissionPerUnit": 0.0,
            "slippageBps": 1.0,
            "maxConcurrentPositions": 1,
        },
    }


def _base_alert_spec() -> dict:
    return {
        "schemaVersion": "1.0",
        "name": "Webhook Alert Rule",
        "ruleType": "indicator_cross",
        "timeframe": "1H",
        "params": {"fast_period": 9, "slow_period": 21, "direction": "cross_over"},
        "cooldownSeconds": 60,
        "maxTriggersPerHour": 6,
        "messageTemplate": "{symbol} ({timeframe}) {rule_name} @ {price} [{ts}]",
        "channels": ["desktop", "webhook"],
    }


def test_schemas_preserve_additional_properties_false_with_additive_fields() -> None:
    strat_schema = json.loads((SCHEMAS_DIR / "strategy.schema.json").read_text(encoding="utf-8"))
    assert strat_schema["additionalProperties"] is False
    for key in ("takeProfitLegs", "extraDelayBars", "executionDefaults", "ai_execution"):
        assert key in strat_schema["properties"]
    assert strat_schema["properties"]["takeProfitLegs"]["minItems"] == 1
    assert strat_schema["properties"]["takeProfitLegs"]["maxItems"] == 4
    assert strat_schema["properties"]["extraDelayBars"]["minimum"] == 0
    assert strat_schema["properties"]["extraDelayBars"]["maximum"] == 5
    assert strat_schema["properties"]["executionDefaults"]["additionalProperties"] is False
    assert set(strat_schema["properties"]["executionDefaults"]["properties"].keys()) == {
        "slippageBps",
        "spreadBps",
        "commissionPerUnit",
        "commissionFlat",
    }
    assert strat_schema["properties"]["ai_execution"]["const"] is False

    alert_schema = json.loads((SCHEMAS_DIR / "alert.schema.json").read_text(encoding="utf-8"))
    assert alert_schema["additionalProperties"] is False
    assert "webhook" in alert_schema["properties"]["channels"]["items"]["enum"]
    assert "webhook" in ALERT_CHANNELS
    assert "webhookConfig" in alert_schema["properties"]
    assert alert_schema["properties"]["webhookConfig"]["additionalProperties"] is False
    assert set(alert_schema["properties"]["webhookConfig"]["properties"].keys()) == {
        "payloadTemplate",
        "hmacHeaderName",
        "includeAiExecutionFalse",
    }
    assert alert_schema["properties"]["ai_execution"]["const"] is False


def test_strategy_validator_additive_fields_and_bounds() -> None:
    good = _base_strategy_spec()
    good["takeProfitLegs"] = [
        {"rMultiple": 1.0, "closePct": 40},
        {"rMultiple": 2.0, "closePct": 40},
        {"rMultiple": 3.0, "closePct": 20},
    ]
    good["extraDelayBars"] = 2
    good["executionDefaults"] = {
        "slippageBps": 2.0,
        "spreadBps": 1.5,
        "commissionPerUnit": 0.5,
        "commissionFlat": 1.25,
    }
    good["ai_execution"] = False
    assert validate_strategy_spec(good) == []

    # Sum of closePct > 100 must fail
    bad_sum = _base_strategy_spec()
    bad_sum["takeProfitLegs"] = [
        {"rMultiple": 1.0, "closePct": 60},
        {"rMultiple": 2.0, "closePct": 50},
    ]
    assert {f.rule for f in validate_strategy_spec(bad_sum)} >= {"invalid_take_profit_legs_sum"}

    # Too many legs (> 4) or invalid rMultiple / extraDelayBars / negative commission
    bad_bounds = _base_strategy_spec()
    bad_bounds["takeProfitLegs"] = [
        {"rMultiple": 0, "closePct": 20},
        {"rMultiple": 1.0, "closePct": 20},
        {"rMultiple": 2.0, "closePct": 20},
        {"rMultiple": 3.0, "closePct": 20},
        {"rMultiple": 4.0, "closePct": 20},
    ]
    bad_bounds["extraDelayBars"] = 6
    bad_bounds["executionDefaults"] = {"slippageBps": 700, "commissionFlat": -1}
    rules = {f.rule for f in validate_strategy_spec(bad_bounds)}
    assert "invalid_take_profit_legs" in rules
    assert "invalid_extra_delay_bars" in rules
    assert "invalid_execution_bps" in rules
    assert "invalid_execution_commission" in rules


def test_multileg_scaleouts_slippage_latency_and_metrics_in_simulator() -> None:
    # Deterministic upward ramp with clear pullbacks and surges to trigger multi-leg TPs
    bars = []
    start_ms = 1766188800000
    for i in range(80):
        base = 100.0 + (i * 0.6 if i >= 5 else 0.0)
        bars.append(
            {
                "time": start_ms + i * 3600 * 1000,
                "ts_utc": f"2025-12-20T{i % 24:02d}:00:00Z",
                "open": base,
                "high": base + 2.2,
                "low": base - 0.3,
                "close": base + 0.6,
                "volume": 1500.0,
            }
        )
    signals = [None] * len(bars)
    signals[4] = {
        "action": "enter_long",
        "side": "long",
        "stop_price": 98.0,
        "target_price": 120.0,
    }

    legs = [
        {"rMultiple": 1.0, "closePct": 40},
        {"rMultiple": 2.0, "closePct": 40},
        {"rMultiple": 3.0, "closePct": 20},
    ]
    clean_sim = _simulate_sdk_signals(
        bars,
        signals,
        fee_bps=0.0,
        slippage_bps=0.0,
        spread_bps=0.0,
        commission_per_unit=0.0,
        commission_flat=0.0,
        extra_delay_bars=0,
        take_profit_legs=legs,
        initial_capital=25000.0,
    )
    assert clean_sim["ai_execution"] is False
    assert clean_sim["leg_hits"]["leg_1"] >= 1
    assert clean_sim["leg_hits"]["leg_2"] >= 1
    assert clean_sim["leg_hits"]["leg_3"] >= 1
    assert clean_sim["total_trades"] >= 3
    assert clean_sim["net_return_pct"] > 0
    assert isinstance(clean_sim["sortino"], float)
    assert isinstance(clean_sim["calmar"], float)
    assert set(clean_sim["regime_breakdown"].keys()) == {"trend", "volatility", "session"}

    # High friction (slippage + spread + flat & per-unit commission) at identical delay must reduce net return & add friction
    high_friction = _simulate_sdk_signals(
        bars,
        signals,
        fee_bps=0.0,
        slippage_bps=15.0,
        spread_bps=10.0,
        commission_per_unit=0.5,
        commission_flat=10.0,
        extra_delay_bars=0,
        take_profit_legs=legs,
        initial_capital=25000.0,
    )
    assert high_friction["total_friction_usd"] > clean_sim["total_friction_usd"]
    assert high_friction["net_return_pct"] < clean_sim["net_return_pct"]

    # Delayed fill latency (extra_delay_bars=2) alters entry bar & equity curve causally
    delayed_sim = _simulate_sdk_signals(
        bars,
        signals,
        fee_bps=0.0,
        slippage_bps=0.0,
        spread_bps=0.0,
        commission_per_unit=0.0,
        commission_flat=0.0,
        extra_delay_bars=2,
        take_profit_legs=legs,
        initial_capital=25000.0,
    )
    assert delayed_sim["equity_curve"] != clean_sim["equity_curve"]

    # Stop-loss hit cleanly closes remaining position and increments leg_hits["stop"]
    stop_bars = [
        {"time": start_ms + i * 3600 * 1000, "ts_utc": f"2025-12-20T{i:02d}:00:00Z", "open": 100.0, "high": 100.5, "low": 99.5 if i < 6 else 95.0, "close": 100.0 if i < 6 else 96.0, "volume": 1000.0}
        for i in range(12)
    ]
    stop_signals = [None] * len(stop_bars)
    stop_signals[4] = {"action": "enter_long", "side": "long", "stop_price": 98.0, "target_price": 110.0}
    stop_sim = _simulate_sdk_signals(stop_bars, stop_signals, take_profit_legs=legs)
    assert stop_sim["leg_hits"]["stop"] == 1
    assert stop_sim["net_return_pct"] < 0


def test_regime_classification_is_strictly_causal() -> None:
    bars = make_fixture_bars(100)
    cutoff = 60
    reg_clean = _classify_bar_regimes(bars)
    perturbed = [
        {**b, "open": b["open"] * 4.0, "high": b["high"] * 5.0, "low": b["low"] * 0.25, "close": b["close"] * 4.0}
        if idx >= cutoff
        else dict(b)
        for idx, b in enumerate(bars)
    ]
    reg_pert = _classify_bar_regimes(perturbed)
    assert reg_clean[:cutoff] == reg_pert[:cutoff]


def test_full_strategy_plugin_with_option1_fields_and_kill_test(tmp_path: Path) -> None:
    spec = _base_strategy_spec()
    spec["takeProfitLegs"] = [
        {"rMultiple": 1.0, "closePct": 50},
        {"rMultiple": 2.0, "closePct": 50},
    ]
    spec["extraDelayBars"] = 1
    spec["executionDefaults"] = {
        "slippageBps": 1.5,
        "spreadBps": 1.0,
        "commissionPerUnit": 0.0,
        "commissionFlat": 0.0,
    }
    spec["ai_execution"] = False

    pdir = _make_strategy_plugin(tmp_path, "opt1-multileg-strategy", spec)
    assert validate_plugin(pdir)["passed"] is True

    res = test_plugin(pdir, include_kill_test=True)
    assert res["passed"] is True, res["checks"]
    rc = res["reality_check"]
    assert rc["ok"] is True
    assert rc["ai_execution"] is False
    assert rc["verdict"] in {"SURVIVES", "FRAGILE", "KILLED"}
    assert [g["id"] for g in rc["gates"]] == ["lookahead", "cost_2x", "delay_1bar", "oos_split", "buy_hold"]
    assert "sortino" in rc["baseline"]
    assert "calmar" in rc["baseline"]
    assert "leg_hits" in rc and "leg_hits" in rc["baseline"]
    assert "regime_breakdown" in rc
    assert set(rc["regime_breakdown"]["trend"].keys()) == {"trending", "ranging"}
    assert set(rc["regime_breakdown"]["volatility"].keys()) == {"low_vol", "normal_vol", "high_vol"}
    assert len(rc["regime_breakdown"]["session"]) == 4


def test_alert_webhook_channel_template_validation_and_safety(tmp_path: Path) -> None:
    valid_template = json.dumps(
        {
            "source": "TradeLocal.ai",
            "event": "{{event_type}}",
            "ticker": "{{ticker}}",
            "timeframe": "{{timeframe}}",
            "action": "{{strategy.order.action}}",
            "price": "{{price}}",
            "timenow": "{{timenow}}",
            "idempotency_key": "{{idempotency_key}}",
            "ai_execution": False,
        }
    )
    good_alert = _base_alert_spec()
    good_alert["webhookConfig"] = {
        "payloadTemplate": valid_template,
        "hmacHeaderName": "X-TradeLocal-Signature-256",
        "includeAiExecutionFalse": True,
    }
    good_alert["ai_execution"] = False

    assert validate_alert_spec(good_alert) == []
    pdir = _make_alert_plugin(tmp_path, "opt1-webhook-alert", good_alert)
    assert validate_plugin(pdir)["passed"] is True
    run_res = test_plugin(pdir)
    assert run_res["passed"] is True, run_res["checks"]
    alert_check = next(c for c in run_res["checks"] if c["check"] == "alert_spec")
    assert "webhook=True" in alert_check["detail"]
    assert "ai_execution=False" in alert_check["detail"]

    # Reject unknown placeholder, malformed JSON, and unsafe execution phrase
    bad_placeholder = _base_alert_spec()
    bad_placeholder["webhookConfig"] = {"payloadTemplate": '{"ticker": "{{unknown_secret_var}}"}'}
    assert "unknown_webhook_placeholder" in {f.rule for f in validate_alert_spec(bad_placeholder)}

    bad_json = _base_alert_spec()
    bad_json["webhookConfig"] = {"payloadTemplate": '{"ticker": "{{ticker}}"'}
    assert "invalid_webhook_json_template" in {f.rule for f in validate_alert_spec(bad_json)}

    bad_header = _base_alert_spec()
    bad_header["webhookConfig"] = {"hmacHeaderName": "Bad Header With Spaces!"}
    assert "invalid_hmac_header_name" in {f.rule for f in validate_alert_spec(bad_header)}


def test_ai_execution_true_rejected_everywhere(tmp_path: Path) -> None:
    # 1. strategy.json with ai_execution: true
    bad_strat = _base_strategy_spec()
    bad_strat["ai_execution"] = True
    assert "ai_execution_must_be_false" in {f.rule for f in validate_strategy_spec(bad_strat)}

    # 2. alert.json with ai_execution: true
    bad_alert = _base_alert_spec()
    bad_alert["ai_execution"] = True
    assert "ai_execution_must_be_false" in {f.rule for f in validate_alert_spec(bad_alert)}

    # 3. alert webhookConfig.payloadTemplate attempting ai_execution: true
    bad_tpl_alert = _base_alert_spec()
    bad_tpl_alert["webhookConfig"] = {
        "payloadTemplate": '{"ticker": "{{ticker}}", "ai_execution": true}',
    }
    assert "ai_execution_must_be_false" in {f.rule for f in validate_alert_spec(bad_tpl_alert)}

    # 4. _run_js_strategy_kill_test rejects ai_execution: true spec
    node_bin = shutil.which("node")
    assert node_bin is not None
    rc_bad = _run_js_strategy_kill_test(
        PLUGINS_DIR / "ema-crossover-atr-strategy" / "strategy.js",
        make_fixture_bars(60),
        SDK_ROOT / "tradelocal_sdk" / "ta.mjs",
        node_bin,
        strategy_spec={"ai_execution": True},
    )
    assert rc_bad["ok"] is False
    assert rc_bad["ai_execution"] is False


def test_existing_starters_remain_100_percent_backward_compatible() -> None:
    for slug in ("ema-crossover-atr-strategy", "watchlist-ema-rsi-alert"):
        pdir = PLUGINS_DIR / slug
        assert validate_plugin(pdir)["passed"] is True
        res = test_plugin(pdir, include_kill_test=(slug == "ema-crossover-atr-strategy"))
        assert res["passed"] is True
