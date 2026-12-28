"""CLI entrypoint for `python3 -m tradelocal_sdk <validate|test|pine|mcp|mcp-config> ...`."""

from __future__ import annotations

import json
import sys


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in {"-h", "--help"}:
        print(
            "TradeLocal SDK CLI (Deterministic Plugins & Local Agents)\n"
            "Usage:\n"
            "  python3 -m tradelocal_sdk test <plugin_or_agent_dir> [--all] [--json]\n"
            "  python3 -m tradelocal_sdk validate <plugin_or_agent_dir> [--all] [--json]\n"
            "  python3 -m tradelocal_sdk pine <file.pine> [--out <dir>] [--json]\n"
            "  python3 -m tradelocal_sdk mcp\n"
            "  python3 -m tradelocal_sdk mcp-config [--json]"
        )
        return 0
    cmd = args[0].strip().lower()
    rest = args[1:]
    if cmd == "test":
        from tradelocal_sdk.tester import main as tester_main

        return tester_main(rest)
    if cmd == "validate":
        from tradelocal_sdk.validator import main as validator_main

        return validator_main(rest)
    if cmd == "pine":
        from tradelocal_sdk.pine_converter import main as pine_main

        return pine_main(rest)
    if cmd == "mcp":
        from tradelocal_sdk.mcp_server import serve_sdk_mcp_stdio

        return serve_sdk_mcp_stdio()
    if cmd == "mcp-config":
        from tradelocal_sdk.mcp_server import build_sdk_mcp_client_config

        cfg = build_sdk_mcp_client_config()
        print(json.dumps(cfg, indent=2))
        return 0
    # Default shortcut: treat path directly as validate
    from tradelocal_sdk.validator import main as validator_main

    return validator_main(args)


if __name__ == "__main__":
    raise SystemExit(main())
