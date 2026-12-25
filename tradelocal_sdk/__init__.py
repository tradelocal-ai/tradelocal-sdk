"""Standalone MIT SDK for TradeLocal.ai Deterministic Plugins & Local Agents."""

__version__ = "1.1.0"

__all__ = [
    "AGENT_READONLY_TOOLS",
    "CANONICAL_PLUGIN_SOCKETS",
    "PLUGIN_HOOK_SLOTS",
    "validate_agent_spec",
    "validate_manifest",
    "validate_plugin",
    "test_plugin",
    "__version__",
]


def __getattr__(name: str):
    if name in {
        "AGENT_READONLY_TOOLS",
        "CANONICAL_PLUGIN_SOCKETS",
        "PLUGIN_HOOK_SLOTS",
        "validate_agent_spec",
        "validate_manifest",
        "validate_plugin",
    }:
        from tradelocal_sdk import validator

        return getattr(validator, name)
    if name == "test_plugin":
        from tradelocal_sdk import tester

        return tester.test_plugin
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
