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
    "agent",
)

AGENT_SLOTS: frozenset[str] = frozenset({"agent", "ai_pack", "ai_prompt_pack"})
ALLOWED_MANIFEST_SLOTS: frozenset[str] = frozenset(PLUGIN_HOOK_SLOTS) | frozenset(CANONICAL_PLUGIN_SOCKETS)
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
    {"kpi_row", "metric_list", "bar_table", "badge_strip", "callout"}
)
DECLARATIVE_PANEL_OPS: frozenset[str] = frozenset({"gt", "lt", "gte", "lte", "eq", "ne"})
DECLARATIVE_PANEL_FORMATS: frozenset[str] = frozenset(
    {"price", "pct", "signed_pct", "number", "int", "r", "bool"}
)
DECLARATIVE_PANEL_TONES: frozenset[str] = frozenset({"auto", "pos", "neg", "warn", "neutral"})
DECLARATIVE_PANEL_BADGE_TONES: frozenset[str] = frozenset({"pos", "neg", "warn", "neutral"})
DECLARATIVE_PANEL_COLUMNS: frozenset[str] = frozenset({"time", "open", "high", "low", "close", "volume"})
_PANEL_UNSAFE_HTML_RE = re.compile(r"<\s*script\b|javascript\s*:", re.IGNORECASE)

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
    if tier == "declarative" and (entry_py or entry_ui or entry_ind):
        raise ValueError("Tier A declarative plugins may not define 'entrypoint_py', 'entrypoint_ui', or 'entrypoint_indicator'.")
    if tier == "declarative" and ("panel" in norm_slots or "workspace_panel" in norm_slots) and not manifest.get("panel_spec"):
        raise ValueError("Declarative panel plugins must declare 'panel_spec' (e.g. 'panel.json').")
    if tier == "declarative" and has_canonical_agent and not manifest.get("agent_spec"):
        raise ValueError("Declarative agent manifests must declare 'agent_spec' (e.g. 'agent.json').")
    if tier == "code" and not entry_py and not entry_ui and not entry_ind:
        raise ValueError("Tier B code plugins must define 'entrypoint_py', 'entrypoint_ui', and/or 'entrypoint_indicator'.")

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
            "adapter_spec",
            "prompt_spec",
            "panel_spec",
            "agent_spec",
            "model_spec",
            "study_spec",
            "screener_spec",
            "connector_spec",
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

    summary: dict[str, Any] = {
        "id": pid,
        "version": version,
        "kind": kind,
        "tier": tier,
        "slots": norm_slots,
        "network": network_flag,
        "allowed_hosts": allowed_hosts,
        "ai_execution": False,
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

    for path in sorted(root.rglob("*")):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if not path.is_file() or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        rel = path.relative_to(root).as_posix()
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        files_scanned += 1
        for line_no, line in enumerate(text.splitlines(), start=1):
            for rule_name, regex in AUTOMATED_EXECUTION_PATTERNS:
                if regex.search(line):
                    findings.append(ValidationFinding("automated_execution", rule_name, rel, line_no, line.strip()[:160]))
            if path.suffix.lower() in {".py", ".js"}:
                for rule_name, regex in OBFUSCATION_PATTERNS:
                    if regex.search(line):
                        findings.append(ValidationFinding("plugin_safety", rule_name, rel, line_no, line.strip()[:160]))
        if path.suffix.lower() == ".py":
            findings.extend(_scan_python_ast(text, rel))

    return {
        "plugin": root.name,
        "kind": validated_summary.get("kind", "plugin"),
        "target": str(root),
        "passed": len(findings) == 0,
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
