"""Tests for the standalone MIT TradeLocal Plugin SDK (`tradelocal-sdk`)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

from tradelocal_sdk.tester import test_plugin
from tradelocal_sdk.validator import validate_plugin

SDK_ROOT = Path(__file__).resolve().parents[1]
PLUGINS_DIR = SDK_ROOT / "plugins"


def _join(*parts: str) -> str:
    return "".join(parts)


def test_sdk_contains_zero_core_or_private_directories() -> None:
    for forbidden in ("core", "ui", "plugins_official", "data"):
        assert not (SDK_ROOT / forbidden).exists(), f"Unexpected directory in SDK: {forbidden}"


def test_all_starter_plugins_validate_and_execute_cleanly() -> None:
    plugin_dirs = [p for p in sorted(PLUGINS_DIR.iterdir()) if p.is_dir() and (p / "manifest.json").is_file()]
    assert len(plugin_dirs) >= 13
    expected = {
        "ema-ribbon-study",
        "session-levels-lite",
        "trader-review-prompts",
        "tradelocal-news-calendar",
        "tradelocal-edgar-events",
        "local-gateway-reference",
    }
    assert expected.issubset({p.name for p in plugin_dirs})
    for pdir in plugin_dirs:
        report = validate_plugin(pdir)
        assert report["passed"] is True, f"{pdir.name} failed validation: {report['findings']}"
        assert report["finding_count"] == 0
        manifest = json.loads((pdir / "manifest.json").read_text(encoding="utf-8"))
        assert manifest["license"] == "MIT"

        run_report = test_plugin(pdir)
        assert run_report["passed"] is True, f"{pdir.name} failed self-test: {run_report['checks']}"


def test_tester_catches_broken_js_indicator(tmp_path: Path) -> None:
    pdir = tmp_path / "broken-js-indicator"
    pdir.mkdir()
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "broken-js-indicator",
                "name": "Broken JS Indicator",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Tester",
                "license": "MIT",
                "tier": "code",
                "runtime": "js",
                "slots": ["indicator"],
                "entrypoint_indicator": "indicator.js",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (pdir / "indicator.js").write_text("export function compute() { throw new Error('boom'); }\n", encoding="utf-8")
    res = test_plugin(pdir)
    assert res["passed"] is False
    assert any(c["check"] == "js_indicator_compute" and not c["passed"] for c in res["checks"])


def test_projectx_starter_plugin_description_is_neutral() -> None:
    manifest = json.loads((PLUGINS_DIR / "broker-projectx" / "manifest.json").read_text(encoding="utf-8"))
    adapter = json.loads((PLUGINS_DIR / "broker-projectx" / "adapter.json").read_text(encoding="utf-8"))
    assert manifest["id"] == "broker-projectx"
    assert "ProjectX" in manifest["description"]
    assert "Topstep" not in manifest["description"]
    assert adapter["display_name"] == "ProjectX"
    assert adapter["broker_key"] == "projectx"


def test_example_chart_study_computes_ribbon() -> None:
    study_path = PLUGINS_DIR / "example-chart-study" / "plugin.py"
    spec = importlib.util.spec_from_file_location("example_chart_study", study_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    registered: list[tuple[str, dict]] = []

    class DummyCtx:
        def register_hook(self, slot: str, handler: dict) -> None:
            registered.append((slot, handler))

    mod.register(DummyCtx())
    assert len(registered) == 1
    slot, handler = registered[0]
    assert slot == "chart_study"
    candles = [{"ts_utc": f"2026-01-01T{i:02d}:00:00Z", "close": 100.0 + i} for i in range(60)]
    res = handler["compute"](symbol="TEST", timeframe="1H", candles=candles, params={"fast_ema": 5, "mid_ema": 10, "slow_sma": 20})
    assert res["study"] == "ema-sma-ribbon"
    assert len(res["series"]) == 3
    assert len(res["series"][0]["points"]) == 56
    assert len(res["series"][2]["points"]) == 41


def test_validator_rejects_ai_execution_and_wildcards(tmp_path: Path) -> None:
    pdir = tmp_path / "bad-manifest"
    pdir.mkdir()
    (pdir / "plugin.py").write_text("def register(ctx):\n    pass\n", encoding="utf-8")
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "bad-manifest",
                "name": "Bad Manifest",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Test",
                "license": "MIT",
                "tier": "code",
                "slots": ["chart_study"],
                "entrypoint_py": "plugin.py",
                "network": True,
                "allowed_hosts": ["*.example.com"],
                "ai_execution": True,
            }
        ),
        encoding="utf-8",
    )
    res = validate_plugin(pdir)
    assert res["passed"] is False
    assert any(f["rule"] == "invalid_manifest" for f in res["findings"])


def test_validator_rejects_obfuscation_and_ungated_network(tmp_path: Path) -> None:
    pdir = tmp_path / "unsafe-code"
    pdir.mkdir()
    bad_dyn = _join("ev", "al") + "('1+1')"
    bad_net = _join("urllib.request.url", "open") + "('https://example.com')"
    (pdir / "plugin.py").write_text(
        f"import urllib.request\ndef register(ctx):\n    {bad_dyn}\n    return {bad_net}\n",
        encoding="utf-8",
    )
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "unsafe-code",
                "name": "Unsafe Code",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Test",
                "license": "MIT",
                "tier": "code",
                "slots": ["data_provider"],
                "entrypoint_py": "plugin.py",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    res = validate_plugin(pdir)
    rules = {f["rule"] for f in res["findings"]}
    assert res["passed"] is False
    assert "obfuscation_dyn_exec" in rules
    assert "ungated_network_call" in rules


def test_validator_rejects_private_core_imports(tmp_path: Path) -> None:
    pdir = tmp_path / "core-leak"
    pdir.mkdir()
    (pdir / "plugin.py").write_text("from core.secrets import get_secret_value\ndef register(ctx):\n    pass\n", encoding="utf-8")
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "core-leak",
                "name": "Core Leak",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Test",
                "license": "MIT",
                "tier": "code",
                "slots": ["chart_study"],
                "entrypoint_py": "plugin.py",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    res = validate_plugin(pdir)
    rules = {f["rule"] for f in res["findings"]}
    assert res["passed"] is False
    assert "plugin_core_import" in rules
