# TradeLocal Plugin SDK (`tradelocal-sdk`)

Official **MIT-licensed Open Plugin SDK** for building **TradeLocal.ai** plugins — Universal JavaScript chart indicators & side panels (running identically on Web and Desktop), local Python data/event feeds, loopback broker connectors, and declarative AI prompt packs.

*Created by Stoic Edge.*

- **SDK License:** MIT ([`LICENSE`](LICENSE)) — schemas, validator & self-test CLI, and official starter plugins.
- **Host App:** TradeLocal.ai Core is proprietary Closed-Core (**Free Core `$0` forever** with zero artificial caps on local features; optional TradeLocal Pro at `$29/mo` or `$249/yr`; users own `data/trading.db` 100% forever).
- **Zero Core Leakage:** This repository contains zero `core/`, `ui/`, `plugins_official/`, or `data/` files.

## Quick Start (AI-Proof Self-Test CLI)

```bash
# Run the SDK test suite
pytest -q

# Validate + execute every starter plugin against fixture data
python3 -m tradelocal_sdk test --all plugins --json

# Test a single custom or AI-generated plugin before installing it
python3 -m tradelocal_sdk test ./plugins/ema-ribbon-study --json

# Static schema & security audit only
python3 -m tradelocal_sdk validate ./plugins/session-levels-lite --json

# Start the read-only MIT MCP server for AI coding assistants (Claude Code, Cursor, Codex, Antigravity)
python3 -m tradelocal_sdk mcp-config --json
python3 -m tradelocal_sdk mcp
```

## The 5 Clean Plugin Sockets

| Socket | Runtime | Runs On | What It Builds |
| :--- | :--- | :--- | :--- |
| `indicator` | Universal JS (`indicator.js`) | Web + Desktop | Custom chart overlays, lines, shaded zones, and markers |
| `panel` | Universal JS (`panel.js`) or Declarative JSON (`panel.json`) | Web + Desktop | Custom side panels & live calculators (`mount(container, ctx)` or zero-script declarative JSON safe under Restricted Mode ON) |
| `data` | Local Python (`plugin.py`, TET contract) | Desktop | Custom OHLCV data feeds (`transform_query -> extract_raw -> normalize_records` with `as_of_ts_utc` hygiene) & chart timeline events |
| `broker` | Local Python (`connector.json` + `plugin.py`) | Desktop | Local loopback (`127.0.0.1`) broker connectors (human-in-the-loop) |
| `ai_pack` | Declarative JSON (`prompts.json`) | Desktop | Read-only local SQLite review templates for Ollama AI |

*(Legacy v1 hook names `chart_study`, `workspace_panel`, `data_provider`, `event_source`, `broker_connector`, `broker_csv_adapter`, `ai_prompt_pack`, and `screener_rule` remain 100% supported.)*

## What Is Included

| Path | Contents |
| :--- | :--- |
| `schemas/manifest.schema.json` | JSON Schema Draft 2020-12 for Plugin SDK v1 + Universal JS `manifest.json` |
| `schemas/adapter.schema.json` | JSON Schema Draft 2020-12 for Tier A declarative broker CSV `adapter.json` |
| `schemas/panel.schema.json` | JSON Schema Draft 2020-12 for zero-JS declarative `panel.json` side panels |
| `tradelocal_sdk/validator.py` | Standalone pure-stdlib schema + AST security validator (`--json`) |
| `tradelocal_sdk/tester.py` | End-to-end plugin self-test runner executing JS, Python TET, and declarative specs against fixture bars (`--json`) |
| `tradelocal_sdk/mcp_server.py` | Read-only MIT JSON-RPC 2.0 stdio MCP server (5 resources, 4 tools, 3 prompts) |
| `tradelocal_sdk/ta.mjs` | Zero-dependency MIT technical analysis helpers (`ctx.ta`: `sma`, `ema`, `rma`, `rsi`, `atr`, `macd`, `bollinger`, `vwap`, `supertrend`, `stdev`, `highest`, `lowest`, `crossover`, `crossunder`, `prev`) |
| `plugins/` | Official starter plugins (`ema-ribbon-study`, `session-levels-lite`, `example-declarative-panel`, `example-tet-data-provider`, `trader-review-prompts`, `tradelocal-news-calendar`, `tradelocal-edgar-events`, `local-gateway-reference`, 6 built-in broker CSV adapters, and `example-chart-study`) |
| `tests/test_sdk.py` | Automated validation, execution, and boundary tests |

Contact: `TradeLocal.ai <hello@tradelocal.ai>`.
