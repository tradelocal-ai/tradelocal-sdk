# Open Local Ownership (`data/trading.db`, `plugins_local/`, MIT SDK & Local MCP)

TradeLocal.ai keeps a sharp, honest boundary between the **Official Core & Directory** and **Your Own Machine**:

1. **Official Core & Official Directory (`tradelocal.ai/plugins/`):**
   - Strictly **read-only and paper-safe** across all AI, Agent, Strategy, Scanner, Alert, and Grader surfaces (`ai_execution: false` permanently enforced).
   - Built-in Strategy & Agent Sandbox runs exclusively on **$0-risk historical Bar Replay** or **Local Live Paper Mode** paired with the 5-gate **Reality Check / Kill-Test** gauntlet (`2x` fees & slippage, `+1` candle fill delay, lookahead check, `70/30` out-of-sample split, and Buy & Hold / market-beta comparison).
   - Manual live broker execution (when a user connects their own broker) is strictly human-confirmed clicks only — never accessible to AI, agents, strategies, alerts, or MCP.

2. **Full User Ownership on Your Own Machine (At Your Own Risk):**
   - **Open Local SQLite Vault (`data/trading.db`):** Standard SQLite 3 database with no proprietary encryption or cloud lock-in. Inspect or query directly with Python, DuckDB, Datasette, or `sqlite3`:
     - `trades`, `executions`, `accounts`, `daily_risk_sessions`, `daily_journal_entries`, `playbooks`, `trade_grades`
     - `market_bars`, `market_trades`, `chart_levels`, `chart_drawings`, `chart_layouts`, `chart_events`
     - `paper_accounts`, `paper_orders`, `paper_positions`, `backtest_sessions`, `strategy_runs`
     - `alert_rules`, `alert_history`, `scanner_presets`, `installed_plugins`, `installed_packs`
   - **Local Extension Folder (`plugins_local/`):** Gitignored and untouched by app updates.
     - **Tier A (`declarative`, `Restricted Mode: ON` safe):** Pure-JSON `agent.json`, `panel.json`, `scanner.json`, `alert.json`, `grader.json`, `pack.json`, and CSV `adapter.json`.
     - **Tier B (`code`, opt-in):** Universal JS (`indicator.js`, `panel.js`, `strategy.js`, `chart_tool.js`) running in opaque-origin sandboxes, or local Python stdlib plugins (`plugin.py`) when you disable Restricted Mode on your own machine.
   - **Read-Only Local MCP (`tradelocal-mcp`):** Zero-dependency stdio MCP server exposing 10 allowlisted deterministic tools over `?mode=ro` + `PRAGMA query_only = ON` with `R-Only` dollar redaction on by default — plug Claude Desktop, Claude Code, Cursor, Codex, Gemini CLI, or Grok CLI straight into your local vault.
   - **MIT 11-Socket SDK Self-Test & Kill-Test CLI:**
     ```bash
     # Validate + run 5-gate Reality Check Kill-Test on any custom strategy plugin
     python3 -m tradelocal_sdk test ./plugins/ema-crossover-atr-strategy --kill-test --json

     # Validate + dry-run custom Tier A Local Agents
     python3 -m tradelocal_sdk test ./agents/rule-auditor --json
     ```

Advanced developers are free to read `data/trading.db` and build personal local tools outside the official sandbox on their own machine, at their own risk. Official TradeLocal.ai releases and official directory listings remain permanently read-only and paper-safe (`ai_execution: false`).
