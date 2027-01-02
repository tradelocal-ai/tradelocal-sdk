"""Tests for pure-stdlib TL-E2E-v1 crypto, TradeLocalSyncClient, and tradelocal-sync CLI."""

from __future__ import annotations

import ast
import base64
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import sys
import threading
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest

import tradelocal_sdk
from tradelocal_sdk import TradeLocalSyncClient, decrypt_envelope, encrypt_envelope
from tradelocal_sdk.e2e_crypto import (
    GZIP_MAGIC,
    MAGIC,
    MIN_ENVELOPE_LEN,
    decrypt_json_b64,
    encrypt_json_b64,
    is_valid_envelope,
    maybe_gunzip,
)
from tradelocal_sdk.sync_cli import main as sync_cli_main
from tradelocal_sdk.sync_client import (
    PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES,
    PLUGIN_SUMMARY_MAX_WIRE_BYTES,
    SyncAuthError,
    SyncOfflineError,
    SyncValidationError,
    compact_plugin_summary,
    dedupe_trades,
    normalize_account,
    normalize_position,
    normalize_trade,
)

SDK_ROOT = Path(__file__).resolve().parents[1]
TEST_PASSPHRASE = "correct horse battery staple sync-v3"
TEST_TOKEN = "tlbot_test_token_0123456789abcdef"


class _MockSyncV3Relay:
    """In-process ThreadingHTTPServer emulating Sync v3 push, status, and R2 blobs."""

    def __init__(self, *, valid_tokens: set[str] | None = None) -> None:
        self.valid_tokens = set(valid_tokens or {TEST_TOKEN})
        self.lock = threading.Lock()
        self.rev = 0
        self.rows: list[dict[str, Any]] = []
        self.blobs: dict[str, tuple[str, bytes]] = {}
        self.requests: list[tuple[str, str]] = []
        relay = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
                return

            def _send_json(self, code: int, obj: dict[str, Any]) -> None:
                raw = json.dumps(obj).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def _authorized(self) -> bool:
                auth = str(self.headers.get("Authorization") or "")
                if not auth.startswith("Bearer "):
                    return False
                token = auth[len("Bearer ") :].strip()
                return token in relay.valid_tokens

            def do_GET(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                with relay.lock:
                    relay.requests.append(("GET", parsed.path))
                if not self._authorized():
                    self._send_json(401, {"ok": False, "error": "Unauthorized"})
                    return
                if parsed.path == "/api/sync/v3/status":
                    with relay.lock:
                        self._send_json(
                            200,
                            {
                                "ok": True,
                                "enabled": True,
                                "room_epoch": "test-epoch-1",
                                "latest_rev": relay.rev,
                                "row_count": len(relay.rows),
                                "peers": 2,
                            },
                        )
                    return
                self._send_json(404, {"ok": False, "error": "Not found"})

            def do_HEAD(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                with relay.lock:
                    relay.requests.append(("HEAD", parsed.path))
                if not self._authorized():
                    self.send_response(401)
                    self.end_headers()
                    return
                if parsed.path == "/api/sync/blobs":
                    sha = (parse_qs(parsed.query).get("sha256") or [""])[0]
                    with relay.lock:
                        entry = relay.blobs.get(sha)
                    if not entry:
                        self.send_response(404)
                        self.end_headers()
                        return
                    _, data = entry
                    self.send_response(200)
                    self.send_header("ETag", f'"{sha}"')
                    self.send_header("X-Blob-Bytes", str(len(data)))
                    self.send_header("X-R2-Key", f"sync-blobs/test/{sha}.bin")
                    self.end_headers()
                    return
                self.send_response(404)
                self.end_headers()

            def do_PUT(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                with relay.lock:
                    relay.requests.append(("PUT", parsed.path))
                if not self._authorized():
                    self._send_json(401, {"ok": False, "error": "Unauthorized"})
                    return
                if parsed.path == "/api/sync/blobs":
                    qs = parse_qs(parsed.query)
                    sha = (qs.get("sha256") or [""])[0]
                    kind = (qs.get("kind") or ["generic"])[0]
                    if kind not in {"plugin_bundle", "plugin_memo", "plugin_detail", "generic"}:
                        self._send_json(400, {"ok": False, "error": "invalid_kind"})
                        return
                    length = int(self.headers.get("Content-Length") or "0")
                    body = self.rfile.read(length)
                    if not is_valid_envelope(body):
                        self._send_json(400, {"ok": False, "error": "invalid_e2e_envelope"})
                        return
                    actual_sha = hashlib.sha256(body).hexdigest()
                    if actual_sha != sha:
                        self._send_json(400, {"ok": False, "error": "sha256_mismatch"})
                        return
                    with relay.lock:
                        relay.blobs[sha] = (kind, body)
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "deduplicated": False,
                            "sha256": sha,
                            "r2_key": f"sync-blobs/test/{sha}.bin",
                            "bytes": len(body),
                            "updated_at_utc": "2027-01-02T16:00:00Z",
                        },
                    )
                    return
                self._send_json(404, {"ok": False, "error": "Not found"})

            def do_POST(self) -> None:  # noqa: N802
                parsed = urlparse(self.path)
                with relay.lock:
                    relay.requests.append(("POST", parsed.path))
                if not self._authorized():
                    self._send_json(401, {"ok": False, "error": "Unauthorized"})
                    return
                if parsed.path == "/api/sync/v3/push":
                    length = int(self.headers.get("Content-Length") or "0")
                    body = json.loads(self.rfile.read(length).decode("utf-8"))
                    rows = body.get("rows")
                    if not isinstance(rows, list):
                        self._send_json(400, {"ok": False, "error": "Missing rows"})
                        return
                    for r in rows:
                        if r.get("scope") == "full_vault":
                            if r.get("encryption_mode") != "e2e" or r.get("payload_json") != "":
                                self._send_json(400, {"ok": False, "error": "Expected e2e row"})
                                return
                            b64 = str(r.get("payload_b64") or "")
                            if not is_valid_envelope(base64.b64decode(b64)):
                                self._send_json(400, {"ok": False, "error": "Invalid TL-E2E-v1"})
                                return
                            if (
                                r.get("entity_type") == "plugin_summary"
                                and len(b64) > PLUGIN_SUMMARY_MAX_WIRE_BYTES
                            ):
                                self._send_json(400, {"ok": False, "error": "payload_too_large"})
                                return
                    with relay.lock:
                        relay.rows.extend(rows)
                        relay.rev += len(rows)
                        latest = relay.rev
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "room_epoch": "test-epoch-1",
                            "rev": latest,
                            "latest_rev": latest,
                            "applied": len(rows),
                            "deduped": 0,
                            "stale": 0,
                            "conflicts": [],
                        },
                    )
                    return
                self._send_json(404, {"ok": False, "error": "Not found"})

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._server.server_address[1]}"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)

    def __enter__(self) -> "_MockSyncV3Relay":
        self._thread.start()
        return self

    def __exit__(self, *args: Any) -> None:
        self._server.shutdown()
        self._server.server_close()

    def count_requests(self, method: str, path: str) -> int:
        with self.lock:
            return sum(1 for m, p in self.requests if m == method and p == path)


def test_top_level_exports_preserved() -> None:
    assert hasattr(tradelocal_sdk, "TradeLocalSyncClient")
    assert hasattr(tradelocal_sdk, "encrypt_envelope")
    assert hasattr(tradelocal_sdk, "decrypt_envelope")
    assert hasattr(tradelocal_sdk, "validate_manifest")
    assert hasattr(tradelocal_sdk, "test_plugin")


def test_e2e_envelope_roundtrip_and_tamper_rejection() -> None:
    for sample in (b"", b"hello tradelocal", b"A" * 2048, bytes(range(256))):
        env = encrypt_envelope(sample, TEST_PASSPHRASE)
        assert env.startswith(MAGIC)
        assert len(env) == MIN_ENVELOPE_LEN + len(sample)
        assert is_valid_envelope(env)
        assert decrypt_envelope(env, TEST_PASSPHRASE) == sample

        with pytest.raises(ValueError):
            decrypt_envelope(env, "wrong passphrase")

        # Flip a byte in salt/iv/body or tag -> must reject
        for idx in (len(MAGIC), len(env) - 1, len(env) // 2):
            tampered = bytearray(env)
            tampered[idx] ^= 0x01
            with pytest.raises(ValueError):
                decrypt_envelope(bytes(tampered), TEST_PASSPHRASE)

    assert not is_valid_envelope(b'{"plaintext": true}')
    assert not is_valid_envelope(b"[1, 2, 3]")
    assert not is_valid_envelope(MAGIC + b"short")

    big_obj = {"memo": "Signal rationale " * 300, "ai_execution": False}
    b64 = encrypt_json_b64(big_obj, TEST_PASSPHRASE, compress=True)
    raw_plain = decrypt_envelope(base64.b64decode(b64), TEST_PASSPHRASE)
    assert raw_plain.startswith(GZIP_MAGIC)
    assert decrypt_json_b64(b64, TEST_PASSPHRASE) == big_obj


def test_e2e_cross_repo_interop_with_core_if_present() -> None:
    core_root = SDK_ROOT.parent / "tradelocal"
    core_e2e = core_root / "core" / "e2e_sync.py"
    if not core_e2e.is_file():
        pytest.skip("Sibling core repository not present")

    added = False
    if str(core_root) not in sys.path:
        sys.path.insert(0, str(core_root))
        added = True
    try:
        from core import e2e_sync as core_crypto
    except Exception as exc:
        pytest.skip(f"core.e2e_sync unavailable in this env: {exc}")
    finally:
        if added:
            sys.path.remove(str(core_root))

    sample = json.dumps({"symbol": "AAPL", "net_pnl": 125.5, "note": "z" * 1500}).encode("utf-8")
    sdk_env = encrypt_envelope(sample, TEST_PASSPHRASE)
    assert core_crypto.decrypt_envelope(sdk_env, TEST_PASSPHRASE) == sample

    core_env = core_crypto.encrypt_envelope(sample, TEST_PASSPHRASE)
    assert decrypt_envelope(core_env, TEST_PASSPHRASE) == sample


def test_normalizers_dust_dedupe_and_ai_execution_guard() -> None:
    acct = normalize_account(
        {"broker": "Alpaca", "label": "Paper Bot", "account_mode": "live", "starting_equity": 50000}
    )
    assert acct["account_mode"] == "external_readonly"
    acct_again = normalize_account({"broker": "alpaca", "label": "Paper Bot"})
    assert acct["uid"] == acct_again["uid"]

    # Sub-$1 dust position suppressed; volatile MTM keys stripped
    assert normalize_position({"symbol": "ETH-USD", "qty": 0.0001, "avg_entry_price": 2000.0}, acct["uid"]) is None
    pos = normalize_position(
        {
            "symbol": "SPY",
            "side": "buy",
            "qty": 2,
            "entry_price": 500.0,
            "current_price": 505.0,
            "unrealized_pnl": 10.0,
            "bid": 504.9,
            "ask": 505.1,
        },
        acct["uid"],
    )
    assert pos is not None
    assert pos["direction"] == "LONG"
    for vk in ("current_price", "unrealized_pnl", "bid", "ask"):
        assert vk not in pos

    # Invalid closed trade, dust trade, and closing fill suppressed
    assert (
        normalize_trade(
            {
                "symbol": "AAPL",
                "direction": "LONG",
                "status": "closed",
                "qty": 10,
                "avg_entry_price": 150.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
                "avg_exit_price": None,
                "exit_ts_utc": "2027-01-02T15:00:00Z",
            },
            acct["uid"],
        )
        is None
    )
    assert (
        normalize_trade(
            {
                "symbol": "AAPL",
                "direction": "LONG",
                "status": "closed",
                "qty": 10,
                "avg_entry_price": 150.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
                "avg_exit_price": 155.0,
                "exit_ts_utc": "",
            },
            acct["uid"],
        )
        is None
    )
    assert (
        normalize_trade(
            {
                "symbol": "AAPL",
                "direction": "LONG",
                "status": "open",
                "qty": 0.001,
                "avg_entry_price": 150.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
            },
            acct["uid"],
        )
        is None
    )
    assert (
        normalize_trade(
            {
                "symbol": "AAPL",
                "direction": "SHORT",
                "is_closing_fill": True,
                "qty": 10,
                "avg_entry_price": 155.0,
                "entry_ts_utc": "2027-01-02T15:00:00Z",
            },
            acct["uid"],
        )
        is None
    )

    t1 = normalize_trade(
        {
            "symbol": "AAPL",
            "direction": "BUY",
            "status": "closed",
            "qty": 10,
            "avg_entry_price": 150.0,
            "avg_exit_price": 155.0,
            "entry_ts_utc": "2027-01-02T14:30:00Z",
            "exit_ts_utc": "2027-01-02T15:00:00Z",
            "gross_pnl": 50.0,
            "fees": 2.5,
        },
        acct["uid"],
    )
    assert t1 is not None and t1["net_pnl"] == 47.5
    t1_dup = dict(t1)
    phantom_open = normalize_trade(
        {
            "symbol": "AAPL",
            "direction": "SHORT",
            "status": "open",
            "qty": 10,
            "avg_entry_price": 155.0,
            "entry_ts_utc": "2027-01-02T15:00:00Z",
        },
        acct["uid"],
    )
    assert phantom_open is not None
    assert len(dedupe_trades([t1, t1_dup, phantom_open])) == 1

    # ai_execution: true permanently refused
    with pytest.raises(SyncValidationError):
        normalize_account({"label": "Bad", "ai_execution": True})
    with pytest.raises(SyncValidationError):
        compact_plugin_summary("bad-bot", {"ai_execution": True, "state": {}})


def test_headless_vps_push_cold_blobs_dedupe_and_tick_suppression() -> None:
    memo_24k = "Quarterly systematic allocation note.\n" * 650
    assert len(memo_24k.encode("utf-8")) > 24_000

    snapshot = {
        "ai_execution": False,
        "account": {"broker": "ibkr", "label": "VPS Quant Pod", "starting_equity": 100000},
        "positions": [
            {
                "symbol": "QQQ",
                "direction": "LONG",
                "qty": 5,
                "avg_entry_price": 450.0,
                "current_price": 452.0,
                "unrealized_pnl": 10.0,
                "mtm_updated_at_utc": "2027-01-02T15:55:00Z",
            },
            # Sub-$1 dust position must be suppressed
            {"symbol": "DOGE-USD", "direction": "LONG", "qty": 1, "avg_entry_price": 0.25},
        ],
        "trades": [
            {
                "symbol": "MSFT",
                "direction": "LONG",
                "status": "closed",
                "qty": 4,
                "avg_entry_price": 400.0,
                "avg_exit_price": 410.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
                "exit_ts_utc": "2027-01-02T15:00:00Z",
                "gross_pnl": 40.0,
                "fees": 1.0,
            },
            # Duplicate closing fill
            {
                "symbol": "MSFT",
                "direction": "LONG",
                "status": "closed",
                "qty": 4,
                "avg_entry_price": 400.0,
                "avg_exit_price": 410.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
                "exit_ts_utc": "2027-01-02T15:00:00Z",
                "gross_pnl": 40.0,
                "fees": 1.0,
            },
            # Invalid closed trade missing exit price
            {
                "symbol": "NVDA",
                "direction": "LONG",
                "status": "closed",
                "qty": 1,
                "avg_entry_price": 120.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
                "exit_ts_utc": "2027-01-02T15:00:00Z",
            },
            # Sub-$1 dust trade
            {
                "symbol": "SOL-USD",
                "direction": "LONG",
                "status": "open",
                "qty": 0.001,
                "avg_entry_price": 100.0,
                "entry_ts_utc": "2027-01-02T14:30:00Z",
            },
        ],
        "plugin_summary": {
            "plugin_id": "vps-alpha-pod",
            "name": "VPS Alpha Pod",
            "version": "1.2.0",
            "captured_at_utc": "2027-01-02T15:55:00Z",
            "state": {
                "ok": True,
                "regime": "risk_on",
                "current_price": 452.0,
                "unrealized_pnl": 10.0,
                "memo": {"active_memo": {"filename": "2027-01-02.md", "content_md": memo_24k}},
            },
        },
    }

    with _MockSyncV3Relay() as relay:
        client = TradeLocalSyncClient(
            relay_url=relay.url,
            device_token=TEST_TOKEN,
            e2e_passphrase=TEST_PASSPHRASE,
            device_id="vps-node-1",
        )
        assert TEST_TOKEN not in repr(client)
        assert TEST_PASSPHRASE not in repr(client)

        res1 = client.push_snapshot(snapshot)
        assert res1["ok"] is True
        assert res1["pushed_rows"] == 4  # account + 1 position + 1 trade + 1 plugin_summary
        assert res1["skipped_dust_positions"] == 1
        assert res1["skipped_invalid_or_dust_trades"] == 3
        assert res1["cold_blobs_uploaded"] == 2  # plugin_detail + plugin_memo

        # Verify every row arrived TL-E2E-v1 encrypted and decrypts identically
        types_seen = set()
        summary_rec: dict[str, Any] = {}
        for wire in relay.rows:
            assert wire["scope"] == "full_vault"
            assert wire["encryption_mode"] == "e2e"
            assert wire["payload_json"] == ""
            raw_b64 = wire["payload_b64"]
            decoded_inner = decrypt_json_b64(raw_b64, TEST_PASSPHRASE)
            types_seen.add(wire["entity_type"])
            if wire["entity_type"] == "account":
                assert decoded_inner["record"]["account_mode"] == "external_readonly"
            elif wire["entity_type"] == "trade":
                assert decoded_inner["record"]["net_pnl"] == 39.0
            elif wire["entity_type"] == "position":
                assert "current_price" not in decoded_inner["record"]
            elif wire["entity_type"] == "plugin_summary":
                assert len(raw_b64) <= PLUGIN_SUMMARY_MAX_WIRE_BYTES
                assert len(json.dumps(decoded_inner, separators=(",", ":")).encode("utf-8")) <= PLUGIN_SUMMARY_MAX_PLAINTEXT_BYTES
                summary_rec = decoded_inner["record"]
        assert types_seen == {"account", "position", "trade", "plugin_summary"}
        assert "memo_blob" in summary_rec and "detail_blob" in summary_rec

        # Verify cold memo blob decrypts identically to the 24 KB memo
        memo_sha = summary_rec["memo_blob"]["sha256"]
        _, raw_blob_env = relay.blobs[memo_sha]
        assert maybe_gunzip(decrypt_envelope(raw_blob_env, TEST_PASSPHRASE)).decode("utf-8") == memo_24k

        pushes_after_first = relay.count_requests("POST", "/api/sync/v3/push")
        puts_after_first = relay.count_requests("PUT", "/api/sync/blobs")
        heads_after_first = relay.count_requests("HEAD", "/api/sync/blobs")

        # Second push with ONLY volatile MTM price ticks & timestamp bumped -> ZERO push, ZERO HEAD/PUT!
        tick_snapshot = json.loads(json.dumps(snapshot))
        tick_snapshot["positions"][0]["current_price"] = 499.99
        tick_snapshot["positions"][0]["unrealized_pnl"] = 249.95
        tick_snapshot["positions"][0]["mtm_updated_at_utc"] = "2027-01-02T15:56:00Z"
        tick_snapshot["plugin_summary"]["captured_at_utc"] = "2027-01-02T15:56:00Z"
        tick_snapshot["plugin_summary"]["state"]["current_price"] = 499.99
        tick_snapshot["plugin_summary"]["state"]["unrealized_pnl"] = 249.95

        res2 = client.push_snapshot(tick_snapshot)
        assert res2["ok"] is True
        assert res2["pushed_rows"] == 0
        assert res2["skipped_unchanged"] == 4
        assert relay.count_requests("POST", "/api/sync/v3/push") == pushes_after_first
        assert relay.count_requests("PUT", "/api/sync/blobs") == puts_after_first
        assert relay.count_requests("HEAD", "/api/sync/blobs") == heads_after_first

        # Direct push_cold_blob repeat hits local in-memory cache (zero HEAD/PUT)
        blob_res = client.push_cold_blob(memo_24k, kind="plugin_memo", logical_id="vps-alpha-pod")
        assert blob_res["local_hit"] is True and blob_res["uploaded"] is False
        assert relay.count_requests("PUT", "/api/sync/blobs") == puts_after_first
        assert relay.count_requests("HEAD", "/api/sync/blobs") == heads_after_first


def test_revoked_token_and_airplane_mode_guards(monkeypatch: pytest.MonkeyPatch) -> None:
    with _MockSyncV3Relay(valid_tokens={TEST_TOKEN}) as relay:
        revoked = TradeLocalSyncClient(
            relay_url=relay.url,
            device_token="tlbot_revoked_token_xyz",
            e2e_passphrase=TEST_PASSPHRASE,
        )
        with pytest.raises(SyncAuthError) as exc_info:
            revoked.check_status()
        assert exc_info.value.status_code == 401
        assert "tlbot_revoked_token_xyz" not in str(exc_info.value)
        assert TEST_PASSPHRASE not in str(exc_info.value)

        # airplane_mode=True blocks all HTTP calls
        offline = TradeLocalSyncClient(
            relay_url=relay.url,
            device_token=TEST_TOKEN,
            e2e_passphrase=TEST_PASSPHRASE,
            airplane_mode=True,
        )
        reqs_before = len(relay.requests)
        with pytest.raises(SyncOfflineError):
            offline.check_status()
        with pytest.raises(SyncOfflineError):
            offline.push_rows([])
        with pytest.raises(SyncOfflineError):
            offline.push_cold_blob(b"hello", kind="plugin_detail", logical_id="p1")
        assert len(relay.requests) == reqs_before

        # TRADELOCAL_AIRPLANE_MODE=1 env blocks even airplane_mode=False clients
        monkeypatch.setenv("TRADELOCAL_AIRPLANE_MODE", "1")
        online_client = TradeLocalSyncClient(
            relay_url=relay.url,
            device_token=TEST_TOKEN,
            e2e_passphrase=TEST_PASSPHRASE,
        )
        with pytest.raises(SyncOfflineError):
            online_client.check_status()
        assert len(relay.requests) == reqs_before


def test_cli_dry_run_status_encrypt_check_and_ai_execution_refusal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    snap_path = tmp_path / "snapshot.json"
    snap_path.write_text(
        json.dumps(
            {
                "ai_execution": False,
                "account": {"broker": "external", "label": "CLI Test"},
                "plugin_summary": {"plugin_id": "cli-bot", "state": {"memo": "M" * 6000}},
            }
        ),
        encoding="utf-8",
    )

    # Dry-run works even without secrets in env
    monkeypatch.delenv("TRADELOCAL_DEVICE_TOKEN", raising=False)
    monkeypatch.delenv("TRADELOCAL_E2E_PASSPHRASE", raising=False)
    rc = sync_cli_main(["push", "--input", str(snap_path), "--dry-run", "--json"])
    assert rc == 0
    out = json.loads(capsys.readouterr().out)
    assert out["ok"] is True and out["dry_run"] is True and out["ai_execution"] is False
    assert out["would_push_rows"] == 2

    # Refuses ai_execution: true
    bad_path = tmp_path / "bad.json"
    bad_path.write_text(json.dumps({"ai_execution": True, "account": {"label": "X"}}), encoding="utf-8")
    assert sync_cli_main(["push", "--input", str(bad_path), "--dry-run", "--json"]) == 1
    bad_out = json.loads(capsys.readouterr().out)
    assert bad_out["ok"] is False

    # encrypt-check + status against local mock relay without leaking secrets
    monkeypatch.setenv("TRADELOCAL_DEVICE_TOKEN", TEST_TOKEN)
    monkeypatch.setenv("TRADELOCAL_E2E_PASSPHRASE", TEST_PASSPHRASE)
    assert sync_cli_main(["encrypt-check", "--input", str(snap_path), "--json"]) == 0
    enc_raw = capsys.readouterr().out
    assert TEST_PASSPHRASE not in enc_raw
    assert json.loads(enc_raw)["roundtrip_match"] is True

    with _MockSyncV3Relay() as relay:
        assert sync_cli_main(["status", "--relay", relay.url, "--json"]) == 0
        st_raw = capsys.readouterr().out
        assert TEST_TOKEN not in st_raw and TEST_PASSPHRASE not in st_raw
        assert json.loads(st_raw)["ok"] is True


def test_pure_stdlib_and_brand_firewall_on_new_files() -> None:
    new_py_files = [
        SDK_ROOT / "tradelocal_sdk" / "e2e_crypto.py",
        SDK_ROOT / "tradelocal_sdk" / "sync_client.py",
        SDK_ROOT / "tradelocal_sdk" / "sync_cli.py",
    ]
    allowed_roots = set(sys.stdlib_module_names) | {"tradelocal_sdk"}
    forbidden_text_re = re.compile(
        r"/Users/|/home/|C:\\\\Users\\\\|prop[\s_-]*firm|funded[\s_-]*challenge|topstep|apex[\s_-]*trader|stoicedge\.com|skool|substack",
        re.IGNORECASE,
    )

    for fpath in new_py_files:
        src = fpath.read_text(encoding="utf-8")
        assert not forbidden_text_re.search(src), f"Firewall violation in {fpath.name}"
        tree = ast.parse(src)
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".")[0]
                    assert root in allowed_roots and root != "ctypes", f"Disallowed import {root} in {fpath.name}"
            elif isinstance(node, ast.ImportFrom) and node.module:
                root = node.module.split(".")[0]
                assert root in allowed_roots and root != "ctypes", f"Disallowed import {root} in {fpath.name}"

    pyproject_text = (SDK_ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert 'dependencies = []' in pyproject_text
    assert 'license = { text = "MIT" }' in pyproject_text
    assert not forbidden_text_re.search(pyproject_text)
