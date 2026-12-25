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
```

## The 5 Clean Plugin Sockets

| Socket | Runtime | Runs On | What It Builds |
| :--- | :--- | :--- | :--- |
| `indicator` | Universal JS (`indicator.js`) | Web + Desktop | Custom chart overlays, lines, shaded zones, and markers |
| `panel` | Universal JS (`panel.js`) | Web + Desktop | Custom side panels & live calculators (`mount(container, ctx)`) |
| `data` | Local Python (`plugin.py`) | Desktop | Custom OHLCV data feeds & chart timeline events (`ctx.http_get`) |
| `broker` | Local Python (`connector.json` + `plugin.py`) | Desktop | Local loopback (`127.0.0.1`) broker connectors (human-in-the-loop) |
| `ai_pack` | Declarative JSON (`prompts.json`) | Desktop | Read-only local SQLite review templates for Ollama AI |

*(Legacy v1 hook names `chart_study`, `workspace_panel`, `data_provider`, `event_source`, `broker_connector`, `broker_csv_adapter`, `ai_prompt_pack`, and `screener_rule` remain 100% supported.)*

## What Is Included

| Path | Contents |
| :--- | :--- |
| `schemas/manifest.schema.json` | JSON Schema Draft 2020-12 for Plugin SDK v1 + Universal JS `manifest.json` |
| `schemas/adapter.schema.json` | JSON Schema Draft 2020-12 for Tier A declarative broker CSV `adapter.json` |
| `tradelocal_sdk/validator.py` | Standalone pure-stdlib schema + AST security validator (`--json`) |
| `tradelocal_sdk/tester.py` | End-to-end plugin self-test runner executing JS & Python plugins against fixture bars (`--json`) |
| `tradelocal_sdk/ta.mjs` | Zero-dependency MIT technical analysis helpers (`ctx.ta`: `sma`, `ema`, `rma`, `rsi`, `atr`, `macd`, `bollinger`, `vwap`, `supertrend`, `stdev`, `highest`, `lowest`, `crossover`, `crossunder`, `prev`) |
| `plugins/` | Official starter plugins (`ema-ribbon-study`, `session-levels-lite`, `trader-review-prompts`, `tradelocal-news-calendar`, `tradelocal-edgar-events`, `local-gateway-reference`, 6 built-in broker CSV adapters, and `example-chart-study`) |
| `tests/test_sdk.py` | Automated validation, execution, and boundary tests |

Contact: `TradeLocal.ai <hello@tradelocal.ai>`.
