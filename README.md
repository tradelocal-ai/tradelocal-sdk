# TradeLocal Plugin SDK (`tradelocal-sdk`)

Official **MIT-licensed Open Plugin SDK** for building **TradeLocal.ai** plugins, broker CSV adapters, chart studies, data providers, and read-only local AI prompt packs.

*Created by Stoic Edge.*

- **SDK License:** MIT ([`LICENSE`](LICENSE)) — schemas, validator CLI, and official starter plugins.
- **Host App:** TradeLocal.ai Core desktop app is proprietary Closed-Core (**Free Core `$0` forever** with zero artificial caps on local features; optional TradeLocal Pro at `$29/mo` or `$249/yr`, 14-day free trial; users own `data/trading.db` 100% forever).
- **Zero Core Leakage:** This repository contains zero `core/`, `ui/`, `plugins_official/`, or `data/` files.

## Quick Start

```bash
# Run the SDK test suite
pytest -q

# Validate every starter plugin
python3 -m tradelocal_sdk.validator --all plugins --json

# Validate a single custom plugin
python3 -m tradelocal_sdk.validator plugins/example-chart-study --json
```

## What Is Included

| Path | Contents |
| :--- | :--- |
| `schemas/manifest.schema.json` | JSON Schema Draft 2020-12 for Plugin SDK v1 `manifest.json` |
| `schemas/adapter.schema.json` | JSON Schema Draft 2020-12 for Tier A declarative broker CSV `adapter.json` |
| `tradelocal_sdk/validator.py` | Standalone pure-stdlib PEP 723 CLI validator (`--json`) |
| `plugins/` | 8 essential official starter plugins (6 broker CSV adapters + News Calendar + SEC EDGAR) + `example-chart-study` EMA/SMA ribbon reference |
| `tests/test_sdk.py` | Automated validation, execution, and clean-boundary tests |

## Reading Personal API Keys Safely (`ctx.get_secret`)

Built-in free and BYOK market data feeds run directly inside TradeLocal Core. Custom local plugins that need personal API keys can read them strictly via `ctx.get_secret("MY_API_KEY")` (backed by `.env` or `0600` `data/secrets.local.json`, never `data/trading.db`) without ever importing private `core.*` modules. All pure-JSON Tier A adapters, `example-chart-study`, and event plugins use pure Python 3.11+ standard library only.

Contact: `TradeLocal.ai <hello@tradelocal.ai>`.
