#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Standalone pure-stdlib validator for TradeLocal Plugin SDK v1 plugins."""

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
    "ai_pack",
)

ALLOWED_MANIFEST_SLOTS: frozenset[str] = frozenset(PLUGIN_HOOK_SLOTS) | frozenset(CANONICAL_PLUGIN_SOCKETS)
PLUGIN_TIERS: frozenset[str] = frozenset({"declarative", "code"})
PLUGIN_RUNTIMES: frozenset[str] = frozenset({"declarative", "js", "python"})
PLUGIN_RUNS_ON: frozenset[str] = frozenset({"web_desktop", "desktop"})
PLUGIN_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}$")
SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$")
SECRET_KEY_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,63}$")
SKIP_DIRS: frozenset[str] = frozenset({".git", "__pycache__", ".pytest_cache", "data"})
TEXT_SUFFIXES: frozenset[str] = frozenset({".py", ".js", ".json", ".md", ".txt", ".yml", ".yaml"})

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
    if tier == "code" and not entry_py and not entry_ui and not entry_ind:
        raise ValueError("Tier B code plugins must define 'entrypoint_py', 'entrypoint_ui', and/or 'entrypoint_indicator'.")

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

    return {
        "id": pid,
        "version": version,
        "tier": tier,
        "slots": norm_slots,
        "network": network_flag,
        "allowed_hosts": allowed_hosts,
        "ai_execution": False,
    }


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
    if not mpath.is_file():
        findings.append(ValidationFinding("plugin_manifest", "missing_manifest", "manifest.json", 1, "Missing manifest.json"))
    else:
        try:
            manifest = json.loads(mpath.read_text(encoding="utf-8"))
            validate_manifest(manifest, plugin_dir=root)
        except (json.JSONDecodeError, ValueError, OSError) as exc:
            findings.append(ValidationFinding("plugin_manifest", "invalid_manifest", "manifest.json", 1, str(exc)[:160]))

    adapter_spec = manifest.get("adapter_spec") if isinstance(manifest, dict) else None
    if adapter_spec and (root / str(adapter_spec)).is_file():
        findings.extend(_scan_adapter_spec(root / str(adapter_spec), str(adapter_spec)))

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
