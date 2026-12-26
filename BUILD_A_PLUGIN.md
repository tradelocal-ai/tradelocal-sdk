# Build Local Agents & Deterministic Plugins with `tradelocal-sdk`

TradeLocal.ai runs on a strict **2-Layer Extensibility Architecture**:

> **Probabilistic upstream, deterministic downstream.**
> **Agents think. Plugins compute. You pull the trigger.**

- **Deterministic Plugins (`kind: "plugin"`)** handle zero-drift computation across 10 plugin sockets: `indicator`, `panel`, `data`, `broker`, `alert`, `strategy`, `scanner`, `grader`, `chart_tool`, and `pack`.
- **Local Agents (`kind: "agent"`)** handle bounded reasoning: auditing discipline, prepping pre-market guardrails, and stress-testing theses strictly from deterministic tool outputs (`?mode=ro` SQLite + 10 read-only `tradelocal-mcp` tools).

Never label a deterministic indicator, CSV parser, strategy, scanner, or data fetcher as an `"agent"` — `tradelocal-sdk` rejects AI-washing at manifest validation time.

---

## The 11 Canonical Sockets

### Upstream — Local Agents (`kind: "agent"`)

1. **`agent` (Declarative JSON `agent.json` — Safe Under Restricted Mode ON):**
   - Declare `"kind": "agent"`, `"tier": "declarative"`, `"runtime": "declarative"`, `"slots": ["agent"]`, `"agent_spec": "agent.json"`.
   - Enforce strict guardrails: `"sql_access": "readonly_uri"`, `"allowed_tools"` subset of the 10 read-only `tradelocal-mcp` tools, `"grounding_mode": "math_first"`, `"privacy_mode_default": true`, `"max_steps": 1..6`, `"writes_to": []`, `"network": false`, `"ai_execution": false`.
   - References: [`agents/rule-auditor/`](agents/rule-auditor/), [`agents/pre-market-prep/`](agents/pre-market-prep/), [`agents/thesis-premortem/`](agents/thesis-premortem/).
   - *(Legacy `"ai_pack"` / `"ai_prompt_pack"` prompt packs remain 100% supported — see [`plugins/trader-review-prompts/`](plugins/trader-review-prompts/).)*

### Downstream — Deterministic Plugins (`kind: "plugin"`)

2. **`indicator` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["indicator"]`, `"runtime": "js"`, `"entrypoint_indicator": "indicator.js"`.
   - Export `compute(bars, params, ctx)` returning `{ series, lines, zones, markers, summary }` using `ctx.ta.*`.
   - Reference: [`plugins/ema-ribbon-study/`](plugins/ema-ribbon-study/).
3. **`panel` (Universal JS OR Pure-JSON Declarative — Runs on Web + Desktop):**
   - **Universal JS:** `"entrypoint_ui": "panel.js"` exporting `mount(container, ctx)`. Reference: [`plugins/session-levels-lite/`](plugins/session-levels-lite/).
   - **Declarative JSON:** `"tier": "declarative"`, `"runtime": "declarative"`, `"panel_spec": "panel.json"`. Safe under Restricted Mode ON. Reference: [`plugins/example-declarative-panel/`](plugins/example-declarative-panel/).
4. **`data` (Local Python — Desktop, OpenBB-V5 Style TET Contract):**
   - Declare `"slots": ["data"]`, `"entrypoint_py": "plugin.py"`, implementing `transform_query` -> `extract_raw` -> `normalize_records` with `as_of_ts_utc` anti-lookahead hygiene.
   - References: [`plugins/example-tet-data-provider/`](plugins/example-tet-data-provider/), [`plugins/tradelocal-news-calendar/`](plugins/tradelocal-news-calendar/), [`plugins/tradelocal-edgar-events/`](plugins/tradelocal-edgar-events/).
5. **`broker` (Local Python — Desktop Loopback / Declarative CSV Adapter):**
   - Declare `"slots": ["broker"]`, `"connector_spec": "connector.json"`, `"entrypoint_py": "plugin.py"`, `"ai_execution": false`.
   - Reference: [`plugins/local-gateway-reference/`](plugins/local-gateway-reference/).
6. **`alert` (alias `trigger` — Web + Desktop Watchlist Rule):**
   - Declare `"slots": ["alert"]`, `"alert_spec": "alert.json"`, `"entrypoint_ui": "alert.js"`, and/or `"entrypoint_py": "plugin.py"`.
   - Export deterministic `evaluateAlert(payload, ta)` / `evaluate_alert(ctx, payload)` returning `{ triggered, reason, price, metric_value, dedupe_key }`. Core enforces Airplane Mode, cooldowns, hourly caps, and secret-masked webhook delivery.
   - Reference: [`plugins/watchlist-ema-rsi-alert/`](plugins/watchlist-ema-rsi-alert/).
7. **`strategy` (Zero-Lookahead Bar-by-Bar Backtester — Web + Desktop):**
   - Declare `"slots": ["strategy"]`, `"strategy_spec": "strategy.json"`, `"entrypoint_ui": "strategy.js"`, and/or `"entrypoint_py": "plugin.py"`.
   - Export causal `onBar(state, bar, index, bars, params, ta)` / `generate_signal(ctx, bar_window)` using ONLY bars `0..index` (verified by future-bar perturbation tests).
   - Reference: [`plugins/ema-crossover-atr-strategy/`](plugins/ema-crossover-atr-strategy/).
8. **`scanner` (alias `screener_rule` — 50 to 10,000-Symbol Multi-Symbol Screener):**
   - Declare `"slots": ["scanner"]`, `"scanner_spec": "scanner.json"`, `"entrypoint_ui": "scanner.js"`, and/or `"entrypoint_py": "plugin.py"`.
   - Export `scoreSymbol(symbol, bars, params, ta)` / `evaluate_scanner_batch(ctx, symbol_bars_map, params)`.
   - Reference: [`plugins/momentum-regime-scanner/`](plugins/momentum-regime-scanner/).
9. **`grader` (alias `journal_rule` — Trade Import Auto-Tagger & Grader):**
   - Declare `"slots": ["grader"]`, `"grader_spec": "grader.json"`, `"entrypoint_ui": "grader.js"`, and/or `"entrypoint_py": "plugin.py"`.
   - Export `gradeTrade(trade, contextTrades, playbooks, params)` / `grade_trade(ctx, trade, context_trades, playbooks, params)` strictly partitioning tilt detection by `(account_id, is_paper, backtest_session_id)`.
   - Reference: [`plugins/revenge-risk-and-grade-rule/`](plugins/revenge-risk-and-grade-rule/).
10. **`chart_tool` (Interactive Drag-on-Chart Tool — Web + Desktop):**
    - Declare `"slots": ["chart_tool"]`, `"runtime": "js"`, `"chart_tool_spec": "chart_tool.json"`, `"entrypoint_chart_tool": "chart_tool.js"` (must use `.js`, NOT `.mjs`).
    - Export pure `computePrimitives(drawing, bars, helpers)` returning `{ lines, rects, polylines, labels, histogramBins }` with zero DOM/network access.
    - Reference: [`plugins/multi-target-1r-and-avwap-tool/`](plugins/multi-target-1r-and-avwap-tool/).
11. **`pack` (Zero-Code Pure-JSON Setup Bundle — Unconditionally Restricted Mode ON Safe):**
    - Declare `"slots": ["pack"]`, `"tier": "declarative"`, `"runtime": "declarative"`, `"pack_spec": "pack.json"`, `"network": false`.
    - Must contain ZERO `.py`, `.js`, `.mjs`, `.ts`, or `.html` files and zero `<script` / `javascript:` strings. Unifies `theme` + `layout` + `playbook` + optional `affiliate` (`commissionPct: 30`) & `presets`.
    - Reference: [`plugins/obsidian-london-orb-pack/`](plugins/obsidian-london-orb-pack/).

---

## Built-In MIT `ta.*` Helper Toolkit (Universal JS)

Every Universal JS `indicator`, `panel`, `alert`, `strategy`, `scanner`, and `chart_tool` plugin can use the frozen, zero-dependency MIT `ta` helper object (`ctx.ta` / `ta`):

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

---

## Read-Only MIT SDK MCP Server (`tradelocal-sdk-mcp`)

```bash
python3 -m tradelocal_sdk mcp-config --json
python3 -m tradelocal_sdk mcp
```

- **7 Resources:** `sdk://sockets`, `sdk://ta-helpers`, `sdk://tet-data-contract`, `sdk://declarative-panel-schema`, `sdk://agent-schema`, `sdk://socket-schemas`, `sdk://compliance-rules`
- **4 Read-Only Tools:** `validate_plugin`, `test_plugin`, `scaffold_plugin` (in-memory only, zero disk writes; supports all 11 canonical sockets + aliases `trigger`, `screener_rule`, `journal_rule`, `declarative_panel`, `ai_pack`), `list_reference_plugins`
- **4 Authoring Prompts:** `create-indicator-plugin`, `create-declarative-panel`, `create-tet-data-plugin`, `create-local-agent`

---

## Mandatory Self-Test (For Humans & AI Assistants)

```bash
python3 -m tradelocal_sdk test ./path/to/my-plugin-or-agent --json
```

Pass criteria: `"passed": true`, zero compliance/AST findings, zero `core.*` imports, `"ai_execution": false`, zero AI-washing, and live execution (or math-first + R-Only privacy dry-run for Local Agents, or pure-JSON verification for `pack`) passing against deterministic fixtures.
