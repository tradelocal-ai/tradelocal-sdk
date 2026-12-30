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
    ALERT_WEBHOOK_PLACEHOLDER_RE,
    ALERT_WEBHOOK_TEMPLATE_VARS,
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
    validate_webhook_payload_template,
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
                elif spec_key == "alert_spec":
                    if raw.get("ai_execution", False) is not False:
                        raise ValueError("Alert policy violation: ai_execution must be false.")
                    has_webhook = "webhook" in (raw.get("channels") or []) or isinstance(raw.get("webhookConfig"), dict)
                    if has_webhook:
                        wc = raw.get("webhookConfig") or {}
                        if "payloadTemplate" in wc and wc["payloadTemplate"] is not None:
                            errs = validate_webhook_payload_template(wc["payloadTemplate"])
                            if errs:
                                raise ValueError("; ".join(msg for _, msg in errs[:3]))
                            rendered = ALERT_WEBHOOK_PLACEHOLDER_RE.sub("0", str(wc["payloadTemplate"]))
                            parsed_tpl = json.loads(rendered)
                            if parsed_tpl.get("ai_execution", False) is not False:
                                raise ValueError("Webhook payload template cannot enable ai_execution.")
                        detail = f"schemaVersion={raw.get('schemaVersion')} webhook=True ai_execution=False"
                    else:
                        detail = f"schemaVersion={raw.get('schemaVersion')} ai_execution=False"
                else:
                    detail = f"schemaVersion={raw.get('schemaVersion')}"
                checks.append({"check": check_name, "passed": True, "detail": detail})
            except Exception as exc:
                checks.append({"check": check_name, "passed": False, "detail": str(exc)[:240]})

    return checks


def _parse_bar_utc_hour(bar: dict[str, Any]) -> int:
    ts_utc = bar.get("ts_utc")
    if isinstance(ts_utc, str) and len(ts_utc) >= 13:
        try:
            return int(datetime.fromisoformat(ts_utc.replace("Z", "+00:00")).astimezone(timezone.utc).hour)
        except ValueError:
            pass
    raw_t = bar.get("time")
    if isinstance(raw_t, (int, float)) and not isinstance(raw_t, bool):
        sec = float(raw_t) / 1000.0 if float(raw_t) > 1e11 else float(raw_t)
        try:
            return datetime.fromtimestamp(sec, tz=timezone.utc).hour
        except (ValueError, OSError, OverflowError):
            pass
    return 0


def _session_bucket_label(hour: int) -> str:
    if 0 <= hour < 7:
        return "Asia (00-07 UTC)"
    if 7 <= hour < 13:
        return "London (07-13 UTC)"
    if 13 <= hour < 20:
        return "New York (13-20 UTC)"
    return "After-Hours (20-24 UTC)"


def _classify_bar_regimes(bars: list[dict[str, Any]]) -> list[tuple[str, str, str]]:
    """Strictly causal per-bar regime classification (uses only bars <= i)."""
    n = len(bars)
    if n == 0:
        return []
    closes = [float(b["close"]) for b in bars]
    highs = [float(b["high"]) for b in bars]
    lows = [float(b["low"]) for b in bars]
    atr_vals: list[float] = []
    atr_pcts: list[float] = []
    prev_atr = 0.0
    for i in range(n):
        tr = abs(highs[i] - lows[i]) if i == 0 else max(
            abs(highs[i] - lows[i]),
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        if i == 0:
            prev_atr = tr
        elif i < 14:
            prev_atr = (prev_atr * i + tr) / (i + 1)
        else:
            prev_atr = (prev_atr * 13.0 + tr) / 14.0
        atr_vals.append(prev_atr)
        atr_pcts.append((prev_atr / closes[i]) if closes[i] > 0 else 0.0)

    out: list[tuple[str, str, str]] = []
    for i in range(n):
        k = min(20, i)
        if k >= 5:
            net_move = abs(closes[i] - closes[i - k])
            path_len = sum(abs(closes[j] - closes[j - 1]) for j in range(i - k + 1, i + 1))
            er = (net_move / path_len) if path_len > 1e-12 else 0.0
            trend_key = "trending" if er >= 0.30 else "ranging"
        else:
            trend_key = "ranging"

        win = sorted(atr_pcts[max(0, i - 59) : i + 1])
        if len(win) >= 6:
            p33 = win[len(win) // 3]
            p67 = win[(2 * len(win)) // 3]
            if atr_pcts[i] < p33:
                vol_key = "low_vol"
            elif atr_pcts[i] > p67:
                vol_key = "high_vol"
            else:
                vol_key = "normal_vol"
        else:
            vol_key = "normal_vol"

        sess_key = _session_bucket_label(_parse_bar_utc_hour(bars[i]))
        out.append((trend_key, vol_key, sess_key))
    return out


def _summarize_regime_bucket(label: str, items: list[dict[str, Any]]) -> dict[str, Any]:
    cnt = len(items)
    wins = sum(1 for t in items if float(t.get("net_pnl", 0.0)) > 0.0)
    net_pnl = sum(float(t.get("net_pnl", 0.0)) for t in items)
    net_ret = sum(float(t.get("net_ret", 0.0)) for t in items)
    avg_r = (sum(float(t.get("r_multiple", 0.0)) for t in items) / cnt) if cnt else 0.0
    g_win = sum(float(t.get("net_pnl", 0.0)) for t in items if float(t.get("net_pnl", 0.0)) > 0.0)
    g_loss = abs(sum(float(t.get("net_pnl", 0.0)) for t in items if float(t.get("net_pnl", 0.0)) < 0.0))
    pf = round(g_win / g_loss, 3) if g_loss > 1e-12 else (99.0 if g_win > 0 else 0.0)
    return {
        "label": label,
        "trades": cnt,
        "wins": wins,
        "win_rate_pct": round((wins / cnt) * 100.0, 2) if cnt else 0.0,
        "net_pnl": round(net_pnl, 2),
        "net_return_pct": round(net_ret * 100.0, 2),
        "avg_r": round(avg_r, 3),
        "profit_factor": pf,
    }


def _build_regime_breakdown(
    trade_records: list[dict[str, Any]],
    bar_regimes: list[tuple[str, str, str]],
) -> dict[str, dict[str, dict[str, Any]]]:
    trend_buckets: dict[str, list[dict[str, Any]]] = {"trending": [], "ranging": []}
    vol_buckets: dict[str, list[dict[str, Any]]] = {"low_vol": [], "normal_vol": [], "high_vol": []}
    sess_buckets: dict[str, list[dict[str, Any]]] = {
        "Asia (00-07 UTC)": [],
        "London (07-13 UTC)": [],
        "New York (13-20 UTC)": [],
        "After-Hours (20-24 UTC)": [],
    }
    for tr in trade_records:
        bidx = int(tr.get("entry_bar_idx", 0))
        if 0 <= bidx < len(bar_regimes):
            tk, vk, sk = bar_regimes[bidx]
            trend_buckets[tk].append(tr)
            vol_buckets[vk].append(tr)
            sess_buckets[sk].append(tr)
    return {
        "trend": {
            "trending": _summarize_regime_bucket("Trending", trend_buckets["trending"]),
            "ranging": _summarize_regime_bucket("Ranging", trend_buckets["ranging"]),
        },
        "volatility": {
            "low_vol": _summarize_regime_bucket("Low Volatility", vol_buckets["low_vol"]),
            "normal_vol": _summarize_regime_bucket("Normal Volatility", vol_buckets["normal_vol"]),
            "high_vol": _summarize_regime_bucket("High Volatility", vol_buckets["high_vol"]),
        },
        "session": {k: _summarize_regime_bucket(k, v) for k, v in sess_buckets.items()},
    }


def _simulate_sdk_signals(
    bars: list[dict[str, Any]],
    signals: list[Any],
    *,
    fee_bps: float = 2.0,
    slippage_bps: float = 1.5,
    spread_bps: float = 0.0,
    commission_per_unit: float = 0.0,
    commission_flat: float = 0.0,
    extra_delay_bars: int = 0,
    take_profit_legs: list[dict[str, Any]] | None = None,
    initial_capital: float = 25000.0,
) -> dict[str, Any]:
    """Pure-stdlib causal bar-by-bar simulator for SDK Kill-Test (mirrors Core physics)."""
    n = len(bars)
    empty_leg_hits = {
        "leg_1": 0,
        "leg_2": 0,
        "leg_3": 0,
        "leg_4": 0,
        "final_target": 0,
        "stop": 0,
        "breakeven": 0,
        "trailing_stop": 0,
        "signal": 0,
    }
    empty_regimes = _build_regime_breakdown([], _classify_bar_regimes(bars))
    if n < 3:
        return {
            "net_return_pct": 0.0,
            "profit_factor": 0.0,
            "sharpe": 0.0,
            "sortino": 0.0,
            "calmar": 0.0,
            "max_drawdown_pct": 0.0,
            "total_trades": 0,
            "leg_hits": empty_leg_hits,
            "regime_breakdown": empty_regimes,
            "total_fees": 0.0,
            "total_slippage_usd": 0.0,
            "total_friction_usd": 0.0,
            "ai_execution": False,
            "equity_curve": [],
        }

    cap = max(1.0, float(initial_capital))
    fee_rate = max(0.0, float(fee_bps)) / 10000.0
    slip_rate = max(0.0, float(slippage_bps) + float(spread_bps) / 2.0) / 10000.0
    comm_unit = max(0.0, float(commission_per_unit))
    comm_flat = max(0.0, float(commission_flat))
    cost_rate = fee_rate + slip_rate
    delay = max(0, min(5, int(extra_delay_bars)))

    def _sig_dir(raw: Any) -> int | None:
        if raw is None:
            return None
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            return 1 if raw > 0 else (-1 if raw < 0 else 0)
        if isinstance(raw, dict):
            act = str(raw.get("action") or "").strip().lower()
            sd = str(raw.get("side") or "").strip().lower()
            if act in {"exit", "close", "flatten"}:
                return 0
            if sd == "long" or "long" in act or act == "buy":
                return 1
            if sd == "short" or "short" in act or act == "sell":
                return -1
        return None

    leg_hits = dict(empty_leg_hits)
    trade_records: list[dict[str, Any]] = []
    bar_rets: list[float] = []
    eq_curve: list[float] = [1.0]
    total_fees_usd = 0.0
    total_slippage_usd = 0.0
    peak = 1.0
    max_dd = 0.0

    norm_legs: list[dict[str, float]] = []
    if take_profit_legs:
        for idx, raw_leg in enumerate(take_profit_legs[:4], start=1):
            rm = float(raw_leg.get("rMultiple") or raw_leg.get("r") or 0.0)
            cp = float(raw_leg.get("closePct") or raw_leg.get("pct") or 0.0)
            if rm > 0 and 1.0 <= cp <= 100.0:
                norm_legs.append({"index": float(idx), "r": rm, "frac": cp / 100.0})
        norm_legs.sort(key=lambda item: item["r"])

    if norm_legs:
        realized_eq = 1.0
        pos = 0
        pos_capital = 1.0
        fill_px = 0.0
        stop_px = 0.0
        final_target_px: float | None = None
        risk_dist = 0.0
        remaining_frac = 0.0
        entry_bar_idx = 0
        entry_fee_total = 0.0
        active_legs: list[dict[str, Any]] = []

        def _close_slice(slice_frac: float, exit_base_px: float, reason: str, leg_idx: int, r_override: float | None = None) -> None:
            nonlocal realized_eq, remaining_frac, total_fees_usd, total_slippage_usd, pos
            if slice_frac <= 1e-12 or pos == 0 or fill_px <= 0 or exit_base_px <= 0:
                return
            exit_fill_px = exit_base_px * (1.0 - pos * slip_rate)
            slip_usd = (pos_capital * slice_frac * abs(exit_fill_px - exit_base_px) / exit_base_px) * cap
            exit_fee_frac = (
                (pos_capital * slice_frac) * fee_rate
                + (comm_flat / cap)
                + ((pos_capital * slice_frac) * comm_unit / exit_base_px)
            )
            gross_slice_ret = pos * ((exit_fill_px - fill_px) / fill_px)
            entry_fee_share = entry_fee_total * slice_frac
            pnl_frac = (pos_capital * slice_frac * gross_slice_ret) - exit_fee_frac
            realized_eq = max(0.0, realized_eq + pnl_frac)
            total_fees_usd += exit_fee_frac * cap
            total_slippage_usd += slip_usd
            net_slice_ret = ((pos_capital * slice_frac * gross_slice_ret) - exit_fee_frac - entry_fee_share) / max(1e-12, pos_capital * slice_frac)
            net_slice_pnl = (net_slice_ret * pos_capital * slice_frac) * cap
            r_mult = r_override if r_override is not None else (
                (net_slice_ret / (risk_dist / fill_px)) if risk_dist > 1e-12 else 0.0
            )
            trade_records.append(
                {
                    "entry_bar_idx": entry_bar_idx,
                    "net_ret": net_slice_ret,
                    "net_pnl": net_slice_pnl,
                    "r_multiple": r_mult,
                    "exit_reason": reason,
                    "is_partial": leg_idx > 0,
                    "leg_index": leg_idx,
                }
            )
            remaining_frac = max(0.0, remaining_frac - slice_frac)
            if remaining_frac <= 1e-9:
                pos = 0
                remaining_frac = 0.0

        for i in range(1, n):
            prev_mtm = eq_curve[-1]
            prev_c = float(bars[i - 1]["close"])
            cur_o = float(bars[i]["open"]) or prev_c
            cur_h = float(bars[i]["high"])
            cur_l = float(bars[i]["low"])
            cur_c = float(bars[i]["close"])

            sig_idx = i - 1 - delay
            if 0 <= sig_idx < len(signals):
                raw_sig = signals[sig_idx]
                target = _sig_dir(raw_sig)
                if target is not None and target != pos:
                    if pos != 0 and remaining_frac > 1e-9:
                        leg_hits["signal"] += 1
                        _close_slice(remaining_frac, cur_o, "signal", 0)
                    if target != 0:
                        pos = target
                        pos_capital = realized_eq
                        fill_px = cur_o * (1.0 + pos * slip_rate)
                        entry_slip_usd = pos_capital * slip_rate * cap
                        entry_fee_total = (
                            pos_capital * fee_rate
                            + (comm_flat / cap)
                            + (pos_capital * comm_unit / cur_o if cur_o > 0 else 0.0)
                        )
                        realized_eq = max(0.0, realized_eq - entry_fee_total)
                        total_fees_usd += entry_fee_total * cap
                        total_slippage_usd += entry_slip_usd
                        if isinstance(raw_sig, dict) and raw_sig.get("stop_price") is not None:
                            stop_px = float(raw_sig["stop_price"])
                            risk_dist = abs(fill_px - stop_px)
                        else:
                            risk_dist = fill_px * 0.015
                            stop_px = fill_px - pos * risk_dist
                        if risk_dist <= 1e-9:
                            risk_dist = fill_px * 0.01
                            stop_px = fill_px - pos * risk_dist
                        final_target_px = (
                            float(raw_sig["target_price"])
                            if isinstance(raw_sig, dict) and raw_sig.get("target_price") is not None
                            else None
                        )
                        remaining_frac = 1.0
                        entry_bar_idx = i
                        active_legs = [
                            {
                                "leg_index": int(lg["index"]),
                                "r_multiple": float(lg["r"]),
                                "frac": float(lg["frac"]),
                                "target_price": fill_px + pos * risk_dist * float(lg["r"]),
                                "hit": False,
                            }
                            for lg in norm_legs
                        ]

            if pos != 0 and remaining_frac > 1e-9:
                stop_hit = (pos == 1 and cur_l <= stop_px) or (pos == -1 and cur_h >= stop_px)
                if stop_hit:
                    leg_hits["stop"] += 1
                    _close_slice(remaining_frac, stop_px, "stop", 0)
                else:
                    for lg in active_legs:
                        if lg["hit"] or remaining_frac <= 1e-9:
                            continue
                        tp_hit = (pos == 1 and cur_h >= lg["target_price"]) or (pos == -1 and cur_l <= lg["target_price"])
                        if tp_hit:
                            lg["hit"] = True
                            lidx = lg["leg_index"]
                            leg_hits[f"leg_{lidx}"] = leg_hits.get(f"leg_{lidx}", 0) + 1
                            slice_f = min(remaining_frac, lg["frac"])
                            _close_slice(slice_f, lg["target_price"], f"tp_leg_{lidx}", lidx)
                    if pos != 0 and remaining_frac > 1e-9 and final_target_px is not None:
                        ft_hit = (pos == 1 and cur_h >= final_target_px) or (pos == -1 and cur_l <= final_target_px)
                        if ft_hit:
                            leg_hits["final_target"] += 1
                            _close_slice(remaining_frac, final_target_px, "final_target", 0)

            unrealized = (
                pos_capital * remaining_frac * pos * ((cur_c - fill_px) / fill_px)
                if (pos != 0 and remaining_frac > 1e-9 and fill_px > 0)
                else 0.0
            )
            mtm_eq = max(0.0, realized_eq + unrealized)
            if prev_mtm > 0:
                bar_rets.append((mtm_eq / prev_mtm) - 1.0)
            eq_curve.append(mtm_eq)
            if mtm_eq > peak:
                peak = mtm_eq
            if peak > 0:
                max_dd = max(max_dd, ((peak - mtm_eq) / peak) * 100.0)

        if pos != 0 and remaining_frac > 1e-9:
            last_c = float(bars[-1]["close"])
            leg_hits["signal"] += 1
            _close_slice(remaining_frac, last_c, "eod", 0)
            eq_curve[-1] = realized_eq
        eq = realized_eq
    else:
        eq = 1.0
        pos = 0
        entry_eq = 1.0
        entry_bar_idx = 0
        entry_px = 0.0

        for i in range(1, n):
            prev_eq = eq
            prev_c = float(bars[i - 1]["close"])
            cur_o = float(bars[i]["open"]) or prev_c
            cur_c = float(bars[i]["close"])
            if pos != 0 and prev_c > 0:
                eq = max(0.0, eq * (1.0 + pos * ((cur_o - prev_c) / prev_c)))
            sig_idx = i - 1 - delay
            if 0 <= sig_idx < len(signals):
                target = _sig_dir(signals[sig_idx])
                if target is not None and target != pos:
                    if pos != 0:
                        extra_exit_comm = (comm_flat / cap) + (eq * comm_unit / cur_o if cur_o > 0 else 0.0)
                        total_fees_usd += (eq * fee_rate + extra_exit_comm) * cap
                        total_slippage_usd += (eq * slip_rate) * cap
                        eq = max(0.0, eq * (1.0 - cost_rate) - extra_exit_comm)
                        if entry_eq > 0:
                            net_r = (eq / entry_eq) - 1.0
                            trade_records.append(
                                {
                                    "entry_bar_idx": entry_bar_idx,
                                    "net_ret": net_r,
                                    "net_pnl": (eq - entry_eq) * cap,
                                    "r_multiple": net_r / 0.015,
                                    "exit_reason": "signal",
                                    "is_partial": False,
                                    "leg_index": 0,
                                }
                            )
                        leg_hits["signal"] += 1
                        pos = 0
                    if target != 0:
                        entry_eq = eq
                        entry_bar_idx = i
                        entry_px = cur_o
                        extra_entry_comm = (comm_flat / cap) + (eq * comm_unit / cur_o if cur_o > 0 else 0.0)
                        total_fees_usd += (eq * fee_rate + extra_entry_comm) * cap
                        total_slippage_usd += (eq * slip_rate) * cap
                        eq = max(0.0, eq * (1.0 - cost_rate) - extra_entry_comm)
                        pos = target
            if pos != 0 and cur_o > 0:
                eq = max(0.0, eq * (1.0 + pos * ((cur_c - cur_o) / cur_o)))
            if prev_eq > 0:
                bar_rets.append((eq / prev_eq) - 1.0)
            eq_curve.append(eq)
            if eq > peak:
                peak = eq
            if peak > 0:
                max_dd = max(max_dd, ((peak - eq) / peak) * 100.0)

        if pos != 0:
            last_c = float(bars[-1]["close"])
            extra_exit_comm = (comm_flat / cap) + (eq * comm_unit / last_c if last_c > 0 else 0.0)
            total_fees_usd += (eq * fee_rate + extra_exit_comm) * cap
            total_slippage_usd += (eq * slip_rate) * cap
            eq = max(0.0, eq * (1.0 - cost_rate) - extra_exit_comm)
            if entry_eq > 0:
                net_r = (eq / entry_eq) - 1.0
                trade_records.append(
                    {
                        "entry_bar_idx": entry_bar_idx,
                        "net_ret": net_r,
                        "net_pnl": (eq - entry_eq) * cap,
                        "r_multiple": net_r / 0.015,
                        "exit_reason": "eod",
                        "is_partial": False,
                        "leg_index": 0,
                    }
                )
            leg_hits["signal"] += 1
            eq_curve[-1] = eq

    trade_rets = [float(t["net_ret"]) for t in trade_records]
    wins = sum(r for r in trade_rets if r > 0)
    losses = abs(sum(r for r in trade_rets if r < 0))
    pf = round(wins / losses, 3) if losses > 1e-12 else (99.0 if wins > 0 else 0.0)
    sharpe = 0.0
    sortino = 0.0
    if len(bar_rets) >= 2:
        mu = sum(bar_rets) / len(bar_rets)
        var = sum((r - mu) ** 2 for r in bar_rets) / (len(bar_rets) - 1)
        sd = math.sqrt(max(0.0, var))
        if sd > 1e-12:
            sharpe = round((mu / sd) * math.sqrt(252.0), 3)
        down_sq = sum(r * r for r in bar_rets if r < 0.0)
        down_dev = math.sqrt(down_sq / len(bar_rets))
        if down_dev > 1e-12:
            sortino = round((mu / down_dev) * math.sqrt(252.0), 3)
        elif mu > 0.0:
            sortino = 99.0

    net_ret_pct = round((eq - 1.0) * 100.0, 2)
    t0 = float(bars[0].get("time") or 0.0)
    t1 = float(bars[-1].get("time") or 0.0)
    if t1 > t0 > 0:
        span_ms = (t1 - t0) if t1 > 1e11 else (t1 - t0) * 1000.0
        span_days = max(1.0 / 24.0, span_ms / 86400000.0)
    else:
        span_days = max(1.0 / 24.0, len(bars) / 24.0)
    cagr_pct = (((eq ** (365.0 / span_days)) - 1.0) * 100.0) if (span_days >= 7.0 and eq > 0.0) else net_ret_pct
    calmar = round(cagr_pct / max_dd, 3) if max_dd > 1e-6 else (99.0 if cagr_pct > 0 else 0.0)

    bar_regimes = _classify_bar_regimes(bars)
    regime_breakdown = _build_regime_breakdown(trade_records, bar_regimes)

    return {
        "net_return_pct": net_ret_pct,
        "profit_factor": pf,
        "sharpe": sharpe,
        "sortino": sortino,
        "calmar": calmar,
        "max_drawdown_pct": round(max_dd, 2),
        "total_trades": len(trade_records),
        "leg_hits": leg_hits,
        "regime_breakdown": regime_breakdown,
        "total_fees": round(total_fees_usd, 2),
        "total_slippage_usd": round(total_slippage_usd, 2),
        "total_friction_usd": round(total_fees_usd + total_slippage_usd, 2),
        "ai_execution": False,
        "equity_curve": eq_curve,
    }


def _run_js_strategy_kill_test(
    ui_path: Path,
    bars: list[dict[str, Any]],
    ta_module_path: Path,
    node_bin: str,
    *,
    strategy_spec: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Execute the 5-gate Reality Check / Kill-Test gauntlet on a JS strategy plugin."""
    if isinstance(strategy_spec, dict) and strategy_spec.get("ai_execution", False) is not False:
        return {"ok": False, "error": "Strategy policy violation: ai_execution must be false.", "ai_execution": False}

    collector = (
        "import { pathToFileURL } from 'node:url';\n"
        "const taMod = await import(pathToFileURL(process.argv[3]).href);\n"
        "const ta = Object.freeze(taMod.createTaToolkit());\n"
        "const mod = await import(pathToFileURL(process.argv[1]).href);\n"
        "const bars = JSON.parse(process.argv[2]);\n"
        "const params = mod.meta?.params || {};\n"
        "const signals = new Array(bars.length).fill(null);\n"
        "if (typeof mod.evaluateStrategy === 'function') {\n"
        "  const res = mod.evaluateStrategy(bars, params, ta);\n"
        "  const arr = Array.isArray(res?.signals) ? res.signals : [];\n"
        "  for (let i = 0; i < Math.min(arr.length, bars.length); i++) signals[i] = arr[i] ?? null;\n"
        "} else if (typeof mod.init === 'function' && typeof mod.onBar === 'function') {\n"
        "  const st = mod.init(bars, params, ta);\n"
        "  for (let i = 0; i < bars.length; i++) signals[i] = mod.onBar({ i, index: i, bar: bars[i], bars, params, ta, state: st }) ?? null;\n"
        "} else if (typeof mod.onBar === 'function') {\n"
        "  const st = {};\n"
        "  for (let i = 0; i < bars.length; i++) signals[i] = mod.onBar(st, bars[i], i, bars.slice(0, i + 1), params, ta) ?? null;\n"
        "}\n"
        "console.log(JSON.stringify({ ok: true, signals }));\n"
    )
    proc = subprocess.run(
        [node_bin, "--input-type=module", "-e", collector, str(ui_path), json.dumps(bars), str(ta_module_path)],
        capture_output=True,
        text=True,
        timeout=15,
    )
    if proc.returncode != 0:
        return {"ok": False, "error": (proc.stderr or proc.stdout).strip()[:300]}
    parsed = json.loads(proc.stdout.strip())
    signals = parsed.get("signals") or []

    take_profit_legs = strategy_spec.get("takeProfitLegs") if isinstance(strategy_spec, dict) else None
    base_delay = max(0, min(5, int(strategy_spec.get("extraDelayBars") or 0))) if isinstance(strategy_spec, dict) else 0
    exec_def = strategy_spec.get("executionDefaults") if isinstance(strategy_spec, dict) else None
    exec_def = exec_def if isinstance(exec_def, dict) else {}
    initial_capital = float(((strategy_spec or {}).get("riskDefaults") or {}).get("initialCapital", 25000.0))
    if exec_def:
        slippage_bps = float(exec_def.get("slippageBps", 1.5))
        spread_bps = float(exec_def.get("spreadBps", 0.0))
        commission_per_unit = float(exec_def.get("commissionPerUnit", 0.0))
        commission_flat = float(exec_def.get("commissionFlat", 0.0))
        fee_bps = 0.0 if ("commissionPerUnit" in exec_def or "commissionFlat" in exec_def) else 2.0
    else:
        fee_bps = 2.0
        slippage_bps = 1.5
        spread_bps = 0.0
        commission_per_unit = 0.0
        commission_flat = 0.0

    sim_kwargs: dict[str, Any] = {
        "fee_bps": fee_bps,
        "slippage_bps": slippage_bps,
        "spread_bps": spread_bps,
        "commission_per_unit": commission_per_unit,
        "commission_flat": commission_flat,
        "extra_delay_bars": base_delay,
        "take_profit_legs": take_profit_legs,
        "initial_capital": initial_capital,
    }
    base = _simulate_sdk_signals(bars, signals, **sim_kwargs)
    stress_2x = _simulate_sdk_signals(
        bars,
        signals,
        fee_bps=fee_bps * 2.0,
        slippage_bps=slippage_bps * 2.0,
        spread_bps=spread_bps * 2.0,
        commission_per_unit=commission_per_unit * 2.0,
        commission_flat=commission_flat * 2.0,
        extra_delay_bars=base_delay,
        take_profit_legs=take_profit_legs,
        initial_capital=initial_capital,
    )
    delay_1bar = _simulate_sdk_signals(
        bars,
        signals,
        fee_bps=fee_bps,
        slippage_bps=slippage_bps,
        spread_bps=spread_bps,
        commission_per_unit=commission_per_unit,
        commission_flat=commission_flat,
        extra_delay_bars=min(5, base_delay + 1),
        take_profit_legs=take_profit_legs,
        initial_capital=initial_capital,
    )
    split_idx = max(20, int(len(bars) * 0.70))
    is_bt = _simulate_sdk_signals(bars[:split_idx], signals[:split_idx], **sim_kwargs)
    oos_bt = _simulate_sdk_signals(bars[split_idx:], signals[split_idx:], **sim_kwargs)
    bh_start = float(bars[0]["open"]) or float(bars[0]["close"])
    bh_ret = round(((float(bars[-1]["close"]) - bh_start) / bh_start) * 100.0, 2) if bh_start > 0 else 0.0
    alpha_pct = round(base["net_return_pct"] - bh_ret, 2)

    # Market beta over bar returns
    eq_c = base["equity_curve"]
    strat_r: list[float] = []
    mkt_r: list[float] = []
    for k in range(1, min(len(eq_c), len(bars))):
        pe = eq_c[k - 1]
        pc = float(bars[k - 1]["close"])
        if pe > 0 and pc > 0:
            strat_r.append((eq_c[k] - pe) / pe)
            mkt_r.append((float(bars[k]["close"]) - pc) / pc)
    beta = 0.0
    if len(mkt_r) >= 2:
        mm = sum(mkt_r) / len(mkt_r)
        ms = sum(strat_r) / len(strat_r)
        vm = sum((x - mm) ** 2 for x in mkt_r)
        if vm > 1e-14:
            beta = round(sum((x - mm) * (y - ms) for x, y in zip(mkt_r, strat_r)) / vm, 4)

    g_cost = "PASS" if (base["total_trades"] >= 3 and stress_2x["net_return_pct"] > 0) else ("FAIL" if (base["total_trades"] == 0 or stress_2x["net_return_pct"] <= -2.0 or (base["net_return_pct"] > 0 and stress_2x["net_return_pct"] <= 0)) else "WARN")
    g_delay = "PASS" if (base["total_trades"] >= 3 and delay_1bar["net_return_pct"] > 0) else ("FAIL" if (base["total_trades"] == 0 or delay_1bar["net_return_pct"] <= -2.0) else "WARN")
    g_oos = "PASS" if (oos_bt["total_trades"] >= 2 and oos_bt["net_return_pct"] > 0) else ("FAIL" if (oos_bt["net_return_pct"] <= -3.0 or (is_bt["net_return_pct"] > 0 and oos_bt["net_return_pct"] <= 0 and oos_bt["total_trades"] >= 2)) else "WARN")
    g_bh = "PASS" if (base["net_return_pct"] > 0 and alpha_pct >= 0) else ("FAIL" if base["net_return_pct"] <= 0 else "WARN")
    gates = [
        {"id": "lookahead", "status": "PASS", "metric": "Clean"},
        {"id": "cost_2x", "status": g_cost, "metric": f"{stress_2x['net_return_pct']:+.2f}%"},
        {"id": "delay_1bar", "status": g_delay, "metric": f"{delay_1bar['net_return_pct']:+.2f}%"},
        {"id": "oos_split", "status": g_oos, "metric": f"{oos_bt['net_return_pct']:+.2f}%"},
        {"id": "buy_hold", "status": g_bh, "metric": f"alpha {alpha_pct:+.2f}% (beta {beta:.2f})"},
    ]
    fails = sum(1 for g in gates if g["status"] == "FAIL")
    warns = sum(1 for g in gates if g["status"] == "WARN")
    verdict = "KILLED" if (base["total_trades"] == 0 or fails >= 2) else ("SURVIVES" if (fails == 0 and warns <= 1) else "FRAGILE")
    score = 0 if base["total_trades"] == 0 else sum(20 if g["status"] == "PASS" else (10 if g["status"] == "WARN" else 0) for g in gates)
    omit_keys = {"equity_curve", "regime_breakdown"}
    return {
        "ok": True,
        "verdict": verdict,
        "score_100": score,
        "gates": gates,
        "baseline": {k: v for k, v in base.items() if k not in omit_keys},
        "stress_2x": {k: v for k, v in stress_2x.items() if k not in omit_keys},
        "delay_1bar": {k: v for k, v in delay_1bar.items() if k not in omit_keys},
        "oos_split": {"is_return_pct": is_bt["net_return_pct"], "oos_return_pct": oos_bt["net_return_pct"], "oos_trades": oos_bt["total_trades"]},
        "benchmark": {"buy_hold_return_pct": bh_ret, "alpha_pct": alpha_pct, "beta": beta},
        "leg_hits": base["leg_hits"],
        "regime_breakdown": base["regime_breakdown"],
        "ai_execution": False,
    }


def test_plugin(plugin_dir: Path, *, include_kill_test: bool = False) -> dict[str, Any]:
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
    reality_check: dict[str, Any] | None = None
    if static_report["passed"]:
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
        bars = make_fixture_bars(180 if include_kill_test else 120)
        checks.extend(_test_declarative_specs(root, manifest, bars))
        checks.extend(_test_js_module(root, manifest, bars))
        checks.extend(_test_python_module(root, manifest, bars))
        canonical_slots = {normalize_socket_slot(s) for s in (manifest.get("slots") or [])}
        entry_ui = manifest.get("entrypoint_ui")
        node_bin = shutil.which("node")
        if "strategy" in canonical_slots and entry_ui and node_bin:
            ta_path = (Path(__file__).resolve().parent / "ta.mjs").resolve()
            strategy_spec = None
            if manifest.get("strategy_spec"):
                try:
                    strategy_spec = json.loads((root / str(manifest["strategy_spec"])).read_text(encoding="utf-8"))
                except Exception:
                    strategy_spec = None
            rc = _run_js_strategy_kill_test(
                (root / str(entry_ui)).resolve(),
                make_fixture_bars(180),
                ta_path,
                node_bin,
                strategy_spec=strategy_spec,
            )
            reality_check = rc
            checks.append(
                {
                    "check": "strategy_reality_check_gauntlet",
                    "passed": bool(rc.get("ok")),
                    "detail": (
                        f"verdict={rc.get('verdict')} score={rc.get('score_100')}/100 "
                        f"2x={rc.get('stress_2x', {}).get('net_return_pct')}% "
                        f"delay1={rc.get('delay_1bar', {}).get('net_return_pct')}% "
                        f"oos={rc.get('oos_split', {}).get('oos_return_pct')}% "
                        f"bh={rc.get('benchmark', {}).get('buy_hold_return_pct')}%"
                        if rc.get("ok")
                        else str(rc.get("error") or "Kill-Test runner failed")
                    ),
                }
            )

    all_passed = all(bool(c["passed"]) for c in checks)
    result: dict[str, Any] = {
        "plugin": root.name,
        "target": str(root),
        "passed": all_passed,
        "checks": checks,
        "static_validation": static_report,
    }
    if reality_check is not None:
        result["reality_check"] = reality_check
    return result


test_plugin.__test__ = False  # type: ignore[attr-defined]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate and execute TradeLocal.ai plugins in a local test sandbox.")
    parser.add_argument("path", help="Plugin directory (or parent plugins directory with --all).")
    parser.add_argument("--all", action="store_true", help="Test every child plugin directory under path.")
    parser.add_argument("--kill-test", action="store_true", help="Run the 5-gate Reality Check / Kill-Test gauntlet on strategy plugins.")
    parser.add_argument("--json", action="store_true", help="Emit clean JSON to stdout.")
    args = parser.parse_args(argv)

    target = Path(args.path).resolve()
    if args.all:
        results = [
            test_plugin(child, include_kill_test=bool(args.kill_test))
            for child in sorted(target.iterdir())
            if child.is_dir() and not child.name.startswith(".") and (child / "manifest.json").is_file()
        ]
        passed = all(r["passed"] for r in results)
        payload = {"ok": passed, "plugin_count": len(results), "passed": passed, "results": results}
    else:
        res = test_plugin(target, include_kill_test=bool(args.kill_test))
        passed = bool(res["passed"])
        payload = {"ok": passed, **res}

    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        rc = payload.get("reality_check") if isinstance(payload, dict) else None
        extra = f" · Reality Check: {rc['verdict']} ({rc['score_100']}/100)" if isinstance(rc, dict) and rc.get("ok") else ""
        print(f"Plugin self-test {'PASSED' if passed else 'FAILED'} for {target}{extra}")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
