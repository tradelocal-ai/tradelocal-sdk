"""TradeLocal.ai Reference Broker Connector Plugin (Loopback 127.0.0.1 Only).

Demonstrates the canonical `broker` socket using pure Python stdlib and `ctx` APIs only:
- Registers connector metadata + lifecycle callbacks (`on_connect`, `on_disconnect`, `on_submit`, `on_cancel`, `on_update`).
- Records recent gateway callbacks in memory and exposes a read-only diagnostic endpoint:
  `GET /api/p/local-gateway-reference/events`
- Human-in-the-loop only (`ai_execution: false`). Zero external hosts.
"""

from __future__ import annotations

from typing import Any

_RECENT_EVENTS: list[dict[str, Any]] = []


def _record(kind: str, payload: Any, ts_fn: Any) -> dict[str, Any]:
    evt = {
        "kind": kind,
        "ts_utc": ts_fn(),
        "payload": payload if isinstance(payload, dict) else {"value": str(payload or "")},
    }
    _RECENT_EVENTS.append(evt)
    if len(_RECENT_EVENTS) > 50:
        del _RECENT_EVENTS[:-50]
    return evt


def register(ctx: Any) -> None:
    ctx.register_broker_connector(
        {
            "broker_id": "local_gateway_ref",
            "name": "Local Gateway Reference (127.0.0.1)",
            "mode": "local_gateway",
            "description": "Clean-room loopback reference connector for testing and building custom local broker bridges.",
            "supports_brackets": True,
            "supports_replay": False,
            "on_connect": lambda payload=None: _record("connect", payload, ctx.utc_now_iso),
            "on_disconnect": lambda payload=None: _record("disconnect", payload, ctx.utc_now_iso),
            "on_submit": lambda payload=None: _record("submit", payload, ctx.utc_now_iso),
            "on_cancel": lambda payload=None: _record("cancel", payload, ctx.utc_now_iso),
            "on_update": lambda payload=None: _record("update", payload, ctx.utc_now_iso),
        }
    )

    def handle_events(_query: dict[str, list[str]], _body: dict[str, Any]) -> dict[str, Any]:
        return {
            "broker_id": "local_gateway_ref",
            "event_count": len(_RECENT_EVENTS),
            "events": list(reversed(_RECENT_EVENTS[-20:])),
        }

    ctx.register_api("GET", "/events", handle_events)
