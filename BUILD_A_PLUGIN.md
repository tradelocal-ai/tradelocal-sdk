# Build Local Agents & Deterministic Plugins with `tradelocal-sdk`

TradeLocal.ai runs on a strict **2-Layer Extensibility Architecture**:

> **Probabilistic upstream, deterministic downstream.**
> **Agents think. Plugins compute. You pull the trigger.**

- **Deterministic Plugins (`kind: "plugin"`)** handle zero-drift computation: chart overlays, panels, data feeds, CSV maps, and loopback connectors.
- **Local Agents (`kind: "agent"`)** handle bounded reasoning: auditing discipline, prepping pre-market guardrails, and stress-testing theses strictly from deterministic tool outputs (`?mode=ro` SQLite + 10 read-only `tradelocal-mcp` tools).

Never label a deterministic indicator, CSV parser, or data fetcher as an `"agent"` — `tradelocal-sdk` rejects AI-washing at manifest validation time.

---

## The 5 Canonical Sockets

### Upstream — Local Agents (`kind: "agent"`)

1. **`agent` (Declarative JSON `agent.json` — Safe Under Restricted Mode ON):**
   - Declare `"kind": "agent"`, `"tier": "declarative"`, `"runtime": "declarative"`, `"slots": ["agent"]`, `"agent_spec": "agent.json"`.
   - Declare strict guardrails in `manifest.json`:
     - `"sql_access": "readonly_uri"` (`?mode=ro` + `PRAGMA query_only = ON` + `LIMIT <= 200` + `3.0s` timeout)
     - `"allowed_tools"`: explicit subset of the **10 read-only `tradelocal-mcp` tools** (`query_trading_db`, `get_performance_report`, `run_monte_carlo_stress_test`, `get_trade_context`, `search_journal_notes`, `get_market_bars`, `get_catalyst_events`, `get_account_risk_status`, `audit_strategy_lookahead`, `validate_plugin_manifest`)
     - `"grounding_mode": "math_first"` (Core executes every declared tool before the LLM sees a token)
     - `"privacy_mode_default": true` (R-Only mode strips dollar balances, P&L, fees, and dollar drawdowns by default)
     - `"max_steps": 1..6` (bounded — zero infinite loops)
     - `"writes_to": []` (read-only by default; only human-Apply `"suggested_tags"` or `"agent_notes"` permitted)
     - `"network": false`, `"allowed_hosts": []`, `"ai_execution": false`
   - References: [`agents/rule-auditor/`](agents/rule-auditor/), [`agents/pre-market-prep/`](agents/pre-market-prep/), [`agents/thesis-premortem/`](agents/thesis-premortem/).
   - *(Legacy `"ai_pack"` / `"ai_prompt_pack"` prompt packs remain 100% supported — see [`plugins/trader-review-prompts/`](plugins/trader-review-prompts/).)*

### Downstream — Deterministic Plugins (`kind: "plugin"`)

2. **`indicator` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["indicator"]`, `"runtime": "js"`, `"entrypoint_indicator": "indicator.js"`.
   - Export `compute(bars, params, ctx)` returning `{ series, lines, zones, markers, summary }`.
   - Includes a built-in frozen, zero-dependency MIT technical analysis helper toolkit on both `ctx.ta` and global `ta` (see below).
   - Reference: [`plugins/ema-ribbon-study/`](plugins/ema-ribbon-study/).
3. **`panel` (Universal JS OR Pure-JSON Declarative — Runs on Web + Desktop):**
   - **Universal JS:** Declare `"slots": ["panel"]`, `"runtime": "js"`, `"entrypoint_ui": "panel.js"`, and export `mount(container, ctx)` receiving `{ host, ta, getBars, getSymbol, getTimeframe, esc, getSetting, setSetting, showToast }`. Reference: [`plugins/session-levels-lite/`](plugins/session-levels-lite/).
   - **Declarative JSON (Zero Script — Safe under Restricted Mode ON):** Declare `"tier": "declarative"`, `"runtime": "declarative"`, `"runs_on": "web_desktop"`, `"slots": ["panel"]`, `"panel_spec": "panel.json"`, `"network": false`. Compose `kpi_row` (max 3), `badge_strip`, `metric_list`, `bar_table`, and plain-text `callout` widgets against 16 built-in safe metric tokens (`schemas/panel.schema.json`). Reference: [`plugins/example-declarative-panel/`](plugins/example-declarative-panel/).
4. **`data` (Local Python — Desktop, OpenBB-V5 Style TET Contract):**
   - Declare `"slots": ["data"]` (or `"data_provider"` / `"event_source"`), `"entrypoint_py": "plugin.py"`.
   - Implement the 3-stage **TET (Transform -> Extract -> Transform)** pipeline: `transform_query(symbol, timeframe, limit, as_of_ts_utc=None)` -> `extract_raw(query, ctx=None)` -> `normalize_records(raw_records, query)` enforcing strict `bar["ts_utc"] <= query["as_of_ts_utc"]` anti-lookahead hygiene.
   - Route ALL outbound calls through `ctx.http_get(url)` with exact hostnames in `"allowed_hosts"`. Read keys via `ctx.get_secret("KEY_NAME")`.
   - References: [`plugins/example-tet-data-provider/`](plugins/example-tet-data-provider/), [`plugins/tradelocal-news-calendar/`](plugins/tradelocal-news-calendar/), [`plugins/tradelocal-edgar-events/`](plugins/tradelocal-edgar-events/).
5. **`broker` (Local Python — Desktop Loopback):**
   - Declare `"slots": ["broker"]`, `"connector_spec": "connector.json"`, `"entrypoint_py": "plugin.py"`, `"ai_execution": false`.
   - Register via `ctx.register_broker_connector({...})` with lifecycle callbacks (`on_connect`, `on_disconnect`, `on_submit`, `on_cancel`, `on_update`).
   - Reference: [`plugins/local-gateway-reference/`](plugins/local-gateway-reference/).

---

## Built-In MIT `ta.*` Helper Toolkit (Universal JS)

Every Universal JS `indicator` and `panel` plugin automatically receives a frozen, zero-dependency, MIT-licensed `ta` helper object on both `ctx.ta` and `globalThis.ta`:

| Helper | Signature | Returns |
| :--- | :--- | :--- |
| Moving Averages | `ta.sma(values, period)`, `ta.ema(values, period)`, `ta.rma(values, period)` | `(number \| null)[]` (Wilder smoothing for `rma`) |
| Oscillators & Volatility | `ta.rsi(values, period = 14)`, `ta.atr(bars, period = 14)`, `ta.stdev(values, period)` | `(number \| null)[]` |
| Bands & Trend | `ta.macd(values, fast = 12, slow = 26, signal = 9)` | `{ macd, signal, histogram }` |
| | `ta.bollinger(values, period = 20, mult = 2)` | `{ upper, middle, lower }` |
| | `ta.vwap(bars)` | `(number \| null)[]` (UTC session-anchored) |
| | `ta.supertrend(bars, period = 10, mult = 3)` | `{ trend, line }` (`trend` is `1` / `-1` / `null`) |
| Extremes & Signals | `ta.highest(values, period)`, `ta.lowest(values, period)` | `(number \| null)[]` |
| | `ta.crossover(a, b)`, `ta.crossunder(a, b)` | `boolean[]` (supports series or scalar threshold) |
| | `ta.prev(values, shift = 1)` | shifted array (`null`-padded) |

Series helpers accept either a `number[]` array or raw OHLCV `bars` (automatically extracting `.close`).

---

## Read-Only MIT SDK MCP Server (`tradelocal-sdk-mcp`)

Give Claude Code, Cursor, Codex, or Antigravity direct read-only access to the 2-layer architecture, `agent.schema.json`, `panel.schema.json`, all 15 `ctx.ta.*` signatures, the TET data contract, in-memory scaffolding, and live self-testing:

```bash
# Print ready-to-paste MCP client JSON configuration
python3 -m tradelocal_sdk mcp-config --json

# Run stdio JSON-RPC 2.0 MCP server (Content-Length & NDJSON framing)
python3 -m tradelocal_sdk mcp
```

- **6 Resources:** `sdk://sockets`, `sdk://ta-helpers`, `sdk://tet-data-contract`, `sdk://declarative-panel-schema`, `sdk://agent-schema`, `sdk://compliance-rules`
- **4 Read-Only Tools:** `validate_plugin`, `test_plugin`, `scaffold_plugin` (in-memory only, zero disk writes; supports `agent`, `indicator`, `panel`, `declarative_panel`, `data`, `broker`, and legacy `ai_pack`), `list_reference_plugins` (returns both `plugins` and `agents`)
- **4 Authoring Prompts:** `create-indicator-plugin`, `create-declarative-panel`, `create-tet-data-plugin`, `create-local-agent`

---

## Two-Layer Obsidian Trust Boundary

- **Tier A (`declarative`, Restricted Mode SAFE):** Pure JSON `agent.json`, `panel.json`, `adapter.json`, and `prompts.json` specs execute zero arbitrary Python or JavaScript and run safely out of the box with Restricted Mode ON.
- **Tier B (`code`, Behind Restricted Mode ON):** Custom Python or JS modules in `plugins_local/` share local OS user privileges (TradeLocal.ai never falsely claims cryptographic Python sandboxing) and stay blocked until the user explicitly opts out of Restricted Mode.

---

## Mandatory Self-Test (For Humans & AI Assistants)

Before installing or sharing any plugin or Local Agent, run:

```bash
python3 -m tradelocal_sdk test ./path/to/my-plugin-or-agent --json
```

Pass criteria: `"passed": true`, zero compliance/AST findings, zero `core.*` imports, `"ai_execution": false`, zero AI-washing, and live execution (or math-first + R-Only privacy dry-run for Local Agents) passing against deterministic fixtures.
