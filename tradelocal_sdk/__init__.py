"""Standalone MIT Open Plugin SDK for TradeLocal.ai."""

__version__ = "1.0.0"

__all__ = ["PLUGIN_HOOK_SLOTS", "validate_manifest", "validate_plugin", "__version__"]


def __getattr__(name: str):
    if name in {"PLUGIN_HOOK_SLOTS", "validate_manifest", "validate_plugin"}:
        from tradelocal_sdk import validator

        return getattr(validator, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
