# Build a Plugin with `tradelocal-sdk` (5 Clean Sockets)

TradeLocal.ai plugins plug into **5 clean, versioned sockets** with a strict trust boundary and crash isolation so a broken plugin can never crash Core charts or corrupt `data/trading.db`.

## The 5 Sockets

1. **`indicator` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["indicator"]`, `"runtime": "js"`, `"entrypoint_indicator": "indicator.js"`.
   - Export `compute(bars, params, ctx)` returning `{ series, lines, zones, markers, summary }`.
   - Reference: [`plugins/ema-ribbon-study/`](plugins/ema-ribbon-study/).
2. **`panel` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["panel"]`, `"runtime": "js"`, `"entrypoint_ui": "panel.js"`.
   - Export `mount(container, ctx)` receiving `{ host, getBars, getSymbol, getTimeframe, esc, getSetting, setSetting, showToast }`.
   - Reference: [`plugins/session-levels-lite/`](plugins/session-levels-lite/).
3. **`data` (Local Python — Desktop):**
   - Declare `"slots": ["data"]` (or `"data_provider"` / `"event_source"`), `"entrypoint_py": "plugin.py"`.
   - Register via `ctx.register_hook("data", ...)` or `ctx.register_event_source(...)`.
   - Route ALL outbound calls through `ctx.http_get(url)` with exact hostnames in `"allowed_hosts"`. Read keys via `ctx.get_secret("KEY_NAME")`.
   - References: [`plugins/tradelocal-news-calendar/`](plugins/tradelocal-news-calendar/), [`plugins/tradelocal-edgar-events/`](plugins/tradelocal-edgar-events/).
4. **`broker` (Local Python — Desktop Loopback):**
   - Declare `"slots": ["broker"]`, `"connector_spec": "connector.json"`, `"entrypoint_py": "plugin.py"`, `"ai_execution": false`.
   - Register via `ctx.register_broker_connector({...})` with lifecycle callbacks (`on_connect`, `on_disconnect`, `on_submit`, `on_cancel`, `on_update`).
   - Reference: [`plugins/local-gateway-reference/`](plugins/local-gateway-reference/).
5. **`ai_pack` (Declarative JSON — Zero Code):**
   - Declare `"tier": "declarative"`, `"slots": ["ai_pack"]`, `"prompt_spec": "prompts.json"`.
   - Pure JSON read-only SQLite review templates using `{{ledger_summary_json}}` and `{{session_aggregates_json}}`.
   - Reference: [`plugins/trader-review-prompts/`](plugins/trader-review-prompts/).

## Two-Layer Trust Boundary

- **Official Verified Free Plugins:** Offline Universal JS indicators/panels and declarative specs run safely out of the box even while Restricted Mode is ON.
- **Community & Local Plugins (`plugins_local/`):** Tier A declarative JSON runs safely by default. Tier B code plugins (Python/JS) stay blocked while Restricted Mode is ON until you opt in explicitly.

## Mandatory Self-Test (For Humans & AI Assistants)

Before installing or sharing any plugin, run:

```bash
python3 -m tradelocal_sdk test ./path/to/my-plugin --json
```

Pass criteria: `"passed": true`, zero compliance/AST findings, zero `core.*` imports, `"ai_execution": false`, and live execution passing against 120 fixture bars.
