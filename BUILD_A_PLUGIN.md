# Build a Plugin with `tradelocal-sdk` (Plugin SDK v1)

TradeLocal.ai supports a two-tier plugin architecture inspired by **Obsidian** (Restricted Mode ON by default) and **Datasette** (simple hook registration).

## Two-Tier Security Model

| Tier | `"tier"` | Runs in Restricted Mode? | What It Ships |
| :--- | :--- | :---: | :--- |
| **Tier A — Declarative** | `"declarative"` | Yes (Safe by default) | Pure JSON specs (`adapter.json`, prompt packs, static models). Zero arbitrary code execution. |
| **Tier B — Code** | `"code"` | No (Explicit opt-in) | Python (`plugin.py`) + optional ES module UI (`ui.js`). Disabled by default until user opts in. |

## The 8 Extension Hooks

1. `broker_csv_adapter` — Broker CSV parsers, column mappings, and fee tables.
2. `data_provider` — Custom OHLCV, filing, or macro fetchers using `ctx.http_get(url)` and `ctx.get_secret(key)`.
3. `chart_study` — Deterministic indicator/overlay computations (`compute(symbol=, timeframe=, candles=, params=)`).
4. `screener_rule` — Deterministic fundamental or trend rules.
5. `ai_prompt_pack` — Read-only local `Ollama` audit prompt templates.
6. `workspace_panel` — Optional sidebar tab or panel backed by ES module UI.
7. `event_source` — Chart timeline markers registered via `ctx.register_event_source()`.
8. `broker_connector` — Local user-owned broker or paper gateway callbacks inside `plugins_local/` via `ctx.register_broker_connector()`.

## Manifest Requirements (`schemas/manifest.schema.json`)

- Required fields: `id`, `name`, `version`, `min_app_version`, `author`, `license`, `tier`, `slots`
- `id`: lowercase kebab-case slug (`^[a-z0-9][a-z0-9-]{1,62}$`)
- `version`: semantic version (`1.0.0`)
- `ai_execution`: **must be `false`**
- `network`: if `true`, `allowed_hosts` must declare exact hostnames (no wildcards, schemes, or paths)
- `tier == "declarative"`: may NOT define `entrypoint_py`
- `tier == "code"`: must define `entrypoint_py` and/or `entrypoint_ui`

## Validate Your Plugin

```bash
python3 -m tradelocal_sdk.validator plugins/my-plugin --json
```

Pass criteria: `"passed": true`, zero findings, valid manifest schema, `ai_execution: false`, zero obfuscation calls, and outbound HTTP routed strictly through `ctx.http_get()`.
