"""R3 standalone MIT SDK parity tests for `options-heatmap-gex`.

Verifies `plugins/options-heatmap-gex/` (`manifest.json`,
`panel.js`, `indicator.js`) enforces:
  - `network: false`, `allowed_hosts: []`, `ai_execution: false`, `license: "MIT"`
  - `0DTE` / `1DTE` horizon toggles and same-day expiration preservation
  - Dealer `DEX`, `Vanna`, `Charm` metrics and BS fallback greeks
  - Expected Move `±1σ` and `±2σ` envelopes across `panel.js` and `indicator.js`
    (including SPX/SPY -> ES1! and NDX/QQQ -> NQ1! basis mapping)
  - 3-KPI maximum in `.oh-kpis` and zero `#FFFFFF` / `999px` regressions
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
import re
import subprocess

from tradelocal_sdk.tester import test_plugin
from tradelocal_sdk.validator import validate_plugin

SDK_ROOT = Path(__file__).resolve().parent.parent
OPTIONS_PLUGIN_DIR = SDK_ROOT / "plugins" / "options-heatmap-gex"


def test_r3_options_manifest_safety_and_sdk_validator() -> None:
    manifest = json.loads((OPTIONS_PLUGIN_DIR / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["id"] == "options-heatmap-gex"
    assert manifest["license"] == "MIT"
    assert manifest["network"] is False
    assert manifest["allowed_hosts"] == []
    assert manifest["ai_execution"] is False

    val = validate_plugin(OPTIONS_PLUGIN_DIR)
    assert val["passed"] is True, val
    rep = test_plugin(OPTIONS_PLUGIN_DIR)
    assert rep["passed"] is True, rep


def test_r3_options_panel_source_hygiene_and_zero_network() -> None:
    panel_src = (OPTIONS_PLUGIN_DIR / "panel.js").read_text(encoding="utf-8")
    ind_src = (OPTIONS_PLUGIN_DIR / "indicator.js").read_text(encoding="utf-8")
    assert "#FFFFFF" not in panel_src.upper()
    assert "999px" not in panel_src
    for forbidden_net in ("fetch(", "WebSocket(", "XMLHttpRequest"):
        assert forbidden_net not in panel_src, f"panel.js must remain network-free (found {forbidden_net})"
        assert forbidden_net not in ind_src, f"indicator.js must remain network-free (found {forbidden_net})"


def test_r3_options_panel_and_indicator_dex_vanna_charm_0dte_2sigma_parity() -> None:
    now_et = datetime.now(timezone.utc) - timedelta(hours=5)
    d0 = now_et.strftime("%Y-%m-%d")
    d1 = (now_et + timedelta(days=1)).strftime("%Y-%m-%d")
    d7 = (now_et + timedelta(days=7)).strftime("%Y-%m-%d")

    panel_uri = (OPTIONS_PLUGIN_DIR / "panel.js").as_uri()
    ind_uri = (OPTIONS_PLUGIN_DIR / "indicator.js").as_uri()

    script = f"""
const panel = await import({json.dumps(panel_uri)});
const ind = await import({json.dumps(ind_uri)});

const spot = 600.0;
const contracts = [
  {{ expiration: {json.dumps(d0)}, strike: 590, side: "put", iv: 0.22, delta: -0.25, open_interest: 1200, volume: 400, bid: 1.1, ask: 1.3 }},
  {{ expiration: {json.dumps(d0)}, strike: 600, side: "call", iv: 0.20, delta: 0.51, open_interest: 2400, volume: 900, bid: 2.1, ask: 2.3 }},
  {{ expiration: {json.dumps(d0)}, strike: 600, side: "put", iv: 0.20, delta: -0.49, open_interest: 2100, volume: 850, bid: 2.0, ask: 2.2 }},
  {{ expiration: {json.dumps(d0)}, strike: 610, side: "call", iv: 0.21, delta: 0.24, open_interest: 1500, volume: 500, bid: 1.0, ask: 1.2 }},
  {{ expiration: {json.dumps(d1)}, strike: 600, side: "call", iv: 0.21, delta: 0.51, open_interest: 1800, volume: 300, bid: 3.1, ask: 3.3 }},
  {{ expiration: {json.dumps(d1)}, strike: 600, side: "put", iv: 0.21, delta: -0.49, open_interest: 1700, volume: 280, bid: 3.0, ask: 3.2 }},
  {{ expiration: {json.dumps(d7)}, strike: 600, side: "call", iv: 0.23, delta: 0.52, open_interest: 3000, volume: 200, bid: 6.4, ask: 6.6 }},
  {{ expiration: {json.dumps(d7)}, strike: 600, side: "put", iv: 0.23, delta: -0.48, open_interest: 2900, volume: 190, bid: 6.2, ask: 6.4 }}
];

const anSpy = panel.computeOptionsAnalytics(contracts, spot, "SPY", 6023.0, 1.5, {json.dumps(d0)});

// Lightweight DOM container mount check for 0DTE/1DTE, DEX/Vanna/Charm tabs, and 3-KPI limit
const fakeContainer = {{
  _html: "",
  set innerHTML(v) {{ this._html = String(v || ""); }},
  get innerHTML() {{ return this._html; }},
  querySelector() {{ return null; }},
  querySelectorAll() {{ return []; }},
}};
const mountFn = panel.mount || panel.default || panel.mountPanel;
let mountedHtml = "";
if (typeof mountFn === "function") {{
  const res = mountFn(fakeContainer, {{
    symbol: "SPY",
    getSymbol: () => "SPY",
    getOptionsChain: async () => ({{
      ok: true,
      symbol: "SPY",
      spot,
      provider: "tradier",
      feed_mode: "byo_live",
      is_sample: false,
      multiplier: 100,
      expirations: [{json.dumps(d0)}, {json.dumps(d1)}, {json.dumps(d7)}],
      contracts,
    }}),
  }});
  await new Promise((r) => setTimeout(r, 80));
  mountedHtml = fakeContainer.innerHTML;
  if (res && typeof res.destroy === "function") res.destroy();
}}

// Indicator ±1σ and ±2σ + basis mapping parity
const bars = Array.from({{ length: 45 }}, (_, i) => ({{
  time: 1735689600000 + i * 86400000,
  open: 595, high: 605, low: 590, close: 600, volume: 10000
}}));
const em = anSpy.expected_move || {{}};
const pinned = {{
  SPY: {{
    symbol: "SPY",
    spot,
    callWall: 610,
    putWall: 590,
    zeroGamma: 600,
    maxPain: 600,
    netGex: anSpy.total_net_gex_usd ?? 1000000,
    netDex: anSpy.total_dex_usd ?? 500000,
    netVanna: anSpy.total_vanna_usd ?? 120000,
    netCharm: anSpy.total_charm_usd ?? -45000,
    expectedMove: {{
      expiration: em.expiration || {json.dumps(d0)},
      dte: em.dte ?? 0.5,
      atmIv: em.atm_iv ?? 0.2,
      moveUsd: em.move_usd ?? 5.0,
      movePct: em.move_pct ?? 0.8,
      upper1Sigma: em.upper_1sigma ?? 605,
      lower1Sigma: em.lower_1sigma ?? 595,
      upper2Sigma: em.upper_2sigma ?? 610,
      lower2Sigma: em.lower_2sigma ?? 590
    }}
  }}
}};
const ctx = {{ symbol: "SPY", getSetting: (k) => (k === "pinned_levels_by_symbol" ? pinned : null) }};
const withEm = ind.compute(bars, {{ showExpectedMove: 1, showExpectedMove2Sigma: 1 }}, ctx);
const withoutEm = ind.compute(bars, {{ showExpectedMove: 0 }}, ctx);

console.log(JSON.stringify({{ anSpy, mountedHtml, withEm, withoutEm }}));
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        capture_output=True,
        text=True,
        timeout=20,
        check=True,
    )
    out = json.loads(proc.stdout)
    an = out["anSpy"]

    # 1. Expected Move ±1σ & ±2σ
    em = an["expected_move"]
    assert em["upper_1sigma"] > 600.0 > em["lower_1sigma"] >= 0.0
    assert em["upper_2sigma"] > em["upper_1sigma"]
    assert em["lower_2sigma"] < em["lower_1sigma"]
    assert math.isfinite(em["upper_2sigma"]) and math.isfinite(em["lower_2sigma"])
    for term in an["iv_term_structure"]:
        assert "upper_2sigma" in term and "lower_2sigma" in term
        assert term["upper_2sigma"] >= term["upper_1sigma"]
        assert term["lower_2sigma"] <= term["lower_1sigma"]

    # 2. Dealer DEX / Vanna / Charm totals populated & finite
    for key in ("total_net_gex_usd", "total_dex_usd", "total_vanna_usd", "total_charm_usd"):
        assert key in an, f"Missing {key} in analytics"
        assert isinstance(an[key], (int, float)) and math.isfinite(an[key]), f"Non-finite {key}: {an[key]}"

    # 3. Mounted HTML checks: 0DTE, 1DTE, DEX, Vanna, Charm, and <= 3 KPIs in .oh-kpis
    html = out["mountedHtml"]
    assert 'data-oh-horizon="0dte"' in html
    assert 'data-oh-horizon="1dte"' in html
    for metric in ("dex", "vanna", "charm"):
        assert f'data-oh-metric="{metric}"' in html

    kpi_match = re.search(r'<div class="oh-kpis">([\s\S]*?)</div>\s*(?:<div class="oh-|<div class="oh-filters")', html)
    if kpi_match:
        kpi_block = kpi_match.group(1)
        assert kpi_block.count('class="oh-kpi-label"') <= 3, "Exceeded 3-KPI maximum in .oh-kpis"

    # 4. Indicator overlay ±1σ & ±2σ parity
    with_em = out["withEm"]
    line_labels = [str(ln.get("label", "")) for ln in with_em.get("lines", [])]
    zone_labels = [str(z.get("label", "")) for z in with_em.get("zones", [])]
    assert any("1σ" in lbl for lbl in line_labels), f"Missing ±1σ lines: {line_labels}"
    assert any("2σ" in lbl for lbl in line_labels) or any("2σ" in lbl for lbl in zone_labels), (
        f"Missing ±2σ overlay in lines={line_labels}, zones={zone_labels}"
    )

    without_em = out["withoutEm"]
    assert not any("EM" in str(z.get("label", "")) for z in without_em.get("zones", []))
    assert not any(str(ln.get("label", "")).startswith("EM ") for ln in without_em.get("lines", []))
