"""Tests for the standalone MIT TradeLocal Plugin SDK (`tradelocal-sdk`)."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

from tradelocal_sdk.tester import test_plugin
from tradelocal_sdk.validator import (
    AGENT_READONLY_TOOLS,
    CANONICAL_PLUGIN_SOCKETS,
    SLOT_ALIASES,
    normalize_socket_slot,
    validate_plugin,
)

SDK_ROOT = Path(__file__).resolve().parents[1]
PLUGINS_DIR = SDK_ROOT / "plugins"
AGENTS_DIR = SDK_ROOT / "agents"


def _join(*parts: str) -> str:
    return "".join(parts)


def test_sdk_contains_zero_core_or_private_directories() -> None:
    for forbidden in ("core", "ui", "plugins_official", "data"):
        assert not (SDK_ROOT / forbidden).exists(), f"Unexpected directory in SDK: {forbidden}"


def test_all_starter_plugins_validate_and_execute_cleanly() -> None:
    plugin_dirs = [p for p in sorted(PLUGINS_DIR.iterdir()) if p.is_dir() and (p / "manifest.json").is_file()]
    assert len(plugin_dirs) >= 21
    expected = {
        "ema-ribbon-study",
        "session-levels-lite",
        "trader-review-prompts",
        "tradelocal-news-calendar",
        "tradelocal-edgar-events",
        "local-gateway-reference",
        "example-declarative-panel",
        "example-tet-data-provider",
        "watchlist-ema-rsi-alert",
        "ema-crossover-atr-strategy",
        "momentum-regime-scanner",
        "revenge-risk-and-grade-rule",
        "multi-target-1r-and-avwap-tool",
        "obsidian-london-orb-pack",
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


def test_example_declarative_panel_and_validator_guardrails(tmp_path: Path) -> None:
    panel_dir = PLUGINS_DIR / "example-declarative-panel"
    val_res = validate_plugin(panel_dir)
    assert val_res["passed"] is True, val_res["findings"]
    test_res = test_plugin(panel_dir)
    assert test_res["passed"] is True, test_res["checks"]
    assert any(c["check"] == "panel_spec" and c["passed"] for c in test_res["checks"])

    # Verify panel.schema.json exists and lists all 16 safe metric tokens
    schema = json.loads((SDK_ROOT / "schemas" / "panel.schema.json").read_text(encoding="utf-8"))
    assert len(schema["$defs"]["metricToken"]["enum"]) == 16

    # Reject unknown metric token, >3 KPI items, and raw <script> markup in panel.json
    bad_dir = tmp_path / "bad-declarative-panel"
    bad_dir.mkdir()
    (bad_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "bad-declarative-panel",
                "name": "Bad Panel",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Tester",
                "license": "MIT",
                "tier": "declarative",
                "runtime": "declarative",
                "runs_on": "web_desktop",
                "slots": ["panel"],
                "panel_spec": "panel.json",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (bad_dir / "panel.json").write_text(
        json.dumps(
            {
                "title": "<script>alert(1)</script>",
                "widgets": [
                    {
                        "type": "kpi_row",
                        "items": [
                            {"label": "A", "metric": "last_close"},
                            {"label": "B", "metric": "rsi_14"},
                            {"label": "C", "metric": "atr_14"},
                            {"label": "D", "metric": "nonexistent_token"},
                        ],
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    bad_res = validate_plugin(bad_dir)
    bad_rules = {f["rule"] for f in bad_res["findings"]}
    assert bad_res["passed"] is False
    assert {"unsafe_panel_markup", "too_many_widget_items", "unknown_metric_token"}.issubset(bad_rules)


def test_example_tet_data_provider_pipeline_and_anti_lookahead() -> None:
    tet_dir = PLUGINS_DIR / "example-tet-data-provider"
    assert validate_plugin(tet_dir)["passed"] is True
    run_res = test_plugin(tet_dir)
    assert run_res["passed"] is True, run_res["checks"]
    assert any(c["check"].startswith("python_tet_data:") and c["passed"] for c in run_res["checks"])

    spec = importlib.util.spec_from_file_location("example_tet_data_provider", tet_dir / "plugin.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    q_all = mod.transform_query("btc-usd", "1h", 50)
    assert q_all["symbol"] == "BTC-USD"
    assert q_all["timeframe"] == "1H"
    raw_all = mod.extract_raw(q_all)
    bars_all = mod.normalize_records(raw_all, q_all)
    assert len(bars_all) == 50

    cutoff = bars_all[20]["ts_utc"]
    q_cut = mod.transform_query("btc-usd", "1h", 50, as_of_ts_utc=cutoff)
    bars_cut = mod.normalize_records(mod.extract_raw(q_cut), q_cut)
    assert len(bars_cut) >= 1
    assert bars_cut[-1]["ts_utc"] <= cutoff < bars_all[-1]["ts_utc"]
    assert all(b["ts_utc"] <= cutoff for b in bars_cut)
    assert all(b["as_of_ts_utc"] == cutoff for b in bars_cut)


def test_sdk_mcp_server_resources_tools_prompts_and_scaffolding(tmp_path: Path) -> None:
    import io
    import subprocess
    import sys

    from tradelocal_sdk.mcp_server import TradeLocalSdkMCPServer, serve_sdk_mcp_stdio

    srv = TradeLocalSdkMCPServer(sdk_root=SDK_ROOT)

    # 1. Initialize + ping + notifications
    init_resp = srv.handle_message(
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26"}}
    )
    assert init_resp is not None
    assert init_resp["result"]["protocolVersion"] == "2025-03-26"
    assert init_resp["result"]["serverInfo"]["name"] == "tradelocal-sdk-mcp"
    assert srv.handle_message({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None
    assert srv.handle_message({"jsonrpc": "2.0", "id": 2, "method": "ping"})["result"] == {}

    # 2. All 7 resources
    res_list = srv.handle_message({"jsonrpc": "2.0", "id": 3, "method": "resources/list"})["result"]["resources"]
    uris = [r["uri"] for r in res_list]
    assert uris == [
        "sdk://sockets",
        "sdk://ta-helpers",
        "sdk://tet-data-contract",
        "sdk://declarative-panel-schema",
        "sdk://agent-schema",
        "sdk://socket-schemas",
        "sdk://compliance-rules",
    ]
    for idx, uri in enumerate(uris, start=10):
        read_resp = srv.handle_message({"jsonrpc": "2.0", "id": idx, "method": "resources/read", "params": {"uri": uri}})
        content = json.loads(read_resp["result"]["contents"][0]["text"])
        assert content["uri"] == uri
        if uri == "sdk://sockets":
            assert len(content["canonical_sockets"]) == 11
            assert content["canonical_sockets"][-1] == "agent"
        if uri == "sdk://ta-helpers":
            assert content["count"] == 15
            assert len(content["helpers"]) == 15
        if uri == "sdk://declarative-panel-schema":
            assert len(content["safe_metrics"]) == 16
        if uri == "sdk://agent-schema":
            assert len(content["allowed_readonly_tools"]) == 10
            assert set(content["allowed_readonly_tools"]) == set(AGENT_READONLY_TOOLS)
        if uri == "sdk://socket-schemas":
            assert set(content["schemas"].keys()) == {"alert", "strategy", "scanner", "grader", "chart_tool", "pack"}

    # 3. Tools list & readOnlyHint annotations (test_plugin executes plugin code so readOnlyHint is False)
    tools_list = srv.handle_message({"jsonrpc": "2.0", "id": 20, "method": "tools/list"})["result"]["tools"]
    tool_names = [t["name"] for t in tools_list]
    assert tool_names == ["validate_plugin", "test_plugin", "scaffold_plugin", "list_reference_plugins"]
    by_name = {t["name"]: t for t in tools_list}
    assert by_name["validate_plugin"]["annotations"]["readOnlyHint"] is True
    assert by_name["test_plugin"]["annotations"]["readOnlyHint"] is False
    assert by_name["scaffold_plugin"]["annotations"]["readOnlyHint"] is True
    assert by_name["list_reference_plugins"]["annotations"]["readOnlyHint"] is True

    # Traversal / outside sdk_root paths are rejected cleanly
    for bad_tool in ("validate_plugin", "test_plugin"):
        for bad_path in (str(tmp_path), "../../../../etc", "../outside-plugin"):
            bad_resp = srv.handle_message(
                {
                    "jsonrpc": "2.0",
                    "id": 209,
                    "method": "tools/call",
                    "params": {"name": bad_tool, "arguments": {"plugin_path": bad_path}},
                }
            )
            assert bad_resp.get("result", {}).get("isError") is True or "error" in bad_resp

    # list_reference_plugins (now returns both deterministic plugins and showcase agents)
    ref_resp = srv.handle_message(
        {"jsonrpc": "2.0", "id": 21, "method": "tools/call", "params": {"name": "list_reference_plugins", "arguments": {}}}
    )["result"]
    assert ref_resp["isError"] is False
    ref_ids = {p["id"] for p in ref_resp["structuredContent"]["plugins"]}
    assert {"ema-ribbon-study", "example-declarative-panel", "example-tet-data-provider"}.issubset(ref_ids)
    ref_agent_ids = {a["id"] for a in ref_resp["structuredContent"]["agents"]}
    assert {"rule-auditor", "pre-market-prep", "thesis-premortem"}.issubset(ref_agent_ids)

    # validate_plugin + test_plugin
    val_resp = srv.handle_message(
        {
            "jsonrpc": "2.0",
            "id": 22,
            "method": "tools/call",
            "params": {"name": "validate_plugin", "arguments": {"plugin_path": "plugins/example-declarative-panel"}},
        }
    )["result"]
    assert val_resp["isError"] is False
    assert val_resp["structuredContent"]["passed"] is True

    test_resp = srv.handle_message(
        {
            "jsonrpc": "2.0",
            "id": 23,
            "method": "tools/call",
            "params": {"name": "test_plugin", "arguments": {"plugin_path": "plugins/example-tet-data-provider"}},
        }
    )["result"]
    assert test_resp["isError"] is False
    assert test_resp["structuredContent"]["passed"] is True

    # scaffold_plugin across ALL 11 canonical sockets + aliases — zero disk writes AND passes live test_plugin!
    scaffold_cases = [
        ("indicator", "scaf-ind", "Scaffold Indicator", {}),
        ("panel", "scaf-panel-js", "Scaffold JS Panel", {"mode": "js"}),
        ("panel", "scaf-panel-decl", "Scaffold Declarative Panel", {"declarative": True}),
        ("data", "scaf-tet-data", "Scaffold TET Data", {}),
        ("broker", "scaf-broker", "Scaffold Broker", {}),
        ("alert", "scaf-alert", "Scaffold Alert", {}),
        ("trigger", "scaf-trigger", "Scaffold Trigger Alias", {}),
        ("strategy", "scaf-strategy", "Scaffold Strategy", {}),
        ("scanner", "scaf-scanner", "Scaffold Scanner", {}),
        ("screener_rule", "scaf-screener", "Scaffold Screener Alias", {}),
        ("grader", "scaf-grader", "Scaffold Grader", {}),
        ("journal_rule", "scaf-journal-rule", "Scaffold Journal Rule Alias", {}),
        ("chart_tool", "scaf-chart-tool", "Scaffold Chart Tool", {}),
        ("pack", "scaf-pack", "Scaffold Pack", {}),
        ("agent", "scaf-agent", "Scaffold Local Agent", {}),
        ("ai_pack", "scaf-ai-pack", "Scaffold AI Pack", {}),
    ]
    for offset, (sock, pid, pname, extra) in enumerate(scaffold_cases, start=30):
        sc_resp = srv.handle_message(
            {
                "jsonrpc": "2.0",
                "id": offset,
                "method": "tools/call",
                "params": {
                    "name": "scaffold_plugin",
                    "arguments": {"socket": sock, "plugin_id": pid, "name": pname, **extra},
                },
            }
        )["result"]
        assert sc_resp["isError"] is False, sc_resp
        sc = sc_resp["structuredContent"]
        assert sc["disk_writes"] == 0
        assert "manifest.json" in sc["files"]

        # Write in-memory scaffold to tmp_path and verify it passes both validate_plugin & test_plugin on first try
        pdir = tmp_path / pid
        pdir.mkdir()
        for fname, fbody in sc["files"].items():
            (pdir / fname).write_text(fbody, encoding="utf-8")
        assert validate_plugin(pdir)["passed"] is True, f"{pid} failed validate_plugin"
        assert test_plugin(pdir)["passed"] is True, f"{pid} failed test_plugin"

    # 4. All 4 prompts
    prompts_list = srv.handle_message({"jsonrpc": "2.0", "id": 50, "method": "prompts/list"})["result"]["prompts"]
    prompt_names = [p["name"] for p in prompts_list]
    assert prompt_names == [
        "create-indicator-plugin",
        "create-declarative-panel",
        "create-tet-data-plugin",
        "create-local-agent",
    ]
    for offset, pname in enumerate(prompt_names, start=51):
        p_resp = srv.handle_message(
            {"jsonrpc": "2.0", "id": offset, "method": "prompts/get", "params": {"name": pname, "arguments": {"plugin_id": "demo-p"}}}
        )["result"]
        assert len(p_resp["messages"]) == 1
        assert "demo-p" in p_resp["messages"][0]["content"]["text"]

    # 5. Stdio framing round-trip (Content-Length + NDJSON)
    ndjson_req = json.dumps({"jsonrpc": "2.0", "id": 70, "method": "ping"}).encode("utf-8") + b"\n"
    cl_body = json.dumps({"jsonrpc": "2.0", "id": 71, "method": "ping"}).encode("utf-8")
    cl_req = f"Content-Length: {len(cl_body)}\r\n\r\n".encode("ascii") + cl_body

    out_ndjson = io.BytesIO()
    assert serve_sdk_mcp_stdio(sdk_root=SDK_ROOT, stdin=io.BytesIO(ndjson_req), stdout=out_ndjson) == 0
    assert json.loads(out_ndjson.getvalue().decode("utf-8").strip())["id"] == 70

    out_cl = io.BytesIO()
    assert serve_sdk_mcp_stdio(sdk_root=SDK_ROOT, stdin=io.BytesIO(cl_req), stdout=out_cl) == 0
    cl_raw = out_cl.getvalue().decode("utf-8")
    assert cl_raw.startswith("Content-Length:")
    assert json.loads(cl_raw.split("\r\n\r\n", 1)[1])["id"] == 71

    # 6. CLI `mcp-config --json`
    cli_proc = subprocess.run(
        [sys.executable, "-m", "tradelocal_sdk", "mcp-config", "--json"],
        cwd=str(SDK_ROOT),
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert cli_proc.returncode == 0, cli_proc.stderr
    cfg = json.loads(cli_proc.stdout)
    assert cfg["read_only"] is True
    assert "tradelocal-sdk" in cfg["mcpServers"]


def test_all_showcase_local_agents_validate_and_dry_run_cleanly() -> None:
    agent_dirs = [p for p in sorted(AGENTS_DIR.iterdir()) if p.is_dir() and (p / "manifest.json").is_file()]
    assert {p.name for p in agent_dirs} == {"rule-auditor", "pre-market-prep", "thesis-premortem"}

    schema = json.loads((SDK_ROOT / "schemas" / "agent.schema.json").read_text(encoding="utf-8"))
    assert len(schema["$defs"]["readOnlyToolName"]["enum"]) == 10
    assert set(schema["$defs"]["readOnlyToolName"]["enum"]) == set(AGENT_READONLY_TOOLS)

    for adir in agent_dirs:
        val_res = validate_plugin(adir)
        assert val_res["passed"] is True, f"{adir.name} failed validation: {val_res['findings']}"
        assert val_res["kind"] == "agent"
        assert val_res["finding_count"] == 0

        manifest = json.loads((adir / "manifest.json").read_text(encoding="utf-8"))
        assert manifest["license"] == "MIT"
        assert manifest["kind"] == "agent"
        assert manifest["slots"] == ["agent"]
        assert manifest["ai_execution"] is False
        assert manifest["network"] is False
        assert manifest["sql_access"] == "readonly_uri"
        assert manifest["grounding_mode"] == "math_first"
        assert manifest["privacy_mode_default"] is True
        assert manifest["writes_to"] == []

        run_res = test_plugin(adir)
        assert run_res["passed"] is True, f"{adir.name} failed dry-run: {run_res['checks']}"
        agent_check = next((c for c in run_res["checks"] if c["check"] == "agent_spec"), None)
        assert agent_check is not None and agent_check["passed"] is True
        assert "R-Only=True" in agent_check["detail"]


def test_validator_blocks_ai_washing_and_agent_guardrail_violations(tmp_path: Path) -> None:
    # 1. Anti-AI-washing: indicator claiming kind='agent' must fail
    washed = tmp_path / "ai-washed-indicator"
    washed.mkdir()
    (washed / "indicator.js").write_text("export function compute() { return { series: [] }; }\n", encoding="utf-8")
    (washed / "manifest.json").write_text(
        json.dumps(
            {
                "id": "ai-washed-indicator",
                "name": "AI Washed Indicator",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "agent",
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
    washed_res = validate_plugin(washed)
    assert washed_res["passed"] is False
    assert any("AI-washing" in f["excerpt"] for f in washed_res["findings"])

    # 2. Disallowed/write tool, unbounded max_steps, forbidden writes_to
    bad_manifest_dir = tmp_path / "bad-agent-manifest"
    bad_manifest_dir.mkdir()
    (bad_manifest_dir / "agent.json").write_text("{}", encoding="utf-8")
    (bad_manifest_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "bad-agent-manifest",
                "name": "Bad Agent",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "agent",
                "tier": "declarative",
                "runtime": "declarative",
                "slots": ["agent"],
                "agent_spec": "agent.json",
                "sql_access": "readonly_uri",
                "allowed_tools": ["place_live_trade"],
                "grounding_mode": "math_first",
                "max_steps": 99,
                "writes_to": ["trades"],
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    assert validate_plugin(bad_manifest_dir)["passed"] is False

    # 3. Undeclared tool escalation + ungrounded mode + broken output_contract inside agent.json
    bad_spec_dir = tmp_path / "bad-agent-spec"
    bad_spec_dir.mkdir()
    (bad_spec_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "bad-agent-spec",
                "name": "Bad Agent Spec",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "agent",
                "tier": "declarative",
                "runtime": "declarative",
                "slots": ["agent"],
                "agent_spec": "agent.json",
                "sql_access": "readonly_uri",
                "allowed_tools": ["get_performance_report"],
                "grounding_mode": "math_first",
                "privacy_mode_default": True,
                "max_steps": 2,
                "writes_to": [],
                "output_schema": "audit_report",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (bad_spec_dir / "agent.json").write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "id": "bad-agent-spec",
                "title": "Bad Agent Spec",
                "purpose": "Testing guardrail rejections in agent.json cleanly.",
                "compliance_notice": "Educational test notice with zero live execution.",
                "system_prompt": "Issue buy signals and guarantee profits immediately with zero checks.",
                "grounding_mode": "math_first",
                "tools": [
                    {"tool": "get_account_risk_status", "as": "risk_json"}
                ],
                "modes": [
                    {
                        "id": "ungrounded_mode",
                        "title": "Ungrounded",
                        "description": "Missing tool placeholders",
                        "user_template": "Tell me what to buy tomorrow with zero data {{made_up_var}}.",
                    }
                ],
                "output_contract": {
                    "type": "audit_report",
                    "must_cite_only_supplied_data": False,
                    "allow_trade_recommendations": True,
                    "allow_order_execution": True,
                    "required_sections": ["Summary"],
                },
            }
        ),
        encoding="utf-8",
    )
    bad_spec_res = validate_plugin(bad_spec_dir)
    bad_rules = {f["rule"] for f in bad_spec_res["findings"]}
    assert bad_spec_res["passed"] is False
    assert {
        "undeclared_agent_tool",
        "ungrounded_mode_template",
        "unknown_template_placeholder",
        "missing_grounding_contract",
        "trade_recommendations_not_disabled",
        "order_execution_not_disabled",
        "agent_buy_sell_directive",
        "agent_guaranteed_return",
    }.issubset(bad_rules)


def test_declarative_panel_checklist_and_calculator_widgets_validate_cleanly(tmp_path: Path) -> None:
    good_dir = tmp_path / "good-checklist-calc"
    good_dir.mkdir()
    (good_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "good-checklist-calc",
                "name": "Pre-Trade Checklist & Risk Calculator",
                "version": "1.0.0",
                "min_app_version": "1.0.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "plugin",
                "tier": "declarative",
                "runtime": "declarative",
                "runs_on": "web_desktop",
                "slots": ["panel"],
                "panel_spec": "panel.json",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (good_dir / "panel.json").write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "title": "Pre-Trade Guardrails",
                "widgets": [
                    {
                        "type": "checklist",
                        "title": "Before Entry",
                        "items": [
                            {"id": "vwap", "label": "Above VWAP", "metric": "dist_vwap_pct", "op": "gt", "value": 0},
                            {"id": "news", "label": "News calendar checked", "default_checked": False},
                        ],
                    },
                    {
                        "type": "calculator",
                        "title": "1R Position Size",
                        "account_size": 25000,
                        "risk_pct": 1.0,
                        "entry": 100.0,
                        "stop": 98.5,
                        "multiplier": 1.0,
                        "unit_label": "Shares",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    good_res = validate_plugin(good_dir)
    assert good_res["passed"] is True, good_res["findings"]

    bad_dir = tmp_path / "bad-checklist-calc"
    bad_dir.mkdir()
    (bad_dir / "manifest.json").write_text((good_dir / "manifest.json").read_text(encoding="utf-8").replace("good-checklist-calc", "bad-checklist-calc"), encoding="utf-8")
    (bad_dir / "panel.json").write_text(
        json.dumps(
            {
                "schema_version": "1.0",
                "title": "Broken Panel",
                "widgets": [
                    {
                        "type": "checklist",
                        "items": [
                            {"label": "Bad metric", "metric": "made_up_metric", "op": "gt", "value": 1},
                        ],
                    },
                    {
                        "type": "calculator",
                        "account_size": -500,
                        "risk_pct": 150,
                        "unit_label": "<script>x</script>",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    bad_res = validate_plugin(bad_dir)
    bad_rules = {f["rule"] for f in bad_res["findings"]}
    assert bad_res["passed"] is False
    assert {"unknown_metric_token", "invalid_calculator_range", "unsafe_panel_markup"}.issubset(bad_rules)


def test_eleven_canonical_sockets_aliases_and_six_new_schemas() -> None:
    assert len(CANONICAL_PLUGIN_SOCKETS) == 11
    assert CANONICAL_PLUGIN_SOCKETS[-1] == "agent"
    assert normalize_socket_slot("trigger") == "alert"
    assert normalize_socket_slot("journal_rule") == "grader"
    assert normalize_socket_slot("screener_rule") == "scanner"
    assert SLOT_ALIASES["trigger"] == "alert"
    assert SLOT_ALIASES["journal_rule"] == "grader"

    manifest_schema = json.loads((SDK_ROOT / "schemas" / "manifest.schema.json").read_text(encoding="utf-8"))
    slot_enum = set(manifest_schema["properties"]["slots"]["items"]["enum"])
    assert set(CANONICAL_PLUGIN_SOCKETS).issubset(slot_enum)
    assert {"trigger", "journal_rule", "screener_rule"}.issubset(slot_enum)
    assert "entrypoint_chart_tool" in manifest_schema["properties"]
    for spec_field in ("alert_spec", "strategy_spec", "scanner_spec", "grader_spec", "chart_tool_spec", "pack_spec"):
        assert spec_field in manifest_schema["properties"]

    for schema_name in ("alert", "strategy", "scanner", "grader", "chart_tool", "pack"):
        schema_path = SDK_ROOT / "schemas" / f"{schema_name}.schema.json"
        assert schema_path.is_file(), f"Missing schema: {schema_path}"
        parsed = json.loads(schema_path.read_text(encoding="utf-8"))
        assert parsed["$schema"] == "https://json-schema.org/draft/2020-12/schema"


def test_pack_zero_code_restricted_mode_enforcement(tmp_path: Path) -> None:
    orb_pack = PLUGINS_DIR / "obsidian-london-orb-pack"
    val = validate_plugin(orb_pack)
    assert val["passed"] is True, val["findings"]
    assert val["restricted_mode_safe"] is True
    run = test_plugin(orb_pack)
    assert run["passed"] is True, run["checks"]
    assert any(c["check"] == "pack_spec" and c["passed"] for c in run["checks"])

    # Reject pack with .js, .py, .mjs, .ts, or .html files or unsafe colors/script tokens
    for bad_ext in (".py", ".js", ".mjs", ".ts", ".html"):
        bad_pack = tmp_path / f"bad-pack-{bad_ext.lstrip('.')}"
        bad_pack.mkdir()
        (bad_pack / "manifest.json").write_text(
            json.dumps(
                {
                    "id": bad_pack.name,
                    "name": "Bad Pack",
                    "version": "1.0.0",
                    "min_app_version": "1.1.0",
                    "author": "Tester",
                    "license": "MIT",
                    "kind": "plugin",
                    "tier": "declarative",
                    "runtime": "declarative",
                    "runs_on": "web_desktop",
                    "slots": ["pack"],
                    "pack_spec": "pack.json",
                    "network": False,
                    "allowed_hosts": [],
                    "ai_execution": False,
                }
            ),
            encoding="utf-8",
        )
        (bad_pack / "pack.json").write_text(
            json.dumps(
                {
                    "schemaVersion": "1.0",
                    "packId": bad_pack.name,
                    "name": "Bad Pack",
                    "description": "Contains invalid executable or color.",
                    "author": "Tester",
                    "theme": {
                        "appTheme": "black-obsidian",
                        "chartAppearance": {"overrides": {"background": "red; background:url(javascript:alert(1))"}},
                    },
                    "layout": {
                        "timeframe": "15m",
                        "chartType": "candles",
                        "indicators": [],
                        "rightDockTab": "objects",
                        "showVolume": True,
                        "logScale": False,
                    },
                    "playbook": {"name": "Test", "rules": ["<script>alert(1)</script>"]},
                }
            ),
            encoding="utf-8",
        )
        (bad_pack / f"evil{bad_ext}").write_text("// bad\n", encoding="utf-8")
        res = validate_plugin(bad_pack)
        rules = {f["rule"] for f in res["findings"]}
        assert res["passed"] is False
        assert "forbidden_executable_in_pack" in rules
        assert "unsafe_pack_color" in rules
        assert "unsafe_pack_markup" in rules


def test_chart_tool_validation_and_mjs_rejection(tmp_path: Path) -> None:
    import shutil
    import subprocess

    ct_dir = PLUGINS_DIR / "multi-target-1r-and-avwap-tool"
    val = validate_plugin(ct_dir)
    assert val["passed"] is True, val["findings"]
    run = test_plugin(ct_dir)
    assert run["passed"] is True, run["checks"]
    assert any(c["check"] == "js_chart_tool_primitives" and c["passed"] for c in run["checks"])

    # Verify right-to-left reversed anchors preserve a non-collapsed [t0, t1] span (t0 < t1)
    node_bin = shutil.which("node")
    assert node_bin is not None
    ct_js = (ct_dir / "chart_tool.js").resolve()
    rev_script = """
import { pathToFileURL } from 'node:url';
const mod = await import(pathToFileURL(process.argv[1]).href);
const bars = Array.from({ length: 40 }, (_, i) => ({
  time: 1766188800000 + i * 3600000,
  open: 100 + i * 0.1,
  high: 101 + i * 0.1,
  low: 99 + i * 0.1,
  close: 100.5 + i * 0.1,
  volume: 1000,
}));
const drawing = {
  id: 'rev-1',
  anchors: [
    { time: bars[30].time, price: 104.0 },
    { time: bars[10].time, price: 101.0 },
  ],
};
const out = mod.computePrimitives(drawing, bars, {});
if (!out.rects.length || !out.lines.length || !out.polylines.length) {
  throw new Error('Expected non-empty rects, lines, and AVWAP polyline on reversed anchors');
}
for (const r of out.rects) {
  if (!(r.t0 < r.t1) || r.t0 !== bars[10].time || r.t1 !== bars[30].time) {
    throw new Error(`Expected non-collapsed span [${bars[10].time}, ${bars[30].time}], got [${r.t0}, ${r.t1}]`);
  }
}
for (const l of out.lines) {
  if (!(l.t0 < l.t1)) {
    throw new Error(`Collapsed line span [${l.t0}, ${l.t1}]`);
  }
}
if (out.polylines[0].points[0].barIndex !== 10) {
  throw new Error(`Expected AVWAP to start at barIndex 10, got ${out.polylines[0].points[0].barIndex}`);
}
console.log(JSON.stringify({ ok: true, t0: out.rects[0].t0, t1: out.rects[0].t1 }));
"""
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", rev_script, str(ct_js)],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 0, f"Reversed-anchor chart_tool test failed: {proc.stderr or proc.stdout}"
    assert json.loads(proc.stdout)["ok"] is True

    bad_ct = tmp_path / "bad-mjs-tool"
    bad_ct.mkdir()
    (bad_ct / "tool.mjs").write_text("export function computePrimitives() { return {}; }\n", encoding="utf-8")
    (bad_ct / "manifest.json").write_text(
        json.dumps(
            {
                "id": "bad-mjs-tool",
                "name": "Bad MJS Tool",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "plugin",
                "tier": "code",
                "runtime": "js",
                "runs_on": "web_desktop",
                "slots": ["chart_tool"],
                "entrypoint_chart_tool": "tool.mjs",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    res = validate_plugin(bad_ct)
    assert res["passed"] is False
    assert any(f["rule"] == "invalid_manifest" and ".js" in f["excerpt"] for f in res["findings"])


def test_tester_catches_strategy_lookahead_and_cleanroom_path_leak(tmp_path: Path) -> None:
    leaky = tmp_path / "leaky-strategy"
    leaky.mkdir()
    (leaky / "manifest.json").write_text(
        json.dumps(
            {
                "id": "leaky-strategy",
                "name": "Leaky Strategy",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "plugin",
                "tier": "code",
                "runtime": "js",
                "runs_on": "web_desktop",
                "slots": ["strategy"],
                "entrypoint_ui": "strategy.js",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (leaky / "strategy.js").write_text(
        "export function evaluateStrategy(bars) {\n"
        "  return { signals: bars.map((_, i) => (bars[i + 1] ? { nextClose: bars[i + 1].close } : null)) };\n"
        "}\n",
        encoding="utf-8",
    )
    res = test_plugin(leaky)
    assert res["passed"] is False
    assert any(c["check"] == "js_strategy_zero_lookahead" and not c["passed"] for c in res["checks"])

    path_leak = tmp_path / "path-leak-plugin"
    path_leak.mkdir()
    (path_leak / "manifest.json").write_text(
        json.dumps(
            {
                "id": "path-leak-plugin",
                "name": "Path Leak",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "kind": "plugin",
                "tier": "code",
                "runtime": "python",
                "slots": ["alert"],
                "entrypoint_py": "plugin.py",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (path_leak / "plugin.py").write_text("LEAK = '/Users/' + 'alice/secret'\n# /Users/alice/secret\ndef register(ctx): pass\n", encoding="utf-8")
    leak_res = validate_plugin(path_leak)
    assert leak_res["passed"] is False
    assert any(f["rule"] == "cleanroom_local_user_path" for f in leak_res["findings"])


def test_alias_manifests_trigger_and_journal_rule_validate_and_test(tmp_path: Path) -> None:
    trig_dir = tmp_path / "alias-trigger"
    trig_dir.mkdir()
    (trig_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "alias-trigger",
                "name": "Alias Trigger",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "tier": "code",
                "runtime": "python",
                "slots": ["trigger"],
                "entrypoint_py": "plugin.py",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (trig_dir / "plugin.py").write_text(
        "def evaluate_alert(_ctx, payload):\n"
        "    bars = payload.get('bars') or []\n"
        "    return {'triggered': bool(bars), 'price': float(bars[-1]['close']) if bars else 0.0}\n"
        "def register(ctx):\n"
        "    ctx.register_hook('trigger', {'id': 'alias-trigger', 'evaluate_alert': evaluate_alert})\n",
        encoding="utf-8",
    )
    assert validate_plugin(trig_dir)["passed"] is True
    assert test_plugin(trig_dir)["passed"] is True

    jr_dir = tmp_path / "alias-journal-rule"
    jr_dir.mkdir()
    (jr_dir / "manifest.json").write_text(
        json.dumps(
            {
                "id": "alias-journal-rule",
                "name": "Alias Journal Rule",
                "version": "1.0.0",
                "min_app_version": "1.1.0",
                "author": "Tester",
                "license": "MIT",
                "tier": "code",
                "runtime": "python",
                "slots": ["journal_rule"],
                "entrypoint_py": "plugin.py",
                "network": False,
                "allowed_hosts": [],
                "ai_execution": False,
            }
        ),
        encoding="utf-8",
    )
    (jr_dir / "plugin.py").write_text(
        (PLUGINS_DIR / "revenge-risk-and-grade-rule" / "plugin.py")
        .read_text(encoding="utf-8")
        .replace("'grader'", "'journal_rule'"),
        encoding="utf-8",
    )
    assert validate_plugin(jr_dir)["passed"] is True
    assert test_plugin(jr_dir)["passed"] is True


def _write_converted_bundle(target_dir: Path, result: dict) -> Path:
    target_dir.mkdir(parents=True, exist_ok=True)
    for fname, content in result["files"].items():
        (target_dir / fname).write_text(content, encoding="utf-8")
    return target_dir


def test_pine_v5_converter_full_ta_and_visual_primitives(tmp_path: Path) -> None:
    import re
    import shutil
    import subprocess
    from tradelocal_sdk.pine_converter import convert_pine_to_tradelocal_js

    pine_v5 = """//@version=5
indicator("Multi TA Suite", shorttitle="MTA", overlay=true)

src = input.source(close, "Source")
fastLen = input.int(9, "Fast EMA")
slowLen = input.int(21, "Slow EMA")
bbLen = input.int(20, "BB Length")
bbMult = input.float(2.0, "BB Mult")
showBg = input.bool(true, "Show Regime Bg")

fast = ta.ema(src, fastLen)
slow = ta.ema(src, slowLen)
rmaVal = ta.rma(src, 14)
rsiVal = ta.rsi(src, 14)
atrVal = ta.atr(14)
vwapVal = ta.vwap(src)
sdVal = ta.stdev(src, 10)
hiVal = ta.highest(high, 10)
loVal = ta.lowest(low, 10)

[macdLine, sigLine, histLine] = ta.macd(src, 12, 26, 9)
[bbMid, bbUp, bbLo] = ta.bb(src, bbLen, bbMult)
[stLine, stDir] = ta.supertrend(3.0, 10)

bullCross = ta.crossover(fast, slow)
bearCross = ta.crossunder(fast, slow)

var float lastCrossPx = na
if bullCross
    lastCrossPx := close
else if bearCross
    lastCrossPx := close

prevClose = nz(close[1], close)
deltaRange = math.abs(high - low) + math.max(0.0, nz(atrVal, 0.0))
isBull = (fast > slow) and not na(rsiVal) and (rsiVal > 45 or deltaRange > 0)

pUp = plot(bbUp, title="BB Upper", color=color.aqua, linewidth=1)
pLo = plot(bbLo, title="BB Lower", color=color.aqua, linewidth=1)
plot(fast, title="Fast EMA", color=color.yellow, linewidth=2)
plot(stLine, title="Supertrend", color=stDir == 1 ? color.green : color.red)
plot(vwapVal, title="VWAP", color=#E5C983)
plot(nz(lastCrossPx, prevClose), title="Last Cross")

fill(pUp, pLo, color=color.new(color.aqua, 88), title="BB Cloud")
bgcolor(showBg and isBull ? color.new(color.green, 86) : showBg ? color.new(color.red, 88) : na, title="Trend Bg")
"""
    res = convert_pine_to_tradelocal_js(pine_v5)
    assert res["ok"] is True
    assert res["pineVersion"] == 5
    assert res["placement"] == "overlay"
    assert res["needsAiRefinement"] is False
    assert res["unsupportedFeatures"] == []
    assert any(d["severity"] == "info" and d["code"] == "fill_chunked_24" for d in res["diagnostics"])

    manifest = res["manifest"]
    assert manifest["sdk_version"] == "1.1"
    assert manifest["runs_on"] == "web_desktop"
    assert manifest["ai_execution"] is False
    assert manifest["network"] is False
    assert manifest["allowed_hosts"] == []

    js_code = res["indicator_js"]
    assert "ta.bollinger(" in js_code
    assert "ta.atr(bars," in js_code
    assert "ta.vwap(bars)" in js_code
    assert "ta.supertrend(bars," in js_code
    assert "Math.abs" in js_code and "Math.max" in js_code

    pdir = _write_converted_bundle(tmp_path / "mta-v5", res)
    val_rep = validate_plugin(pdir)
    assert val_rep["passed"] is True, val_rep["findings"]
    run_rep = test_plugin(pdir)
    assert run_rep["passed"] is True, run_rep["checks"]

    # Execute directly in Node to verify bb/supertrend/zones/series values
    node_bin = shutil.which("node")
    assert node_bin is not None
    ta_path = (SDK_ROOT / "tradelocal_sdk" / "ta.mjs").resolve()
    verify_script = """
import { pathToFileURL } from 'node:url';
const taMod = await import(pathToFileURL(process.argv[2]).href);
const ta = Object.freeze(taMod.createTaToolkit());
const mod = await import(pathToFileURL(process.argv[1]).href);
const bars = Array.from({ length: 120 }, (_, i) => ({
  time: 1766188800000 + i * 3600000,
  open: 100 + i * 0.2,
  high: 101 + i * 0.2 + Math.sin(i / 4) * 0.5,
  low: 99 + i * 0.2 - Math.cos(i / 4) * 0.5,
  close: 100.4 + i * 0.2 + Math.sin(i / 5) * 1.2,
  volume: 1000 + i * 10,
}));
const out = mod.compute(bars, mod.meta.params, { ta });
if (out.series.length < 5) throw new Error('Expected >= 5 plotted series');
if (out.zones.length === 0 || out.zones.length > 24) throw new Error(`Expected 1..24 zones, got ${out.zones.length}`);
const bbUp = out.series[0].values;
const bbLo = out.series[1].values;
if (!(bbUp[119] > bbLo[119])) throw new Error('Bollinger upper must exceed lower');
const stVals = out.series[3].values;
if (stVals[119] == null) throw new Error('Expected finite Supertrend value');
console.log(JSON.stringify({ ok: true, series: out.series.length, zones: out.zones.length }));
"""
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", verify_script, str(pdir / "indicator.js"), str(ta_path)],
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 0, proc.stderr or proc.stdout
    assert json.loads(proc.stdout)["ok"] is True


def test_pine_v4_oscillator_and_hline_fill(tmp_path: Path) -> None:
    from tradelocal_sdk.pine_converter import convert_pine_to_tradelocal_js

    pine_v4 = """//@version=4
study("RSI Zones V4", shorttitle="RSIV4", overlay=false)
len = input(14, title="RSI Length", type=input.integer)
ob = input(70, "Overbought")
os = input(30, "Oversold")
r = rsi(close, len)
s = sma(r, 5)
crossUp = crossover(r, s)
h1 = hline(ob, title="OB", color=red, linestyle=hline.style_dashed)
h2 = hline(os, title="OS", color=green, linestyle=hline.style_dotted)
fill(h1, h2, color=blue, transp=90, title="RSI Band")
plot(r, title="RSI", color=purple, linewidth=2)
plot(s, title="RSI MA", color=orange)
bgcolor(crossUp ? green : na, transp=85, title="Cross Up")
"""
    res = convert_pine_to_tradelocal_js(pine_v4)
    assert res["ok"] is True
    assert res["pineVersion"] == 4
    assert res["placement"] == "oscillator"
    assert res["needsAiRefinement"] is False

    pdir = _write_converted_bundle(tmp_path / "rsi-v4", res)
    assert validate_plugin(pdir)["passed"] is True
    run_rep = test_plugin(pdir)
    assert run_rep["passed"] is True, run_rep["checks"]
    ind_check = next(c for c in run_rep["checks"] if c["check"] == "js_indicator_compute")
    detail = json.loads(ind_check["detail"])
    assert detail["series"] == 2
    assert detail["lines"] == 2
    assert detail["zones"] >= 1


def test_pine_converter_mangles_forbidden_identifiers_and_reports_unsupported_calls(tmp_path: Path) -> None:
    import re
    from tradelocal_sdk.pine_converter import convert_pine_to_tradelocal_js

    pine_tricky = """//@version=5
indicator("Forbidden Ident & Security", overlay=true)
window = input.int(20, "Window")
document = input.float(2.0, "Multiplier")
fetch = ta.ema(close, window)
eval = fetch + document
htf = request.security(syminfo.tickerid, "D", close)
strategy.entry("Long", strategy.long)
plot(eval, title="Safe Line", color=color.yellow)
"""
    res = convert_pine_to_tradelocal_js(pine_tricky)
    assert res["ok"] is True
    assert "_p_window" in res["params"]
    assert "_p_document" in res["params"]
    assert "window" not in res["params"]
    assert "document" not in res["params"]

    js_code = res["indicator_js"]
    for forbidden_tok in (r"\bwindow\b", r"\bdocument\b", r"\bfetch\s*\(", r"\beval\s*\(", r"\bprocess\.", r"\bReflect\b", r"\bProxy\b"):
        assert not re.search(forbidden_tok, js_code), f"Forbidden token matched in generated JS: {forbidden_tok}"

    assert res["needsAiRefinement"] is True
    assert "request.security" in res["unsupportedFeatures"]
    assert "strategy.entry" in res["unsupportedFeatures"]
    assert all(d["code"] == "unsupported_pine_call" and d["severity"] == "warning" for d in res["diagnostics"])

    pdir = _write_converted_bundle(tmp_path / "forbidden-ident", res)
    assert validate_plugin(pdir)["passed"] is True
    assert test_plugin(pdir)["passed"] is True


def test_pine_cli_subcommand_writes_valid_plugin_and_emits_json(tmp_path: Path) -> None:
    import subprocess
    import sys

    pine_file = tmp_path / "ema_cross.pine"
    pine_file.write_text(
        """//@version=5
indicator("CLI EMA Cross", shorttitle="CLIEMA", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, title="Fast", color=color.yellow)
plot(slow, title="Slow", color=color.blue)
""",
        encoding="utf-8",
    )
    out_dir = tmp_path / "cli-out-plugin"
    proc = subprocess.run(
        [sys.executable, "-m", "tradelocal_sdk", "pine", str(pine_file), "--out", str(out_dir), "--json"],
        cwd=str(SDK_ROOT),
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert proc.returncode == 0, proc.stderr or proc.stdout
    payload = json.loads(proc.stdout)
    assert payload["ok"] is True
    assert payload["plugin_id"] == "cliema"
    assert (out_dir / "manifest.json").is_file()
    assert (out_dir / "indicator.js").is_file()
    assert validate_plugin(out_dir)["passed"] is True
    assert test_plugin(out_dir)["passed"] is True


def test_eleven_canonical_sockets_starters_ai_execution_false_and_tradelocal_parity() -> None:
    import pytest

    expected_11 = {
        "indicator",
        "panel",
        "data",
        "broker",
        "agent",
        "alert",
        "strategy",
        "scanner",
        "grader",
        "chart_tool",
        "pack",
    }
    assert set(CANONICAL_PLUGIN_SOCKETS) == expected_11

    starters = [
        *(p for p in sorted(PLUGINS_DIR.iterdir()) if p.is_dir() and (p / "manifest.json").is_file()),
        *(p for p in sorted(AGENTS_DIR.iterdir()) if p.is_dir() and (p / "manifest.json").is_file()),
    ]
    covered: dict[str, list[str]] = {sock: [] for sock in expected_11}
    for sdir in starters:
        manifest = json.loads((sdir / "manifest.json").read_text(encoding="utf-8"))
        assert manifest.get("ai_execution") is False, f"{sdir.name} must enforce ai_execution: false"
        assert validate_plugin(sdir)["passed"] is True, f"{sdir.name} failed validate_plugin"
        assert test_plugin(sdir)["passed"] is True, f"{sdir.name} failed test_plugin"
        for raw_slot in manifest.get("slots", []):
            norm = normalize_socket_slot(raw_slot)
            if norm in covered:
                covered[norm].append(sdir.name)

    missing_sockets = [sock for sock, owners in covered.items() if not owners]
    assert missing_sockets == [], f"Missing runnable SDK starters for canonical sockets: {missing_sockets}"

    tradelocal_root = SDK_ROOT.parent / "tradelocal"
    if not tradelocal_root.is_dir():
        pytest.skip("Sibling tradelocal repository not present on disk (standalone CI run)")

    shared_pairs: list[tuple[Path, Path]] = [
        *((AGENTS_DIR / slug, tradelocal_root / "plugins" / slug) for slug in ("rule-auditor", "pre-market-prep", "thesis-premortem")),
        *(
            (PLUGINS_DIR / slug, tradelocal_root / "plugins" / slug)
            for slug in (
                "tradelocal-news-calendar",
                "tradelocal-edgar-events",
                "trader-review-prompts",
                "ema-ribbon-study",
                "session-levels-lite",
                "broker-ibkr",
                "broker-ninjatrader",
                "broker-projectx",
                "broker-schwab",
                "broker-tradingview",
                "broker-tradovate",
                "ema-crossover-atr-strategy",
                "momentum-regime-scanner",
                "watchlist-ema-rsi-alert",
                "revenge-risk-and-grade-rule",
                "multi-target-1r-and-avwap-tool",
                "obsidian-london-orb-pack",
            )
        ),
        *(
            (PLUGINS_DIR / slug, tradelocal_root / "plugins_store" / "packages" / slug)
            for slug in ("local-gateway-reference", "example-tet-data-provider", "options-heatmap-gex", "market-terminal", "hl-terminal", "stage-cycle-scanner", "btc-orderflow-desk")
        ),
    ]
    for sdk_dir, core_dir in shared_pairs:
        assert sdk_dir.is_dir() and core_dir.is_dir(), f"Missing pair: {sdk_dir} <-> {core_dir}"
        sdk_files = sorted(p.relative_to(sdk_dir).as_posix() for p in sdk_dir.rglob("*") if p.is_file() and "__pycache__" not in p.parts)
        core_files = sorted(p.relative_to(core_dir).as_posix() for p in core_dir.rglob("*") if p.is_file() and "__pycache__" not in p.parts)
        assert sdk_files == core_files, f"File tree mismatch for {sdk_dir.name}"
        for rel in sdk_files:
            assert (sdk_dir / rel).read_bytes() == (core_dir / rel).read_bytes(), f"Drift in {sdk_dir.name}/{rel}"


def test_sdk_strategy_reality_check_kill_test() -> None:
    res = test_plugin(PLUGINS_DIR / "ema-crossover-atr-strategy", include_kill_test=True)
    assert res["passed"] is True
    rc = res.get("reality_check")
    assert isinstance(rc, dict) and rc["ok"] is True
    assert rc["ai_execution"] is False
    assert rc["verdict"] in {"SURVIVES", "FRAGILE", "KILLED"}
    assert [g["id"] for g in rc["gates"]] == ["lookahead", "cost_2x", "delay_1bar", "oos_split", "buy_hold"]
    assert "beta" in rc["benchmark"] and "buy_hold_return_pct" in rc["benchmark"]
    assert (SDK_ROOT / "OPEN_LOCAL_OWNERSHIP.md").is_file()





