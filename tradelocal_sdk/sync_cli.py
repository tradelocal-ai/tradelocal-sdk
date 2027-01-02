"""CLI entrypoint for `tradelocal-sync` (headless zero-knowledge Sync v3 pusher).

Secrets are read strictly from environment variables and NEVER logged:
  - TRADELOCAL_DEVICE_TOKEN   (tlbot_... or tls_...)
  - TRADELOCAL_E2E_PASSPHRASE (client-side TL-E2E-v1 passphrase)
  - TRADELOCAL_AIRPLANE_MODE  (set to 1 to block all outbound requests)
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
from typing import Any

from tradelocal_sdk.e2e_crypto import (
    decrypt_envelope,
    encrypt_envelope,
    is_valid_envelope,
)
from tradelocal_sdk.sync_client import (
    DEFAULT_RELAY_URL,
    PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
    SyncError,
    SyncValidationError,
    TradeLocalSyncClient,
    assert_ai_execution_disabled,
    compact_plugin_summary,
    dedupe_trades,
    normalize_account,
    normalize_position,
    normalize_trade,
)

ENV_TOKEN = "TRADELOCAL_DEVICE_TOKEN"
ENV_PASSPHRASE = "TRADELOCAL_E2E_PASSPHRASE"


def _emit(payload: dict[str, Any], *, as_json: bool) -> None:
    if as_json:
        print(json.dumps(payload, indent=2, sort_keys=True))
    else:
        for k, v in payload.items():
            print(f"{k}: {v}")


def _emit_error(message: str, *, as_json: bool, code: str = "error") -> int:
    if as_json:
        print(json.dumps({"ok": False, "error_code": code, "error": message}))
    else:
        print(f"error: {message}", file=sys.stderr)
    return 1


def _dry_run_without_secrets(snapshot: dict[str, Any], plugin_id: str | None) -> dict[str, Any]:
    assert_ai_execution_disabled(snapshot, context="snapshot")
    row_keys: list[str] = []
    skipped_dust_pos = 0
    skipped_trades = 0
    summary_bytes: dict[str, int] = {}

    acct_uid = ""
    if isinstance(snapshot.get("account"), dict):
        acct = normalize_account(snapshot["account"])
        acct_uid = acct["uid"]
        row_keys.append(f"account:{acct_uid}")
    if isinstance(snapshot.get("positions"), list):
        seen: set[str] = set()
        for raw_p in snapshot["positions"]:
            pos = normalize_position(raw_p, acct_uid)
            if pos is None:
                skipped_dust_pos += 1
                continue
            if pos["uid"] not in seen:
                seen.add(pos["uid"])
                row_keys.append(f"position:{pos['uid']}")
    if isinstance(snapshot.get("trades"), list):
        norm_t = []
        for raw_t in snapshot["trades"]:
            tr = normalize_trade(raw_t, acct_uid)
            if tr is None:
                skipped_trades += 1
                continue
            norm_t.append(tr)
        deduped = dedupe_trades(norm_t)
        skipped_trades += max(0, len(norm_t) - len(deduped))
        for tr in deduped:
            row_keys.append(f"trade:{tr['uid']}")

    summaries: list[tuple[str, dict[str, Any]]] = []
    if isinstance(snapshot.get("plugin_summary"), dict):
        ps = snapshot["plugin_summary"]
        pid = str(plugin_id or ps.get("plugin_id") or snapshot.get("plugin_id") or "default").strip().lower()
        summaries.append((pid, ps))
    if isinstance(snapshot.get("plugin_snapshots"), dict):
        for k_pid, raw_e in sorted(snapshot["plugin_snapshots"].items()):
            if isinstance(raw_e, dict):
                summaries.append((str(raw_e.get("plugin_id") or k_pid).strip().lower(), raw_e))

    for pid, entry in summaries:
        compacted = compact_plugin_summary(
            pid, entry, max_plaintext_bytes=PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES
        )
        encoded = json.dumps(compacted, separators=(",", ":"), sort_keys=True, default=str).encode("utf-8")
        summary_bytes[pid] = len(encoded)
        row_keys.append(f"plugin_summary:{pid}")

    return {
        "ok": True,
        "dry_run": True,
        "ai_execution": False,
        "pushed_rows": 0,
        "would_push_rows": len(row_keys),
        "skipped_dust_positions": skipped_dust_pos,
        "skipped_invalid_or_dust_trades": skipped_trades,
        "summary_plaintext_bytes": summary_bytes,
        "row_keys": row_keys,
    }


def _cmd_push(args: argparse.Namespace) -> int:
    input_path = Path(args.input)
    if not input_path.is_file():
        return _emit_error(f"Input file not found: {input_path}", as_json=args.json, code="not_found")
    try:
        snapshot = json.loads(input_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return _emit_error(f"Invalid JSON input ({type(exc).__name__}).", as_json=args.json, code="invalid_json")

    token = os.environ.get(ENV_TOKEN, "").strip()
    passphrase = os.environ.get(ENV_PASSPHRASE, "")

    if args.dry_run and (not token or not passphrase.strip()):
        try:
            res = _dry_run_without_secrets(snapshot, args.plugin_id)
        except SyncValidationError as exc:
            return _emit_error(str(exc), as_json=args.json, code="validation_error")
        _emit(res, as_json=args.json)
        return 0

    if not token:
        return _emit_error(f"Missing {ENV_TOKEN} environment variable.", as_json=args.json, code="missing_token")
    if not passphrase.strip():
        return _emit_error(
            f"Missing {ENV_PASSPHRASE} environment variable.", as_json=args.json, code="missing_passphrase"
        )

    try:
        client = TradeLocalSyncClient(
            relay_url=args.relay,
            device_token=token,
            e2e_passphrase=passphrase,
            device_id=args.device_id,
        )
        res = client.push_snapshot(snapshot, plugin_id=args.plugin_id, dry_run=bool(args.dry_run))
    except (ValueError, SyncError) as exc:
        return _emit_error(str(exc), as_json=args.json, code=type(exc).__name__)
    _emit(res, as_json=args.json)
    return 0


def _cmd_status(args: argparse.Namespace) -> int:
    token = os.environ.get(ENV_TOKEN, "").strip()
    if not token:
        return _emit_error(f"Missing {ENV_TOKEN} environment variable.", as_json=args.json, code="missing_token")
    # Passphrase is not transmitted for status checks; supply placeholder only when unset locally.
    passphrase = os.environ.get(ENV_PASSPHRASE, "") or "status-check-local-only"
    try:
        client = TradeLocalSyncClient(
            relay_url=args.relay,
            device_token=token,
            e2e_passphrase=passphrase,
            device_id=args.device_id,
        )
        res = client.check_status()
    except (ValueError, SyncError) as exc:
        return _emit_error(str(exc), as_json=args.json, code=type(exc).__name__)
    _emit(res, as_json=args.json)
    return 0


def _cmd_encrypt_check(args: argparse.Namespace) -> int:
    input_path = Path(args.input)
    if not input_path.is_file():
        return _emit_error(f"Input file not found: {input_path}", as_json=args.json, code="not_found")
    passphrase = os.environ.get(ENV_PASSPHRASE, "")
    if not passphrase.strip():
        return _emit_error(
            f"Missing {ENV_PASSPHRASE} environment variable.", as_json=args.json, code="missing_passphrase"
        )
    raw = input_path.read_bytes()
    env_bytes = encrypt_envelope(raw, passphrase)
    valid_hdr = is_valid_envelope(env_bytes)
    recovered = decrypt_envelope(env_bytes, passphrase)
    ok = valid_hdr and (recovered == raw)
    result = {
        "ok": ok,
        "wire_format": "TL-E2E-v1",
        "input_bytes": len(raw),
        "envelope_bytes": len(env_bytes),
        "envelope_sha256": hashlib.sha256(env_bytes).hexdigest(),
        "roundtrip_match": recovered == raw,
    }
    _emit(result, as_json=args.json)
    return 0 if ok else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="tradelocal-sync",
        description="Headless zero-knowledge TL-E2E-v1 pusher for TradeLocal Sync v3 (ai_execution: false).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_push = sub.add_parser("push", help="Normalize, encrypt, and push a snapshot JSON to Sync v3.")
    p_push.add_argument("--input", required=True, help="Path to snapshot JSON file.")
    p_push.add_argument("--relay", default=DEFAULT_RELAY_URL, help="Sync relay URL (default: https://tradelocal.ai).")
    p_push.add_argument("--plugin-id", default=None, help="Optional plugin_id for plugin_summary.")
    p_push.add_argument("--device-id", default=None, help="Optional stable device_id.")
    p_push.add_argument("--dry-run", action="store_true", help="Validate and compact without making HTTP requests.")
    p_push.add_argument("--json", action="store_true", help="Emit machine-readable JSON output.")
    p_push.set_defaults(func=_cmd_push)

    p_status = sub.add_parser("status", help="Check Sync v3 room status.")
    p_status.add_argument("--relay", default=DEFAULT_RELAY_URL, help="Sync relay URL (default: https://tradelocal.ai).")
    p_status.add_argument("--device-id", default=None, help="Optional stable device_id.")
    p_status.add_argument("--json", action="store_true", help="Emit machine-readable JSON output.")
    p_status.set_defaults(func=_cmd_status)

    p_enc = sub.add_parser("encrypt-check", help="Verify local TL-E2E-v1 round-trip encryption.")
    p_enc.add_argument("--input", required=True, help="Path to file to test encrypt/decrypt.")
    p_enc.add_argument("--json", action="store_true", help="Emit machine-readable JSON output.")
    p_enc.set_defaults(func=_cmd_encrypt_check)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
