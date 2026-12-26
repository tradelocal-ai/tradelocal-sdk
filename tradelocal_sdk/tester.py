#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""End-to-end AI-proof self-test harness for TradeLocal.ai Deterministic Plugins & Local Agents.

Runs:
1. Static schema, safety & compliance checks (`validate_plugin`).
2. Declarative JSON contract checks (`agent.json` math-first dry-run + R-Only privacy check, `panel.json`, `prompts.json`, `adapter.json`, `connector.json`).
3. Live Universal JS execution via Node (`indicator.js` compute() + `panel.js` mount()) against 120 multi-day OHLCV bars.
4. Live Python execution via MockPluginContext (`register(ctx)`, chart studies, TET data providers, broker callbacks, GET plugin routes).
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import importlib.util
import json
import math
from pathlib import Path
import shutil
import subprocess
from typing import Any

from tradelocal_sdk.validator import (
    FORBIDDEN_DECLARATIVE_SUFFIXES,
    SKIP_DIRS,
    TEMPLATE_PLACEHOLDER_RE,
    normalize_socket_slot,
    validate_agent_spec,
    validate_alert_spec,
    validate_chart_tool_spec,
    validate_grader_spec,
    validate_pack_spec,
    validate_panel_spec,
    validate_plugin,
    validate_scanner_spec,
    validate_strategy_spec,
)

_DOLLAR_SUFFIXES: tuple[str, ...] = ("_usd", "_dollars", "_pnl", "_balance", "_equity", "_fees")


def _redact_dollar_fields(data: Any) -> Any:
    if isinstance(data, dict):
        out: dict[str, Any] = {}
        for k, v in data.items():
            low = str(k).strip().lower()
            if low in {"net_pnl", "gross_pnl", "pnl", "fees", "fee", "equity", "balance"} or any(
                low.endswith(sfx) for sfx in _DOLLAR_SUFFIXES
            ):
                continue
            out[k] = _redact_dollar_fields(v)
        return out
    if isinstance(data, list):
        return [_redact_dollar_fields(item) for item in data]
    return data


def _mock_readonly_tool_output(tool_name: str, bars: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic fixture payloads for the 10 read-only tradelocal-mcp tools."""
    last_bar = bars[-1] if bars else {"close": 100.0, "high": 101.0, "low": 99.0, "ts_utc": "2026-12-25T00:00:00Z"}
    payloads: dict[str, dict[str, Any]] = {
        "query_trading_db": {
            "read_only": True,
            "row_count": 2,
            "rows": [
                {"session_bucket": "ny_open", "trades": 14, "expectancy_r": 0.42, "net_pnl_usd": 1420.0},
                {"session_bucket": "outside_window", "trades": 6, "expectancy_r": -0.68, "net_pnl_usd": -980.0},
            ],
        },
        "get_performance_report": {
            "window_days": 30,
            "trade_count": 32,
            "win_rate_pct": 53.1,
            "profit_factor": 1.64,
            "expectancy_r": 0.24,
            "max_drawdown_r": -3.1,
            "avg_mae_r": -0.48,
            "avg_mfe_r": 1.62,
            "capture_efficiency_pct": 58.4,
            "cost_of_tilt_r": -2.4,
            "cost_of_tilt_usd": -720.0,
            "net_pnl_usd": 2280.0,
            "total_fees_usd": 148.5,
            "session_buckets": [
                {"bucket": "ny_open", "trades": 22, "expectancy_r": 0.41, "rule_breaks": 1},
                {"bucket": "outside_window", "trades": 10, "expectancy_r": -0.52, "rule_breaks": 4},
            ],
        },
        "run_monte_carlo_stress_test": {
            "iterations": 2000,
            "median_end_r": 7.4,
            "p95_max_drawdown_r": -6.2,
            "risk_of_ruin_pct": 1.8,
        },
        "get_trade_context": {
            "recent_trades": [
                {
                    "trade_id": 101,
                    "symbol": "MNQH27",
                    "direction": "LONG",
                    "r_multiple": 1.8,
                    "followed_plan": True,
                    "mistake_tag": "none",
                    "net_pnl_usd": 540.0,
                },
                {
                    "trade_id": 102,
                    "symbol": "MNQH27",
                    "direction": "SHORT",
                    "r_multiple": -1.4,
                    "followed_plan": False,
                    "mistake_tag": "revenge_after_loss",
                    "net_pnl_usd": -420.0,
                },
            ]
        },
        "search_journal_notes": {
            "matches": [
                {
                    "date_utc": "2026-12-23",
                    "setup_tag": "opening_drive",
                    "mistake_tag": "moved_stop",
                    "note": "Chased third entry after two consecutive stops.",
                }
            ]
        },
        "get_market_bars": {
            "symbol": "MNQH27",
            "timeframe": "1H",
            "bar_count": len(bars),
            "last_close": last_bar["close"],
            "session_high": max(float(b["high"]) for b in bars[-24:]) if bars else 101.0,
            "session_low": min(float(b["low"]) for b in bars[-24:]) if bars else 99.0,
            "last_ts_utc": last_bar["ts_utc"],
        },
        "get_catalyst_events": {
            "upcoming_events": [
                {"ts_utc": "2026-12-26T13:30:00Z", "category": "macro", "title": "Scheduled Macro Release", "source": "local_cache"}
            ],
            "filing_count": 1,
        },
        "get_account_risk_status": {
            "account_label": "Primary",
            "account_balance_usd": 25400.0,
            "daily_loss_cap_r": -2.0,
            "daily_loss_used_r": -0.5,
            "drawdown_remaining_r": 6.5,
            "drawdown_remaining_usd": 1950.0,
            "max_trades_per_session": 3,
            "recent_cap_breaches": 1,
        },
        "audit_strategy_lookahead": {
            "lookahead_detected": False,
            "repaint_detected": False,
            "walk_forward_efficiency": 0.72,
            "tested_bars": len(bars),
        },
        "validate_plugin_manifest": {"passed": True, "finding_count": 0},
    }
    return payloads.get(tool_name, {"tool": tool_name, "ok": True})


def make_fixture_bars(count: int = 120) -> list[dict[str, Any]]:
    """Generate deterministic multi-day 1H OHLCV bars (epoch ms) for indicator & panel tests."""
    start_ms = 1766188800000  # 2025-12-20T00:00:00Z
    step_ms = 3600 * 1000
    bars: list[dict[str, Any]] = []
    price = 100.0
    for i in range(count):
        wave = math.sin(i / 6.0) * 1.8 + (i * 0.08)
        o = round(price, 4)
        c = round(100.0 + wave, 4)
        h = round(max(o, c) + 0.65 + abs(math.cos(i)) * 0.3, 4)
        l = round(min(o, c) - 0.65 - abs(math.sin(i)) * 0.3, 4)
        bars.append(
            {
                "time": start_ms + i * step_ms,
                "ts_utc": datetime.fromtimestamp((start_ms + i * step_ms) / 1000.0, tz=timezone.utc).strftime(
                    "%Y-%m-%dT%H:%M:%SZ"
                ),
                "open": o,
                "high": h,
                "low": l,
                "close": c,
                "volume": round(1000.0 + (i % 17) * 120.0, 2),
            }
        )
        price = c
    return bars


class MockPluginContext:
    """In-memory sandbox context exposing the exact TradeLocal Plugin SDK v1 `ctx` contract."""

    def __init__(self, manifest: dict[str, Any], plugin_dir: Path, bars: list[dict[str, Any]]) -> None:
        self.manifest = manifest
        self.plugin_dir = plugin_dir
        self._bars = bars
        self.hooks: dict[str, list[Any]] = {}
        self.api_routes: dict[tuple[str, str], Any] = {}
        self.broker_connector: dict[str, Any] | None = None
        self.event_sources: list[dict[str, Any]] = []
        self.events_upserted: list[dict[str, Any]] = []

    def register_hook(self, slot: str, handler: Any) -> None:
        self.hooks.setdefault(str(slot), []).append(handler)

    def register_api(self, method: str, subpath: str, handler: Any) -> None:
        m = str(method).strip().upper()
        clean = "/" + str(subpath or "").strip().lstrip("/")
        if not callable(handler):
            raise ValueError("Plugin API handler must be callable.")
        self.api_routes[(m, clean)] = handler

    def register_broker_connector(self, spec: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(spec, dict) or not spec.get("broker_id"):
            raise ValueError("Broker connector spec must include 'broker_id'.")
        self.broker_connector = dict(spec)
        return self.broker_connector

    def register_event_source(self, spec: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(spec, dict) or not spec.get("id") or not callable(spec.get("sync")):
            raise ValueError("Event source spec must include 'id' and callable 'sync'.")
        self.event_sources.append(dict(spec))
        return spec

    def upsert_chart_events(self, events: list[dict[str, Any]]) -> int:
        self.events_upserted.extend(events or [])
        return len(events or [])

    def get_setting(self, _key: str, default: Any = None) -> Any:
        return default

    def get_secret(self, _key: str) -> str | None:
        return None

    def get_bars(self, _symbol: str, _timeframe: str = "1D", *, limit: int = 500) -> list[dict[str, Any]]:
        return self._bars[-max(1, int(limit)) :]

    def utc_now_iso(self) -> str:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def query_readonly(self, _sql: str, *, max_rows: int = 200) -> list[dict[str, Any]]:
        return []

    def http_get(self, url: str, *, headers: dict[str, str] | None = None, timeout: float = 10.0) -> bytes:
        raise PermissionError(f"Offline test sandbox blocked live outbound HTTP call to {url}")

    def notify(self, title: str, message: str, *, subtitle: str = "") -> dict[str, Any]:
        return {"ok": True, "title": title, "message": message, "subtitle": subtitle}


def _test_js_module(plugin_dir: Path, manifest: dict[str, Any], bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    node_bin = shutil.which("node")
    entry_ind = manifest.get("entrypoint_indicator")
    entry_ui = manifest.get("entrypoint_ui")
    entry_ct = manifest.get("entrypoint_chart_tool")
    if not entry_ind and not entry_ui and not entry_ct:
        return checks
    if not node_bin:
        checks.append({"check": "js_runtime", "passed": False, "detail": "Node.js binary not found on PATH."})
        return checks

    canonical_slots = {normalize_socket_slot(s) for s in (manifest.get("slots") or [])}
    ta_module_path = (Path(__file__).resolve().parent / "ta.mjs").resolve()

    if entry_ind:
        ind_path = (plugin_dir / str(entry_ind)).resolve()
        runner = (
            "import { pathToFileURL } from 'node:url';\n"
            "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
            "const ta = Object.freeze(taMod.createTaToolkit());\n"
            "Object.defineProperty(globalThis, 'ta', { value: ta, writable: false, configurable: false });\n"
            "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
            "const bars = JSON.parse(process.argv[2]);\n"
            "const fn = typeof mod.compute === 'function' ? mod.compute : mod.default?.compute;\n"
            "if (typeof fn !== 'function') throw new Error('Missing exported compute(bars, params, ctx) function');\n"
            "const ctx = Object.freeze({ host: 'test', symbol: 'BTC-USD', timeframe: '1H', sandboxed: true, ta, getSymbol: () => 'BTC-USD', getTimeframe: () => '1H', getSetting: () => null, setSetting: () => {} });\n"
            "const out = await fn(bars, mod.meta?.params || {}, ctx);\n"
            "if (!out || typeof out !== 'object') throw new Error('compute() must return an object');\n"
            "const seriesCount = Array.isArray(out.series) ? out.series.length : 0;\n"
            "for (const s of (out.series || [])) {\n"
            "  if (!Array.isArray(s.values) || s.values.length !== bars.length) {\n"
            "    throw new Error(`Series ${s.id || s.name} values length (${s.values?.length}) != bars.length (${bars.length})`);\n"
            "  }\n"
            "}\n"
            "const linesCount = Array.isArray(out.lines) ? out.lines.length : 0;\n"
            "const zonesCount = Array.isArray(out.zones) ? out.zones.length : 0;\n"
            "const markersCount = Array.isArray(out.markers) ? out.markers.length : 0;\n"
            "if (seriesCount + linesCount + zonesCount + markersCount === 0) {\n"
            "  throw new Error('compute() returned zero plottable series, lines, zones, or markers on 120 fixture bars');\n"
            "}\n"
            "console.log(JSON.stringify({ ok: true, series: seriesCount, lines: linesCount, zones: zonesCount, markers: markersCount }));\n"
        )
        proc = subprocess.run(
            [node_bin, "--input-type=module", "-e", runner, str(ind_path), json.dumps(bars), str(ta_module_path)],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0:
            checks.append({"check": "js_indicator_compute", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
        else:
            checks.append({"check": "js_indicator_compute", "passed": True, "detail": proc.stdout.strip()})

    if entry_ui:
        ui_path = (plugin_dir / str(entry_ui)).resolve()
        is_panel_slot = "panel" in canonical_slots or not (canonical_slots & {"alert", "strategy", "scanner", "grader"})
        if is_panel_slot:
            runner = (
                "import { pathToFileURL } from 'node:url';\n"
                "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
                "const ta = Object.freeze(taMod.createTaToolkit());\n"
                "Object.defineProperty(globalThis, 'ta', { value: ta, writable: false, configurable: false });\n"
                "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
                "const bars = JSON.parse(process.argv[2]);\n"
                "const fn = typeof mod.mount === 'function' ? mod.mount : typeof mod.render === 'function' ? mod.render : null;\n"
                "if (typeof fn !== 'function') throw new Error('Panel must export mount(container, ctx) or render(container, ctx)');\n"
                "const container = { innerHTML: '', textContent: '', querySelector: () => null, querySelectorAll: () => [] };\n"
                "const ctx = Object.freeze({ host: 'test', sandboxed: true, ta, esc: (s) => String(s ?? ''), getSymbol: () => 'BTC-USD', getTimeframe: () => '1H', getBars: () => bars, getSetting: () => null, setSetting: () => {}, showToast: () => {} });\n"
                "await fn(container, ctx);\n"
                "if (!container.innerHTML && !container.textContent) throw new Error('Panel mount() rendered empty output');\n"
                "console.log(JSON.stringify({ ok: true, htmlBytes: String(container.innerHTML || container.textContent).length }));\n"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", runner, str(ui_path), json.dumps(bars), str(ta_module_path)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0:
                checks.append({"check": "js_panel_mount", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
            else:
                checks.append({"check": "js_panel_mount", "passed": True, "detail": proc.stdout.strip()})

        if "alert" in canonical_slots:
            runner = (
                "import { pathToFileURL } from 'node:url';\n"
                "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
                "const ta = Object.freeze(taMod.createTaToolkit());\n"
                "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
                "const bars = JSON.parse(process.argv[2]);\n"
                "const fn = typeof mod.evaluateAlert === 'function' ? mod.evaluateAlert : mod.default?.evaluateAlert;\n"
                "if (typeof fn !== 'function') throw new Error('Alert JS must export evaluateAlert(payload, ta)');\n"
                "const payload = { symbol: 'BTC-USD', timeframe: '1H', bars, watchlist_id: 'default', params: mod.meta?.params || {}, last_triggered_ts: '' };\n"
                "const out1 = await fn(payload, ta);\n"
                "const out2 = await fn(payload, ta);\n"
                "if (!out1 || typeof out1.triggered !== 'boolean') throw new Error('evaluateAlert must return { triggered: boolean }');\n"
                "if (JSON.stringify(out1) !== JSON.stringify(out2)) throw new Error('evaluateAlert must be deterministic');\n"
                "console.log(JSON.stringify({ ok: true, triggered: out1.triggered, dedupe_key: out1.dedupe_key || '' }));\n"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", runner, str(ui_path), json.dumps(bars), str(ta_module_path)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0:
                checks.append({"check": "js_alert_evaluate", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
            else:
                checks.append({"check": "js_alert_evaluate", "passed": True, "detail": proc.stdout.strip()})

        if "strategy" in canonical_slots:
            runner = (
                "import { pathToFileURL } from 'node:url';\n"
                "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
                "const ta = Object.freeze(taMod.createTaToolkit());\n"
                "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
                "const bars = JSON.parse(process.argv[2]);\n"
                "const onBar = typeof mod.onBar === 'function' ? mod.onBar : null;\n"
                "const evalStrat = typeof mod.evaluateStrategy === 'function' ? mod.evaluateStrategy : null;\n"
                "if (!onBar && !evalStrat) throw new Error('Strategy JS must export onBar() or evaluateStrategy()');\n"
                "const params = mod.meta?.params || {};\n"
                "const cutoff = 60;\n"
                "const prefix = bars.slice(0, cutoff);\n"
                "const perturbed = bars.map((b, idx) => idx >= cutoff ? { ...b, open: b.open * 5, high: b.high * 6, low: b.low * 0.2, close: b.close * 5 } : b);\n"
                "if (onBar) {\n"
                "  const sA = onBar({}, prefix[cutoff - 1], cutoff - 1, prefix, params, ta);\n"
                "  const sB = onBar({}, perturbed[cutoff - 1], cutoff - 1, perturbed.slice(0, cutoff), params, ta);\n"
                "  if (JSON.stringify(sA) !== JSON.stringify(sB)) throw new Error('Strategy onBar leaked future bars');\n"
                "} else {\n"
                "  const rA = evalStrat(prefix, params, ta);\n"
                "  const rB = evalStrat(perturbed, params, ta);\n"
                "  const sigA = (rA?.signals || [])[cutoff - 1] ?? null;\n"
                "  const sigB = (rB?.signals || [])[cutoff - 1] ?? null;\n"
                "  if (JSON.stringify(sigA) !== JSON.stringify(sigB)) throw new Error('Strategy evaluateStrategy leaked future bars');\n"
                "}\n"
                "console.log(JSON.stringify({ ok: true, causal_verified: true, bars: bars.length }));\n"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", runner, str(ui_path), json.dumps(bars), str(ta_module_path)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0:
                checks.append({"check": "js_strategy_zero_lookahead", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
            else:
                checks.append({"check": "js_strategy_zero_lookahead", "passed": True, "detail": proc.stdout.strip()})

        if "scanner" in canonical_slots:
            runner = (
                "import { pathToFileURL } from 'node:url';\n"
                "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
                "const ta = Object.freeze(taMod.createTaToolkit());\n"
                "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
                "const bars = JSON.parse(process.argv[2]).slice(-60);\n"
                "const scoreFn = typeof mod.scoreSymbol === 'function' ? mod.scoreSymbol : null;\n"
                "const batchFn = typeof mod.evaluateScannerBatch === 'function' ? mod.evaluateScannerBatch : null;\n"
                "if (!scoreFn && !batchFn) throw new Error('Scanner JS must export scoreSymbol() or evaluateScannerBatch()');\n"
                "const params = mod.meta?.params || {};\n"
                "const symMap = {};\n"
                "for (let i = 0; i < 1000; i++) { symMap['SYM' + i] = bars; }\n"
                "const t0 = Date.now();\n"
                "let rows = [];\n"
                "if (batchFn) { rows = batchFn(symMap, params, ta) || []; }\n"
                "else { for (const [sym, b] of Object.entries(symMap)) { const r = scoreFn(sym, b, params, ta); if (r && r.match !== false) rows.push(r); } }\n"
                "const ms = Date.now() - t0;\n"
                "if (!Array.isArray(rows)) throw new Error('Scanner batch must return an array');\n"
                "console.log(JSON.stringify({ ok: true, scanned: 1000, matched: rows.length, duration_ms: ms }));\n"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", runner, str(ui_path), json.dumps(bars), str(ta_module_path)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0:
                checks.append({"check": "js_scanner_batch_1000", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
            else:
                checks.append({"check": "js_scanner_batch_1000", "passed": True, "detail": proc.stdout.strip()})

        if "grader" in canonical_slots:
            runner = (
                "import { pathToFileURL } from 'node:url';\n"
                "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
                "const fn = typeof mod.gradeTrade === 'function' ? mod.gradeTrade : mod.default?.gradeTrade;\n"
                "if (typeof fn !== 'function') throw new Error('Grader JS must export gradeTrade(trade, contextTrades, playbooks, params)');\n"
                "const liveLoss = { id: 1, account_id: 1, is_paper: 0, backtest_session_id: '', symbol: 'MNQ', r_multiple: -1.0, followed_plan: true, exit_time: '2026-12-25T14:30:00Z', entry_time: '2026-12-25T14:20:00Z' };\n"
                "const paperLoss = { id: 2, account_id: 1, is_paper: 1, backtest_session_id: '', symbol: 'MNQ', r_multiple: -1.0, followed_plan: true, exit_time: '2026-12-25T14:32:00Z', entry_time: '2026-12-25T14:25:00Z' };\n"
                "const liveReentry = { id: 3, account_id: 1, is_paper: 0, backtest_session_id: '', symbol: 'MNQ', r_multiple: -1.8, followed_plan: false, entry_time: '2026-12-25T14:35:00Z', exit_time: '2026-12-25T14:40:00Z' };\n"
                "const res = await fn(liveReentry, [liveLoss, paperLoss, liveReentry], [], mod.meta?.params || {});\n"
                "if (!res || !['A+', 'A', 'B', 'C'].includes(res.grade)) throw new Error('Invalid grade returned');\n"
                "if (!Array.isArray(res.tags) || !res.tags.includes('Revenge Risk')) throw new Error('Expected Revenge Risk tag on rapid post-loss re-entry');\n"
                "const cleanLive = { id: 4, account_id: 2, is_paper: 0, backtest_session_id: '', symbol: 'MNQ', r_multiple: 2.2, followed_plan: true, playbook_id: 1, entry_time: '2026-12-25T14:35:00Z', exit_time: '2026-12-25T15:10:00Z' };\n"
                "const resClean = await fn(cleanLive, [liveLoss, paperLoss, cleanLive], [{ id: 1, name: 'ORB' }], mod.meta?.params || {});\n"
                "if ((resClean.tags || []).includes('Revenge Risk')) throw new Error('Cross-account contamination in Revenge Risk detection');\n"
                "console.log(JSON.stringify({ ok: true, grade: res.grade, tags: res.tags, cleanGrade: resClean.grade }));\n"
            )
            proc = subprocess.run(
                [node_bin, "--input-type=module", "-e", runner, str(ui_path)],
                capture_output=True,
                text=True,
                timeout=15,
            )
            if proc.returncode != 0:
                checks.append({"check": "js_grader_evaluate", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
            else:
                checks.append({"check": "js_grader_evaluate", "passed": True, "detail": proc.stdout.strip()})

    if entry_ct:
        ct_path = (plugin_dir / str(entry_ct)).resolve()
        runner = (
            "import { pathToFileURL } from 'node:url';\n"
            "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
            "const ta = Object.freeze(taMod.createTaToolkit());\n"
            "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
            "const bars = JSON.parse(process.argv[2]);\n"
            "const fn = typeof mod.computePrimitives === 'function' ? mod.computePrimitives : mod.default?.computePrimitives;\n"
            "if (typeof fn !== 'function') throw new Error('chart_tool must export computePrimitives(drawing, bars, helpers)');\n"
            "const midA = bars[20]; const midB = bars[45];\n"
            "const drawing = { id: 'ct1', toolType: mod.meta?.toolId || 'custom_tool', anchors: [{ time: midA.time, price: midA.close, barIndex: 20 }, { time: midB.time, price: midA.close * 0.985, barIndex: 45 }], config: mod.meta?.defaultConfig || {} };\n"
            "const out = await fn(drawing, bars, { ta });\n"
            "const count = (out.lines?.length || 0) + (out.rects?.length || 0) + (out.polylines?.length || 0) + (out.labels?.length || 0) + (out.histogramBins?.length || 0);\n"
            "if (count === 0) throw new Error('computePrimitives returned zero primitives on valid anchors');\n"
            "const earlyDrawing = { ...drawing, anchors: [{ time: bars[0].time - 86400000, price: bars[0].close }, { time: midB.time, price: bars[0].close * 0.98 }] };\n"
            "const earlyOut = await fn(earlyDrawing, bars, { ta });\n"
            "if (!earlyOut || typeof earlyOut !== 'object') throw new Error('Out-of-range early anchor failed');\n"
            "const futureDrawing = { ...drawing, anchors: [{ time: bars[bars.length - 1].time + 86400000, price: bars[0].close }, { time: bars[bars.length - 1].time + 172800000, price: bars[0].close * 0.99 }] };\n"
            "const futureOut = await fn(futureDrawing, bars, { ta });\n"
            "const futCount = (futureOut.lines?.length || 0) + (futureOut.rects?.length || 0) + (futureOut.polylines?.length || 0) + (futureOut.labels?.length || 0) + (futureOut.histogramBins?.length || 0);\n"
            "if (futCount !== 0) throw new Error('Future anchor beyond bars[-1].time must return empty primitives');\n"
            "console.log(JSON.stringify({ ok: true, primitives: count, earlyClamped: true, futureEmpty: true }));\n"
        )
        proc = subprocess.run(
            [node_bin, "--input-type=module", "-e", runner, str(ct_path), json.dumps(bars), str(ta_module_path)],
            capture_output=True,
            text=True,
            timeout=15,
        )
        if proc.returncode != 0:
            checks.append({"check": "js_chart_tool_primitives", "passed": False, "detail": (proc.stderr or proc.stdout).strip()[:300]})
        else:
            checks.append({"check": "js_chart_tool_primitives", "passed": True, "detail": proc.stdout.strip()})

    return checks


def _test_python_module(plugin_dir: Path, manifest: dict[str, Any], bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    entry_py = manifest.get("entrypoint_py")
    if not entry_py:
        return checks
    py_path = (plugin_dir / str(entry_py)).resolve()
    try:
        mod_name = f"tradelocal_sdk_test_{manifest['id'].replace('-', '_')}"
        spec = importlib.util.spec_from_file_location(mod_name, py_path)
        if spec is None or spec.loader is None:
            raise RuntimeError(f"Unable to load module: {py_path.name}")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        reg = getattr(module, "register", None)
        if not callable(reg):
            raise RuntimeError("entrypoint_py must expose callable register(ctx).")
        ctx = MockPluginContext(manifest, plugin_dir, bars)
        reg(ctx)
        checks.append(
            {
                "check": "python_register",
                "passed": True,
                "detail": f"hooks={list(ctx.hooks.keys())} events={len(ctx.event_sources)} broker={bool(ctx.broker_connector)} routes={len(ctx.api_routes)}",
            }
        )

        # Exercise chart_study / indicator Python hooks
        for slot_key in ("chart_study", "indicator"):
            for entry in ctx.hooks.get(slot_key, []):
                if isinstance(entry, dict) and callable(entry.get("compute")):
                    res = entry["compute"](symbol="BTC-USD", timeframe="1H", candles=bars, params={})
                    if not isinstance(res, dict):
                        raise ValueError("chart_study compute() must return a dict.")
                    checks.append({"check": f"python_study:{entry.get('id')}", "passed": True, "detail": f"keys={sorted(res.keys())}"})

        # Exercise TET (`transform_query -> extract_raw -> normalize_records`) & OHLCV data provider hooks
        for slot_key in ("data", "data_provider"):
            for entry in ctx.hooks.get(slot_key, []):
                if not isinstance(entry, dict):
                    continue
                pid_label = str(entry.get("id") or slot_key)
                has_tet = all(callable(entry.get(fn)) for fn in ("transform_query", "extract_raw", "normalize_records"))
                if has_tet:
                    q_full = entry["transform_query"](symbol="BTC-USD", timeframe="1H", limit=40)
                    if not isinstance(q_full, dict):
                        raise ValueError("TET transform_query() must return a dict.")
                    raw_full = entry["extract_raw"](q_full)
                    if not isinstance(raw_full, list):
                        raise ValueError("TET extract_raw() must return a list.")
                    norm_full = entry["normalize_records"](raw_full, q_full)
                    if not isinstance(norm_full, list) or not norm_full:
                        raise ValueError("TET normalize_records() must return a non-empty list of OHLCV bars.")
                    req_bar_keys = {"time", "ts_utc", "open", "high", "low", "close", "volume"}
                    prev_t = -1
                    for bar in norm_full:
                        if not isinstance(bar, dict) or not req_bar_keys.issubset(bar.keys()):
                            raise ValueError(f"TET normalized bar missing required keys: {sorted(req_bar_keys)}")
                        if float(bar["low"]) > float(bar["high"]):
                            raise ValueError("TET normalized bar has low > high.")
                        cur_t = int(bar["time"])
                        if cur_t < prev_t:
                            raise ValueError("TET normalized bars must be sorted chronologically ascending.")
                        prev_t = cur_t

                    cutoff_note = "no-cutoff"
                    if len(norm_full) >= 4:
                        cutoff_ts = str(norm_full[len(norm_full) // 2]["ts_utc"])
                        q_cut = entry["transform_query"](symbol="BTC-USD", timeframe="1H", limit=40, as_of_ts_utc=cutoff_ts)
                        raw_cut = entry["extract_raw"](q_cut)
                        norm_cut = entry["normalize_records"](raw_cut, q_cut)
                        if not norm_cut:
                            raise ValueError("TET as_of_ts_utc cutoff returned zero bars.")
                        if any(str(b["ts_utc"]) > cutoff_ts for b in norm_cut):
                            raise ValueError("TET anti-lookahead violation: emitted bar after as_of_ts_utc.")
                        if str(norm_cut[-1]["ts_utc"]) >= str(norm_full[-1]["ts_utc"]):
                            raise ValueError("TET as_of_ts_utc cutoff did not exclude future bars.")
                        cutoff_note = f"as_of_ts_utc<={norm_cut[-1]['ts_utc']}"
                    checks.append(
                        {
                            "check": f"python_tet_data:{pid_label}",
                            "passed": True,
                            "detail": f"{len(norm_full)} bars ({cutoff_note})",
                        }
                    )
                elif callable(entry.get("fetch_ohlcv")):
                    fetched = entry["fetch_ohlcv"](symbol="BTC-USD", timeframe="1H", limit=20)
                    if not isinstance(fetched, list):
                        raise ValueError("data provider fetch_ohlcv() must return a list.")
                    checks.append({"check": f"python_data:{pid_label}", "passed": True, "detail": f"{len(fetched)} bars"})

        # Exercise broker connector lifecycle callbacks safely
        if ctx.broker_connector:
            for cb_name, payload in (
                ("on_connect", {"broker_id": ctx.broker_connector["broker_id"]}),
                ("on_submit", {"id": 1, "symbol": "BTC-USD", "side": "BUY", "qty": 1}),
                ("on_cancel", {"order_id": 1}),
                ("on_disconnect", {"broker_id": ctx.broker_connector["broker_id"]}),
            ):
                cb = ctx.broker_connector.get(cb_name)
                if callable(cb):
                    cb(payload)
            checks.append({"check": "python_broker_callbacks", "passed": True, "detail": ctx.broker_connector["broker_id"]})

        # Exercise read-only GET routes
        for (method, subpath), handler in ctx.api_routes.items():
            if method == "GET":
                out = handler({}, {})
                if not isinstance(out, dict):
                    raise ValueError(f"GET {subpath} handler must return a dict.")
                checks.append({"check": f"python_api:GET {subpath}", "passed": True, "detail": f"keys={sorted(out.keys())}"})

        # Exercise alert / trigger Python hooks
        for slot_key in ("alert", "trigger"):
            for entry in ctx.hooks.get(slot_key, []):
                fn = entry.get("evaluate_alert") if isinstance(entry, dict) else entry
                if callable(fn):
                    payload = {
                        "symbol": "BTC-USD",
                        "timeframe": "1H",
                        "bars": bars,
                        "watchlist_id": "default",
                        "params": entry.get("default_params", {}) if isinstance(entry, dict) else {},
                        "last_triggered_ts": "",
                    }
                    res1 = fn(ctx, payload)
                    res2 = fn(ctx, payload)
                    if not isinstance(res1, dict) or not isinstance(res1.get("triggered"), bool):
                        raise ValueError("evaluate_alert() must return a dict with boolean 'triggered'.")
                    if res1 != res2:
                        raise ValueError("evaluate_alert() must be deterministic.")
                    checks.append({"check": f"python_alert:{slot_key}", "passed": True, "detail": f"triggered={res1['triggered']}"})

        # Exercise strategy Python hooks with zero-lookahead future-bar perturbation check
        for entry in ctx.hooks.get("strategy", []):
            gen_fn = entry.get("generate_signal") if isinstance(entry, dict) else getattr(module, "generate_signal", None)
            run_fn = entry.get("run_strategy") if isinstance(entry, dict) else getattr(module, "run_strategy", None)
            if callable(gen_fn):
                cutoff = 60
                prefix = bars[:cutoff]
                perturbed = [
                    {**b, "open": b["open"] * 5.0, "high": b["high"] * 6.0, "low": b["low"] * 0.2, "close": b["close"] * 5.0}
                    if idx >= cutoff
                    else dict(b)
                    for idx, b in enumerate(bars)
                ]
                sig_a = gen_fn(ctx, prefix)
                sig_b = gen_fn(ctx, perturbed[:cutoff])
                if sig_a != sig_b:
                    raise ValueError("Strategy generate_signal() violated zero-lookahead invariance.")
                checks.append({"check": "python_strategy_zero_lookahead", "passed": True, "detail": "causal_verified=True"})
            elif callable(run_fn):
                res = run_fn(bars, {}, {})
                if not isinstance(res, dict):
                    raise ValueError("run_strategy() must return a dict.")
                checks.append({"check": "python_strategy_run", "passed": True, "detail": f"keys={sorted(res.keys())}"})

        # Exercise scanner / screener_rule Python hooks across 1,000 synthetic symbols
        for slot_key in ("scanner", "screener_rule"):
            for entry in ctx.hooks.get(slot_key, []):
                if not isinstance(entry, dict):
                    continue
                batch_fn = entry.get("evaluate_scanner_batch")
                score_fn = entry.get("score_symbol")
                if callable(batch_fn) or callable(score_fn):
                    sample_bars = bars[-60:]
                    sym_map = {f"SYM{i}": sample_bars for i in range(1000)}
                    if callable(batch_fn):
                        rows = batch_fn(ctx, sym_map, {})
                    else:
                        rows = [r for sym, sb in sym_map.items() if (r := score_fn(sym, sb, {})) is not None]
                    if not isinstance(rows, list):
                        raise ValueError("Scanner hook must return a list of matched rows.")
                    checks.append(
                        {
                            "check": f"python_scanner_1000:{slot_key}",
                            "passed": True,
                            "detail": f"scanned=1000 matched={len(rows)}",
                        }
                    )

        # Exercise grader / journal_rule Python hooks with account/mode isolation check
        for slot_key in ("grader", "journal_rule"):
            for entry in ctx.hooks.get(slot_key, []):
                fn = entry.get("grade_trade") if isinstance(entry, dict) else entry
                if callable(fn):
                    live_loss = {
                        "id": 1,
                        "account_id": 1,
                        "is_paper": 0,
                        "backtest_session_id": "",
                        "symbol": "MNQ",
                        "r_multiple": -1.0,
                        "followed_plan": True,
                        "entry_time": "2026-12-25T14:20:00Z",
                        "exit_time": "2026-12-25T14:30:00Z",
                    }
                    paper_loss = {
                        "id": 2,
                        "account_id": 1,
                        "is_paper": 1,
                        "backtest_session_id": "",
                        "symbol": "MNQ",
                        "r_multiple": -1.0,
                        "followed_plan": True,
                        "entry_time": "2026-12-25T14:25:00Z",
                        "exit_time": "2026-12-25T14:32:00Z",
                    }
                    live_reentry = {
                        "id": 3,
                        "account_id": 1,
                        "is_paper": 0,
                        "backtest_session_id": "",
                        "symbol": "MNQ",
                        "r_multiple": -1.8,
                        "followed_plan": False,
                        "entry_time": "2026-12-25T14:35:00Z",
                        "exit_time": "2026-12-25T14:40:00Z",
                    }
                    res = fn(ctx, live_reentry, [live_loss, paper_loss, live_reentry], [], {})
                    if not isinstance(res, dict) or res.get("grade") not in {"A+", "A", "B", "C"}:
                        raise ValueError("grade_trade() must return a valid grade ('A+'|'A'|'B'|'C').")
                    if "Revenge Risk" not in (res.get("tags") or []):
                        raise ValueError("grade_trade() did not tag rapid post-loss re-entry as 'Revenge Risk'.")
                    isolated_live = {
                        "id": 4,
                        "account_id": 2,
                        "is_paper": 0,
                        "backtest_session_id": "",
                        "symbol": "MNQ",
                        "r_multiple": 2.2,
                        "followed_plan": True,
                        "playbook_id": 1,
                        "entry_time": "2026-12-25T14:35:00Z",
                        "exit_time": "2026-12-25T15:10:00Z",
                    }
                    res_iso = fn(ctx, isolated_live, [live_loss, paper_loss, isolated_live], [{"id": 1, "name": "ORB"}], {})
                    if "Revenge Risk" in (res_iso.get("tags") or []):
                        raise ValueError("grade_trade() leaked tilt across account/mode boundary.")
                    checks.append(
                        {
                            "check": f"python_grader:{slot_key}",
                            "passed": True,
                            "detail": f"grade={res.get('grade')} tags={res.get('tags')}",
                        }
                    )

    except Exception as exc:
        checks.append({"check": "python_runtime", "passed": False, "detail": str(exc)[:300]})
    return checks


def _test_declarative_specs(plugin_dir: Path, manifest: dict[str, Any], bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    if manifest.get("prompt_spec"):
        try:
            raw = json.loads((plugin_dir / str(manifest["prompt_spec"])).read_text(encoding="utf-8"))
            prompts = raw.get("prompts", raw) if isinstance(raw, dict) else raw
            if not isinstance(prompts, list) or not prompts:
                raise ValueError("prompt_spec must contain a non-empty 'prompts' array.")
            for p in prompts:
                if not isinstance(p, dict) or not p.get("id") or not p.get("title") or not p.get("user_template"):
                    raise ValueError("Each prompt must define 'id', 'title', and 'user_template'.")
            checks.append({"check": "prompt_spec", "passed": True, "detail": f"{len(prompts)} prompt templates"})
        except Exception as exc:
            checks.append({"check": "prompt_spec", "passed": False, "detail": str(exc)[:240]})

    if manifest.get("connector_spec"):
        try:
            raw = json.loads((plugin_dir / str(manifest["connector_spec"])).read_text(encoding="utf-8"))
            bid = str(raw.get("broker_id") or "").strip()
            mode = str(raw.get("mode") or "").strip()
            if not bid or bid == "offline_paper":
                raise ValueError(f"Invalid connector broker_id: {bid!r}")
            if mode not in {"local_paper", "local_gateway"}:
                raise ValueError(f"Invalid connector mode: {mode!r}")
            checks.append({"check": "connector_spec", "passed": True, "detail": f"{bid} ({mode})"})
        except Exception as exc:
            checks.append({"check": "connector_spec", "passed": False, "detail": str(exc)[:240]})

    if manifest.get("panel_spec"):
        try:
            rel_panel = str(manifest["panel_spec"])
            raw = json.loads((plugin_dir / rel_panel).read_text(encoding="utf-8"))
            findings = validate_panel_spec(raw, rel_path=rel_panel)
            if findings:
                raise ValueError("; ".join(f"{f.rule}: {f.excerpt}" for f in findings[:4]))
            widgets = raw.get("widgets") or []
            widget_types = sorted({str(w.get("type")) for w in widgets if isinstance(w, dict)})
            checks.append(
                {
                    "check": "panel_spec",
                    "passed": True,
                    "detail": f"{len(widgets)} widgets ({', '.join(widget_types)})",
                }
            )
        except Exception as exc:
            checks.append({"check": "panel_spec", "passed": False, "detail": str(exc)[:240]})

    if manifest.get("agent_spec"):
        try:
            rel_agent = str(manifest["agent_spec"])
            raw = json.loads((plugin_dir / rel_agent).read_text(encoding="utf-8"))
            findings = validate_agent_spec(raw, manifest=manifest, rel_path=rel_agent)
            if findings:
                raise ValueError("; ".join(f"{f.rule}: {f.excerpt}" for f in findings[:4]))

            privacy_default = bool(manifest.get("privacy_mode_default", raw.get("privacy_mode_default", True)))
            hydrated_map: dict[str, str] = {
                "symbol": "MNQH27",
                "timeframe": "1H",
                "days": "30",
                "filing_excerpts": "Sample local 10-Q risk factor excerpt for dry-run validation.",
                "user_note": "Followed plan on trade 1; hesitated on trade 2.",
                "account_label": "Primary",
            }
            for binding in raw.get("tools") or []:
                tool_out = _mock_readonly_tool_output(str(binding["tool"]), bars)
                if privacy_default:
                    tool_out = _redact_dollar_fields(tool_out)
                    tool_out["privacy_mode"] = "R_ONLY"
                serialized = json.dumps(tool_out, sort_keys=True)
                if privacy_default:
                    for leak_key in ('"net_pnl_usd"', '"account_balance_usd"', '"cost_of_tilt_usd"', '"total_fees_usd"'):
                        if leak_key in serialized:
                            raise ValueError(f"R-Only privacy redaction leaked {leak_key}.")
                hydrated_map[str(binding["as"])] = serialized

            modes = raw.get("modes") or []
            for mode in modes:
                rendered = str(mode["user_template"])
                for key, val in hydrated_map.items():
                    rendered = rendered.replace("{{" + key + "}}", val)
                unresolved = TEMPLATE_PLACEHOLDER_RE.findall(rendered)
                if unresolved:
                    raise ValueError(f"Mode {mode['id']!r} left unresolved placeholders: {unresolved}")

            checks.append(
                {
                    "check": "agent_spec",
                    "passed": True,
                    "detail": (
                        f"{len(raw.get('tools') or [])} tools, {len(modes)} modes, "
                        f"R-Only={privacy_default}, max_steps={manifest.get('max_steps')}"
                    ),
                }
            )
        except Exception as exc:
            checks.append({"check": "agent_spec", "passed": False, "detail": str(exc)[:240]})

    for spec_key, validator_fn, check_name in (
        ("alert_spec", validate_alert_spec, "alert_spec"),
        ("strategy_spec", validate_strategy_spec, "strategy_spec"),
        ("scanner_spec", validate_scanner_spec, "scanner_spec"),
        ("grader_spec", validate_grader_spec, "grader_spec"),
        ("chart_tool_spec", validate_chart_tool_spec, "chart_tool_spec"),
        ("pack_spec", validate_pack_spec, "pack_spec"),
    ):
        if manifest.get(spec_key):
            try:
                rel_spec = str(manifest[spec_key])
                raw = json.loads((plugin_dir / rel_spec).read_text(encoding="utf-8"))
                findings = validator_fn(raw, rel_path=rel_spec)
                if findings:
                    raise ValueError("; ".join(f"{f.rule}: {f.excerpt}" for f in findings[:4]))
                if spec_key == "pack_spec":
                    for p in plugin_dir.rglob("*"):
                        if any(part in SKIP_DIRS for part in p.relative_to(plugin_dir).parts):
                            continue
                        if p.is_file() and p.suffix.lower() in FORBIDDEN_DECLARATIVE_SUFFIXES:
                            raise ValueError(f"Pack contains forbidden executable file: {p.name}")
                    detail = f"pure_json=True restricted_mode_safe=True appTheme={raw.get('theme', {}).get('appTheme')}"
                else:
                    detail = f"schemaVersion={raw.get('schemaVersion')}"
                checks.append({"check": check_name, "passed": True, "detail": detail})
            except Exception as exc:
                checks.append({"check": check_name, "passed": False, "detail": str(exc)[:240]})

    return checks


def test_plugin(plugin_dir: Path) -> dict[str, Any]:
    """Run static validation + live sandbox execution checks for any TradeLocal plugin."""
    root = plugin_dir.resolve()
    static_report = validate_plugin(root)
    checks: list[dict[str, Any]] = [
        {
            "check": "static_validation",
            "passed": bool(static_report["passed"]),
            "detail": f"{static_report['files_scanned']} files, {static_report['finding_count']} findings",
        }
    ]
    if static_report["passed"]:
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        bars = make_fixture_bars(120)
        checks.extend(_test_declarative_specs(root, manifest, bars))
        checks.extend(_test_js_module(root, manifest, bars))
        checks.extend(_test_python_module(root, manifest, bars))

    all_passed = all(bool(c["passed"]) for c in checks)
    return {
        "plugin": root.name,
        "target": str(root),
        "passed": all_passed,
        "checks": checks,
        "static_validation": static_report,
    }


test_plugin.__test__ = False  # type: ignore[attr-defined]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and execute TradeLocal.ai plugins in a local test sandbox.")
    parser.add_argument("path", help="Plugin directory (or parent plugins directory with --all).")
    parser.add_argument("--all", action="store_true", help="Test every child plugin directory under path.")
    parser.add_argument("--json", action="store_true", help="Emit clean JSON to stdout.")
    args = parser.parse_args(argv)

    target = Path(args.path).resolve()
    if args.all:
        results = [
            test_plugin(child)
            for child in sorted(target.iterdir())
            if child.is_dir() and not child.name.startswith(".") and (child / "manifest.json").is_file()
        ]
        passed = all(r["passed"] for r in results)
        payload = {"ok": passed, "plugin_count": len(results), "passed": passed, "results": results}
    else:
        res = test_plugin(target)
        passed = bool(res["passed"])
        payload = {"ok": passed, **res}

    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(f"Plugin self-test {'PASSED' if passed else 'FAILED'} for {target}")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
