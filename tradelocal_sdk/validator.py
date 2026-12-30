#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Standalone pure-stdlib validator for TradeLocal SDK v1.1 (Deterministic Plugins & Local Agents)."""

from __future__ import annotations

import argparse
import ast
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
import re
from typing import Any


def _join(*parts: str) -> str:
    return "".join(parts)


PLUGIN_HOOK_SLOTS: tuple[str, ...] = (
    "broker_csv_adapter",
    "data_provider",
    "chart_study",
    "screener_rule",
    "ai_pack",
    "ai_prompt_pack",
    "workspace_panel",
    "event_source",
    "broker_connector",
)

CANONICAL_PLUGIN_SOCKETS: tuple[str, ...] = (
    "indicator",
    "panel",
    "data",
    "broker",
    "alert",
    "strategy",
    "scanner",
    "grader",
    "chart_tool",
    "pack",
    "agent",
)

SLOT_ALIASES: dict[str, str] = {
    "chart_study": "indicator",
    "workspace_panel": "panel",
    "data_provider": "data",
    "event_source": "data",
    "broker_connector": "broker",
    "broker_csv_adapter": "broker",
    "ai_pack": "agent",
    "ai_prompt_pack": "agent",
    "trigger": "alert",
    "screener_rule": "scanner",
    "journal_rule": "grader",
}

AGENT_SLOTS: frozenset[str] = frozenset({"agent", "ai_pack", "ai_prompt_pack"})
ALLOWED_MANIFEST_SLOTS: frozenset[str] = (
    frozenset(PLUGIN_HOOK_SLOTS) | frozenset(CANONICAL_PLUGIN_SOCKETS) | frozenset(SLOT_ALIASES.keys())
)
FORBIDDEN_DECLARATIVE_SUFFIXES: frozenset[str] = frozenset({".py", ".js", ".mjs", ".ts", ".html"})


def normalize_socket_slot(slot: str) -> str:
    s = str(slot or "").strip().lower()
    return SLOT_ALIASES.get(s, s)
PLUGIN_KINDS: frozenset[str] = frozenset({"plugin", "agent"})
PLUGIN_TIERS: frozenset[str] = frozenset({"declarative", "code"})
PLUGIN_RUNTIMES: frozenset[str] = frozenset({"declarative", "js", "python"})
PLUGIN_RUNS_ON: frozenset[str] = frozenset({"web_desktop", "desktop"})
PLUGIN_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}$")
SNAKE_ID_RE = re.compile(r"^[a-z][a-z0-9_]{1,62}$")
PLACEHOLDER_AS_RE = re.compile(r"^[a-z][a-z0-9_]{1,48}$")
TEMPLATE_PLACEHOLDER_RE = re.compile(r"\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$")
SECRET_KEY_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,63}$")
SKIP_DIRS: frozenset[str] = frozenset({".git", "__pycache__", ".pytest_cache", "data"})
TEXT_SUFFIXES: frozenset[str] = frozenset({".py", ".js", ".json", ".md", ".txt", ".yml", ".yaml"})

# Exact 10 read-only deterministic tools exposed by tradelocal-mcp
AGENT_READONLY_TOOLS: tuple[str, ...] = (
    "query_trading_db",
    "get_performance_report",
    "run_monte_carlo_stress_test",
    "get_trade_context",
    "search_journal_notes",
    "get_market_bars",
    "get_catalyst_events",
    "get_account_risk_status",
    "audit_strategy_lookahead",
    "validate_plugin_manifest",
)
AGENT_READONLY_TOOL_SET: frozenset[str] = frozenset(AGENT_READONLY_TOOLS)
AGENT_SQL_ACCESS_MODES: frozenset[str] = frozenset({"none", "readonly_uri"})
AGENT_GROUNDING_MODES: frozenset[str] = frozenset({"math_first"})
AGENT_MODEL_PROFILES: frozenset[str] = frozenset({"8gb_q4", "16gb_q4", "32gb_q4", "any_local", "optional_burst"})
AGENT_OUTPUT_SCHEMAS: frozenset[str] = frozenset({"audit_report", "checklist", "pre_mortem", "json_tags"})
AGENT_ALLOWED_WRITE_TARGETS: frozenset[str] = frozenset({"suggested_tags", "agent_notes"})
AGENT_RUNTIME_PLACEHOLDERS: frozenset[str] = frozenset(
    {"symbol", "timeframe", "days", "filing_excerpts", "user_note", "account_label"}
)
AGENT_FORBIDDEN_PROMPT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("agent_buy_sell_directive", re.compile(r"\b(?:issue|generate|output)\s+(?:buy|sell)\s+(?:signals?|alerts?|calls?)\b", re.IGNORECASE)),
    ("agent_auto_trade_directive", re.compile(r"\b(?:place|submit|execute)\s+(?:live\s+)?(?:orders?|trades?)\s+automatically\b", re.IGNORECASE)),
    ("agent_guaranteed_return", re.compile(r"\bguarantee[sd]?\s+(?:profits?|returns?|payouts?)\b", re.IGNORECASE)),
)

DECLARATIVE_PANEL_METRICS: frozenset[str] = frozenset(
    {
        "last_close",
        "bar_count",
        "session_high",
        "session_low",
        "session_range_pct",
        "atr_14",
        "rsi_14",
        "ema_20",
        "ema_50",
        "above_ema_20",
        "vwap",
        "dist_vwap_pct",
        "win_rate_pct",
        "profit_factor",
        "expectancy_r",
        "trade_count",
    }
)
DECLARATIVE_PANEL_WIDGET_TYPES: frozenset[str] = frozenset(
    {"kpi_row", "metric_list", "bar_table", "badge_strip", "callout", "checklist", "calculator"}
)
DECLARATIVE_PANEL_OPS: frozenset[str] = frozenset({"gt", "lt", "gte", "lte", "eq", "ne"})
DECLARATIVE_PANEL_FORMATS: frozenset[str] = frozenset(
    {"price", "pct", "signed_pct", "number", "int", "r", "bool"}
)
DECLARATIVE_PANEL_TONES: frozenset[str] = frozenset({"auto", "pos", "neg", "warn", "neutral"})
DECLARATIVE_PANEL_BADGE_TONES: frozenset[str] = frozenset({"pos", "neg", "warn", "neutral"})
DECLARATIVE_PANEL_COLUMNS: frozenset[str] = frozenset({"time", "open", "high", "low", "close", "volume"})
_PANEL_UNSAFE_HTML_RE = re.compile(r"<\s*script\b|javascript\s*:", re.IGNORECASE)

ALERT_RULE_TYPES: frozenset[str] = frozenset(
    {"price_cross", "indicator_cross", "rsi_threshold", "atr_breakout", "volume_spike", "custom_formula"}
)
ALERT_TIMEFRAMES: frozenset[str] = frozenset({"1m", "5m", "15m", "1H", "4H", "1D"})
ALERT_CHANNELS: frozenset[str] = frozenset({"desktop", "discord", "telegram", "slack", "ntfy", "webhook"})
ALERT_DIRECTIONS: frozenset[str] = frozenset({"above", "below", "cross_over", "cross_under"})
ALERT_WEBHOOK_TEMPLATE_VARS: frozenset[str] = frozenset(
    {
        "event_type",
        "ticker",
        "symbol",
        "timeframe",
        "interval",
        "price",
        "qty",
        "rule_name",
        "message",
        "timenow",
        "time",
        "ts",
        "ts_utc",
        "idempotency_key",
        "mode",
        "strategy.id",
        "strategy.name",
        "strategy.position_size",
        "strategy.order.action",
        "strategy.order.contracts",
        "strategy.order.price",
        "strategy.order.stop_loss",
        "strategy.order.take_profit",
        "strategy.order.comment",
    }
)
ALERT_WEBHOOK_HMAC_HEADER_RE = re.compile(r"^[A-Za-z0-9-]+$")
ALERT_WEBHOOK_PLACEHOLDER_RE = re.compile(r"\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}|\{([A-Za-z][A-Za-z0-9_.-]*)\}")

STRATEGY_SIZING_MODES: frozenset[str] = frozenset({"risk_r", "percent_equity", "fixed_qty"})
STRATEGY_PARAM_TYPES: frozenset[str] = frozenset({"integer", "number", "boolean", "string"})

SCANNER_TIMEFRAMES: frozenset[str] = frozenset({"1D", "4H", "1H", "15m"})
SCANNER_FIELDS: frozenset[str] = frozenset(
    {"close", "volume", "dollar_volume", "change_pct", "rsi_14", "ema_20", "ema_50", "sma_200", "atr_pct", "range_pos_20"}
)
SCANNER_RANK_FIELDS: frozenset[str] = SCANNER_FIELDS | frozenset({"score"})

GRADER_TAX_LOT_METHODS: frozenset[str] = frozenset({"FIFO", "LIFO", "HIFO"})
GRADER_SESSION_BUCKETS: frozenset[str] = frozenset({"ny_open", "london", "asia", "after_hours", "custom"})
GRADER_GRADE_TIERS: tuple[str, ...] = ("A+", "A", "B", "C")

CHART_TOOL_GEOMETRY_TYPES: frozenset[str] = frozenset(
    {"risk_box", "anchored_curve", "profile_histogram", "channel_zones", "custom_primitives"}
)

PACK_APP_THEMES: frozenset[str] = frozenset({"black-obsidian", "tradelocal-dark", "tradelocal-light"})
PACK_CHART_TIMEFRAMES: frozenset[str] = frozenset({"1m", "5m", "15m", "1H", "4H", "1D", "1W"})
PACK_CHART_TYPES: frozenset[str] = frozenset({"candles", "hollow", "bars", "line", "area"})
PACK_CHART_COLOR_KEYS: frozenset[str] = frozenset(
    {
        "background",
        "candleUp",
        "candleDown",
        "candleUpWick",
        "candleDownWick",
        "lineColor",
        "areaTopColor",
        "areaBottomColor",
        "volumeUp",
        "volumeDown",
        "grid",
        "crosshair",
        "axisLabel",
        "axisLine",
        "axisLabelBackground",
        "text",
        "textSecondary",
    }
)
PACK_CHART_BOOL_KEYS: frozenset[str] = frozenset({"gridVisible", "lastPriceLineVisible", "lastPriceLabelVisible"})
PACK_SAFE_COLOR_RE = re.compile(
    r"^(?:#[0-9A-Fa-f]{6}|#[0-9A-Fa-f]{8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$"
)
PACK_AFFILIATE_CODE_RE = re.compile(r"^[a-zA-Z0-9_-]{2,32}$")

OBFUSCATION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("obfuscation_dyn_exec", re.compile(_join(r"\b(?:ev", r"al|ex", r"ec|comp", r"ile)\s*\("))),
    ("obfuscation_dunder_import", re.compile(_join(r"__imp", r"ort__\s*\("))),
    ("large_b64_blob", re.compile(r"[A-Za-z0-9+/]{400,}={0,2}")),
)

AUTOMATED_EXECUTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("walled_order_placement_snake", re.compile(_join(r"\b(?:place|submit|send|create|modify|cancel)", r"_order\b"), re.IGNORECASE)),
    ("walled_order_placement_camel", re.compile(_join(r"\b(?:place|submit|send|create|modify|cancel)", r"Order\b"))),
    ("walled_order_liquidation", re.compile(_join(r"\b(?:liquidate", r"_(?:position|account)|flatten_all)\b"), re.IGNORECASE)),
    ("live_broker_coming_soon", re.compile(_join(r"coming_", r"soon.*broker|broker_catalog"), re.IGNORECASE)),
)

CLEANROOM_LEAK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("cleanroom_local_user_path", re.compile(r"(?:/Users/[A-Za-z0-9._-]+/|C:\\\\Users\\\\[A-Za-z0-9._-]+\\\\)")),
)

_RAW_NET_CALLS: frozenset[str] = frozenset(
    {
        _join("url", "open"),
        _join("create_", "connection"),
        _join("HTTP", "Connection"),
        _join("HTTPS", "Connection"),
    }
)


@dataclass(frozen=True)
class ValidationFinding:
    category: str
    rule: str
    file: str
    line: int
    excerpt: str


def _call_name(node: ast.Call) -> str:
    if isinstance(node.func, ast.Name):
        return node.func.id
    if isinstance(node.func, ast.Attribute):
        return node.func.attr
    return ""


def validate_manifest(manifest: dict[str, Any], *, plugin_dir: Path | None = None) -> dict[str, Any]:
    """Validate manifest.json strictly against Plugin SDK v1 rules."""
    if not isinstance(manifest, dict):
        raise ValueError("manifest.json must be a JSON object.")

    required = ("id", "name", "version", "min_app_version", "author", "license", "tier", "slots")
    for field_name in required:
        if field_name not in manifest:
            raise ValueError(f"Missing required manifest field: {field_name!r}")

    pid = str(manifest["id"]).strip()
    if not PLUGIN_ID_RE.match(pid):
        raise ValueError(f"Invalid plugin id {pid!r} (must be lowercase kebab-case).")

    version = str(manifest["version"]).strip()
    if not SEMVER_RE.match(version):
        raise ValueError(f"Invalid version {version!r} (expected semver like 1.0.0).")

    tier = str(manifest["tier"]).strip().lower()
    if tier not in PLUGIN_TIERS:
        raise ValueError(f"Invalid tier {tier!r} (expected 'declarative' or 'code').")

    slots = manifest["slots"]
    if not isinstance(slots, list) or not slots:
        raise ValueError("'slots' must be a non-empty list of hook names.")
    norm_slots: list[str] = []
    for s in slots:
        sname = str(s).strip()
        if sname not in ALLOWED_MANIFEST_SLOTS:
            raise ValueError(f"Unsupported hook slot {sname!r}.")
        if sname not in norm_slots:
            norm_slots.append(sname)

    if manifest.get("ai_execution", False) is not False:
        raise ValueError("Plugin policy violation: 'ai_execution' must be false.")

    has_agent_slot = any(s in AGENT_SLOTS for s in norm_slots)
    has_canonical_agent = "agent" in norm_slots
    raw_kind = manifest.get("kind")
    if raw_kind is not None:
        kind = str(raw_kind).strip().lower()
        if kind not in PLUGIN_KINDS:
            raise ValueError(f"Invalid kind {raw_kind!r} (expected 'plugin' or 'agent').")
        if kind == "agent" and not has_agent_slot:
            raise ValueError(
                "AI-washing violation: 'kind': 'agent' requires slot 'agent' (or legacy 'ai_pack'). "
                "Deterministic utilities must declare 'kind': 'plugin'."
            )
        if kind == "plugin" and has_canonical_agent:
            raise ValueError("Slot 'agent' requires 'kind': 'agent' (not 'plugin').")
    else:
        kind = "agent" if has_agent_slot else "plugin"

    network_flag = bool(manifest.get("network", False))
    allowed_hosts_raw = manifest.get("allowed_hosts", [])
    if not isinstance(allowed_hosts_raw, list):
        raise ValueError("'allowed_hosts' must be a list of hostnames.")
    allowed_hosts: list[str] = []
    for h in allowed_hosts_raw:
        host = str(h).strip().lower()
        if not host:
            continue
        if "*" in host or "://" in host or "/" in host:
            raise ValueError(f"Invalid allowed_host {h!r} (use exact hostname only).")
        allowed_hosts.append(host)
    if network_flag and not allowed_hosts:
        raise ValueError("Plugins with 'network': true must declare exact 'allowed_hosts'.")

    required_secrets_raw = manifest.get("required_secrets", [])
    if not isinstance(required_secrets_raw, list):
        raise ValueError("'required_secrets' must be a list of secret key names.")
    for sk in required_secrets_raw:
        skey = str(sk).strip().upper()
        if skey and not SECRET_KEY_RE.match(skey):
            raise ValueError(f"Invalid required_secret key name {sk!r}.")

    entry_py = manifest.get("entrypoint_py")
    entry_ui = manifest.get("entrypoint_ui")
    entry_ind = manifest.get("entrypoint_indicator")
    entry_ct = manifest.get("entrypoint_chart_tool")
    canonical_slots = [normalize_socket_slot(s) for s in norm_slots]
    is_pack = "pack" in canonical_slots

    if is_pack:
        if tier != "declarative":
            raise ValueError("Pack plugins must declare 'tier': 'declarative'.")
        raw_rt = str(manifest.get("runtime") or "").strip().lower()
        if raw_rt != "declarative":
            raise ValueError("Pack plugins must declare 'runtime': 'declarative'.")
        if network_flag:
            raise ValueError("Pack plugins must declare 'network': false.")
        if entry_py or entry_ui or entry_ind or entry_ct:
            raise ValueError("Pack plugins may not define any executable entrypoint_* fields.")
        if not manifest.get("pack_spec"):
            raise ValueError("Pack plugins must declare 'pack_spec' (e.g. 'pack.json').")

    if tier == "declarative" and (entry_py or entry_ui or entry_ind or entry_ct):
        raise ValueError(
            "Tier A declarative plugins may not define 'entrypoint_py', 'entrypoint_ui', "
            "'entrypoint_indicator', or 'entrypoint_chart_tool'."
        )
    if tier == "declarative" and ("panel" in canonical_slots) and not manifest.get("panel_spec"):
        raise ValueError("Declarative panel plugins must declare 'panel_spec' (e.g. 'panel.json').")
    if tier == "declarative" and has_canonical_agent and not manifest.get("agent_spec"):
        raise ValueError("Declarative agent manifests must declare 'agent_spec' (e.g. 'agent.json').")
    if tier == "code" and not entry_py and not entry_ui and not entry_ind and not entry_ct:
        raise ValueError(
            "Tier B code plugins must define 'entrypoint_py', 'entrypoint_ui', "
            "'entrypoint_indicator', and/or 'entrypoint_chart_tool'."
        )
    if "chart_tool" in canonical_slots and tier == "code":
        if not entry_ct:
            raise ValueError("Code chart_tool plugins must declare 'entrypoint_chart_tool' (e.g. 'chart_tool.js').")
        if str(entry_ct).strip().lower().endswith(".mjs"):
            raise ValueError("'entrypoint_chart_tool' must use a '.js' extension (not '.mjs').")

    allowed_tools: list[str] = []
    max_steps: int | None = None
    privacy_mode_default: bool = True
    is_strict_agent = has_canonical_agent or bool(manifest.get("agent_spec"))
    if is_strict_agent or "allowed_tools" in manifest:
        raw_tools = manifest.get("allowed_tools")
        if is_strict_agent and (not isinstance(raw_tools, list) or not raw_tools):
            raise ValueError("Local Agent manifests must declare a non-empty 'allowed_tools' list of read-only MCP tools.")
        if raw_tools is not None:
            if not isinstance(raw_tools, list):
                raise ValueError("'allowed_tools' must be a list of read-only tool names.")
            for tool_name in raw_tools:
                t = str(tool_name).strip()
                if t not in AGENT_READONLY_TOOL_SET:
                    raise ValueError(
                        f"Disallowed or unknown agent tool {tool_name!r}. "
                        f"Allowed read-only tools: {', '.join(AGENT_READONLY_TOOLS)}."
                    )
                if t not in allowed_tools:
                    allowed_tools.append(t)

    if is_strict_agent or "sql_access" in manifest:
        sql_access = str(manifest.get("sql_access") or "").strip().lower()
        if is_strict_agent and sql_access != "readonly_uri":
            raise ValueError("Local Agent manifests must declare 'sql_access': 'readonly_uri'.")
        if sql_access and sql_access not in AGENT_SQL_ACCESS_MODES:
            raise ValueError(f"Invalid sql_access {manifest.get('sql_access')!r} (expected 'none' or 'readonly_uri').")

    if is_strict_agent or "grounding_mode" in manifest:
        grounding_mode = str(manifest.get("grounding_mode") or "").strip().lower()
        if grounding_mode not in AGENT_GROUNDING_MODES:
            raise ValueError("Local Agent manifests must declare 'grounding_mode': 'math_first'.")

    if is_strict_agent or "max_steps" in manifest:
        raw_steps = manifest.get("max_steps")
        if isinstance(raw_steps, bool) or not isinstance(raw_steps, int) or raw_steps < 1 or raw_steps > 6:
            raise ValueError("Local Agent manifests must declare integer 'max_steps' between 1 and 6.")
        max_steps = raw_steps

    if "writes_to" in manifest:
        raw_writes = manifest.get("writes_to")
        if not isinstance(raw_writes, list):
            raise ValueError("'writes_to' must be a list (default: []).")
        for target_name in raw_writes:
            wt = str(target_name).strip()
            if wt not in AGENT_ALLOWED_WRITE_TARGETS:
                raise ValueError(
                    f"Forbidden writes_to target {target_name!r}. Direct ledger/order mutation is forbidden; "
                    f"only human-Apply targets {sorted(AGENT_ALLOWED_WRITE_TARGETS)} are permitted."
                )

    if "privacy_mode_default" in manifest:
        if not isinstance(manifest["privacy_mode_default"], bool):
            raise ValueError("'privacy_mode_default' must be a boolean.")
        privacy_mode_default = bool(manifest["privacy_mode_default"])

    if manifest.get("model_profile") is not None:
        mp = str(manifest["model_profile"]).strip().lower()
        if mp not in AGENT_MODEL_PROFILES:
            raise ValueError(f"Invalid model_profile {manifest['model_profile']!r}.")

    if manifest.get("output_schema") is not None:
        oschema = str(manifest["output_schema"]).strip().lower()
        if oschema not in AGENT_OUTPUT_SCHEMAS:
            raise ValueError(f"Invalid output_schema {manifest['output_schema']!r}.")

    if manifest.get("runtime") is not None and str(manifest["runtime"]).strip().lower() not in PLUGIN_RUNTIMES:
        raise ValueError(f"Invalid runtime {manifest['runtime']!r}.")
    if manifest.get("runs_on") is not None and str(manifest["runs_on"]).strip().lower() not in PLUGIN_RUNS_ON:
        raise ValueError(f"Invalid runs_on {manifest['runs_on']!r}.")

    if plugin_dir is not None:
        base = plugin_dir.resolve()
        for key in (
            "entrypoint_py",
            "entrypoint_ui",
            "entrypoint_indicator",
            "entrypoint_chart_tool",
            "adapter_spec",
            "prompt_spec",
            "panel_spec",
            "agent_spec",
            "model_spec",
            "study_spec",
            "screener_spec",
            "connector_spec",
            "alert_spec",
            "strategy_spec",
            "scanner_spec",
            "grader_spec",
            "chart_tool_spec",
            "pack_spec",
        ):
            rel_val = manifest.get(key)
            if not rel_val:
                continue
            target = (base / str(rel_val)).resolve()
            try:
                target.relative_to(base)
            except ValueError as exc:
                raise ValueError(f"Manifest path escapes plugin folder: {rel_val!r}") from exc
            if not target.exists():
                raise ValueError(f"Manifest references missing file: {rel_val!r}")

    runtime_norm = str(manifest.get("runtime") or ("declarative" if tier == "declarative" else "")).strip().lower()
    restricted_mode_safe = bool(tier == "declarative" and runtime_norm == "declarative" and not network_flag)

    summary: dict[str, Any] = {
        "id": pid,
        "version": version,
        "kind": kind,
        "tier": tier,
        "slots": norm_slots,
        "canonical_slots": canonical_slots,
        "network": network_flag,
        "allowed_hosts": allowed_hosts,
        "ai_execution": False,
        "restricted_mode_safe": restricted_mode_safe,
    }
    if is_strict_agent:
        summary["allowed_tools"] = allowed_tools
        summary["max_steps"] = max_steps
        summary["privacy_mode_default"] = privacy_mode_default
    return summary


def _scan_adapter_spec(spec_path: Path, rel_path: str) -> list[ValidationFinding]:
    findings: list[ValidationFinding] = []
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        return [ValidationFinding("adapter_spec", "invalid_adapter_json", rel_path, 1, str(exc)[:160])]
    if not isinstance(spec, dict):
        return [ValidationFinding("adapter_spec", "invalid_adapter_json", rel_path, 1, "adapter.json must be an object.")]
    for key in ("format", "broker_key", "display_name"):
        if not spec.get(key):
            findings.append(ValidationFinding("adapter_spec", "missing_adapter_field", rel_path, 1, f"Missing {key!r}"))
    return findings


def validate_panel_spec(spec: Any, *, rel_path: str = "panel.json") -> list[ValidationFinding]:
    """Validate a pure-JSON declarative panel specification against panel.schema.json rules."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("panel_spec", "invalid_panel_json", rel_path, 1, "panel.json must be a JSON object.")]

    def _check_safe_text(val: Any, field_label: str) -> None:
        if isinstance(val, str) and _PANEL_UNSAFE_HTML_RE.search(val):
            findings.append(
                ValidationFinding(
                    "panel_safety",
                    "unsafe_panel_markup",
                    rel_path,
                    1,
                    f"Field {field_label!r} contains disallowed script/URI markup.",
                )
            )

    title = spec.get("title")
    if not isinstance(title, str) or not title.strip():
        findings.append(ValidationFinding("panel_spec", "missing_panel_title", rel_path, 1, "panel.json requires a non-empty 'title'."))
    else:
        _check_safe_text(title, "title")
    if "subtitle" in spec and spec["subtitle"] is not None:
        if not isinstance(spec["subtitle"], str):
            findings.append(ValidationFinding("panel_spec", "invalid_panel_subtitle", rel_path, 1, "'subtitle' must be a string."))
        else:
            _check_safe_text(spec["subtitle"], "subtitle")

    widgets = spec.get("widgets")
    if not isinstance(widgets, list) or not widgets:
        findings.append(ValidationFinding("panel_spec", "missing_panel_widgets", rel_path, 1, "panel.json requires a non-empty 'widgets' array."))
        return findings
    if len(widgets) > 24:
        findings.append(ValidationFinding("panel_spec", "too_many_widgets", rel_path, 1, f"At most 24 widgets permitted (got {len(widgets)})."))

    for idx, w in enumerate(widgets):
        prefix = f"widgets[{idx}]"
        if not isinstance(w, dict):
            findings.append(ValidationFinding("panel_spec", "invalid_widget", rel_path, 1, f"{prefix} must be an object."))
            continue
        wtype = str(w.get("type") or "").strip()
        if wtype not in DECLARATIVE_PANEL_WIDGET_TYPES:
            findings.append(ValidationFinding("panel_spec", "unknown_widget_type", rel_path, 1, f"{prefix}: unsupported widget type {wtype!r}."))
            continue
        if "title" in w and w["title"] is not None:
            _check_safe_text(w["title"], f"{prefix}.title")

        if wtype in {"kpi_row", "metric_list"}:
            items = w.get("items")
            max_items = 3 if wtype == "kpi_row" else 16
            if not isinstance(items, list) or not items:
                findings.append(ValidationFinding("panel_spec", "invalid_widget_items", rel_path, 1, f"{prefix}: '{wtype}' requires non-empty 'items'."))
                continue
            if len(items) > max_items:
                findings.append(
                    ValidationFinding(
                        "panel_spec",
                        "too_many_widget_items",
                        rel_path,
                        1,
                        f"{prefix}: '{wtype}' allows at most {max_items} items (got {len(items)}).",
                    )
                )
            for j, item in enumerate(items):
                if not isinstance(item, dict):
                    findings.append(ValidationFinding("panel_spec", "invalid_metric_item", rel_path, 1, f"{prefix}.items[{j}] must be an object."))
                    continue
                lbl = item.get("label")
                metric = str(item.get("metric") or "").strip()
                if not isinstance(lbl, str) or not lbl.strip():
                    findings.append(ValidationFinding("panel_spec", "missing_metric_label", rel_path, 1, f"{prefix}.items[{j}] missing 'label'."))
                else:
                    _check_safe_text(lbl, f"{prefix}.items[{j}].label")
                if metric not in DECLARATIVE_PANEL_METRICS:
                    findings.append(
                        ValidationFinding(
                            "panel_spec",
                            "unknown_metric_token",
                            rel_path,
                            1,
                            f"{prefix}.items[{j}]: unsupported metric token {metric!r}.",
                        )
                    )
                fmt = item.get("format")
                if fmt is not None and str(fmt) not in DECLARATIVE_PANEL_FORMATS:
                    findings.append(ValidationFinding("panel_spec", "invalid_metric_format", rel_path, 1, f"{prefix}.items[{j}]: invalid format {fmt!r}."))
                tone = item.get("tone")
                if tone is not None and str(tone) not in DECLARATIVE_PANEL_TONES:
                    findings.append(ValidationFinding("panel_spec", "invalid_metric_tone", rel_path, 1, f"{prefix}.items[{j}]: invalid tone {tone!r}."))

        elif wtype == "bar_table":
            lim = w.get("limit", 5)
            if isinstance(lim, bool) or not isinstance(lim, int) or lim < 1 or lim > 50:
                findings.append(ValidationFinding("panel_spec", "invalid_bar_table_limit", rel_path, 1, f"{prefix}: 'limit' must be an integer between 1 and 50."))
            cols = w.get("columns")
            if cols is not None:
                if not isinstance(cols, list) or not cols:
                    findings.append(ValidationFinding("panel_spec", "invalid_bar_table_columns", rel_path, 1, f"{prefix}: 'columns' must be a non-empty list."))
                else:
                    for col in cols:
                        if str(col) not in DECLARATIVE_PANEL_COLUMNS:
                            findings.append(ValidationFinding("panel_spec", "unknown_bar_table_column", rel_path, 1, f"{prefix}: unsupported column {col!r}."))

        elif wtype == "badge_strip":
            badges = w.get("badges")
            if not isinstance(badges, list) or not badges or len(badges) > 12:
                findings.append(ValidationFinding("panel_spec", "invalid_badge_strip", rel_path, 1, f"{prefix}: 'badges' must have 1..12 items."))
                continue
            for j, b in enumerate(badges):
                if not isinstance(b, dict):
                    findings.append(ValidationFinding("panel_spec", "invalid_badge_item", rel_path, 1, f"{prefix}.badges[{j}] must be an object."))
                    continue
                metric = str(b.get("metric") or "").strip()
                op = str(b.get("op") or "").strip()
                lbl = b.get("label")
                val = b.get("value")
                tone = b.get("tone", "neutral")
                if metric not in DECLARATIVE_PANEL_METRICS:
                    findings.append(ValidationFinding("panel_spec", "unknown_metric_token", rel_path, 1, f"{prefix}.badges[{j}]: unsupported metric {metric!r}."))
                if op not in DECLARATIVE_PANEL_OPS:
                    findings.append(ValidationFinding("panel_spec", "invalid_badge_op", rel_path, 1, f"{prefix}.badges[{j}]: unsupported op {op!r}."))
                if not isinstance(val, (int, float, bool)):
                    findings.append(ValidationFinding("panel_spec", "invalid_badge_value", rel_path, 1, f"{prefix}.badges[{j}]: 'value' must be number or boolean."))
                if not isinstance(lbl, str) or not lbl.strip():
                    findings.append(ValidationFinding("panel_spec", "missing_badge_label", rel_path, 1, f"{prefix}.badges[{j}] missing 'label'."))
                else:
                    _check_safe_text(lbl, f"{prefix}.badges[{j}].label")
                if "when_false_label" in b and b["when_false_label"] is not None:
                    _check_safe_text(b["when_false_label"], f"{prefix}.badges[{j}].when_false_label")
                if str(tone) not in DECLARATIVE_PANEL_BADGE_TONES:
                    findings.append(ValidationFinding("panel_spec", "invalid_badge_tone", rel_path, 1, f"{prefix}.badges[{j}]: invalid tone {tone!r}."))

        elif wtype == "callout":
            text = w.get("text")
            if not isinstance(text, str) or not text.strip():
                findings.append(ValidationFinding("panel_spec", "missing_callout_text", rel_path, 1, f"{prefix}: 'callout' requires non-empty 'text'."))
            else:
                _check_safe_text(text, f"{prefix}.text")
            tone = w.get("tone", "neutral")
            if str(tone) not in DECLARATIVE_PANEL_BADGE_TONES:
                findings.append(ValidationFinding("panel_spec", "invalid_callout_tone", rel_path, 1, f"{prefix}: invalid tone {tone!r}."))

        elif wtype == "checklist":
            items = w.get("items")
            if not isinstance(items, list) or not items or len(items) > 16:
                findings.append(ValidationFinding("panel_spec", "invalid_checklist_items", rel_path, 1, f"{prefix}: 'checklist' must have 1..16 items."))
                continue
            for j, item in enumerate(items):
                if not isinstance(item, dict):
                    findings.append(ValidationFinding("panel_spec", "invalid_checklist_item", rel_path, 1, f"{prefix}.items[{j}] must be an object."))
                    continue
                lbl = item.get("label")
                if not isinstance(lbl, str) or not lbl.strip():
                    findings.append(ValidationFinding("panel_spec", "missing_checklist_label", rel_path, 1, f"{prefix}.items[{j}] missing 'label'."))
                else:
                    _check_safe_text(lbl, f"{prefix}.items[{j}].label")
                if "id" in item and item["id"] is not None:
                    if not isinstance(item["id"], str) or not item["id"].strip() or len(item["id"]) > 48:
                        findings.append(ValidationFinding("panel_spec", "invalid_checklist_id", rel_path, 1, f"{prefix}.items[{j}] has invalid 'id'."))
                    else:
                        _check_safe_text(item["id"], f"{prefix}.items[{j}].id")
                if "metric" in item and item["metric"] is not None:
                    m = str(item["metric"]).strip()
                    if m not in DECLARATIVE_PANEL_METRICS:
                        findings.append(ValidationFinding("panel_spec", "unknown_metric_token", rel_path, 1, f"{prefix}.items[{j}]: unsupported metric {m!r}."))
                    op = str(item.get("op") or "").strip()
                    if op not in DECLARATIVE_PANEL_OPS:
                        findings.append(ValidationFinding("panel_spec", "invalid_checklist_op", rel_path, 1, f"{prefix}.items[{j}]: metric-linked checklist item requires valid 'op'."))
                    if not isinstance(item.get("value"), (int, float, bool)):
                        findings.append(ValidationFinding("panel_spec", "invalid_checklist_value", rel_path, 1, f"{prefix}.items[{j}]: metric-linked checklist item requires numeric/boolean 'value'."))
                if "default_checked" in item and not isinstance(item["default_checked"], bool):
                    findings.append(ValidationFinding("panel_spec", "invalid_checklist_default", rel_path, 1, f"{prefix}.items[{j}]: 'default_checked' must be boolean."))

        elif wtype == "calculator":
            for num_key, min_val, allow_zero in (
                ("account_size", 0.0, False),
                ("risk_pct", 0.0, False),
                ("entry", 0.0, True),
                ("stop", 0.0, True),
                ("multiplier", 0.0, False),
            ):
                if num_key in w and w[num_key] is not None:
                    v = w[num_key]
                    if isinstance(v, bool) or not isinstance(v, (int, float)):
                        findings.append(ValidationFinding("panel_spec", "invalid_calculator_number", rel_path, 1, f"{prefix}.{num_key} must be a number."))
                    elif (v < min_val) or (not allow_zero and v <= min_val):
                        findings.append(ValidationFinding("panel_spec", "invalid_calculator_range", rel_path, 1, f"{prefix}.{num_key} out of valid range."))
            if "risk_pct" in w and isinstance(w["risk_pct"], (int, float)) and not isinstance(w["risk_pct"], bool) and w["risk_pct"] > 100:
                findings.append(ValidationFinding("panel_spec", "invalid_calculator_range", rel_path, 1, f"{prefix}.risk_pct must be <= 100."))
            if "unit_label" in w and w["unit_label"] is not None:
                ul = w["unit_label"]
                if not isinstance(ul, str) or not ul.strip() or len(ul) > 24:
                    findings.append(ValidationFinding("panel_spec", "invalid_calculator_unit_label", rel_path, 1, f"{prefix}.unit_label must be 1..24 chars."))
                else:
                    _check_safe_text(ul, f"{prefix}.unit_label")

    return findings


def _scan_panel_spec(spec_path: Path, rel_path: str) -> list[ValidationFinding]:
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        return [ValidationFinding("panel_spec", "invalid_panel_json", rel_path, 1, str(exc)[:160])]
    return validate_panel_spec(spec, rel_path=rel_path)


def validate_agent_spec(
    spec: Any,
    *,
    manifest: dict[str, Any] | None = None,
    rel_path: str = "agent.json",
) -> list[ValidationFinding]:
    """Validate a Tier A declarative Local Agent specification against agent.schema.json rules."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("agent_spec", "invalid_agent_json", rel_path, 1, "agent.json must be a JSON object.")]

    def _check_safe_prompt_text(val: Any, field_label: str) -> None:
        if not isinstance(val, str):
            return
        if _PANEL_UNSAFE_HTML_RE.search(val):
            findings.append(
                ValidationFinding(
                    "agent_safety",
                    "unsafe_agent_markup",
                    rel_path,
                    1,
                    f"Field {field_label!r} contains disallowed script/URI markup.",
                )
            )
        for rule_name, regex in AGENT_FORBIDDEN_PROMPT_PATTERNS:
            if regex.search(val):
                findings.append(
                    ValidationFinding(
                        "agent_safety",
                        rule_name,
                        rel_path,
                        1,
                        f"Field {field_label!r} violates read-only educational agent boundary.",
                    )
                )

    if spec.get("schema_version") != "1.0":
        findings.append(ValidationFinding("agent_spec", "invalid_schema_version", rel_path, 1, "agent.json requires 'schema_version': '1.0'."))

    aid = str(spec.get("id") or "").strip()
    if not PLUGIN_ID_RE.match(aid):
        findings.append(ValidationFinding("agent_spec", "invalid_agent_id", rel_path, 1, f"Invalid agent id {aid!r}."))
    elif isinstance(manifest, dict) and manifest.get("id") and aid != str(manifest["id"]).strip():
        findings.append(
            ValidationFinding(
                "agent_spec",
                "agent_id_mismatch",
                rel_path,
                1,
                f"agent.json id {aid!r} does not match manifest.json id {manifest['id']!r}.",
            )
        )

    for req_str, min_len in (("title", 1), ("purpose", 10), ("compliance_notice", 20), ("system_prompt", 40)):
        val = spec.get(req_str)
        if not isinstance(val, str) or len(val.strip()) < min_len:
            findings.append(
                ValidationFinding(
                    "agent_spec",
                    f"missing_or_short_{req_str}",
                    rel_path,
                    1,
                    f"agent.json requires '{req_str}' (min {min_len} chars).",
                )
            )
        else:
            _check_safe_prompt_text(val, req_str)

    if str(spec.get("grounding_mode", "math_first")).strip().lower() != "math_first":
        findings.append(ValidationFinding("agent_spec", "invalid_grounding_mode", rel_path, 1, "agent.json requires 'grounding_mode': 'math_first'."))

    if "privacy_mode_default" in spec and not isinstance(spec["privacy_mode_default"], bool):
        findings.append(ValidationFinding("agent_spec", "invalid_privacy_mode_default", rel_path, 1, "'privacy_mode_default' must be a boolean."))

    if "recommended_model_profile" in spec:
        mp = str(spec["recommended_model_profile"] or "").strip().lower()
        if mp not in AGENT_MODEL_PROFILES:
            findings.append(ValidationFinding("agent_spec", "invalid_model_profile", rel_path, 1, f"Unsupported recommended_model_profile {mp!r}."))

    manifest_allowed_tools = (
        {str(t).strip() for t in (manifest.get("allowed_tools") or [])}
        if isinstance(manifest, dict) and isinstance(manifest.get("allowed_tools"), list)
        else None
    )

    tools = spec.get("tools")
    declared_as_keys: set[str] = set()
    if not isinstance(tools, list) or not tools or len(tools) > 10:
        findings.append(ValidationFinding("agent_spec", "invalid_agent_tools", rel_path, 1, "agent.json requires 1..10 deterministic tool bindings."))
    else:
        for idx, binding in enumerate(tools):
            prefix = f"tools[{idx}]"
            if not isinstance(binding, dict):
                findings.append(ValidationFinding("agent_spec", "invalid_tool_binding", rel_path, 1, f"{prefix} must be an object."))
                continue
            tname = str(binding.get("tool") or "").strip()
            as_key = str(binding.get("as") or "").strip()
            if tname not in AGENT_READONLY_TOOL_SET:
                findings.append(
                    ValidationFinding(
                        "agent_safety",
                        "disallowed_agent_tool",
                        rel_path,
                        1,
                        f"{prefix}: tool {tname!r} is not in the 10 read-only tradelocal-mcp tools.",
                    )
                )
            elif manifest_allowed_tools is not None and tname not in manifest_allowed_tools:
                findings.append(
                    ValidationFinding(
                        "agent_safety",
                        "undeclared_agent_tool",
                        rel_path,
                        1,
                        f"{prefix}: tool {tname!r} is missing from manifest.json allowed_tools.",
                    )
                )
            if not PLACEHOLDER_AS_RE.match(as_key):
                findings.append(
                    ValidationFinding(
                        "agent_spec",
                        "invalid_tool_placeholder_key",
                        rel_path,
                        1,
                        f"{prefix}: 'as' key {as_key!r} must be lowercase snake_case.",
                    )
                )
            elif as_key in declared_as_keys:
                findings.append(ValidationFinding("agent_spec", "duplicate_tool_placeholder_key", rel_path, 1, f"{prefix}: duplicate 'as' key {as_key!r}."))
            else:
                declared_as_keys.add(as_key)
            if "args" in binding and not isinstance(binding["args"], dict):
                findings.append(ValidationFinding("agent_spec", "invalid_tool_args", rel_path, 1, f"{prefix}: 'args' must be an object."))

    modes = spec.get("modes")
    seen_mode_ids: set[str] = set()
    if not isinstance(modes, list) or not modes or len(modes) > 6:
        findings.append(ValidationFinding("agent_spec", "invalid_agent_modes", rel_path, 1, "agent.json requires 1..6 run modes."))
    else:
        for idx, mode in enumerate(modes):
            prefix = f"modes[{idx}]"
            if not isinstance(mode, dict):
                findings.append(ValidationFinding("agent_spec", "invalid_agent_mode", rel_path, 1, f"{prefix} must be an object."))
                continue
            mid = str(mode.get("id") or "").strip()
            if not SNAKE_ID_RE.match(mid):
                findings.append(ValidationFinding("agent_spec", "invalid_mode_id", rel_path, 1, f"{prefix}: invalid snake_case id {mid!r}."))
            elif mid in seen_mode_ids:
                findings.append(ValidationFinding("agent_spec", "duplicate_mode_id", rel_path, 1, f"{prefix}: duplicate mode id {mid!r}."))
            else:
                seen_mode_ids.add(mid)
            for mfield, min_len in (("title", 1), ("description", 1), ("user_template", 20)):
                mval = mode.get(mfield)
                if not isinstance(mval, str) or len(mval.strip()) < min_len:
                    findings.append(ValidationFinding("agent_spec", f"invalid_mode_{mfield}", rel_path, 1, f"{prefix}: missing/short '{mfield}'."))
                else:
                    _check_safe_prompt_text(mval, f"{prefix}.{mfield}")
            if "max_words" in mode:
                mw = mode["max_words"]
                if isinstance(mw, bool) or not isinstance(mw, int) or mw < 40 or mw > 1200:
                    findings.append(ValidationFinding("agent_spec", "invalid_mode_max_words", rel_path, 1, f"{prefix}: 'max_words' must be int 40..1200."))
            tmpl = mode.get("user_template")
            if isinstance(tmpl, str) and declared_as_keys:
                used_tokens = set(TEMPLATE_PLACEHOLDER_RE.findall(tmpl))
                if not (used_tokens & declared_as_keys):
                    findings.append(
                        ValidationFinding(
                            "agent_spec",
                            "ungrounded_mode_template",
                            rel_path,
                            1,
                            f"{prefix}: user_template must inject at least one declared deterministic tool placeholder.",
                        )
                    )
                unknown_tokens = sorted(used_tokens - declared_as_keys - AGENT_RUNTIME_PLACEHOLDERS)
                if unknown_tokens:
                    findings.append(
                        ValidationFinding(
                            "agent_spec",
                            "unknown_template_placeholder",
                            rel_path,
                            1,
                            f"{prefix}: undeclared placeholders {unknown_tokens}.",
                        )
                    )

    contract = spec.get("output_contract")
    if not isinstance(contract, dict):
        findings.append(ValidationFinding("agent_spec", "missing_output_contract", rel_path, 1, "agent.json requires 'output_contract'."))
    else:
        ctype = str(contract.get("type") or "").strip().lower()
        if ctype not in AGENT_OUTPUT_SCHEMAS:
            findings.append(ValidationFinding("agent_spec", "invalid_output_contract_type", rel_path, 1, f"Unsupported output_contract.type {ctype!r}."))
        elif isinstance(manifest, dict) and manifest.get("output_schema") and ctype != str(manifest["output_schema"]).strip().lower():
            findings.append(
                ValidationFinding(
                    "agent_spec",
                    "output_schema_mismatch",
                    rel_path,
                    1,
                    f"output_contract.type {ctype!r} does not match manifest output_schema {manifest['output_schema']!r}.",
                )
            )
        if contract.get("must_cite_only_supplied_data") is not True:
            findings.append(ValidationFinding("agent_safety", "missing_grounding_contract", rel_path, 1, "output_contract.must_cite_only_supplied_data must be true."))
        if contract.get("allow_trade_recommendations") is not False:
            findings.append(ValidationFinding("agent_safety", "trade_recommendations_not_disabled", rel_path, 1, "output_contract.allow_trade_recommendations must be false."))
        if contract.get("allow_order_execution") is not False:
            findings.append(ValidationFinding("agent_safety", "order_execution_not_disabled", rel_path, 1, "output_contract.allow_order_execution must be false."))
        secs = contract.get("required_sections")
        if not isinstance(secs, list) or not secs or len(secs) > 8 or any(not isinstance(s, str) or not s.strip() for s in secs):
            findings.append(ValidationFinding("agent_spec", "invalid_required_sections", rel_path, 1, "output_contract.required_sections must contain 1..8 non-empty strings."))

    return findings


def _scan_agent_spec(spec_path: Path, rel_path: str, manifest: dict[str, Any] | None = None) -> list[ValidationFinding]:
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        return [ValidationFinding("agent_spec", "invalid_agent_json", rel_path, 1, str(exc)[:160])]
    return validate_agent_spec(spec, manifest=manifest, rel_path=rel_path)


def _walk_unsafe_markup(obj: Any, category: str, rule: str, rel_path: str, prefix: str = "") -> list[ValidationFinding]:
    findings: list[ValidationFinding] = []
    if isinstance(obj, str):
        if _PANEL_UNSAFE_HTML_RE.search(obj):
            findings.append(
                ValidationFinding(
                    category,
                    rule,
                    rel_path,
                    1,
                    f"Field {prefix or 'root'!r} contains disallowed script/URI markup.",
                )
            )
    elif isinstance(obj, dict):
        for k, v in obj.items():
            sub = f"{prefix}.{k}" if prefix else str(k)
            findings.extend(_walk_unsafe_markup(v, category, rule, rel_path, sub))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            sub = f"{prefix}[{idx}]"
            findings.extend(_walk_unsafe_markup(item, category, rule, rel_path, sub))
    return findings


def validate_webhook_payload_template(template: Any) -> list[tuple[str, str]]:
    """Validate an opt-in alert/strategy JSON webhook payload template without eval."""
    errors: list[tuple[str, str]] = []
    if not isinstance(template, str) or not template.strip() or len(template) > 2000:
        return [("invalid_webhook_payload_template", "webhookConfig.payloadTemplate must be a 1..2000 char JSON string.")]
    if _PANEL_UNSAFE_HTML_RE.search(template):
        errors.append(("unsafe_alert_markup", "webhookConfig.payloadTemplate contains disallowed script/URI markup."))
    for rule_name, regex in AUTOMATED_EXECUTION_PATTERNS:
        if regex.search(template):
            errors.append((rule_name, "webhookConfig.payloadTemplate contains disallowed automated execution pattern."))
    for m in ALERT_WEBHOOK_PLACEHOLDER_RE.finditer(template):
        tok = m.group(1) or m.group(2) or ""
        if tok not in ALERT_WEBHOOK_TEMPLATE_VARS:
            errors.append(("unknown_webhook_placeholder", f"Unsupported webhook template placeholder {{{{{tok}}}}}."))
    rendered = ALERT_WEBHOOK_PLACEHOLDER_RE.sub("0", template)
    try:
        parsed = json.loads(rendered)
    except json.JSONDecodeError as exc:
        errors.append(("invalid_webhook_json_template", f"webhookConfig.payloadTemplate must render to valid JSON: {exc}"))
        return errors
    if not isinstance(parsed, dict):
        errors.append(("invalid_webhook_json_template", "webhookConfig.payloadTemplate must render to a JSON object."))
    elif "ai_execution" in parsed and parsed["ai_execution"] is not False:
        errors.append(("ai_execution_must_be_false", "webhookConfig.payloadTemplate cannot set ai_execution to anything other than false."))
    return errors


def validate_alert_spec(spec: Any, *, rel_path: str = "alert.json") -> list[ValidationFinding]:
    """Validate an alert.json specification against schemas/alert.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("alert_spec", "invalid_alert_json", rel_path, 1, "alert.json must be a JSON object.")]
    allowed_keys = {
        "schemaVersion",
        "name",
        "description",
        "ruleType",
        "timeframe",
        "params",
        "cooldownSeconds",
        "maxTriggersPerHour",
        "messageTemplate",
        "channels",
        "webhookConfig",
        "ai_execution",
    }
    extra = sorted(set(spec.keys()) - allowed_keys)
    if extra:
        findings.append(ValidationFinding("alert_spec", "unknown_alert_fields", rel_path, 1, f"Unsupported keys: {extra}"))
    if spec.get("ai_execution", False) is not False:
        findings.append(ValidationFinding("alert_safety", "ai_execution_must_be_false", rel_path, 1, "Alert policy violation: 'ai_execution' must be false."))
    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("alert_spec", "invalid_schema_version", rel_path, 1, "alert.json requires 'schemaVersion': '1.0'."))
    rtype = str(spec.get("ruleType") or "").strip()
    if rtype not in ALERT_RULE_TYPES:
        findings.append(ValidationFinding("alert_spec", "invalid_rule_type", rel_path, 1, f"Unsupported ruleType {rtype!r}."))
    tf = str(spec.get("timeframe") or "").strip()
    if tf not in ALERT_TIMEFRAMES:
        findings.append(ValidationFinding("alert_spec", "invalid_timeframe", rel_path, 1, f"Unsupported timeframe {tf!r}."))
    params = spec.get("params")
    if not isinstance(params, dict):
        findings.append(ValidationFinding("alert_spec", "invalid_params", rel_path, 1, "alert.json requires 'params' object."))
    elif "direction" in params and str(params["direction"]) not in ALERT_DIRECTIONS:
        findings.append(ValidationFinding("alert_spec", "invalid_direction", rel_path, 1, f"Unsupported params.direction {params['direction']!r}."))
    cd = spec.get("cooldownSeconds")
    if isinstance(cd, bool) or not isinstance(cd, int) or cd < 0 or cd > 86400:
        findings.append(ValidationFinding("alert_spec", "invalid_cooldown", rel_path, 1, "cooldownSeconds must be integer 0..86400."))
    max_hr = spec.get("maxTriggersPerHour")
    if isinstance(max_hr, bool) or not isinstance(max_hr, int) or max_hr < 1 or max_hr > 60:
        findings.append(ValidationFinding("alert_spec", "invalid_max_triggers", rel_path, 1, "maxTriggersPerHour must be integer 1..60."))
    tmpl = spec.get("messageTemplate")
    if not isinstance(tmpl, str) or not tmpl.strip() or len(tmpl) > 500:
        findings.append(ValidationFinding("alert_spec", "invalid_message_template", rel_path, 1, "messageTemplate must be 1..500 chars."))
    channels = spec.get("channels")
    if not isinstance(channels, list) or not channels or len(channels) != len(set(channels)):
        findings.append(ValidationFinding("alert_spec", "invalid_channels", rel_path, 1, "channels must be a non-empty unique array."))
    else:
        for ch in channels:
            if str(ch) not in ALERT_CHANNELS:
                findings.append(ValidationFinding("alert_spec", "unsupported_channel", rel_path, 1, f"Unsupported alert channel {ch!r}."))
    if "webhookConfig" in spec and spec["webhookConfig"] is not None:
        wc = spec["webhookConfig"]
        if not isinstance(wc, dict):
            findings.append(ValidationFinding("alert_spec", "invalid_webhook_config", rel_path, 1, "webhookConfig must be an object."))
        else:
            extra_wc = sorted(set(wc.keys()) - {"payloadTemplate", "hmacHeaderName", "includeAiExecutionFalse"})
            if extra_wc:
                findings.append(ValidationFinding("alert_spec", "unknown_webhook_config_fields", rel_path, 1, f"Unsupported webhookConfig keys: {extra_wc}"))
            if "payloadTemplate" in wc and wc["payloadTemplate"] is not None:
                for rule, msg in validate_webhook_payload_template(wc["payloadTemplate"]):
                    cat = "alert_safety" if rule in {"unsafe_alert_markup", "unknown_webhook_placeholder", "ai_execution_must_be_false"} else "alert_spec"
                    findings.append(ValidationFinding(cat, rule, rel_path, 1, msg))
            if "hmacHeaderName" in wc and wc["hmacHeaderName"] is not None:
                hh = wc["hmacHeaderName"]
                if not isinstance(hh, str) or not hh.strip() or len(hh) > 64 or not ALERT_WEBHOOK_HMAC_HEADER_RE.match(hh):
                    findings.append(ValidationFinding("alert_spec", "invalid_hmac_header_name", rel_path, 1, "webhookConfig.hmacHeaderName must be 1..64 alphanumeric/hyphen chars."))
            if "includeAiExecutionFalse" in wc and not isinstance(wc["includeAiExecutionFalse"], bool):
                findings.append(ValidationFinding("alert_spec", "invalid_include_ai_execution_false", rel_path, 1, "webhookConfig.includeAiExecutionFalse must be a boolean."))
    findings.extend(_walk_unsafe_markup(spec, "alert_safety", "unsafe_alert_markup", rel_path))
    return findings


def validate_strategy_spec(spec: Any, *, rel_path: str = "strategy.json") -> list[ValidationFinding]:
    """Validate a strategy.json specification against schemas/strategy.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("strategy_spec", "invalid_strategy_json", rel_path, 1, "strategy.json must be a JSON object.")]
    allowed_keys = {
        "schemaVersion",
        "name",
        "description",
        "timeframe",
        "warmupBars",
        "defaultParams",
        "paramSchema",
        "riskDefaults",
        "takeProfitLegs",
        "extraDelayBars",
        "executionDefaults",
        "ai_execution",
    }
    extra = sorted(set(spec.keys()) - allowed_keys)
    if extra:
        findings.append(ValidationFinding("strategy_spec", "unknown_strategy_fields", rel_path, 1, f"Unsupported keys: {extra}"))
    if spec.get("ai_execution", False) is not False:
        findings.append(ValidationFinding("strategy_safety", "ai_execution_must_be_false", rel_path, 1, "Strategy policy violation: 'ai_execution' must be false."))
    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("strategy_spec", "invalid_schema_version", rel_path, 1, "strategy.json requires 'schemaVersion': '1.0'."))
    name = spec.get("name")
    if not isinstance(name, str) or not name.strip() or len(name) > 100:
        findings.append(ValidationFinding("strategy_spec", "invalid_name", rel_path, 1, "strategy.json requires 'name' (1..100 chars)."))
    if not isinstance(spec.get("defaultParams"), dict):
        findings.append(ValidationFinding("strategy_spec", "invalid_default_params", rel_path, 1, "strategy.json requires 'defaultParams' object."))
    pschema = spec.get("paramSchema")
    if not isinstance(pschema, dict):
        findings.append(ValidationFinding("strategy_spec", "invalid_param_schema", rel_path, 1, "strategy.json requires 'paramSchema' object."))
    else:
        for pk, desc in pschema.items():
            if not isinstance(desc, dict) or str(desc.get("type")) not in STRATEGY_PARAM_TYPES or "default" not in desc:
                findings.append(ValidationFinding("strategy_spec", "invalid_param_descriptor", rel_path, 1, f"paramSchema.{pk} requires 'type' and 'default'."))
    rdef = spec.get("riskDefaults")
    if not isinstance(rdef, dict):
        findings.append(ValidationFinding("strategy_spec", "invalid_risk_defaults", rel_path, 1, "strategy.json requires 'riskDefaults' object."))
    else:
        for rk in ("riskPerTradePct", "initialCapital", "commissionPerUnit", "slippageBps", "maxConcurrentPositions"):
            if rk not in rdef:
                findings.append(ValidationFinding("strategy_spec", "missing_risk_default", rel_path, 1, f"riskDefaults missing {rk!r}."))
        if "sizingMode" in rdef and str(rdef["sizingMode"]) not in STRATEGY_SIZING_MODES:
            findings.append(ValidationFinding("strategy_spec", "invalid_sizing_mode", rel_path, 1, f"Invalid sizingMode {rdef['sizingMode']!r}."))
        rpt = rdef.get("riskPerTradePct")
        if isinstance(rpt, bool) or not isinstance(rpt, (int, float)) or rpt <= 0 or rpt > 25:
            findings.append(ValidationFinding("strategy_spec", "invalid_risk_pct", rel_path, 1, "riskPerTradePct must be (0, 25]."))
        ic = rdef.get("initialCapital")
        if isinstance(ic, bool) or not isinstance(ic, (int, float)) or ic <= 0:
            findings.append(ValidationFinding("strategy_spec", "invalid_initial_capital", rel_path, 1, "initialCapital must be > 0."))
        cpu = rdef.get("commissionPerUnit")
        if isinstance(cpu, bool) or not isinstance(cpu, (int, float)) or cpu < 0:
            findings.append(ValidationFinding("strategy_spec", "invalid_commission", rel_path, 1, "commissionPerUnit must be >= 0."))
        sbps = rdef.get("slippageBps")
        if isinstance(sbps, bool) or not isinstance(sbps, (int, float)) or sbps < 0 or sbps > 500:
            findings.append(ValidationFinding("strategy_spec", "invalid_slippage_bps", rel_path, 1, "slippageBps must be 0..500."))
        mcp = rdef.get("maxConcurrentPositions")
        if isinstance(mcp, bool) or not isinstance(mcp, int) or mcp < 1 or mcp > 20:
            findings.append(ValidationFinding("strategy_spec", "invalid_max_positions", rel_path, 1, "maxConcurrentPositions must be integer 1..20."))

    if "takeProfitLegs" in spec and spec["takeProfitLegs"] is not None:
        legs = spec["takeProfitLegs"]
        if not isinstance(legs, list) or not (1 <= len(legs) <= 4):
            findings.append(ValidationFinding("strategy_spec", "invalid_take_profit_legs", rel_path, 1, "takeProfitLegs must be an array of 1..4 items."))
        else:
            total_pct = 0.0
            for idx, leg in enumerate(legs):
                if not isinstance(leg, dict):
                    findings.append(ValidationFinding("strategy_spec", "invalid_take_profit_leg", rel_path, 1, f"takeProfitLegs[{idx}] must be an object."))
                    continue
                extra_leg = sorted(set(leg.keys()) - {"rMultiple", "closePct"})
                if extra_leg:
                    findings.append(ValidationFinding("strategy_spec", "unknown_take_profit_leg_fields", rel_path, 1, f"takeProfitLegs[{idx}] unsupported keys: {extra_leg}"))
                rm = leg.get("rMultiple")
                cp = leg.get("closePct")
                if isinstance(rm, bool) or not isinstance(rm, (int, float)) or not math.isfinite(rm) or rm <= 0:
                    findings.append(ValidationFinding("strategy_spec", "invalid_take_profit_leg_r", rel_path, 1, f"takeProfitLegs[{idx}].rMultiple must be > 0."))
                if isinstance(cp, bool) or not isinstance(cp, (int, float)) or not math.isfinite(cp) or cp < 1 or cp > 100:
                    findings.append(ValidationFinding("strategy_spec", "invalid_take_profit_leg_pct", rel_path, 1, f"takeProfitLegs[{idx}].closePct must be 1..100."))
                else:
                    total_pct += float(cp)
            if total_pct > 100.0 + 1e-9:
                findings.append(ValidationFinding("strategy_spec", "invalid_take_profit_legs_sum", rel_path, 1, f"takeProfitLegs closePct sum ({total_pct:g}%) must be <= 100%."))

    if "extraDelayBars" in spec and spec["extraDelayBars"] is not None:
        edb = spec["extraDelayBars"]
        if isinstance(edb, bool) or not isinstance(edb, int) or edb < 0 or edb > 5:
            findings.append(ValidationFinding("strategy_spec", "invalid_extra_delay_bars", rel_path, 1, "extraDelayBars must be integer 0..5."))

    if "executionDefaults" in spec and spec["executionDefaults"] is not None:
        ed = spec["executionDefaults"]
        if not isinstance(ed, dict):
            findings.append(ValidationFinding("strategy_spec", "invalid_execution_defaults", rel_path, 1, "executionDefaults must be an object."))
        else:
            extra_ed = sorted(set(ed.keys()) - {"slippageBps", "spreadBps", "commissionPerUnit", "commissionFlat"})
            if extra_ed:
                findings.append(ValidationFinding("strategy_spec", "unknown_execution_defaults_fields", rel_path, 1, f"Unsupported executionDefaults keys: {extra_ed}"))
            for bps_key in ("slippageBps", "spreadBps"):
                if bps_key in ed and ed[bps_key] is not None:
                    val = ed[bps_key]
                    if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val) or val < 0 or val > 500:
                        findings.append(ValidationFinding("strategy_spec", "invalid_execution_bps", rel_path, 1, f"executionDefaults.{bps_key} must be 0..500."))
            for comm_key in ("commissionPerUnit", "commissionFlat"):
                if comm_key in ed and ed[comm_key] is not None:
                    val = ed[comm_key]
                    if isinstance(val, bool) or not isinstance(val, (int, float)) or not math.isfinite(val) or val < 0:
                        findings.append(ValidationFinding("strategy_spec", "invalid_execution_commission", rel_path, 1, f"executionDefaults.{comm_key} must be >= 0."))

    findings.extend(_walk_unsafe_markup(spec, "strategy_safety", "unsafe_strategy_markup", rel_path))
    return findings


def validate_scanner_spec(spec: Any, *, rel_path: str = "scanner.json") -> list[ValidationFinding]:
    """Validate a scanner.json specification against schemas/scanner.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("scanner_spec", "invalid_scanner_json", rel_path, 1, "scanner.json must be a JSON object.")]
    allowed_keys = {"schemaVersion", "name", "description", "timeframe", "lookbackBars", "filters", "rankBy", "defaultLimit", "defaultParams"}
    extra = sorted(set(spec.keys()) - allowed_keys)
    if extra:
        findings.append(ValidationFinding("scanner_spec", "unknown_scanner_fields", rel_path, 1, f"Unsupported keys: {extra}"))
    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("scanner_spec", "invalid_schema_version", rel_path, 1, "scanner.json requires 'schemaVersion': '1.0'."))
    tf = str(spec.get("timeframe") or "").strip()
    if tf not in SCANNER_TIMEFRAMES:
        findings.append(ValidationFinding("scanner_spec", "invalid_timeframe", rel_path, 1, f"Unsupported scanner timeframe {tf!r}."))
    lb = spec.get("lookbackBars")
    if isinstance(lb, bool) or not isinstance(lb, int) or lb < 20 or lb > 500:
        findings.append(ValidationFinding("scanner_spec", "invalid_lookback_bars", rel_path, 1, "lookbackBars must be integer 20..500."))
    filters = spec.get("filters")
    if not isinstance(filters, list) or len(filters) > 24:
        findings.append(ValidationFinding("scanner_spec", "invalid_filters", rel_path, 1, "filters must be an array (max 24 items)."))
    else:
        for idx, flt in enumerate(filters):
            if not isinstance(flt, dict):
                findings.append(ValidationFinding("scanner_spec", "invalid_filter_item", rel_path, 1, f"filters[{idx}] must be an object."))
                continue
            fld = str(flt.get("field") or "")
            op = str(flt.get("op") or "")
            if fld not in SCANNER_FIELDS:
                findings.append(ValidationFinding("scanner_spec", "invalid_filter_field", rel_path, 1, f"filters[{idx}] unsupported field {fld!r}."))
            if op not in DECLARATIVE_PANEL_OPS:
                findings.append(ValidationFinding("scanner_spec", "invalid_filter_op", rel_path, 1, f"filters[{idx}] unsupported op {op!r}."))
            has_val = "value" in flt and not isinstance(flt["value"], bool) and isinstance(flt["value"], (int, float))
            has_cmp = "compareField" in flt and str(flt["compareField"]) in SCANNER_FIELDS
            if has_val == has_cmp:
                findings.append(ValidationFinding("scanner_spec", "invalid_filter_rhs", rel_path, 1, f"filters[{idx}] must provide exactly one of numeric 'value' or valid 'compareField'."))
    rb = spec.get("rankBy")
    if not isinstance(rb, dict) or str(rb.get("field") or "") not in SCANNER_RANK_FIELDS or str(rb.get("order") or "") not in {"asc", "desc"}:
        findings.append(ValidationFinding("scanner_spec", "invalid_rank_by", rel_path, 1, "rankBy must specify valid 'field' and 'order' ('asc'|'desc')."))
    lim = spec.get("defaultLimit")
    if isinstance(lim, bool) or not isinstance(lim, int) or lim < 1 or lim > 500:
        findings.append(ValidationFinding("scanner_spec", "invalid_default_limit", rel_path, 1, "defaultLimit must be integer 1..500."))
    findings.extend(_walk_unsafe_markup(spec, "scanner_safety", "unsafe_scanner_markup", rel_path))
    return findings


def validate_grader_spec(spec: Any, *, rel_path: str = "grader.json") -> list[ValidationFinding]:
    """Validate a grader.json specification against schemas/grader.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("grader_spec", "invalid_grader_json", rel_path, 1, "grader.json must be a JSON object.")]
    allowed_keys = {"schemaVersion", "name", "description", "autoTags", "gradingRubric", "taxLotMethod", "sessionGrouping", "disclaimer"}
    extra = sorted(set(spec.keys()) - allowed_keys)
    if extra:
        findings.append(ValidationFinding("grader_spec", "unknown_grader_fields", rel_path, 1, f"Unsupported keys: {extra}"))
    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("grader_spec", "invalid_schema_version", rel_path, 1, "grader.json requires 'schemaVersion': '1.0'."))
    tags = spec.get("autoTags")
    if not isinstance(tags, list) or len(tags) > 24:
        findings.append(ValidationFinding("grader_spec", "invalid_auto_tags", rel_path, 1, "autoTags must be an array (max 24 items)."))
    else:
        for idx, item in enumerate(tags):
            if not isinstance(item, dict) or not isinstance(item.get("tag_name"), str) or not item["tag_name"].strip():
                findings.append(ValidationFinding("grader_spec", "invalid_auto_tag_item", rel_path, 1, f"autoTags[{idx}] requires non-empty 'tag_name'."))
    rubric = spec.get("gradingRubric")
    if not isinstance(rubric, dict) or any(tier not in rubric or not isinstance(rubric[tier], dict) for tier in GRADER_GRADE_TIERS):
        findings.append(ValidationFinding("grader_spec", "invalid_grading_rubric", rel_path, 1, "gradingRubric must define objects for 'A+', 'A', 'B', and 'C'."))
    tlm = str(spec.get("taxLotMethod") or "")
    if tlm not in GRADER_TAX_LOT_METHODS:
        findings.append(ValidationFinding("grader_spec", "invalid_tax_lot_method", rel_path, 1, f"Unsupported taxLotMethod {tlm!r}."))
    sg = str(spec.get("sessionGrouping") or "")
    if sg not in GRADER_SESSION_BUCKETS:
        findings.append(ValidationFinding("grader_spec", "invalid_session_grouping", rel_path, 1, f"Unsupported sessionGrouping {sg!r}."))
    findings.extend(_walk_unsafe_markup(spec, "grader_safety", "unsafe_grader_markup", rel_path))
    return findings


def validate_chart_tool_spec(spec: Any, *, rel_path: str = "chart_tool.json") -> list[ValidationFinding]:
    """Validate a chart_tool.json specification against schemas/chart_tool.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("chart_tool_spec", "invalid_chart_tool_json", rel_path, 1, "chart_tool.json must be a JSON object.")]
    allowed_keys = {"schemaVersion", "toolId", "label", "description", "anchorCount", "geometryType", "defaultConfig"}
    extra = sorted(set(spec.keys()) - allowed_keys)
    if extra:
        findings.append(ValidationFinding("chart_tool_spec", "unknown_chart_tool_fields", rel_path, 1, f"Unsupported keys: {extra}"))
    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("chart_tool_spec", "invalid_schema_version", rel_path, 1, "chart_tool.json requires 'schemaVersion': '1.0'."))
    tid = str(spec.get("toolId") or "")
    if not SNAKE_ID_RE.match(tid):
        findings.append(ValidationFinding("chart_tool_spec", "invalid_tool_id", rel_path, 1, f"toolId {tid!r} must be lowercase snake_case."))
    lbl = spec.get("label")
    if not isinstance(lbl, str) or not lbl.strip() or len(lbl) > 60:
        findings.append(ValidationFinding("chart_tool_spec", "invalid_label", rel_path, 1, "chart_tool.json requires 'label' (1..60 chars)."))
    ac = spec.get("anchorCount")
    if isinstance(ac, bool) or not isinstance(ac, int) or ac < 1 or ac > 4:
        findings.append(ValidationFinding("chart_tool_spec", "invalid_anchor_count", rel_path, 1, "anchorCount must be integer 1..4."))
    gt = str(spec.get("geometryType") or "")
    if gt not in CHART_TOOL_GEOMETRY_TYPES:
        findings.append(ValidationFinding("chart_tool_spec", "invalid_geometry_type", rel_path, 1, f"Unsupported geometryType {gt!r}."))
    if not isinstance(spec.get("defaultConfig"), dict):
        findings.append(ValidationFinding("chart_tool_spec", "invalid_default_config", rel_path, 1, "chart_tool.json requires 'defaultConfig' object."))
    findings.extend(_walk_unsafe_markup(spec, "chart_tool_safety", "unsafe_chart_tool_markup", rel_path))
    return findings


def validate_pack_spec(spec: Any, *, rel_path: str = "pack.json") -> list[ValidationFinding]:
    """Validate a pure-JSON pack.json specification against schemas/pack.schema.json."""
    findings: list[ValidationFinding] = []
    if not isinstance(spec, dict):
        return [ValidationFinding("pack_spec", "invalid_pack_json", rel_path, 1, "pack.json must be a JSON object.")]

    allowed_root = {"schemaVersion", "packId", "name", "description", "author", "affiliate", "theme", "layout", "playbook", "presets"}
    extra_root = sorted(set(spec.keys()) - allowed_root)
    if extra_root:
        findings.append(ValidationFinding("pack_spec", "unknown_pack_fields", rel_path, 1, f"Unsupported pack fields: {extra_root}"))

    if spec.get("schemaVersion") != "1.0":
        findings.append(ValidationFinding("pack_spec", "invalid_schema_version", rel_path, 1, "pack.json requires 'schemaVersion': '1.0'."))
    pack_id = str(spec.get("packId") or "").strip()
    if not PLUGIN_ID_RE.match(pack_id):
        findings.append(ValidationFinding("pack_spec", "invalid_pack_id", rel_path, 1, f"Invalid packId {pack_id!r}."))
    for req_field in ("name", "description", "author"):
        val = spec.get(req_field)
        if not isinstance(val, str) or not val.strip():
            findings.append(ValidationFinding("pack_spec", f"missing_pack_{req_field}", rel_path, 1, f"pack.json requires non-empty '{req_field}'."))

    if "affiliate" in spec and spec["affiliate"] is not None:
        aff = spec["affiliate"]
        if not isinstance(aff, dict):
            findings.append(ValidationFinding("pack_spec", "invalid_affiliate", rel_path, 1, "'affiliate' must be an object."))
        else:
            extra_aff = sorted(set(aff.keys()) - {"code", "commissionPct", "shareUrlHint"})
            if extra_aff:
                findings.append(ValidationFinding("pack_spec", "unknown_affiliate_fields", rel_path, 1, f"Unsupported affiliate fields: {extra_aff}"))
            if "code" in aff and not PACK_AFFILIATE_CODE_RE.match(str(aff["code"] or "")):
                findings.append(ValidationFinding("pack_spec", "invalid_affiliate_code", rel_path, 1, "affiliate.code must match ^[a-zA-Z0-9_-]{2,32}$."))
            if "commissionPct" in aff and aff["commissionPct"] != 30:
                findings.append(ValidationFinding("pack_spec", "invalid_commission_pct", rel_path, 1, "affiliate.commissionPct must be 30."))

    theme = spec.get("theme")
    if not isinstance(theme, dict):
        findings.append(ValidationFinding("pack_spec", "invalid_theme", rel_path, 1, "pack.json requires 'theme' object."))
    else:
        extra_theme = sorted(set(theme.keys()) - {"appTheme", "chartAppearance"})
        if extra_theme:
            findings.append(ValidationFinding("pack_spec", "unknown_theme_fields", rel_path, 1, f"Unsupported theme fields: {extra_theme}"))
        if str(theme.get("appTheme") or "") not in PACK_APP_THEMES:
            findings.append(ValidationFinding("pack_spec", "invalid_app_theme", rel_path, 1, f"Unsupported theme.appTheme {theme.get('appTheme')!r}."))
        if "chartAppearance" in theme and theme["chartAppearance"] is not None:
            ca = theme["chartAppearance"]
            if not isinstance(ca, dict):
                findings.append(ValidationFinding("pack_spec", "invalid_chart_appearance", rel_path, 1, "theme.chartAppearance must be an object."))
            else:
                extra_ca = sorted(set(ca.keys()) - {"template_id", "overrides"})
                if extra_ca:
                    findings.append(ValidationFinding("pack_spec", "unknown_chart_appearance_fields", rel_path, 1, f"Unsupported chartAppearance fields: {extra_ca}"))
                if "overrides" in ca and ca["overrides"] is not None:
                    ov = ca["overrides"]
                    if not isinstance(ov, dict):
                        findings.append(ValidationFinding("pack_spec", "invalid_chart_overrides", rel_path, 1, "chartAppearance.overrides must be an object."))
                    else:
                        for ok_key, ok_val in ov.items():
                            if ok_key in PACK_CHART_COLOR_KEYS:
                                if not isinstance(ok_val, str) or not PACK_SAFE_COLOR_RE.match(ok_val.strip()):
                                    findings.append(
                                        ValidationFinding(
                                            "pack_safety",
                                            "unsafe_pack_color",
                                            rel_path,
                                            1,
                                            f"theme.chartAppearance.overrides.{ok_key} must be #RRGGBB or rgba(...).",
                                        )
                                    )
                            elif ok_key in PACK_CHART_BOOL_KEYS:
                                if not isinstance(ok_val, bool):
                                    findings.append(ValidationFinding("pack_spec", "invalid_chart_bool", rel_path, 1, f"overrides.{ok_key} must be boolean."))
                            else:
                                findings.append(ValidationFinding("pack_spec", "unknown_chart_override_key", rel_path, 1, f"Unsupported override key {ok_key!r}."))

    layout = spec.get("layout")
    if not isinstance(layout, dict):
        findings.append(ValidationFinding("pack_spec", "invalid_layout", rel_path, 1, "pack.json requires 'layout' object."))
    else:
        req_layout = {"timeframe", "chartType", "indicators", "rightDockTab", "showVolume", "logScale"}
        extra_l = sorted(set(layout.keys()) - req_layout)
        if extra_l:
            findings.append(ValidationFinding("pack_spec", "unknown_layout_fields", rel_path, 1, f"Unsupported layout fields: {extra_l}"))
        if str(layout.get("timeframe") or "") not in PACK_CHART_TIMEFRAMES:
            findings.append(ValidationFinding("pack_spec", "invalid_layout_timeframe", rel_path, 1, f"Unsupported layout.timeframe {layout.get('timeframe')!r}."))
        if str(layout.get("chartType") or "") not in PACK_CHART_TYPES:
            findings.append(ValidationFinding("pack_spec", "invalid_layout_chart_type", rel_path, 1, f"Unsupported layout.chartType {layout.get('chartType')!r}."))
        inds = layout.get("indicators")
        if not isinstance(inds, list) or len(inds) > 16 or any(not isinstance(i, str) or not i.strip() for i in inds):
            findings.append(ValidationFinding("pack_spec", "invalid_layout_indicators", rel_path, 1, "layout.indicators must be a list of 0..16 strings."))
        if not isinstance(layout.get("rightDockTab"), str) or not layout["rightDockTab"].strip():
            findings.append(ValidationFinding("pack_spec", "invalid_layout_dock_tab", rel_path, 1, "layout.rightDockTab must be a non-empty string."))
        if not isinstance(layout.get("showVolume"), bool) or not isinstance(layout.get("logScale"), bool):
            findings.append(ValidationFinding("pack_spec", "invalid_layout_flags", rel_path, 1, "layout.showVolume and layout.logScale must be booleans."))

    playbook = spec.get("playbook")
    if not isinstance(playbook, dict):
        findings.append(ValidationFinding("pack_spec", "invalid_playbook", rel_path, 1, "pack.json requires 'playbook' object."))
    else:
        extra_pb = sorted(set(playbook.keys()) - {"name", "description", "rules", "target_rr", "max_risk_pct"})
        if extra_pb:
            findings.append(ValidationFinding("pack_spec", "unknown_playbook_fields", rel_path, 1, f"Unsupported playbook fields: {extra_pb}"))
        if not isinstance(playbook.get("name"), str) or not playbook["name"].strip():
            findings.append(ValidationFinding("pack_spec", "invalid_playbook_name", rel_path, 1, "playbook.name must be a non-empty string."))
        rules = playbook.get("rules")
        if not isinstance(rules, list) or not rules or len(rules) > 24 or any(not isinstance(r, str) or not r.strip() for r in rules):
            findings.append(ValidationFinding("pack_spec", "invalid_playbook_rules", rel_path, 1, "playbook.rules must contain 1..24 non-empty strings."))

    if "presets" in spec and spec["presets"] is not None:
        if not isinstance(spec["presets"], dict):
            findings.append(ValidationFinding("pack_spec", "invalid_presets", rel_path, 1, "presets must be an object."))
        else:
            extra_pr = sorted(set(spec["presets"].keys()) - {"scannerPresetId", "alertTemplate"})
            if extra_pr:
                findings.append(ValidationFinding("pack_spec", "unknown_presets_fields", rel_path, 1, f"Unsupported presets fields: {extra_pr}"))

    findings.extend(_walk_unsafe_markup(spec, "pack_safety", "unsafe_pack_markup", rel_path))
    return findings


def _scan_json_spec(spec_path: Path, rel_path: str, fn: Any, category: str, err_rule: str) -> list[ValidationFinding]:
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        return [ValidationFinding(category, err_rule, rel_path, 1, str(exc)[:160])]
    return fn(spec, rel_path=rel_path)


def _scan_python_ast(source: str, rel_path: str) -> list[ValidationFinding]:
    findings: list[ValidationFinding] = []
    try:
        tree = ast.parse(source, filename=rel_path)
    except SyntaxError as exc:
        return [ValidationFinding("syntax_error", "python_parse_error", rel_path, exc.lineno or 1, str(exc)[:160])]
    lines = source.splitlines()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and _call_name(node) in _RAW_NET_CALLS:
            ln = getattr(node, "lineno", 1)
            excerpt = lines[ln - 1].strip()[:160] if 0 < ln <= len(lines) else _call_name(node)
            findings.append(ValidationFinding("network_security", "ungated_network_call", rel_path, ln, excerpt))
        elif isinstance(node, ast.ImportFrom) and node.module and (
            node.module == "core" or node.module.startswith("core.")
        ):
            ln = getattr(node, "lineno", 1)
            excerpt = lines[ln - 1].strip()[:160] if 0 < ln <= len(lines) else f"from {node.module}"
            findings.append(ValidationFinding("plugin_boundary", "plugin_core_import", rel_path, ln, excerpt))
        elif isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name == "core" or alias.name.startswith("core."):
                    ln = getattr(node, "lineno", 1)
                    excerpt = lines[ln - 1].strip()[:160] if 0 < ln <= len(lines) else f"import {alias.name}"
                    findings.append(ValidationFinding("plugin_boundary", "plugin_core_import", rel_path, ln, excerpt))
    return findings


def validate_plugin(plugin_dir: Path) -> dict[str, Any]:
    """Validate a plugin directory against Plugin SDK v1 rules and safety checks."""
    root = plugin_dir.resolve()
    findings: list[ValidationFinding] = []
    files_scanned = 0

    mpath = root / "manifest.json"
    manifest: dict[str, Any] = {}
    validated_summary: dict[str, Any] = {}
    if not mpath.is_file():
        findings.append(ValidationFinding("plugin_manifest", "missing_manifest", "manifest.json", 1, "Missing manifest.json"))
    else:
        try:
            manifest = json.loads(mpath.read_text(encoding="utf-8"))
            validated_summary = validate_manifest(manifest, plugin_dir=root)
        except (json.JSONDecodeError, ValueError, OSError) as exc:
            findings.append(ValidationFinding("plugin_manifest", "invalid_manifest", "manifest.json", 1, str(exc)[:160]))

    adapter_spec = manifest.get("adapter_spec") if isinstance(manifest, dict) else None
    if adapter_spec and (root / str(adapter_spec)).is_file():
        findings.extend(_scan_adapter_spec(root / str(adapter_spec), str(adapter_spec)))

    panel_spec = manifest.get("panel_spec") if isinstance(manifest, dict) else None
    if panel_spec and (root / str(panel_spec)).is_file():
        findings.extend(_scan_panel_spec(root / str(panel_spec), str(panel_spec)))

    agent_spec = manifest.get("agent_spec") if isinstance(manifest, dict) else None
    if agent_spec and (root / str(agent_spec)).is_file():
        findings.extend(_scan_agent_spec(root / str(agent_spec), str(agent_spec), manifest=manifest))

    for spec_key, spec_fn, spec_cat, err_rule in (
        ("alert_spec", validate_alert_spec, "alert_spec", "invalid_alert_json"),
        ("strategy_spec", validate_strategy_spec, "strategy_spec", "invalid_strategy_json"),
        ("scanner_spec", validate_scanner_spec, "scanner_spec", "invalid_scanner_json"),
        ("grader_spec", validate_grader_spec, "grader_spec", "invalid_grader_json"),
        ("chart_tool_spec", validate_chart_tool_spec, "chart_tool_spec", "invalid_chart_tool_json"),
        ("pack_spec", validate_pack_spec, "pack_spec", "invalid_pack_json"),
    ):
        s_rel = manifest.get(spec_key) if isinstance(manifest, dict) else None
        if s_rel and (root / str(s_rel)).is_file():
            findings.extend(_scan_json_spec(root / str(s_rel), str(s_rel), spec_fn, spec_cat, err_rule))

    canonical_slots = validated_summary.get("canonical_slots") or [
        normalize_socket_slot(s) for s in (manifest.get("slots") or []) if isinstance(manifest, dict)
    ]
    is_pack = "pack" in canonical_slots
    is_declarative = str(manifest.get("tier") or "").strip().lower() == "declarative" if isinstance(manifest, dict) else False
    has_executable_files = False

    for path in sorted(root.rglob("*")):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        suffix = path.suffix.lower()
        if suffix in FORBIDDEN_DECLARATIVE_SUFFIXES:
            has_executable_files = True
            if is_pack:
                findings.append(
                    ValidationFinding(
                        "pack_safety",
                        "forbidden_executable_in_pack",
                        rel,
                        1,
                        f"Pack bundles must be pure JSON with zero executable/HTML files (found {rel}).",
                    )
                )
            elif is_declarative:
                findings.append(
                    ValidationFinding(
                        "plugin_safety",
                        "forbidden_executable_in_declarative",
                        rel,
                        1,
                        f"Declarative plugins may not ship executable/HTML files (found {rel}).",
                    )
                )

        if suffix not in TEXT_SUFFIXES:
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        files_scanned += 1
        for line_no, line in enumerate(text.splitlines(), start=1):
            for rule_name, regex in AUTOMATED_EXECUTION_PATTERNS:
                if regex.search(line):
                    findings.append(ValidationFinding("automated_execution", rule_name, rel, line_no, line.strip()[:160]))
            for rule_name, regex in CLEANROOM_LEAK_PATTERNS:
                if regex.search(line):
                    findings.append(ValidationFinding("cleanroom_privacy", rule_name, rel, line_no, line.strip()[:160]))
            if suffix in {".py", ".js"}:
                for rule_name, regex in OBFUSCATION_PATTERNS:
                    if regex.search(line):
                        findings.append(ValidationFinding("plugin_safety", rule_name, rel, line_no, line.strip()[:160]))
        if suffix == ".py":
            findings.extend(_scan_python_ast(text, rel))

    restricted_mode_safe = bool(validated_summary.get("restricted_mode_safe", False) and not has_executable_files)

    return {
        "plugin": root.name,
        "kind": validated_summary.get("kind", "plugin"),
        "target": str(root),
        "passed": len(findings) == 0,
        "restricted_mode_safe": restricted_mode_safe,
        "files_scanned": files_scanned,
        "finding_count": len(findings),
        "findings": [asdict(f) for f in findings],
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate TradeLocal Plugin SDK v1 plugin folders.")
    parser.add_argument("path", help="Plugin directory (or parent plugins directory with --all).")
    parser.add_argument("--all", action="store_true", help="Validate every child plugin directory under path.")
    parser.add_argument("--json", action="store_true", help="Emit clean JSON to stdout.")
    args = parser.parse_args(argv)

    target = Path(args.path).resolve()
    if args.all:
        results = [
            validate_plugin(child)
            for child in sorted(target.iterdir())
            if child.is_dir() and not child.name.startswith(".") and (child / "manifest.json").is_file()
        ]
        passed = all(r["passed"] for r in results)
        payload = {"ok": passed, "plugin_count": len(results), "passed": passed, "results": results}
    else:
        res = validate_plugin(target)
        passed = bool(res["passed"])
        payload = {"ok": passed, **res}

    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(f"Validation {'PASSED' if passed else 'FAILED'} for {target}")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
