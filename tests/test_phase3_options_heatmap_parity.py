"""Phase 3 SDK parity & acceptance tests for `options-heatmap-gex` (IV Smile, Term Structure,
Expected Move +-1 sigma, and SPX/SPY/NDX/QQQ -> ES1!/NQ1! GEX Basis Mapping).
"""

from __future__ import annotations

from datetime import date, timedelta
import json
import math
from pathlib import Path
import subprocess

from tradelocal_sdk.tester import test_plugin
from tradelocal_sdk.validator import validate_plugin

SDK_ROOT = Path(__file__).resolve().parent.parent
OPTIONS_PLUGIN_DIR = SDK_ROOT / "plugins" / "options-heatmap-gex"


def test_options_heatmap_gex_sdk_validate_and_test() -> None:
    val = validate_plugin(OPTIONS_PLUGIN_DIR)
    assert val["passed"] is True, val
    rep = test_plugin(OPTIONS_PLUGIN_DIR)
    assert rep["passed"] is True, rep


def test_options_heatmap_gex_analytics_basis_and_expected_move_parity() -> None:
    d_near = (date.today() + timedelta(days=5)).isoformat()
    d_far = (date.today() + timedelta(days=20)).isoformat()
    panel_uri = (OPTIONS_PLUGIN_DIR / "panel.js").as_uri()
    ind_uri = (OPTIONS_PLUGIN_DIR / "indicator.js").as_uri()

    script = f"""
const panel = await import({json.dumps(panel_uri)});
const ind = await import({json.dumps(ind_uri)});

const spot = 600.0;
const contracts = [
  {{ expiration: {json.dumps(d_far)}, strike: 600, side: "call", iv: 0.24, delta: 0.5, bid: 12.0, ask: 12.4 }},
  {{ expiration: {json.dumps(d_far)}, strike: 600, side: "put", iv: 0.24, delta: -0.5, bid: 11.6, ask: 12.0 }},
  {{ expiration: {json.dumps(d_near)}, strike: 620, side: "call", iv: 0.21, delta: 0.25, bid: 2.0, ask: 2.2 }},
  {{ expiration: {json.dumps(d_near)}, strike: 580, side: "put", iv: 0.25, delta: -0.25, bid: 3.0, ask: 3.2 }},
  {{ expiration: {json.dumps(d_near)}, strike: 600, side: "call", iv: 0.20, delta: 0.52, bid: 5.4, ask: 5.6 }},
  {{ expiration: {json.dumps(d_near)}, strike: 600, side: "put", iv: 0.20, delta: -0.48, bid: 5.2, ask: 5.4 }}
];

const anSpy = panel.computeOptionsAnalytics(contracts, spot, "SPY", 6023.0, 1.5);
const mappedWall = panel.mapLevelCashToFutures(615.0, anSpy.basis_mapping);
const anQqq = panel.computeOptionsAnalytics(contracts, 500.0, "QQQ", 20600.0, 5.0);

const bars = Array.from({{ length: 45 }}, (_, i) => ({{
  time: 1735689600000 + i * 86400000,
  open: 595, high: 605, low: 590, close: 600, volume: 10000
}}));
const pinned = {{
  SPY: {{
    symbol: "SPY",
    spot: 600,
    callWall: 615,
    putWall: 585,
    zeroGamma: 598,
    maxPain: 600,
    expectedMove: {{
      expiration: {json.dumps(d_near)},
      dte: anSpy.expected_move.dte,
      atmIv: anSpy.expected_move.atm_iv,
      moveUsd: anSpy.expected_move.move_usd,
      movePct: anSpy.expected_move.move_pct,
      upper1Sigma: anSpy.expected_move.upper_1sigma,
      lower1Sigma: anSpy.expected_move.lower_1sigma
    }}
  }}
}};
const ctx = {{ symbol: "SPY", getSetting: (k) => (k === "pinned_levels_by_symbol" ? pinned : null) }};
const withEm = ind.compute(bars, {{ showExpectedMove: 1 }}, ctx);
const withoutEm = ind.compute(bars, {{ showExpectedMove: 0 }}, ctx);

console.log(JSON.stringify({{ anSpy, mappedWall, anQqq, withEm, withoutEm }}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        capture_output=True,
        text=True,
        timeout=15,
        check=True,
    )
    out = json.loads(proc.stdout)
    an_spy = out["anSpy"]
    assert [p["strike"] for p in an_spy["iv_smile"]] == [580, 600, 620]
    assert [t["expiration"] for t in an_spy["iv_term_structure"]] == [d_near, d_far]

    em = an_spy["expected_move"]
    expected_usd = 600.0 * em["atm_iv"] * math.sqrt(em["dte"] / 365.25)
    assert abs(em["move_usd"] - expected_usd) < 0.05
    assert an_spy["basis_mapping"]["cash_symbol"] == "SPY"
    assert an_spy["basis_mapping"]["futures_symbol"] == "ES1!"
    # 615 * 10 + 23.0 + 1.5 = 6174.5
    assert abs(out["mappedWall"] - 6174.5) < 0.01

    an_qqq = out["anQqq"]
    assert an_qqq["basis_mapping"]["cash_symbol"] == "QQQ"
    assert an_qqq["basis_mapping"]["futures_symbol"] == "NQ1!"

    assert any("EM ±1σ" in str(z.get("label", "")) for z in out["withEm"]["zones"])
    assert len([ln for ln in out["withEm"]["lines"] if str(ln.get("label", "")).startswith("EM ")]) == 2
    assert not any("EM" in str(z.get("label", "")) for z in out["withoutEm"]["zones"])
    assert not any(str(ln.get("label", "")).startswith("EM ") for ln in out["withoutEm"]["lines"])
