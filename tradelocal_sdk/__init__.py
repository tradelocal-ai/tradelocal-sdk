"""Standalone MIT SDK for TradeLocal.ai Deterministic Plugins & Local Agents."""

__version__ = "1.1.0"

__all__ = [
    "AGENT_READONLY_TOOLS",
    "CANONICAL_PLUGIN_SOCKETS",
    "PLUGIN_HOOK_SLOTS",
    "SLOT_ALIASES",
    "TradeLocalSyncClient",
    "decrypt_envelope",
    "encrypt_envelope",
    "normalize_socket_slot",
    "validate_agent_spec",
    "validate_alert_spec",
    "validate_chart_tool_spec",
    "validate_grader_spec",
    "validate_manifest",
    "validate_pack_spec",
    "validate_panel_spec",
    "validate_plugin",
    "validate_scanner_spec",
    "validate_strategy_spec",
    "test_plugin",
    "__version__",
]


def __getattr__(name: str):
    if name in {
        "AGENT_READONLY_TOOLS",
        "CANONICAL_PLUGIN_SOCKETS",
        "PLUGIN_HOOK_SLOTS",
        "SLOT_ALIASES",
        "normalize_socket_slot",
        "validate_agent_spec",
        "validate_alert_spec",
        "validate_chart_tool_spec",
        "validate_grader_spec",
        "validate_manifest",
        "validate_pack_spec",
        "validate_panel_spec",
        "validate_plugin",
        "validate_scanner_spec",
        "validate_strategy_spec",
    }:
        from tradelocal_sdk import validator

        return getattr(validator, name)
    if name == "test_plugin":
        from tradelocal_sdk import tester

        return tester.test_plugin
    if name == "TradeLocalSyncClient":
        from tradelocal_sdk import sync_client

        return sync_client.TradeLocalSyncClient
    if name in {"encrypt_envelope", "decrypt_envelope"}:
        from tradelocal_sdk import e2e_crypto

        return getattr(e2e_crypto, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
