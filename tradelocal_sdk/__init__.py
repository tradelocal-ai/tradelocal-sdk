"""Standalone MIT Open Plugin SDK for TradeLocal.ai."""

__version__ = "1.1.0"

__all__ = [
    "CANONICAL_PLUGIN_SOCKETS",
    "PLUGIN_HOOK_SLOTS",
    "validate_manifest",
    "validate_plugin",
    "test_plugin",
    "__version__",
]


def __getattr__(name: str):
    if name in {"CANONICAL_PLUGIN_SOCKETS", "PLUGIN_HOOK_SLOTS", "validate_manifest", "validate_plugin"}:
        from tradelocal_sdk import validator

        return getattr(validator, name)
    if name == "test_plugin":
        from tradelocal_sdk import tester

        return tester.test_plugin
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
