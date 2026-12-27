"""Strictly Read-Only MIT MCP Server for TradeLocal Plugin SDK (`tradelocal-sdk-mcp`).

Pure Python 3.11+ standard library JSON-RPC 2.0 stdio server supporting BOTH LSP-style
`Content-Length: N\\r\\n\\r\\n` framing AND newline-delimited JSON (NDJSON).

Helps coding assistants (Claude Code, Cursor, Codex, Antigravity) one-shot compliant,
zero-dependency TradeLocal.ai plugins across all 5 sockets with zero disk writes:
- 5 Resources: `sdk://sockets`, `sdk://ta-helpers`, `sdk://tet-data-contract`,
  `sdk://declarative-panel-schema`, `sdk://compliance-rules`
- 4 Read-Only Tools: `validate_plugin`, `test_plugin`, `scaffold_plugin`, `list_reference_plugins`
- 3 Authoring Prompts: `create-indicator-plugin`, `create-declarative-panel`, `create-tet-data-plugin`
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any, BinaryIO

from tradelocal_sdk import __version__
from tradelocal_sdk.tester import test_plugin as run_test_plugin
from tradelocal_sdk.validator import (
    AGENT_ALLOWED_WRITE_TARGETS,
    AGENT_MODEL_PROFILES,
    AGENT_OUTPUT_SCHEMAS,
    AGENT_READONLY_TOOLS,
    CANONICAL_PLUGIN_SOCKETS,
    DECLARATIVE_PANEL_COLUMNS,
    DECLARATIVE_PANEL_METRICS,
    DECLARATIVE_PANEL_OPS,
    DECLARATIVE_PANEL_WIDGET_TYPES,
    PLUGIN_HOOK_SLOTS,
    PLUGIN_ID_RE,
    SLOT_ALIASES,
    normalize_socket_slot,
    validate_plugin as run_validate_plugin,
)

SUPPORTED_PROTOCOL_VERSIONS: tuple[str, ...] = ("2025-06-18", "2025-03-26", "2024-11-05")
DEFAULT_PROTOCOL_VERSION = "2024-11-05"
MAX_MCP_FRAME_BYTES = 16 * 1024 * 1024

DEFAULT_SDK_ROOT = Path(__file__).resolve().parent.parent

TA_HELPERS_CATALOG: list[dict[str, Any]] = [
    {
        "name": "sma",
        "signature": "ctx.ta.sma(values, period)",
        "category": "moving_averages",
        "accepts": "number[] or OHLCV bars[] (auto-extracts .close)",
        "returns": "(number | null)[]",
        "description": "Simple moving average over `period` bars.",
    },
    {
        "name": "ema",
        "signature": "ctx.ta.ema(values, period)",
        "category": "moving_averages",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[]",
        "description": "Exponential moving average seeded with SMA(period) and smoothing k = 2/(period+1).",
    },
    {
        "name": "rma",
        "signature": "ctx.ta.rma(values, period)",
        "category": "moving_averages",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[]",
        "description": "Wilder's running moving average used in RSI and ATR.",
    },
    {
        "name": "rsi",
        "signature": "ctx.ta.rsi(values, period = 14)",
        "category": "oscillators",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[] in [0, 100]",
        "description": "Relative Strength Index using Wilder RMA smoothing.",
    },
    {
        "name": "atr",
        "signature": "ctx.ta.atr(bars, period = 14)",
        "category": "volatility",
        "accepts": "OHLCV bars[] ({high, low, close})",
        "returns": "(number | null)[]",
        "description": "Average True Range using Wilder RMA smoothing.",
    },
    {
        "name": "macd",
        "signature": "ctx.ta.macd(values, fast = 12, slow = 26, signal = 9)",
        "category": "oscillators",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "{ macd: (number|null)[], signal: (number|null)[], histogram: (number|null)[] }",
        "description": "Moving Average Convergence Divergence line, signal line, and histogram.",
    },
    {
        "name": "bollinger",
        "signature": "ctx.ta.bollinger(values, period = 20, mult = 2)",
        "category": "bands",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "{ upper: (number|null)[], middle: (number|null)[], lower: (number|null)[] }",
        "description": "Bollinger Bands using SMA(period) +/- mult * population stdev(period).",
    },
    {
        "name": "vwap",
        "signature": "ctx.ta.vwap(bars)",
        "category": "trend",
        "accepts": "OHLCV bars[] ({time, high, low, close, volume})",
        "returns": "(number | null)[]",
        "description": "UTC session-anchored Volume Weighted Average Price resetting each UTC day.",
    },
    {
        "name": "supertrend",
        "signature": "ctx.ta.supertrend(bars, period = 10, mult = 3)",
        "category": "trend",
        "accepts": "OHLCV bars[] ({high, low, close})",
        "returns": "{ trend: (1 | -1 | null)[], line: (number | null)[] }",
        "description": "ATR-based Supertrend direction (+1 bullish, -1 bearish) and trailing band line.",
    },
    {
        "name": "stdev",
        "signature": "ctx.ta.stdev(values, period)",
        "category": "volatility",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[]",
        "description": "Population standard deviation over rolling window of length `period`.",
    },
    {
        "name": "highest",
        "signature": "ctx.ta.highest(values, period)",
        "category": "extremes",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[]",
        "description": "Rolling maximum value over `period` bars.",
    },
    {
        "name": "lowest",
        "signature": "ctx.ta.lowest(values, period)",
        "category": "extremes",
        "accepts": "number[] or OHLCV bars[]",
        "returns": "(number | null)[]",
        "description": "Rolling minimum value over `period` bars.",
    },
    {
        "name": "crossover",
        "signature": "ctx.ta.crossover(a, b)",
        "category": "signals",
        "accepts": "series or scalar number for a and b",
        "returns": "boolean[]",
        "description": "True on bar i when a[i-1] <= b[i-1] and a[i] > b[i].",
    },
    {
        "name": "crossunder",
        "signature": "ctx.ta.crossunder(a, b)",
        "category": "signals",
        "accepts": "series or scalar number for a and b",
        "returns": "boolean[]",
        "description": "True on bar i when a[i-1] >= b[i-1] and a[i] < b[i].",
    },
    {
        "name": "prev",
        "signature": "ctx.ta.prev(values, shift = 1)",
        "category": "utilities",
        "accepts": "any[]",
        "returns": "(any | null)[]",
        "description": "Returns array shifted right by `shift` bars with leading `null` padding.",
    },
]


class _MCPParseError(ValueError):
    """Raised when an incoming stdio frame cannot be decoded as valid JSON-RPC."""


class _MCPRpcError(Exception):
    """Structured JSON-RPC 2.0 error with numeric error code."""

    def __init__(self, code: int, message: str, data: Any = None) -> None:
        super().__init__(message)
        self.code = int(code)
        self.message = str(message)
        self.data = data


def _jsonrpc_result(msg_id: Any, result: Any) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": msg_id, "result": result}


def _jsonrpc_error(msg_id: Any, code: int, message: str, data: Any = None) -> dict[str, Any]:
    err: dict[str, Any] = {"code": int(code), "message": str(message)}
    if data is not None:
        err["data"] = data
    return {"jsonrpc": "2.0", "id": msg_id, "error": err}


def _to_bool(val: Any, default: bool = False) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return bool(val)
    low = str(val).strip().lower()
    if low in {"1", "true", "yes", "on"}:
        return True
    if low in {"0", "false", "no", "off", ""}:
        return False
    return default


def read_mcp_message(stream: BinaryIO) -> tuple[dict[str, Any] | list[Any] | None, str]:
    """Read a single MCP JSON-RPC message using Content-Length or NDJSON stdio framing."""
    while True:
        first_line = stream.readline()
        if not first_line:
            return None, "eof"
        stripped_bytes = first_line.strip()
        if not stripped_bytes:
            continue
        break

    first_text = stripped_bytes.decode("utf-8", errors="replace")
    if first_text.startswith("{") or first_text.startswith("["):
        try:
            parsed = json.loads(first_text)
        except json.JSONDecodeError as exc:
            raise _MCPParseError(f"Invalid JSON line: {exc}") from exc
        return parsed, "ndjson"

    headers: dict[str, str] = {}
    line_bytes = first_line
    while True:
        line_str = line_bytes.decode("utf-8", errors="replace").strip()
        if not line_str:
            break
        if ":" not in line_str:
            raise _MCPParseError(f"Invalid MCP header line: {line_str!r}")
        h_name, h_val = line_str.split(":", 1)
        headers[h_name.strip().lower()] = h_val.strip()
        line_bytes = stream.readline()
        if not line_bytes:
            raise _MCPParseError("Unexpected EOF while reading MCP headers.")

    if "content-length" not in headers:
        raise _MCPParseError("Missing Content-Length header in framed MCP message.")
    try:
        content_len = int(headers["content-length"])
    except ValueError as exc:
        raise _MCPParseError(f"Invalid Content-Length header: {headers['content-length']!r}") from exc
    if content_len <= 0 or content_len > MAX_MCP_FRAME_BYTES:
        raise _MCPParseError(f"Content-Length out of bounds: {content_len}")

    chunks: list[bytes] = []
    remaining = content_len
    while remaining > 0:
        chunk = stream.read(remaining)
        if not chunk:
            raise _MCPParseError("Unexpected EOF while reading MCP message body.")
        chunks.append(chunk)
        remaining -= len(chunk)

    body = b"".join(chunks).decode("utf-8", errors="replace")
    try:
        parsed = json.loads(body)
    except json.JSONDecodeError as exc:
        raise _MCPParseError(f"Invalid JSON payload: {exc}") from exc
    return parsed, "content-length"


def write_mcp_message(stream: BinaryIO, payload: dict[str, Any] | list[Any], *, framing: str = "ndjson") -> None:
    """Write a JSON-RPC message using the matched stdio transport framing."""
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    if framing == "content-length":
        header = f"Content-Length: {len(raw)}\r\n\r\n".encode("ascii")
        stream.write(header + raw)
    else:
        stream.write(raw + b"\n")
    stream.flush()


def build_sdk_mcp_client_config(sdk_root: Path | str | None = None) -> dict[str, Any]:
    """Generate ready-to-paste MCP client configuration JSON for Claude, Cursor, Codex, and Antigravity."""
    resolved_root = (Path(sdk_root) if sdk_root is not None else DEFAULT_SDK_ROOT).resolve()
    server_entry = {
        "command": sys.executable,
        "args": ["-m", "tradelocal_sdk", "mcp"],
        "cwd": str(resolved_root),
    }
    return {
        "mcpServers": {
            "tradelocal-sdk": server_entry,
        },
        "transport": "stdio",
        "read_only": True,
        "sdk_version": __version__,
        "clients": {
            "claude_desktop": "Add mcpServers['tradelocal-sdk'] to your Claude Desktop config JSON.",
            "claude_code": f"claude mcp add tradelocal-sdk -- {sys.executable} -m tradelocal_sdk mcp",
            "cursor": "Add mcpServers['tradelocal-sdk'] to .cursor/mcp.json.",
            "codex": "Register mcpServers['tradelocal-sdk'] in your Codex MCP config.",
            "antigravity": "Register mcpServers['tradelocal-sdk'] in your MCP server configuration.",
        },
    }


def _scaffold_files(
    *,
    socket: str,
    plugin_id: str,
    name: str,
    description: str = "",
    declarative: bool = False,
    mode: str | None = None,
) -> dict[str, Any]:
    """Generate clean, self-test-passing in-memory starter files (zero disk writes)."""
    clean_id = str(plugin_id or "").strip().lower()
    if not PLUGIN_ID_RE.match(clean_id):
        raise ValueError(f"Invalid plugin_id {plugin_id!r} (expected lowercase kebab-case matching ^[a-z0-9][a-z0-9-]{{1,62}}$).")
    clean_name = str(name or "").strip()
    if not clean_name:
        raise ValueError("name must be a non-empty string.")
    clean_desc = str(description or "").strip() or f"Custom {clean_name} plugin for TradeLocal.ai."

    raw_socket = str(socket or "").strip().lower()
    use_declarative_panel = declarative or (str(mode or "").strip().lower() == "declarative")
    if raw_socket in {"declarative_panel", "panel_declarative"}:
        raw_socket = "panel"
        use_declarative_panel = True

    alias_to_canonical = {
        "trigger": "alert",
        "screener_rule": "scanner",
        "journal_rule": "grader",
    }
    if raw_socket in alias_to_canonical:
        raw_socket = alias_to_canonical[raw_socket]

    allowed_scaffold_sockets = (*CANONICAL_PLUGIN_SOCKETS, "ai_pack")
    if raw_socket not in allowed_scaffold_sockets:
        raise ValueError(
            f"Unsupported socket {socket!r}. Choose one of: {', '.join(CANONICAL_PLUGIN_SOCKETS)} "
            "(or 'declarative_panel', 'trigger', 'screener_rule', 'journal_rule', 'ai_pack')."
        )

    files: dict[str, str] = {}
    resolved_mode = "js"

    if raw_socket == "indicator":
        resolved_mode = "js"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["indicator"],
            "entrypoint_indicator": "indicator.js",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        indicator_js = (
            f"/**\n"
            f" * TradeLocal.ai Universal JS Indicator: {clean_name}\n"
            f" * Runs identically on Web Charts and Desktop using frozen ctx.ta helpers.\n"
            f" */\n\n"
            f"export const meta = {{\n"
            f'  id: {json.dumps(clean_id)},\n'
            f'  name: {json.dumps(clean_name)},\n'
            f'  placement: "overlay",\n'
            f"  params: {{ fast: 9, slow: 21 }},\n"
            f"}};\n\n"
            f"export function compute(bars, params = {{}}, ctx = {{}}) {{\n"
            f"  if (!Array.isArray(bars) || !bars.length) return {{ series: [], markers: [], summary: [] }};\n"
            f"  const fastLen = Math.max(2, Math.floor(Number(params.fast || meta.params.fast)));\n"
            f"  const slowLen = Math.max(fastLen + 1, Math.floor(Number(params.slow || meta.params.slow)));\n"
            f"  const closes = bars.map((b) => Number(b.close));\n"
            f"  const fast = ctx.ta.ema(closes, fastLen);\n"
            f"  const slow = ctx.ta.ema(closes, slowLen);\n"
            f"  const bullCross = ctx.ta.crossover(fast, slow);\n"
            f"  const bearCross = ctx.ta.crossunder(fast, slow);\n"
            f"  const markers = [];\n"
            f"  for (let i = 0; i < bars.length; i++) {{\n"
            f"    if (bullCross[i]) {{\n"
            f'      markers.push({{ time: bars[i].time, price: bars[i].low, position: "belowBar", color: "#6AB070", text: "Up" }});\n'
            f"    }} else if (bearCross[i]) {{\n"
            f'      markers.push({{ time: bars[i].time, price: bars[i].high, position: "aboveBar", color: "#CE6D51", text: "Dn" }});\n'
            f"    }}\n"
            f"  }}\n"
            f"  const last = bars.length - 1;\n"
            f"  return {{\n"
            f"    series: [\n"
            f'      {{ id: "fast", name: `EMA ${{fastLen}}`, color: "#E5C983", lineWidth: 1.5, values: fast }},\n'
            f'      {{ id: "slow", name: `EMA ${{slowLen}}`, color: "#38BDF8", lineWidth: 1.5, values: slow }},\n'
            f"    ],\n"
            f"    markers: markers.slice(-24),\n"
            f"    summary: fast[last] != null ? [{{ label: `EMA ${{fastLen}}`, value: fast[last].toFixed(2) }}] : [],\n"
            f"  }};\n"
            f"}}\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["indicator.js"] = indicator_js

    elif raw_socket == "panel" and use_declarative_panel:
        resolved_mode = "declarative"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "declarative",
            "runtime": "declarative",
            "runs_on": "web_desktop",
            "slots": ["panel"],
            "panel_spec": "panel.json",
            "permissions": ["read:chart_bars", "read:ledger_readonly"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        panel_spec = {
            "schema_version": "1.0",
            "title": clean_name,
            "subtitle": clean_desc,
            "widgets": [
                {
                    "type": "kpi_row",
                    "items": [
                        {"label": "Last Close", "metric": "last_close", "format": "price", "decimals": 2},
                        {"label": "RSI (14)", "metric": "rsi_14", "format": "number", "decimals": 1},
                        {"label": "ATR (14)", "metric": "atr_14", "format": "price", "decimals": 2},
                    ],
                },
                {
                    "type": "badge_strip",
                    "title": "Regime Checks",
                    "badges": [
                        {
                            "metric": "above_ema_20",
                            "op": "eq",
                            "value": True,
                            "label": "Above EMA 20",
                            "tone": "pos",
                            "when_false_label": "Below EMA 20",
                        },
                        {
                            "metric": "dist_vwap_pct",
                            "op": "gte",
                            "value": 0,
                            "label": "Above VWAP",
                            "tone": "pos",
                            "when_false_label": "Below VWAP",
                        },
                    ],
                },
                {
                    "type": "metric_list",
                    "title": "Structure Metrics",
                    "items": [
                        {"label": "EMA 20", "metric": "ema_20", "format": "price", "decimals": 2},
                        {"label": "EMA 50", "metric": "ema_50", "format": "price", "decimals": 2},
                        {"label": "Session VWAP", "metric": "vwap", "format": "price", "decimals": 2},
                        {"label": "Session Range", "metric": "session_range_pct", "format": "pct", "decimals": 2},
                    ],
                },
                {
                    "type": "bar_table",
                    "title": "Latest Bars",
                    "limit": 5,
                    "columns": ["time", "open", "high", "low", "close"],
                },
                {
                    "type": "callout",
                    "title": "Zero-Script Safety",
                    "text": "Pure JSON declarative panel. Executes zero JavaScript and runs safely with Restricted Mode ON.",
                    "tone": "neutral",
                },
            ],
        }
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["panel.json"] = json.dumps(panel_spec, indent=2) + "\n"

    elif raw_socket == "panel":
        resolved_mode = "js"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["panel"],
            "entrypoint_ui": "panel.js",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        panel_js = (
            f"/**\n"
            f" * TradeLocal.ai Universal JS Side Panel: {clean_name}\n"
            f" */\n\n"
            f"export async function mount(container, ctx = {{}}) {{\n"
            f'  const esc = typeof ctx.esc === "function" ? ctx.esc : (s) => String(s ?? "").replace(/[<>&"]/g, "");\n'
            f'  const symbol = typeof ctx.getSymbol === "function" ? ctx.getSymbol() : "BTC-USD";\n'
            f'  const timeframe = typeof ctx.getTimeframe === "function" ? ctx.getTimeframe() : "1H";\n'
            f'  const bars = typeof ctx.getBars === "function" ? (await ctx.getBars()) || [] : [];\n'
            f"  const closes = bars.map((b) => Number(b.close));\n"
            f"  const lastClose = closes.length ? closes[closes.length - 1] : null;\n"
            f"  const rsiSeries = ctx.ta ? ctx.ta.rsi(closes, 14) : [];\n"
            f"  const lastRsi = rsiSeries.length ? rsiSeries[rsiSeries.length - 1] : null;\n"
            f"  container.innerHTML = `\n"
            f'    <div style="padding:16px;display:flex;flex-direction:column;gap:12px;">\n'
            f'      <div style="font-size:14px;font-weight:600;color:var(--text-primary, #E4E4E7);">${{esc({json.dumps(clean_name)})}}</div>\n'
            f'      <div class="text-sec" style="font-size:12px;">${{esc(symbol)}} · ${{esc(timeframe)}} · ${{bars.length}} bars</div>\n'
            f'      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;border-top:1px solid var(--border-subtle, rgba(255,255,255,0.08));padding-top:12px;">\n'
            f'        <div><div class="text-sec" style="font-size:11px;">Last Close</div><div class="mono">${{lastClose != null ? lastClose.toFixed(2) : "—"}}</div></div>\n'
            f'        <div><div class="text-sec" style="font-size:11px;">RSI (14)</div><div class="mono">${{lastRsi != null ? lastRsi.toFixed(1) : "—"}}</div></div>\n'
            f"      </div>\n"
            f"    </div>\n"
            f"  `;\n"
            f"  return () => {{}};\n"
            f"}}\n\n"
            f"export const render = mount;\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["panel.js"] = panel_js

    elif raw_socket == "data":
        resolved_mode = "python_tet"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "code",
            "runtime": "python",
            "runs_on": "desktop",
            "slots": ["data"],
            "entrypoint_py": "plugin.py",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        plugin_py = (
            f'"""TET (`transform_query -> extract_raw -> normalize_records`) Data Provider: {clean_name}."""\n\n'
            "from __future__ import annotations\n\n"
            "from datetime import datetime, timezone\n"
            "import math\n"
            "from typing import Any\n\n"
            f"PROVIDER_ID = {json.dumps(clean_id)}\n"
            "TIMEFRAME_SECONDS = {'1m': 60, '5m': 300, '15m': 900, '1H': 3600, '4H': 14400, '1D': 86400}\n\n\n"
            "def _normalize_as_of_ts_utc(raw: str | int | float | None) -> str | None:\n"
            "    if raw is None or raw == '':\n"
            "        return None\n"
            "    if isinstance(raw, (int, float)) and not isinstance(raw, bool):\n"
            "        sec = float(raw) / 1000.0 if float(raw) >= 1e12 else float(raw)\n"
            "        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')\n"
            "    text = str(raw).strip()\n"
            "    if len(text) == 10 and text[4:5] == '-' and text[7:8] == '-':\n"
            "        return f'{text}T23:59:59Z'\n"
            "    dt = datetime.fromisoformat(text.replace('Z', '+00:00'))\n"
            "    if dt.tzinfo is None:\n"
            "        dt = dt.replace(tzinfo=timezone.utc)\n"
            "    return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')\n\n\n"
            "def transform_query(symbol: str, timeframe: str = '1H', limit: int = 120, *, as_of_ts_utc: str | int | float | None = None) -> dict[str, Any]:\n"
            "    sym = str(symbol or '').strip().upper()\n"
            "    if not sym:\n"
            "        raise ValueError('symbol is required')\n"
            "    tf_map = {k.lower(): k for k in TIMEFRAME_SECONDS}\n"
            "    tf = tf_map.get(str(timeframe or '1H').strip().lower())\n"
            "    if not tf:\n"
            "        raise ValueError(f'Unsupported timeframe: {timeframe!r}')\n"
            "    return {\n"
            "        'provider': PROVIDER_ID,\n"
            "        'symbol': sym,\n"
            "        'timeframe': tf,\n"
            "        'step_seconds': TIMEFRAME_SECONDS[tf],\n"
            "        'limit': max(1, min(500, int(limit))),\n"
            "        'as_of_ts_utc': _normalize_as_of_ts_utc(as_of_ts_utc),\n"
            "    }\n\n\n"
            "def extract_raw(query: dict[str, Any], ctx: Any = None) -> list[dict[str, Any]]:\n"
            "    _ = ctx\n"
            "    anchor = 1766188800\n"
            "    step = int(query['step_seconds'])\n"
            "    n = max(int(query['limit']) + 20, 60)\n"
            "    rows: list[dict[str, Any]] = []\n"
            "    prev = 100.0\n"
            "    for i in range(n):\n"
            "        c = round(100.0 + i * 0.05 + math.sin(i / 5.0) * 1.5, 4)\n"
            "        o = round(prev, 4)\n"
            "        rows.append({'raw_ts_ms': (anchor + i * step) * 1000, 'o': o, 'h': round(max(o, c) + 0.5, 4), 'l': round(min(o, c) - 0.5, 4), 'c': c, 'v': 1000.0})\n"
            "        prev = c\n"
            "    return rows\n\n\n"
            "def normalize_records(raw_records: list[dict[str, Any]], query: dict[str, Any]) -> list[dict[str, Any]]:\n"
            "    cutoff = query.get('as_of_ts_utc')\n"
            "    dedup: dict[int, dict[str, Any]] = {}\n"
            "    for row in raw_records:\n"
            "        ts_ms = int(row['raw_ts_ms'])\n"
            "        ts_utc = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')\n"
            "        if cutoff is not None and ts_utc > cutoff:\n"
            "            continue\n"
            "        o, h, l, c = float(row['o']), float(row['h']), float(row['l']), float(row['c'])\n"
            "        dedup[ts_ms] = {\n"
            "            'time': ts_ms, 'ts_utc': ts_utc, 'open': o, 'high': max(h, o, c, l),\n"
            "            'low': min(l, o, c, h), 'close': c, 'volume': max(0.0, float(row.get('v', 0.0))),\n"
            "            'symbol': query['symbol'], 'timeframe': query['timeframe'], 'provider': PROVIDER_ID,\n"
            "            'as_of_ts_utc': cutoff or ts_utc,\n"
            "        }\n"
            "    return [dedup[k] for k in sorted(dedup.keys())][-int(query['limit']):]\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_hook('data', {\n"
            "        'id': PROVIDER_ID,\n"
            f"        'name': {json.dumps(clean_name)},\n"
            "        'contract': 'tet_v1',\n"
            "        'transform_query': transform_query,\n"
            "        'extract_raw': lambda q: extract_raw(q, ctx=ctx),\n"
            "        'normalize_records': normalize_records,\n"
            "        'fetch_ohlcv': lambda symbol, timeframe='1H', limit=120, as_of_ts_utc=None: normalize_records(\n"
            "            extract_raw(transform_query(symbol, timeframe, limit, as_of_ts_utc=as_of_ts_utc), ctx=ctx),\n"
            "            transform_query(symbol, timeframe, limit, as_of_ts_utc=as_of_ts_utc),\n"
            "        ),\n"
            "    })\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["plugin.py"] = plugin_py

    elif raw_socket == "broker":
        resolved_mode = "python_loopback"
        broker_id = clean_id.replace("-", "_")
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "code",
            "runtime": "python",
            "runs_on": "desktop",
            "slots": ["broker"],
            "connector_spec": "connector.json",
            "entrypoint_py": "plugin.py",
            "permissions": ["network:loopback_only"],
            "network": True,
            "allowed_hosts": ["127.0.0.1"],
            "ai_execution": False,
            "description": clean_desc,
        }
        connector = {
            "broker_id": broker_id,
            "name": clean_name,
            "mode": "local_gateway",
            "description": clean_desc,
            "supports_brackets": True,
            "supports_replay": False,
        }
        plugin_py = (
            f'"""Local Loopback (127.0.0.1) Broker Connector Template: {clean_name}."""\n\n'
            "from __future__ import annotations\n\n"
            "from typing import Any\n\n"
            "_EVENTS: list[dict[str, Any]] = []\n\n\n"
            "def _log(kind: str, payload: Any, ts_fn: Any) -> dict[str, Any]:\n"
            "    evt = {'kind': kind, 'ts_utc': ts_fn(), 'payload': payload if isinstance(payload, dict) else {}}\n"
            "    _EVENTS.append(evt)\n"
            "    return evt\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_broker_connector({\n"
            f"        'broker_id': {json.dumps(broker_id)},\n"
            f"        'name': {json.dumps(clean_name)},\n"
            "        'mode': 'local_gateway',\n"
            "        'supports_brackets': True,\n"
            "        'supports_replay': False,\n"
            "        'on_connect': lambda payload=None: _log('connect', payload, ctx.utc_now_iso),\n"
            "        'on_disconnect': lambda payload=None: _log('disconnect', payload, ctx.utc_now_iso),\n"
            "        'on_submit': lambda payload=None: _log('submit', payload, ctx.utc_now_iso),\n"
            "        'on_cancel': lambda payload=None: _log('cancel', payload, ctx.utc_now_iso),\n"
            "        'on_update': lambda payload=None: _log('update', payload, ctx.utc_now_iso),\n"
            "    })\n"
            "    ctx.register_api('GET', '/events', lambda _q, _b: {'broker_id': "
            f"{json.dumps(broker_id)}, 'events': list(_EVENTS[-20:])}})\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["connector.json"] = json.dumps(connector, indent=2) + "\n"
        files["plugin.py"] = plugin_py

    elif raw_socket == "agent":
        resolved_mode = "declarative_agent"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.1.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "agent",
            "tier": "declarative",
            "runtime": "declarative",
            "runs_on": "desktop",
            "slots": ["agent"],
            "agent_spec": "agent.json",
            "permissions": ["read:ledger_readonly"],
            "sql_access": "readonly_uri",
            "allowed_tools": [
                "get_performance_report",
                "get_account_risk_status",
            ],
            "writes_to": [],
            "grounding_mode": "math_first",
            "privacy_mode_default": True,
            "max_steps": 3,
            "model_profile": "8gb_q4",
            "output_schema": "audit_report",
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        agent_spec = {
            "schema_version": "1.0",
            "id": clean_id,
            "title": clean_name,
            "purpose": clean_desc if len(clean_desc) >= 10 else f"Bounded read-only local review agent: {clean_name}.",
            "compliance_notice": (
                "Educational process review grounded strictly in deterministic local SQLite tool outputs. "
                "Zero buy/sell recommendations, zero price predictions, and zero order execution."
            ),
            "system_prompt": (
                "You are an objective, strictly read-only trading process reviewer. "
                "Cite ONLY verified numbers from the supplied deterministic JSON tool outputs. "
                "Never forecast price direction, never suggest trades, and never automate execution."
            ),
            "grounding_mode": "math_first",
            "privacy_mode_default": True,
            "recommended_model_profile": "8gb_q4",
            "tools": [
                {
                    "tool": "get_performance_report",
                    "as": "performance_report_json",
                    "required": True,
                    "args": {"days": 30},
                    "description": "Verified 30-day expectancy, win rate, drawdown, and tilt metrics.",
                },
                {
                    "tool": "get_account_risk_status",
                    "as": "account_risk_json",
                    "required": True,
                    "args": {},
                    "description": "Current universal Account Risk Rules headroom and recent cap breaches.",
                },
            ],
            "modes": [
                {
                    "id": "process_audit_v1",
                    "title": f"{clean_name} — Process Audit",
                    "description": "Audit execution discipline and risk-rule headroom from local SQLite JSON.",
                    "max_words": 250,
                    "requires_filing": False,
                    "user_template": (
                        "Run a concise process audit using strictly the verified deterministic JSON below.\n"
                        "1. Summarize verified expectancy R, win rate, and risk headroom.\n"
                        "2. Flag the single largest process leak shown in the numbers.\n"
                        "3. Output 3 measurable Yes/No checklist rules for the next session.\n\n"
                        "Performance Report JSON:\n{{performance_report_json}}\n\n"
                        "Account Risk Status JSON:\n{{account_risk_json}}"
                    ),
                }
            ],
            "output_contract": {
                "type": "audit_report",
                "must_cite_only_supplied_data": True,
                "allow_trade_recommendations": False,
                "allow_order_execution": False,
                "required_sections": [
                    "Verified Metrics Summary",
                    "Primary Process Leak",
                    "Next-Session Checklist",
                ],
            },
        }
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["agent.json"] = json.dumps(agent_spec, indent=2) + "\n"

    elif raw_socket == "ai_pack":
        resolved_mode = "declarative"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "tier": "declarative",
            "runtime": "declarative",
            "runs_on": "desktop",
            "slots": ["ai_pack"],
            "prompt_spec": "prompts.json",
            "permissions": ["read:ledger_readonly"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        prompts_spec = {
            "prompts": [
                {
                    "id": f"{clean_id.replace('-', '_')}_review_v1",
                    "title": f"{clean_name} — Session Review",
                    "description": "Read-only analytical process review grounded strictly in local SQLite metrics.",
                    "user_template": (
                        "Review my recent closed trades using ONLY the provided JSON ledger summary and session aggregates.\n"
                        "Ledger Summary: {{ledger_summary_json}}\n"
                        "Session Aggregates: {{session_aggregates_json}}\n"
                        "List: (1) Top statistical strength in R-multiples, (2) Largest behavioral drag, (3) Three measurable Yes/No checklist rules for the next session."
                    ),
                }
            ]
        }
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["prompts.json"] = json.dumps(prompts_spec, indent=2) + "\n"

    elif raw_socket == "alert":
        resolved_mode = "js_and_python"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["alert"],
            "alert_spec": "alert.json",
            "entrypoint_ui": "alert.js",
            "entrypoint_py": "plugin.py",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        alert_spec = {
            "schemaVersion": "1.0",
            "name": clean_name,
            "description": clean_desc,
            "ruleType": "indicator_cross",
            "timeframe": "1H",
            "params": {"fast_period": 9, "slow_period": 21, "direction": "cross_over"},
            "cooldownSeconds": 300,
            "maxTriggersPerHour": 6,
            "messageTemplate": "{symbol} ({timeframe}) {rule_name} triggered at {price} [{ts}]",
            "channels": ["desktop"],
        }
        alert_js = (
            f"export const meta = {{ id: {json.dumps(clean_id)}, params: {{ fast_period: 9, slow_period: 21 }} }};\n\n"
            "export function evaluateAlert(payload = {}, ta = globalThis.ta) {\n"
            "  const bars = Array.isArray(payload.bars) ? payload.bars : [];\n"
            "  if (bars.length < 25 || !ta) return { triggered: false, reason: 'insufficient_bars' };\n"
            "  const p = payload.params || meta.params;\n"
            "  const fast = ta.ema(bars, p.fast_period || 9);\n"
            "  const slow = ta.ema(bars, p.slow_period || 21);\n"
            "  const cross = ta.crossover(fast, slow);\n"
            "  const last = bars.length - 1;\n"
            "  const triggered = Boolean(cross[last]);\n"
            "  return {\n"
            "    triggered,\n"
            "    reason: triggered ? 'ema_crossover' : 'no_cross',\n"
            "    price: Number(bars[last].close),\n"
            "    metric_value: fast[last],\n"
            "    dedupe_key: `${payload.symbol || 'SYM'}:${payload.timeframe || '1H'}:${bars[last].ts_utc || bars[last].time}`,\n"
            "  };\n"
            "}\n"
        )
        plugin_py = (
            "from __future__ import annotations\n\n"
            "from typing import Any\n\n\n"
            "def _ema(vals: list[float], period: int) -> list[float | None]:\n"
            "    out: list[float | None] = [None] * len(vals)\n"
            "    if len(vals) < period:\n"
            "        return out\n"
            "    k = 2.0 / (period + 1)\n"
            "    prev = sum(vals[:period]) / period\n"
            "    out[period - 1] = prev\n"
            "    for i in range(period, len(vals)):\n"
            "        prev = vals[i] * k + prev * (1.0 - k)\n"
            "        out[i] = prev\n"
            "    return out\n\n\n"
            "def evaluate_alert(_ctx: Any, payload: dict[str, Any]) -> dict[str, Any]:\n"
            "    bars = payload.get('bars') or []\n"
            "    if len(bars) < 25:\n"
            "        return {'triggered': False, 'reason': 'insufficient_bars'}\n"
            "    closes = [float(b['close']) for b in bars]\n"
            "    params = payload.get('params') or {}\n"
            "    fast = _ema(closes, int(params.get('fast_period', 9)))\n"
            "    slow = _ema(closes, int(params.get('slow_period', 21)))\n"
            "    i = len(bars) - 1\n"
            "    triggered = bool(fast[i - 1] is not None and slow[i - 1] is not None and fast[i] is not None and slow[i] is not None and fast[i - 1] <= slow[i - 1] and fast[i] > slow[i])\n"
            "    return {\n"
            "        'triggered': triggered,\n"
            "        'reason': 'ema_crossover' if triggered else 'no_cross',\n"
            "        'price': closes[i],\n"
            "        'metric_value': fast[i],\n"
            "        'dedupe_key': f\"{payload.get('symbol', 'SYM')}:{payload.get('timeframe', '1H')}:{bars[i].get('ts_utc', bars[i].get('time'))}\",\n"
            "    }\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_hook('alert', {'id': " + json.dumps(clean_id) + ", 'evaluate_alert': evaluate_alert, 'default_params': {'fast_period': 9, 'slow_period': 21}})\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["alert.json"] = json.dumps(alert_spec, indent=2) + "\n"
        files["alert.js"] = alert_js
        files["plugin.py"] = plugin_py

    elif raw_socket == "strategy":
        resolved_mode = "js_and_python"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["strategy"],
            "strategy_spec": "strategy.json",
            "entrypoint_ui": "strategy.js",
            "entrypoint_py": "plugin.py",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        strat_spec = {
            "schemaVersion": "1.0",
            "name": clean_name,
            "description": clean_desc,
            "timeframe": "1H",
            "warmupBars": 25,
            "defaultParams": {"fast_ema": 9, "slow_ema": 21, "atr_stop_mult": 1.5, "reward_r": 2.0},
            "paramSchema": {
                "fast_ema": {"type": "integer", "label": "Fast EMA", "default": 9, "min": 2, "max": 100},
                "slow_ema": {"type": "integer", "label": "Slow EMA", "default": 21, "min": 5, "max": 300},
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
        strat_js = (
            f"export const meta = {{ id: {json.dumps(clean_id)}, params: {{ fast_ema: 9, slow_ema: 21, atr_stop_mult: 1.5, reward_r: 2.0 }} }};\n\n"
            "export function onBar(state = {}, bar, index, bars, params = {}, ta = globalThis.ta) {\n"
            "  const causalBars = Array.isArray(bars) ? bars.slice(0, index + 1) : [];\n"
            "  if (causalBars.length < 25 || !ta) return null;\n"
            "  const p = { ...meta.params, ...params };\n"
            "  const fast = ta.ema(causalBars, p.fast_ema);\n"
            "  const slow = ta.ema(causalBars, p.slow_ema);\n"
            "  const atrVals = ta.atr(causalBars, 14);\n"
            "  const i = causalBars.length - 1;\n"
            "  if (fast[i] == null || slow[i] == null || fast[i - 1] == null || slow[i - 1] == null || atrVals[i] == null) return null;\n"
            "  if (fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) {\n"
            "    const stopDist = Math.max(atrVals[i] * p.atr_stop_mult, 1e-6);\n"
            "    return { action: 'enter_long', side: 'long', stop_price: bar.close - stopDist, target_price: bar.close + stopDist * p.reward_r, reason: 'ema_bull_cross' };\n"
            "  }\n"
            "  if (fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) {\n"
            "    const stopDist = Math.max(atrVals[i] * p.atr_stop_mult, 1e-6);\n"
            "    return { action: 'enter_short', side: 'short', stop_price: bar.close + stopDist, target_price: bar.close - stopDist * p.reward_r, reason: 'ema_bear_cross' };\n"
            "  }\n"
            "  return null;\n"
            "}\n"
        )
        plugin_py = (
            "from __future__ import annotations\n\n"
            "from typing import Any\n\n\n"
            "def _ema(vals: list[float], period: int) -> list[float | None]:\n"
            "    out: list[float | None] = [None] * len(vals)\n"
            "    if len(vals) < period:\n"
            "        return out\n"
            "    k = 2.0 / (period + 1)\n"
            "    prev = sum(vals[:period]) / period\n"
            "    out[period - 1] = prev\n"
            "    for i in range(period, len(vals)):\n"
            "        prev = vals[i] * k + prev * (1.0 - k)\n"
            "        out[i] = prev\n"
            "    return out\n\n\n"
            "def generate_signal(_ctx: Any, bar_window: list[dict[str, Any]], params: dict[str, Any] | None = None) -> dict[str, Any] | None:\n"
            "    if len(bar_window) < 25:\n"
            "        return None\n"
            "    p = params or {}\n"
            "    closes = [float(b['close']) for b in bar_window]\n"
            "    fast = _ema(closes, int(p.get('fast_ema', 9)))\n"
            "    slow = _ema(closes, int(p.get('slow_ema', 21)))\n"
            "    i = len(bar_window) - 1\n"
            "    if fast[i - 1] is None or slow[i - 1] is None or fast[i] is None or slow[i] is None:\n"
            "        return None\n"
            "    atr_est = sum(float(b['high']) - float(b['low']) for b in bar_window[-14:]) / 14.0\n"
            "    stop_dist = max(atr_est * float(p.get('atr_stop_mult', 1.5)), 1e-6)\n"
            "    if fast[i - 1] <= slow[i - 1] and fast[i] > slow[i]:\n"
            "        return {'action': 'enter_long', 'side': 'long', 'stop_price': closes[i] - stop_dist, 'target_price': closes[i] + stop_dist * float(p.get('reward_r', 2.0)), 'reason': 'ema_bull_cross'}\n"
            "    if fast[i - 1] >= slow[i - 1] and fast[i] < slow[i]:\n"
            "        return {'action': 'enter_short', 'side': 'short', 'stop_price': closes[i] + stop_dist, 'target_price': closes[i] - stop_dist * float(p.get('reward_r', 2.0)), 'reason': 'ema_bear_cross'}\n"
            "    return None\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_hook('strategy', {'id': " + json.dumps(clean_id) + ", 'generate_signal': generate_signal})\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["strategy.json"] = json.dumps(strat_spec, indent=2) + "\n"
        files["strategy.js"] = strat_js
        files["plugin.py"] = plugin_py

    elif raw_socket == "scanner":
        resolved_mode = "js_and_python"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["scanner"],
            "scanner_spec": "scanner.json",
            "entrypoint_ui": "scanner.js",
            "entrypoint_py": "plugin.py",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        scan_spec = {
            "schemaVersion": "1.0",
            "name": clean_name,
            "description": clean_desc,
            "timeframe": "1D",
            "lookbackBars": 60,
            "filters": [{"field": "close", "op": "gt", "compareField": "ema_20"}],
            "rankBy": {"field": "score", "order": "desc"},
            "defaultLimit": 100,
        }
        scan_js = (
            f"export const meta = {{ id: {json.dumps(clean_id)}, params: {{}} }};\n\n"
            "export function scoreSymbol(symbol, bars, _params = {}, ta = globalThis.ta) {\n"
            "  if (!Array.isArray(bars) || bars.length < 20) return null;\n"
            "  const n = bars.length;\n"
            "  const last = bars[n - 1];\n"
            "  const prev = bars[n - 2];\n"
            "  const ema20 = ta ? ta.ema(bars, 20)[n - 1] : last.close;\n"
            "  const changePct = prev.close ? ((last.close - prev.close) / prev.close) * 100 : 0;\n"
            "  const score = Number((changePct + (last.close > (ema20 || last.close) ? 10 : 0)).toFixed(2));\n"
            "  return { symbol, match: true, score, change_pct: Number(changePct.toFixed(2)), last_close: last.close, volume: last.volume || 0, signal_label: 'Trend' };\n"
            "}\n"
        )
        plugin_py = (
            "from __future__ import annotations\n\n"
            "from typing import Any\n\n\n"
            "def score_symbol(symbol: str, bars: list[dict[str, Any]], _params: dict[str, Any] | None = None) -> dict[str, Any] | None:\n"
            "    if len(bars) < 20:\n"
            "        return None\n"
            "    last = bars[-1]\n"
            "    prev = bars[-2]\n"
            "    c = float(last['close'])\n"
            "    pc = float(prev['close']) or 1.0\n"
            "    ema20 = sum(float(b['close']) for b in bars[-20:]) / 20.0\n"
            "    chg = ((c - pc) / pc) * 100.0\n"
            "    score = round(chg + (10.0 if c > ema20 else 0.0), 2)\n"
            "    return {'symbol': symbol, 'match': True, 'score': score, 'change_pct': round(chg, 2), 'last_close': c, 'volume': float(last.get('volume', 0.0)), 'signal_label': 'Trend'}\n\n\n"
            "def evaluate_scanner_batch(_ctx: Any, symbol_bars_map: dict[str, list[dict[str, Any]]], params: dict[str, Any] | None = None) -> list[dict[str, Any]]:\n"
            "    rows = [r for sym, sb in symbol_bars_map.items() if (r := score_symbol(sym, sb, params)) is not None]\n"
            "    rows.sort(key=lambda r: r['score'], reverse=True)\n"
            "    return rows\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_hook('scanner', {'id': " + json.dumps(clean_id) + ", 'score_symbol': score_symbol, 'evaluate_scanner_batch': evaluate_scanner_batch})\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["scanner.json"] = json.dumps(scan_spec, indent=2) + "\n"
        files["scanner.js"] = scan_js
        files["plugin.py"] = plugin_py

    elif raw_socket == "grader":
        resolved_mode = "js_and_python"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["grader"],
            "grader_spec": "grader.json",
            "entrypoint_ui": "grader.js",
            "entrypoint_py": "plugin.py",
            "permissions": ["read:ledger_readonly"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        grader_spec = {
            "schemaVersion": "1.0",
            "name": clean_name,
            "description": clean_desc,
            "autoTags": [{"tag_name": "Revenge Risk", "revenge_window_minutes": 15}],
            "gradingRubric": {
                "A+": {"require_followed_plan": True, "require_playbook_match": True, "max_violations": 0, "min_r_multiple": 1.0},
                "A": {"require_followed_plan": True, "max_violations": 0, "min_r_multiple": 0.0},
                "B": {"max_violations": 1, "min_r_multiple": -1.0},
                "C": {"default": True},
            },
            "taxLotMethod": "FIFO",
            "sessionGrouping": "ny_open",
        }
        grader_js = (
            f"export const meta = {{ id: {json.dumps(clean_id)}, params: {{ revenge_window_minutes: 15 }} }};\n\n"
            "export function gradeTrade(trade, contextTrades = [], _playbooks = [], params = {}) {\n"
            "  const winMin = Number(params.revenge_window_minutes || meta.params.revenge_window_minutes);\n"
            "  const scope = (t) => `${t.account_id ?? ''}|${Number(t.is_paper || 0)}|${t.backtest_session_id ?? ''}`;\n"
            "  const myScope = scope(trade);\n"
            "  const entryMs = Date.parse(trade.entry_time || '') || 0;\n"
            "  const tags = [];\n"
            "  const violations = [];\n"
            "  for (const prev of contextTrades) {\n"
            "    if (!prev || prev.id === trade.id || scope(prev) !== myScope) continue;\n"
            "    const exitMs = Date.parse(prev.exit_time || '') || 0;\n"
            "    if (Number(prev.r_multiple || 0) < 0 && entryMs > exitMs && (entryMs - exitMs) <= winMin * 60000) {\n"
            "      tags.push('Revenge Risk');\n"
            "      violations.push('rapid_reentry_after_loss');\n"
            "      break;\n"
            "    }\n"
            "  }\n"
            "  const r = Number(trade.r_multiple || 0);\n"
            "  const followed = Boolean(trade.followed_plan);\n"
            "  let grade = 'C';\n"
            "  if (followed && !violations.length && trade.playbook_id && r >= 1.0) grade = 'A+';\n"
            "  else if (followed && !violations.length && r >= 0) grade = 'A';\n"
            "  else if (violations.length <= 1 && r >= -1.0 && !tags.includes('Revenge Risk')) grade = 'B';\n"
            "  return { grade, tags, adherence_delta: violations.length ? -0.25 : 0.1, violations, notes: '' };\n"
            "}\n"
        )
        plugin_py = (
            "from __future__ import annotations\n\n"
            "from datetime import datetime\n"
            "from typing import Any\n\n\n"
            "def _parse_iso(ts: str) -> float:\n"
            "    if not ts:\n"
            "        return 0.0\n"
            "    return datetime.fromisoformat(str(ts).replace('Z', '+00:00')).timestamp()\n\n\n"
            "def grade_trade(_ctx: Any, trade: dict[str, Any], context_trades: list[dict[str, Any]], _playbooks: list[dict[str, Any]], params: dict[str, Any] | None = None) -> dict[str, Any]:\n"
            "    win_sec = float((params or {}).get('revenge_window_minutes', 15)) * 60.0\n"
            "    scope = lambda t: (t.get('account_id'), int(t.get('is_paper') or 0), str(t.get('backtest_session_id') or ''))\n"
            "    my_scope = scope(trade)\n"
            "    entry_ts = _parse_iso(str(trade.get('entry_time') or ''))\n"
            "    tags: list[str] = []\n"
            "    violations: list[str] = []\n"
            "    for prev in context_trades:\n"
            "        if not isinstance(prev, dict) or prev.get('id') == trade.get('id') or scope(prev) != my_scope:\n"
            "            continue\n"
            "        exit_ts = _parse_iso(str(prev.get('exit_time') or ''))\n"
            "        if float(prev.get('r_multiple') or 0.0) < 0.0 and 0.0 < (entry_ts - exit_ts) <= win_sec:\n"
            "            tags.append('Revenge Risk')\n"
            "            violations.append('rapid_reentry_after_loss')\n"
            "            break\n"
            "    r = float(trade.get('r_multiple') or 0.0)\n"
            "    followed = bool(trade.get('followed_plan', False))\n"
            "    if followed and not violations and trade.get('playbook_id') and r >= 1.0:\n"
            "        grade = 'A+'\n"
            "    elif followed and not violations and r >= 0.0:\n"
            "        grade = 'A'\n"
            "    elif len(violations) <= 1 and r >= -1.0 and 'Revenge Risk' not in tags:\n"
            "        grade = 'B'\n"
            "    else:\n"
            "        grade = 'C'\n"
            "    return {'grade': grade, 'tags': tags, 'adherence_delta': -0.25 if violations else 0.1, 'violations': violations, 'notes': ''}\n\n\n"
            "def register(ctx: Any) -> None:\n"
            "    ctx.register_hook('grader', {'id': " + json.dumps(clean_id) + ", 'grade_trade': grade_trade})\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["grader.json"] = json.dumps(grader_spec, indent=2) + "\n"
        files["grader.js"] = grader_js
        files["plugin.py"] = plugin_py

    elif raw_socket == "chart_tool":
        resolved_mode = "js"
        tool_id = clean_id.replace("-", "_")
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["chart_tool"],
            "chart_tool_spec": "chart_tool.json",
            "entrypoint_chart_tool": "chart_tool.js",
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        ct_spec = {
            "schemaVersion": "1.0",
            "toolId": tool_id,
            "label": clean_name[:60],
            "description": clean_desc,
            "anchorCount": 2,
            "geometryType": "risk_box",
            "defaultConfig": {"rMultiples": [1, 2], "riskColor": "#CE6D51", "rewardColor": "#6AB070"},
        }
        ct_js = (
            f"export const meta = {{ toolId: {json.dumps(tool_id)}, defaultConfig: {{ rMultiples: [1, 2], riskColor: '#CE6D51', rewardColor: '#6AB070' }} }};\n\n"
            "export function computePrimitives(drawing, bars, _helpers = {}) {\n"
            "  const empty = { lines: [], rects: [], polylines: [], labels: [], histogramBins: [] };\n"
            "  if (!drawing || !Array.isArray(drawing.anchors) || !drawing.anchors.length || !Array.isArray(bars) || !bars.length) return empty;\n"
            "  const firstT = Number(bars[0].time);\n"
            "  const lastT = Number(bars[bars.length - 1].time);\n"
            "  const a0 = drawing.anchors[0];\n"
            "  const a1 = drawing.anchors[1] || a0;\n"
            "  if (Number(a0.time) > lastT) return empty;\n"
            "  const t0 = Math.max(firstT, Number(a0.time));\n"
            "  const t1 = Math.max(t0, Math.min(lastT, Number(a1.time || lastT)));\n"
            "  const entry = Number(a0.price);\n"
            "  const stop = Number(a1.price);\n"
            "  const risk = Math.abs(entry - stop) || Math.max(entry * 0.005, 1e-4);\n"
            "  const dir = entry >= stop ? 1 : -1;\n"
            "  const cfg = { ...meta.defaultConfig, ...(drawing.config || {}) };\n"
            "  const rects = [{ t0, t1, p0: entry, p1: stop, fill: cfg.riskColor, alpha: 0.16 }];\n"
            "  const lines = [{ t0, t1, p0: entry, p1: entry, color: '#E5C983', width: 1.5 }];\n"
            "  const labels = [];\n"
            "  for (const r of (cfg.rMultiples || [1, 2])) {\n"
            "    const target = entry + dir * risk * Number(r);\n"
            "    lines.push({ t0, t1, p0: target, p1: target, color: cfg.rewardColor, width: 1, dashed: true });\n"
            "    labels.push({ time: t1, price: target, text: `${r}R`, color: cfg.rewardColor });\n"
            "  }\n"
            "  return { lines, rects, polylines: [], labels, histogramBins: [] };\n"
            "}\n"
        )
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["chart_tool.json"] = json.dumps(ct_spec, indent=2) + "\n"
        files["chart_tool.js"] = ct_js

    elif raw_socket == "pack":
        resolved_mode = "declarative"
        manifest = {
            "id": clean_id,
            "name": clean_name,
            "version": "1.0.0",
            "min_app_version": "1.0.0",
            "author": "Local Owner",
            "license": "MIT",
            "kind": "plugin",
            "tier": "declarative",
            "runtime": "declarative",
            "runs_on": "web_desktop",
            "slots": ["pack"],
            "pack_spec": "pack.json",
            "permissions": [],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
            "description": clean_desc,
        }
        pack_spec = {
            "schemaVersion": "1.0",
            "packId": clean_id,
            "name": clean_name,
            "description": clean_desc,
            "author": "Local Owner",
            "affiliate": {"code": "LOCAL30", "commissionPct": 30},
            "theme": {"appTheme": "black-obsidian", "chartAppearance": {"template_id": "obsidian-gold", "overrides": {"background": "#050507"}}},
            "layout": {"timeframe": "15m", "chartType": "candles", "indicators": ["ema-ribbon-study"], "rightDockTab": "objects", "showVolume": True, "logScale": False},
            "playbook": {"name": f"{clean_name} Playbook", "rules": ["Define invalidation level before entry.", "Cap single-trade risk at 1R."], "target_rr": 2.0, "max_risk_pct": 1.0},
        }
        files["manifest.json"] = json.dumps(manifest, indent=2) + "\n"
        files["pack.json"] = json.dumps(pack_spec, indent=2) + "\n"

    return {
        "ok": True,
        "read_only": True,
        "disk_writes": 0,
        "socket": raw_socket,
        "mode": resolved_mode,
        "plugin_id": clean_id,
        "target_dir_hint": f"plugins_local/{clean_id}",
        "files": files,
        "verify_command": f"python3 -m tradelocal_sdk test ./plugins_local/{clean_id} --json",
    }


class TradeLocalSdkMCPServer:
    """Strictly Read-Only MIT MCP Server for authoring, validating, and testing TradeLocal plugins."""

    def __init__(self, sdk_root: Path | str | None = None) -> None:
        self.sdk_root = (Path(sdk_root) if sdk_root is not None else DEFAULT_SDK_ROOT).resolve()

    # ------------------------------------------------------------------
    # 5 Read-Only Resources
    # ------------------------------------------------------------------
    def _list_resources(self) -> dict[str, Any]:
        return {
            "resources": [
                {
                    "uri": "sdk://sockets",
                    "name": "TradeLocal 2-Layer Architecture, 11 Sockets & Manifest Schema",
                    "description": "Probabilistic upstream Local Agents (agent) + 10 downstream Deterministic Plugin sockets (indicator, panel, data, broker, alert, strategy, scanner, grader, chart_tool, pack), aliases, and manifest.schema.json.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://ta-helpers",
                    "name": "Built-In MIT ctx.ta.* Helper Toolkit (15 Functions)",
                    "description": "Complete catalog of all 15 frozen zero-dependency technical analysis helpers available on ctx.ta and globalThis.ta.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://tet-data-contract",
                    "name": "OpenBB-V5 Style TET Data Provider Contract",
                    "description": "3-stage Transform-Extract-Transform (transform_query -> extract_raw -> normalize_records) Python data plugin contract with as_of_ts_utc anti-lookahead hygiene.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://declarative-panel-schema",
                    "name": "Declarative panel.json Schema & Safe Metric Tokens",
                    "description": "JSON Schema Draft 2020-12 for zero-JS declarative panels (panel.schema.json) plus all 16 deterministic metric tokens.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://agent-schema",
                    "name": "Declarative Local Agent Schema (agent.json) & 10 Read-Only Tools",
                    "description": "JSON Schema Draft 2020-12 for math-first Tier A Local Agents (agent.schema.json), 10 read-only tradelocal-mcp tools, R-Only privacy defaults, and bounded max_steps.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://socket-schemas",
                    "name": "Schemas for Alert, Strategy, Scanner, Grader, Chart Tool & Pack Sockets",
                    "description": "JSON Schema Draft 2020-12 specs for alert.json, strategy.json, scanner.json, grader.json, chart_tool.json, and zero-code pack.json.",
                    "mimeType": "application/json",
                },
                {
                    "uri": "sdk://compliance-rules",
                    "name": "Obsidian Safety Model & AST Compliance Guardrails",
                    "description": "Two-layer trust boundary, Restricted Mode, pure-JSON pack safety, anti-AI-washing rules, sandbox rules, network allowlist enforcement, and static/AST compliance checks.",
                    "mimeType": "application/json",
                },
            ]
        }

    def _load_schema_file(self, filename: str) -> dict[str, Any]:
        path = self.sdk_root / "schemas" / filename
        if path.is_file():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                return {}
        return {}

    def _read_resource(self, uri: str) -> dict[str, Any]:
        if uri == "sdk://sockets":
            payload: dict[str, Any] = {
                "uri": uri,
                "sdk_version": __version__,
                "canonical_sockets": list(CANONICAL_PLUGIN_SOCKETS),
                "slot_aliases": dict(SLOT_ALIASES),
                "legacy_v1_slots": list(PLUGIN_HOOK_SLOTS),
                "sockets": [
                    {
                        "socket": "indicator",
                        "runtime": "js",
                        "runs_on": "web_desktop",
                        "entrypoint": "entrypoint_indicator (e.g. indicator.js)",
                        "contract": "export const meta = {...}; export function compute(bars, params, ctx) -> { series, lines, zones, markers, summary }",
                        "reference": "plugins/ema-ribbon-study",
                    },
                    {
                        "socket": "panel",
                        "runtime": "js | declarative",
                        "runs_on": "web_desktop",
                        "entrypoint": "entrypoint_ui (panel.js) OR panel_spec (panel.json with tier='declarative', runtime='declarative')",
                        "contract": "JS: export function mount(container, ctx) | Declarative: pure JSON widgets validated against schemas/panel.schema.json",
                        "reference": "plugins/session-levels-lite, plugins/example-declarative-panel",
                    },
                    {
                        "socket": "data",
                        "runtime": "python",
                        "runs_on": "desktop",
                        "entrypoint": "entrypoint_py (plugin.py)",
                        "contract": "def register(ctx): ctx.register_hook('data', {transform_query, extract_raw, normalize_records, fetch_ohlcv}) or ctx.register_event_source(...)",
                        "reference": "plugins/example-tet-data-provider, plugins/tradelocal-news-calendar",
                    },
                    {
                        "socket": "broker",
                        "runtime": "python",
                        "runs_on": "desktop",
                        "entrypoint": "connector_spec (connector.json) + entrypoint_py (plugin.py)",
                        "contract": "127.0.0.1 loopback only, human-in-the-loop lifecycle callbacks, ai_execution=false",
                        "reference": "plugins/local-gateway-reference",
                    },
                    {
                        "socket": "alert",
                        "aliases": ["trigger"],
                        "runtime": "js | python | declarative",
                        "runs_on": "web_desktop",
                        "entrypoint": "alert_spec (alert.json) + optional alert.js (entrypoint_ui) / plugin.py (entrypoint_py)",
                        "contract": "evaluateAlert(payload, ta) / evaluate_alert(ctx, payload) -> { triggered, reason, price, metric_value, dedupe_key }",
                        "reference": "plugins/watchlist-ema-rsi-alert",
                    },
                    {
                        "socket": "strategy",
                        "runtime": "js | python",
                        "runs_on": "web_desktop",
                        "entrypoint": "strategy_spec (strategy.json) + strategy.js (entrypoint_ui) / plugin.py (entrypoint_py)",
                        "contract": "Causal zero-lookahead onBar(state, bar, index, bars, params, ta) / generate_signal(ctx, bar_window)",
                        "reference": "plugins/ema-crossover-atr-strategy",
                    },
                    {
                        "socket": "scanner",
                        "aliases": ["screener_rule"],
                        "runtime": "js | python | declarative",
                        "runs_on": "web_desktop",
                        "entrypoint": "scanner_spec (scanner.json) + optional scanner.js (entrypoint_ui) / plugin.py (entrypoint_py)",
                        "contract": "scoreSymbol(symbol, bars, params, ta) / evaluate_scanner_batch(ctx, symbol_bars_map, params)",
                        "reference": "plugins/momentum-regime-scanner",
                    },
                    {
                        "socket": "grader",
                        "aliases": ["journal_rule"],
                        "runtime": "js | python | declarative",
                        "runs_on": "web_desktop",
                        "entrypoint": "grader_spec (grader.json) + optional grader.js (entrypoint_ui) / plugin.py (entrypoint_py)",
                        "contract": "gradeTrade(trade, contextTrades, playbooks, params) / grade_trade(ctx, trade, context_trades, playbooks, params)",
                        "reference": "plugins/revenge-risk-and-grade-rule",
                    },
                    {
                        "socket": "chart_tool",
                        "runtime": "js",
                        "runs_on": "web_desktop",
                        "entrypoint": "chart_tool_spec (chart_tool.json) + entrypoint_chart_tool (chart_tool.js)",
                        "contract": "Pure computePrimitives(drawing, bars, { ta }) -> { lines, rects, polylines, labels, histogramBins }",
                        "reference": "plugins/multi-target-1r-and-avwap-tool",
                    },
                    {
                        "socket": "pack",
                        "runtime": "declarative",
                        "runs_on": "web_desktop",
                        "entrypoint": "pack_spec (pack.json ONLY — zero executable code)",
                        "contract": "Pure-JSON theme + layout + playbook + optional presets & affiliate code metadata. Restricted Mode ON safe.",
                        "reference": "plugins/obsidian-london-orb-pack",
                    },
                    {
                        "socket": "agent",
                        "kind": "agent",
                        "legacy_aliases": ["ai_pack", "ai_prompt_pack"],
                        "runtime": "declarative",
                        "runs_on": "desktop",
                        "entrypoint": "agent_spec (agent.json) — or legacy prompt_spec (prompts.json)",
                        "contract": "Math-first Tier A declarative Local Agent declaring allowlisted read-only tradelocal-mcp tools, sql_access='readonly_uri', privacy_mode_default=true, max_steps 1..6, and ai_execution=false.",
                        "reference": "agents/rule-auditor, agents/pre-market-prep, agents/thesis-premortem",
                    },
                ],
                "architecture_thesis": "Probabilistic upstream (Local Agents), deterministic downstream (Plugins). Agents think. Plugins compute. You pull the trigger.",
                "manifest_schema": self._load_schema_file("manifest.schema.json"),
            }
        elif uri == "sdk://ta-helpers":
            payload = {
                "uri": uri,
                "count": len(TA_HELPERS_CATALOG),
                "license": "MIT",
                "frozen": True,
                "available_on": ["ctx.ta", "globalThis.ta"],
                "helpers": TA_HELPERS_CATALOG,
            }
        elif uri == "sdk://tet-data-contract":
            payload = {
                "uri": uri,
                "contract": "tet_v1",
                "pattern": "OpenBB-V5 inspired Transform -> Extract -> Transform (TET)",
                "stages": [
                    {
                        "stage": 1,
                        "function": "transform_query(symbol, timeframe='1H', limit=120, *, as_of_ts_utc=None)",
                        "responsibility": "Validate symbol/timeframe/limit, clamp bounds, and canonicalize optional as_of_ts_utc to ISO-8601 UTC (YYYY-MM-DDTHH:MM:SSZ).",
                    },
                    {
                        "stage": 2,
                        "function": "extract_raw(query, ctx=None)",
                        "responsibility": "Fetch raw vendor payloads strictly via ctx.http_get(url) when network=true (exact allowed_hosts required) or return deterministic offline/cached rows.",
                    },
                    {
                        "stage": 3,
                        "function": "normalize_records(raw_records, query)",
                        "responsibility": "Map raw records into canonical TradeLocal OHLCV bars, enforce low <= min(open, close) <= max(open, close) <= high, deduplicate, sort ascending, and exclude any bar with ts_utc > query['as_of_ts_utc'].",
                    },
                ],
                "canonical_bar_fields": ["time", "ts_utc", "open", "high", "low", "close", "volume", "symbol", "timeframe", "provider", "as_of_ts_utc"],
                "anti_lookahead_rule": "When query['as_of_ts_utc'] is set, every emitted record MUST satisfy record['ts_utc'] <= query['as_of_ts_utc'].",
                "reference_plugin": "plugins/example-tet-data-provider",
            }
        elif uri == "sdk://declarative-panel-schema":
            payload = {
                "uri": uri,
                "manifest_fields": {
                    "tier": "declarative",
                    "runtime": "declarative",
                    "runs_on": "web_desktop",
                    "slots": ["panel"],
                    "panel_spec": "panel.json",
                    "network": False,
                    "ai_execution": False,
                },
                "runs_with_restricted_mode_on": True,
                "safe_metrics": sorted(DECLARATIVE_PANEL_METRICS),
                "widget_types": sorted(DECLARATIVE_PANEL_WIDGET_TYPES),
                "badge_operators": sorted(DECLARATIVE_PANEL_OPS),
                "bar_table_columns": sorted(DECLARATIVE_PANEL_COLUMNS),
                "schema": self._load_schema_file("panel.schema.json"),
                "reference_plugin": "plugins/example-declarative-panel",
            }
        elif uri == "sdk://agent-schema":
            payload = {
                "uri": uri,
                "architecture": "Probabilistic upstream (Local Agents) invoking strictly allowlisted read-only deterministic tools downstream.",
                "manifest_fields": {
                    "kind": "agent",
                    "tier": "declarative",
                    "runtime": "declarative",
                    "runs_on": "desktop",
                    "slots": ["agent"],
                    "agent_spec": "agent.json",
                    "sql_access": "readonly_uri",
                    "grounding_mode": "math_first",
                    "privacy_mode_default": True,
                    "max_steps": 3,
                    "writes_to": [],
                    "network": False,
                    "allowed_hosts": [],
                    "ai_execution": False,
                },
                "runs_with_restricted_mode_on": True,
                "allowed_readonly_tools": list(AGENT_READONLY_TOOLS),
                "output_schemas": sorted(AGENT_OUTPUT_SCHEMAS),
                "model_profiles": sorted(AGENT_MODEL_PROFILES),
                "allowed_write_targets": sorted(AGENT_ALLOWED_WRITE_TARGETS),
                "schema": self._load_schema_file("agent.schema.json"),
                "reference_agents": [
                    "agents/rule-auditor",
                    "agents/pre-market-prep",
                    "agents/thesis-premortem",
                ],
            }
        elif uri == "sdk://socket-schemas":
            payload = {
                "uri": uri,
                "schemas": {
                    "alert": self._load_schema_file("alert.schema.json"),
                    "strategy": self._load_schema_file("strategy.schema.json"),
                    "scanner": self._load_schema_file("scanner.schema.json"),
                    "grader": self._load_schema_file("grader.schema.json"),
                    "chart_tool": self._load_schema_file("chart_tool.schema.json"),
                    "pack": self._load_schema_file("pack.schema.json"),
                },
            }
        elif uri == "sdk://compliance-rules":
            payload = {
                "uri": uri,
                "safety_model": "Obsidian Two-Layer Trust Boundary",
                "tiers": {
                    "declarative": "Tier A pure JSON (panel.json, prompts.json, adapter.json). Zero executable code. Safe with Restricted Mode ON.",
                    "code": "Tier B code (Universal JS or Python 3.11+ stdlib). Community code plugins stay blocked while Restricted Mode is ON.",
                },
                "browser_sandboxing": {
                    "indicator": "Dedicated Web Worker with network globals locked down and hard timeout kill switch.",
                    "panel_js": "Opaque-origin sandboxed iframe (sandbox='allow-scripts', NO allow-same-origin, connect-src 'none') communicating via allowlisted postMessage RPC.",
                    "panel_declarative": "Zero script execution — rendered directly by host mountDeclarativePanelSafe() with strict HTML escaping.",
                },
                "mandatory_rules": [
                    "Set ai_execution: false in manifest.json (built-in AI stays strictly read-only).",
                    "Zero external pip dependencies — Python 3.11+ standard library only.",
                    "Never import core.* inside Python plugins — use only the passed ctx object.",
                    "Never make direct socket/urllib network calls — route all HTTPS calls through ctx.http_get() with exact hostnames in allowed_hosts (no wildcards).",
                    "Zero dynamic code evaluation, hidden dynamic imports, or large base64 blobs.",
                    "Zero order-placement API strings in walled analytical paths and zero hardcoded local user paths.",
                    "Declare required API keys in required_secrets (UPPER_SNAKE_CASE) and read them via ctx.get_secret().",
                ],
                "self_test_command": "python3 -m tradelocal_sdk test ./plugins_local/<plugin-id> --json",
            }
        else:
            raise _MCPRpcError(-32602, f"Unknown SDK MCP resource URI: {uri}")

        return {
            "contents": [
                {
                    "uri": uri,
                    "mimeType": "application/json",
                    "text": json.dumps(payload, indent=2),
                }
            ]
        }

    # ------------------------------------------------------------------
    # 4 Strictly Read-Only Tools
    # ------------------------------------------------------------------
    def _list_tools(self) -> dict[str, Any]:
        ro_ann = {
            "readOnlyHint": True,
            "destructiveHint": False,
            "idempotentHint": True,
            "openWorldHint": False,
        }
        return {
            "tools": [
                {
                    "name": "validate_plugin",
                    "description": "Run static manifest schema, declarative panel/adapter, and Python AST security checks on a plugin folder (read-only).",
                    "annotations": ro_ann,
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "plugin_path": {
                                "type": "string",
                                "description": "Path to a plugin directory containing manifest.json.",
                            }
                        },
                        "required": ["plugin_path"],
                    },
                },
                {
                    "name": "test_plugin",
                    "description": "Run end-to-end static validation plus live JS/Python/TET/declarative self-tests against fixture OHLCV bars (executes plugin code under sdk_root).",
                    "annotations": {
                        "readOnlyHint": False,
                        "destructiveHint": False,
                        "idempotentHint": True,
                        "openWorldHint": False,
                    },
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "plugin_path": {
                                "type": "string",
                                "description": "Path to a plugin directory containing manifest.json.",
                            }
                        },
                        "required": ["plugin_path"],
                    },
                },
                {
                    "name": "scaffold_plugin",
                    "description": "Return a clean, compliant in-memory starter plugin template ({files: {...}}) for any of the 5 sockets (indicator, panel JS or declarative, data TET, broker, ai_pack). Performs ZERO disk writes.",
                    "annotations": ro_ann,
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "socket": {
                                "type": "string",
                                "enum": [
                                    "indicator",
                                    "panel",
                                    "declarative_panel",
                                    "data",
                                    "broker",
                                    "alert",
                                    "trigger",
                                    "strategy",
                                    "scanner",
                                    "screener_rule",
                                    "grader",
                                    "journal_rule",
                                    "chart_tool",
                                    "pack",
                                    "agent",
                                    "ai_pack",
                                ],
                                "description": "Target TradeLocal socket across all 11 canonical sockets and aliases.",
                            },
                            "plugin_id": {
                                "type": "string",
                                "description": "Lowercase kebab-case plugin identifier (e.g. 'my-vwap-band').",
                            },
                            "name": {
                                "type": "string",
                                "description": "Human-readable display name for the plugin.",
                            },
                            "description": {
                                "type": "string",
                                "description": "Optional one-sentence plugin description.",
                                "default": "",
                            },
                            "mode": {
                                "type": "string",
                                "enum": ["js", "declarative"],
                                "description": "Optional mode for the 'panel' socket ('js' or 'declarative').",
                            },
                            "declarative": {
                                "type": "boolean",
                                "description": "When true for 'panel', emits a pure-JSON panel.json plugin instead of panel.js.",
                                "default": False,
                            },
                        },
                        "required": ["socket", "plugin_id", "name"],
                    },
                },
                {
                    "name": "list_reference_plugins",
                    "description": "List all bundled MIT reference plugins in tradelocal-sdk/plugins/ with their sockets, runtimes, and file layouts (read-only).",
                    "annotations": ro_ann,
                    "inputSchema": {
                        "type": "object",
                        "properties": {},
                    },
                },
            ]
        }

    def _resolve_confined_plugin_dir(self, plugin_path: str) -> Path:
        raw = str(plugin_path or "").strip()
        if not raw:
            raise ValueError("plugin_path is required.")
        root_resolved = self.sdk_root.resolve()
        candidate = Path(raw)
        target = candidate.resolve() if candidate.is_absolute() else (root_resolved / candidate).resolve()
        try:
            target.relative_to(root_resolved)
        except ValueError as exc:
            raise PermissionError(f"Plugin path must remain confined inside sdk_root: {raw}") from exc
        if not target.is_dir():
            raise FileNotFoundError(f"Plugin directory not found: {target.name}")
        return target

    def tool_validate_plugin(self, *, plugin_path: str) -> dict[str, Any]:
        target = self._resolve_confined_plugin_dir(plugin_path)
        res = run_validate_plugin(target)
        return {"ok": bool(res["passed"]), **res}

    def tool_test_plugin(self, *, plugin_path: str) -> dict[str, Any]:
        target = self._resolve_confined_plugin_dir(plugin_path)
        res = run_test_plugin(target)
        return {"ok": bool(res["passed"]), **res}

    def tool_scaffold_plugin(
        self,
        *,
        socket: str,
        plugin_id: str,
        name: str,
        description: str = "",
        declarative: bool = False,
        mode: str | None = None,
    ) -> dict[str, Any]:
        return _scaffold_files(
            socket=socket,
            plugin_id=plugin_id,
            name=name,
            description=description,
            declarative=declarative,
            mode=mode,
        )

    def _scan_reference_dir(self, folder_name: str) -> list[dict[str, Any]]:
        target_root = self.sdk_root / folder_name
        items: list[dict[str, Any]] = []
        if target_root.is_dir():
            for child in sorted(target_root.iterdir()):
                if not child.is_dir() or child.name.startswith("."):
                    continue
                mpath = child / "manifest.json"
                if not mpath.is_file():
                    continue
                try:
                    manifest = json.loads(mpath.read_text(encoding="utf-8"))
                except (json.JSONDecodeError, OSError):
                    continue
                files = sorted(
                    p.relative_to(child).as_posix()
                    for p in child.rglob("*")
                    if p.is_file() and p.name != ".DS_Store" and "__pycache__" not in p.parts
                )
                items.append(
                    {
                        "id": str(manifest.get("id") or child.name),
                        "name": str(manifest.get("name") or child.name),
                        "kind": str(manifest.get("kind") or ("agent" if folder_name == "agents" else "plugin")),
                        "version": str(manifest.get("version") or "1.0.0"),
                        "license": str(manifest.get("license") or "MIT"),
                        "tier": str(manifest.get("tier") or "declarative"),
                        "runtime": str(manifest.get("runtime") or ("declarative" if manifest.get("tier") == "declarative" else "python")),
                        "runs_on": str(manifest.get("runs_on") or "desktop"),
                        "slots": list(manifest.get("slots") or []),
                        "allowed_tools": list(manifest.get("allowed_tools") or []),
                        "network": bool(manifest.get("network", False)),
                        "allowed_hosts": list(manifest.get("allowed_hosts") or []),
                        "description": str(manifest.get("description") or ""),
                        "relative_path": f"{folder_name}/{child.name}",
                        "files": files,
                    }
                )
        return items

    def tool_list_reference_plugins(self) -> dict[str, Any]:
        plugins = self._scan_reference_dir("plugins")
        agents = self._scan_reference_dir("agents")
        return {
            "ok": True,
            "count": len(plugins),
            "plugins": plugins,
            "agent_count": len(agents),
            "agents": agents,
        }

    def _call_tool(self, name: str, arguments: dict[str, Any] | None) -> dict[str, Any]:
        args = arguments if isinstance(arguments, dict) else {}
        tool_map: dict[str, Any] = {
            "validate_plugin": lambda a: self.tool_validate_plugin(plugin_path=str(a.get("plugin_path") or "")),
            "test_plugin": lambda a: self.tool_test_plugin(plugin_path=str(a.get("plugin_path") or "")),
            "scaffold_plugin": lambda a: self.tool_scaffold_plugin(
                socket=str(a.get("socket") or ""),
                plugin_id=str(a.get("plugin_id") or ""),
                name=str(a.get("name") or ""),
                description=str(a.get("description") or ""),
                declarative=_to_bool(a.get("declarative"), False),
                mode=str(a["mode"]) if a.get("mode") is not None else None,
            ),
            "list_reference_plugins": lambda _a: self.tool_list_reference_plugins(),
        }
        handler = tool_map.get(name)
        if handler is None:
            raise _MCPRpcError(-32602, f"Unknown SDK MCP tool: {name}")
        try:
            res = handler(args)
            return {
                "content": [{"type": "text", "text": json.dumps(res, indent=2)}],
                "structuredContent": res,
                "isError": False,
            }
        except Exception as exc:
            err_payload = {"ok": False, "error": str(exc)}
            return {
                "content": [{"type": "text", "text": json.dumps(err_payload, indent=2)}],
                "structuredContent": err_payload,
                "isError": True,
            }

    # ------------------------------------------------------------------
    # 3 Authoring Prompts
    # ------------------------------------------------------------------
    def _list_prompts(self) -> dict[str, Any]:
        return {
            "prompts": [
                {
                    "name": "create-indicator-plugin",
                    "description": "One-shot guide for building a Universal JS chart indicator plugin using ctx.ta.* helpers.",
                    "arguments": [
                        {"name": "plugin_id", "description": "Kebab-case plugin id (e.g. 'vwap-band-study').", "required": False},
                        {"name": "goal", "description": "Indicator math and visual overlay requirements.", "required": False},
                    ],
                },
                {
                    "name": "create-declarative-panel",
                    "description": "One-shot guide for building a zero-JS pure-JSON declarative panel.json plugin safe under Restricted Mode ON.",
                    "arguments": [
                        {"name": "plugin_id", "description": "Kebab-case plugin id (e.g. 'volatility-snapshot').", "required": False},
                        {"name": "goal", "description": "Metrics, threshold badges, and checklist callouts to render.", "required": False},
                    ],
                },
                {
                    "name": "create-tet-data-plugin",
                    "description": "One-shot guide for building an OpenBB-V5 style TET Python data provider with strict as_of_ts_utc anti-lookahead hygiene.",
                    "arguments": [
                        {"name": "plugin_id", "description": "Kebab-case plugin id (e.g. 'custom-ohlcv-feed').", "required": False},
                        {"name": "goal", "description": "Target data source and normalization requirements.", "required": False},
                        {"name": "allowed_host", "description": "Optional exact HTTPS hostname if network=true.", "required": False},
                    ],
                },
                {
                    "name": "create-local-agent",
                    "description": "One-shot guide for building a bounded Tier A declarative Local Agent (agent.json) invoking strictly allowlisted read-only tradelocal-mcp tools.",
                    "arguments": [
                        {"name": "plugin_id", "description": "Kebab-case agent id (e.g. 'weekly-review-agent').", "required": False},
                        {"name": "goal", "description": "Analytical audit, prep, or pre-mortem focus.", "required": False},
                    ],
                },
            ]
        }

    def _get_prompt(self, name: str, arguments: dict[str, Any] | None) -> dict[str, Any]:
        args = arguments if isinstance(arguments, dict) else {}

        if name == "create-indicator-plugin":
            pid = str(args.get("plugin_id") or "custom-indicator").strip()
            goal = str(args.get("goal") or "Build a clean Universal JS chart overlay using ctx.ta helpers").strip()
            text = (
                f"Create a Universal JS TradeLocal.ai `indicator` plugin with id `{pid}`.\n"
                f"Goal: {goal}\n\n"
                "Workflow:\n"
                "1. Read resources `sdk://sockets`, `sdk://ta-helpers`, and `sdk://compliance-rules`.\n"
                f"2. Call `scaffold_plugin` with `socket='indicator'`, `plugin_id='{pid}'` to inspect the exact starter layout.\n"
                "3. Implement `export const meta = {...}` and `export function compute(bars, params, ctx)` using ONLY the frozen `ctx.ta.*` toolkit (`sma`, `ema`, `rma`, `rsi`, `atr`, `macd`, `bollinger`, `vwap`, `supertrend`, `stdev`, `highest`, `lowest`, `crossover`, `crossunder`, `prev`).\n"
                "4. Keep `network: false`, `ai_execution: false`, `runs_on: 'web_desktop'`, and zero external imports so the indicator runs cleanly inside the Web Worker sandbox.\n"
                f"5. Verify with `test_plugin` until `passed: true` on 120 fixture bars."
            )
            return {
                "description": "Universal JS indicator authoring workflow with ctx.ta.* helpers.",
                "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
            }

        if name == "create-declarative-panel":
            pid = str(args.get("plugin_id") or "custom-declarative-panel").strip()
            goal = str(args.get("goal") or "Build a zero-JS side panel showing trend, volatility, and regime badges").strip()
            text = (
                f"Create a pure-JSON Declarative Panel plugin for TradeLocal.ai with id `{pid}`.\n"
                f"Goal: {goal}\n\n"
                "Workflow:\n"
                "1. Read resource `sdk://declarative-panel-schema` to inspect `panel.schema.json` and all 16 allowed metric tokens.\n"
                f"2. Call `scaffold_plugin` with `socket='panel'`, `declarative=true`, `plugin_id='{pid}'`.\n"
                "3. Configure `manifest.json` with `tier: 'declarative'`, `runtime: 'declarative'`, `runs_on: 'web_desktop'`, `slots: ['panel']`, `panel_spec: 'panel.json'`, `network: false`, `ai_execution: false`.\n"
                "4. Compose `panel.json` using up to 3 items per `kpi_row`, plus `badge_strip`, `metric_list`, `bar_table`, and plain-text `callout` widgets.\n"
                "5. Verify with `validate_plugin` and `test_plugin` until `passed: true`."
            )
            return {
                "description": "Zero-JS declarative panel.json authoring workflow.",
                "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
            }

        if name == "create-tet-data-plugin":
            pid = str(args.get("plugin_id") or "custom-tet-data").strip()
            goal = str(args.get("goal") or "Build a clean-room TET OHLCV data provider plugin").strip()
            host = str(args.get("allowed_host") or "").strip()
            net_note = (
                f"Set `network: true` and exact `allowed_hosts: ['{host}']`, routing every HTTPS call strictly through `ctx.http_get(url)`."
                if host
                else "Keep `network: false` and `allowed_hosts: []` for offline-first deterministic/mockable testing."
            )
            text = (
                f"Create an OpenBB-V5 style TET Python `data` provider plugin for TradeLocal.ai with id `{pid}`.\n"
                f"Goal: {goal}\n\n"
                "Workflow:\n"
                "1. Read resources `sdk://tet-data-contract` and `sdk://compliance-rules`.\n"
                f"2. Call `scaffold_plugin` with `socket='data'`, `plugin_id='{pid}'` and inspect `plugins/example-tet-data-provider/plugin.py`.\n"
                "3. Implement the 3 TET stages cleanly in Python 3.11+ stdlib only (zero pip installs, zero `core.*` imports): `transform_query`, `extract_raw`, and `normalize_records`.\n"
                "4. Enforce strict `as_of_ts_utc` anti-lookahead filtering (`bar['ts_utc'] <= query['as_of_ts_utc']`), OHLC bounds clamping, deduplication, and chronological ascending sort.\n"
                f"5. Network policy: {net_note}\n"
                "6. Verify with `test_plugin` until `passed: true` and the TET anti-lookahead check passes."
            )
            return {
                "description": "OpenBB-V5 style TET data provider authoring workflow.",
                "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
            }

        if name == "create-local-agent":
            pid = str(args.get("plugin_id") or "custom-local-agent").strip()
            goal = str(args.get("goal") or "Build a math-first read-only Local Agent grounded in local SQLite metrics").strip()
            text = (
                f"Create a Tier A declarative TradeLocal.ai Local Agent (`kind: 'agent'`, `slots: ['agent']`) with id `{pid}`.\n"
                f"Goal: {goal}\n\n"
                "Workflow:\n"
                "1. Read resources `sdk://agent-schema`, `sdk://sockets`, and `sdk://compliance-rules`.\n"
                f"2. Call `scaffold_plugin` with `socket='agent'`, `plugin_id='{pid}'` to inspect the exact starter layout.\n"
                "3. Bind ONLY read-only deterministic tools from the 10 allowlisted `tradelocal-mcp` tools (`allowed_tools` in manifest.json MUST match every tool in agent.json).\n"
                "4. Keep `grounding_mode: 'math_first'`, `sql_access: 'readonly_uri'`, `privacy_mode_default: true` (R-Only), `max_steps` between 1 and 6, `writes_to: []`, `network: false`, and `ai_execution: false`.\n"
                "5. Verify with `test_plugin` until `passed: true` and the math-first + R-Only privacy dry-run passes."
            )
            return {
                "description": "Math-first Tier A declarative Local Agent authoring workflow.",
                "messages": [{"role": "user", "content": {"type": "text", "text": text}}],
            }

        raise _MCPRpcError(-32602, f"Unknown SDK MCP prompt: {name}")

    # ------------------------------------------------------------------
    # JSON-RPC 2.0 Dispatcher
    # ------------------------------------------------------------------
    def handle_message(self, msg: dict[str, Any]) -> dict[str, Any] | None:
        """Process a single parsed JSON-RPC 2.0 request or notification deterministically."""
        if not isinstance(msg, dict):
            return _jsonrpc_error(None, -32600, "Invalid Request: expected JSON object.")

        msg_id = msg.get("id")
        is_notification = "id" not in msg
        method = msg.get("method")
        if not isinstance(method, str) or not method.strip():
            if is_notification:
                return None
            return _jsonrpc_error(msg_id, -32600, "Invalid Request: missing method string.")

        params = msg.get("params")
        if params is None:
            params = {}
        elif not isinstance(params, dict):
            if is_notification:
                return None
            return _jsonrpc_error(msg_id, -32602, "Invalid params: expected JSON object.")

        if method.startswith("notifications/"):
            return None

        try:
            if method == "initialize":
                req_ver = str(params.get("protocolVersion") or "").strip()
                proto_ver = req_ver if req_ver in SUPPORTED_PROTOCOL_VERSIONS else DEFAULT_PROTOCOL_VERSION
                result: Any = {
                    "protocolVersion": proto_ver,
                    "capabilities": {
                        "resources": {"subscribe": False, "listChanged": False},
                        "tools": {"listChanged": False},
                        "prompts": {"listChanged": False},
                    },
                    "serverInfo": {
                        "name": "tradelocal-sdk-mcp",
                        "version": __version__,
                    },
                    "instructions": (
                        "TradeLocal Plugin SDK Read-Only MCP Server (MIT). Use sdk:// resources, "
                        "scaffold_plugin (in-memory only), validate_plugin, and test_plugin to author "
                        "compliant TradeLocal.ai plugins across all 11 canonical sockets."
                    ),
                }
            elif method == "ping":
                result = {}
            elif method == "resources/list":
                result = self._list_resources()
            elif method == "resources/read":
                uri = str(params.get("uri") or "").strip()
                if not uri:
                    raise _MCPRpcError(-32602, "Missing required param: 'uri'.")
                result = self._read_resource(uri)
            elif method == "tools/list":
                result = self._list_tools()
            elif method == "tools/call":
                tool_name = str(params.get("name") or "").strip()
                if not tool_name:
                    raise _MCPRpcError(-32602, "Missing required param: 'name'.")
                result = self._call_tool(tool_name, params.get("arguments"))
            elif method == "prompts/list":
                result = self._list_prompts()
            elif method == "prompts/get":
                prompt_name = str(params.get("name") or "").strip()
                if not prompt_name:
                    raise _MCPRpcError(-32602, "Missing required param: 'name'.")
                result = self._get_prompt(prompt_name, params.get("arguments"))
            else:
                raise _MCPRpcError(-32601, f"Method not found: {method}")
        except _MCPRpcError as exc:
            if is_notification:
                return None
            return _jsonrpc_error(msg_id, exc.code, exc.message, exc.data)
        except Exception as exc:
            if is_notification:
                return None
            return _jsonrpc_error(msg_id, -32603, f"Internal error: {exc}")

        if is_notification:
            return None
        return _jsonrpc_result(msg_id, result)


def serve_sdk_mcp_stdio(
    *,
    sdk_root: Path | str | None = None,
    stdin: BinaryIO | None = None,
    stdout: BinaryIO | None = None,
) -> int:
    """Serve read-only SDK MCP JSON-RPC 2.0 requests over stdio (Content-Length or NDJSON)."""
    in_stream = stdin if stdin is not None else sys.stdin.buffer
    out_stream = stdout if stdout is not None else sys.stdout.buffer
    server = TradeLocalSdkMCPServer(sdk_root=sdk_root)

    while True:
        try:
            msg, framing = read_mcp_message(in_stream)
        except _MCPParseError as exc:
            write_mcp_message(out_stream, _jsonrpc_error(None, -32700, f"Parse error: {exc}"), framing="ndjson")
            continue

        if framing == "eof" or msg is None:
            break

        if isinstance(msg, list):
            batch_out: list[dict[str, Any]] = []
            for item in msg:
                resp = server.handle_message(item)
                if resp is not None:
                    batch_out.append(resp)
            if batch_out:
                write_mcp_message(out_stream, batch_out, framing=framing)
            continue

        resp = server.handle_message(msg)
        if resp is not None:
            write_mcp_message(out_stream, resp, framing=framing)

    return 0
