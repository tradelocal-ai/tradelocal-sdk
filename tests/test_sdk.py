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


def test_js_indicator_with_ta_helpers_runs_cleanly(tmp_path: Path) -> None:
    pdir = tmp_path / "ta-ema-rsi-indicator"
    pdir.mkdir()
    (pdir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "ta-ema-rsi-indicator",
                "name": "TA EMA RSI Indicator",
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
    (pdir / "indicator.js").write_text(
        """
export const meta = {
  id: "ta-ema-rsi-indicator",
  name: "TA EMA RSI Indicator",
  params: { fast: 9, slow: 21, rsiLen: 14 },
};

export function compute(bars, params, ctx) {
  if (!ctx?.ta || !Object.isFrozen(ctx.ta)) {
    throw new Error("ctx.ta must be provided and frozen");
  }
  if (globalThis.ta !== ctx.ta) {
    throw new Error("globalThis.ta must match ctx.ta");
  }
  const closes = bars.map((b) => b.close);
  const emaFast = ctx.ta.ema(closes, params.fast);
  const emaSlow = ctx.ta.ema(closes, params.slow);
  const rsiVals = ctx.ta.rsi(closes, params.rsiLen);
  const atrVals = ta.atr(bars, 14);
  const macdOut = ctx.ta.macd(closes);
  const bb = ctx.ta.bollinger(closes, 20, 2);
  const vwapVals = ctx.ta.vwap(bars);
  const st = ctx.ta.supertrend(bars, 10, 3);
  const upCross = ctx.ta.crossover(emaFast, emaSlow);
  const dnCross = ctx.ta.crossunder(emaFast, emaSlow);
  const prevClose = ctx.ta.prev(closes, 1);

  const last = bars.length - 1;
  if (emaFast[last] == null || rsiVals[last] == null || atrVals[last] == null) {
    throw new Error("Expected finite EMA, RSI, and ATR values on 120 fixture bars");
  }
  if (rsiVals[last] < 0 || rsiVals[last] > 100) {
    throw new Error("RSI out of [0, 100] range");
  }
  if (macdOut.histogram[last] == null || bb.upper[last] == null || vwapVals[last] == null) {
    throw new Error("Expected finite MACD, Bollinger, and VWAP values");
  }
  if (st.line[last] == null || (st.trend[last] !== 1 && st.trend[last] !== -1)) {
    throw new Error("Expected valid Supertrend output");
  }
  if (prevClose[0] !== null || prevClose[1] !== closes[0]) {
    throw new Error("prev() shift mismatch");
  }
  if (upCross.length !== bars.length || dnCross.length !== bars.length) {
    throw new Error("crossover/crossunder length mismatch");
  }

  return {
    series: [
      { id: "ema_fast", name: "EMA 9", color: "#E5C983", values: emaFast },
      { id: "ema_slow", name: "EMA 21", color: "#38BDF8", values: emaSlow },
      { id: "vwap", name: "VWAP", color: "#6AB070", values: vwapVals },
    ],
    summary: [{ label: "RSI", value: rsiVals[last].toFixed(1) }],
  };
}
""".strip()
        + "\n",
        encoding="utf-8",
    )

    res = test_plugin(pdir)
    assert res["passed"] is True, f"TA indicator plugin failed: {res['checks']}"
    js_check = next((c for c in res["checks"] if c["check"] == "js_indicator_compute"), None)
    assert js_check is not None and js_check["passed"] is True
    detail = json.loads(js_check["detail"])
    assert detail["series"] == 3


def test_ta_toolkit_math_and_immutability() -> None:
    import shutil
    import subprocess

    node_bin = shutil.which("node")
    assert node_bin is not None
    ta_path = (SDK_ROOT / "tradelocal_sdk" / "ta.mjs").resolve()
    script = """
import { pathToFileURL } from 'node:url';
const { ta } = await import(pathToFileURL(process.argv[1]).href);

const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const near = (a, b, eps = 1e-6) => a !== null && Math.abs(a - b) <= eps;

assert(Object.isFrozen(ta), 'ta must be frozen');
let mutated = false;
try { ta.sma = () => []; mutated = true; } catch {}
assert(!mutated && typeof ta.sma === 'function', 'ta properties must be immutable');

const vals = [10, 11, 12, 13, 14, 15];
const s3 = ta.sma(vals, 3);
assert(s3[0] === null && s3[1] === null && near(s3[2], 11) && near(s3[5], 14), 'sma mismatch');

const e3 = ta.ema(vals, 3);
assert(e3[1] === null && near(e3[2], 11) && near(e3[3], 12), 'ema mismatch');

const r3 = ta.rma(vals, 3);
assert(r3[1] === null && near(r3[2], 11) && near(r3[3], (11 * 2 + 13) / 3), 'rma mismatch');

const upRsi = ta.rsi([10, 11, 12, 13, 14, 15, 16], 3);
assert(upRsi[2] === null && near(upRsi[3], 100), 'monotonic up rsi must be 100');

const flatRsi = ta.rsi([10, 10, 10, 10, 10], 3);
assert(near(flatRsi[3], 50), 'flat rsi must be 50');

const hi = ta.highest([3, 1, 5, 2, 4], 3);
const lo = ta.lowest([3, 1, 5, 2, 4], 3);
assert(hi[2] === 5 && hi[4] === 5 && lo[2] === 1 && lo[4] === 2, 'highest/lowest mismatch');

const sd = ta.stdev([2, 4, 4, 4, 5, 5, 7, 9], 8);
assert(near(sd[7], 2.0), 'stdev population formula mismatch');

const bb = ta.bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
assert(near(bb.middle[7], 5.0) && near(bb.upper[7], 9.0) && near(bb.lower[7], 1.0), 'bollinger mismatch');

const co = ta.crossover([1, 2, 3, 2], [2, 2, 2, 2]);
const cu = ta.crossunder([3, 2, 1, 2], [2, 2, 2, 2]);
assert(co[2] === true && co[0] === false && co[1] === false, 'crossover mismatch');
assert(cu[2] === true && cu[0] === false && cu[1] === false, 'crossunder mismatch');

const pv = ta.prev([10, 20, 30], 2);
assert(pv[0] === null && pv[1] === null && pv[2] === 10, 'prev mismatch');

console.log(JSON.stringify({ ok: true }));
"""
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", script, str(ta_path)],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 0, f"TA math test failed: {proc.stderr or proc.stdout}"
    assert json.loads(proc.stdout)["ok"] is True
