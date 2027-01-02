# TradeLocal Lab Kit (`tradelocal-lab-kit`)

An **open-source MIT quantitative research factory, deterministic audit engine, and risk cage** compatible with **TradeLocal.ai**.

- **Software Rent:** `$0/mo` forever. You own your code, SQLite database (`data/trading.db`), cached bars, and research notes 100% locally.
- **No Pre-Baked "Winning Live Bots":** Ships the scientific research framework, constitution template, multi-agent prompts, deterministic audits, risk cage, and one clearly-labeled educational SMA/IBS calibration fixture (paper-only, synthetic bars).
- **Hard Execution Boundary (`ai_execution: false`):** Permanently enforced across templates, configs, SQLite CHECK constraints, and `execution/risk_cage.py`. AI assistants research, code, review, and summarize — deterministic Python handles math and bookkeeping, and only a human operator can resume from `PAUSED`.
- **ToS-Safe AI Usage Only:** Connect official local CLIs (Claude Code, Codex, Gemini CLI, Antigravity) through TradeLocal's read-only Local MCP (`data/mcp_bridge.py`), your own provider API keys (BYOK), or local open-weight models (e.g., Ollama). **Never proxy, extract, or share consumer AI subscription OAuth tokens.**

---

## Works Standalone or With TradeLocal Desktop

- **Standalone:** Run every script below directly from Python 3.11+ with zero mandatory third-party packages.
- **TradeLocal Desktop (5-Step Setup Wizard):** Scaffold a lab folder from this kit, customize `CONSTITUTION.md` and `execution/config.json`, inspect sleeves and risk events in TradeLocal Cockpit, and point your local CLI at `data/trading.db` with `--privacy-r-only`.

---

## Quickstart (Pure Python 3.11+ Stdlib)

```bash
# 1. Copy the config template (starts safely in paper + PAUSED mode)
cp execution/config.template.json execution/config.json

# 2. Initialize TradeLocal-compatible lab tables in data/trading.db
#    (uses CREATE TABLE IF NOT EXISTS; never drops existing TradeLocal Core tables)
python3 data/db_schema.py --db data/trading.db --init --json

# 3. Initialize the $0/mo software cost & data credit ledger
python3 data/cost_tracker.py --lab-root . --init --json
python3 data/cost_tracker.py --lab-root . --summary --json

# 4. Run the offline educational calibration fixture (NOT a live trading strategy)
python3 examples/calibration_sma_paper.py --json

# 5. Run the 100% PnL-blind anti-cheat code audit, then the statistical gauntlet
python3 audits/audit_engine.py --mode code --backtest examples/calibration_sma_paper.py --json
python3 audits/audit_engine.py --mode stat --backtest examples/calibration_sma_paper.py --trials 1 --json

# 6. Run the macro & volatility sentinel offline dry-run
python3 execution/sentinel.py --config execution/config.template.json --dry-run --json

# 7. Generate read-only Local MCP configs for Claude Code, Codex, Gemini CLI, or Antigravity
python3 data/mcp_bridge.py --db data/trading.db --mcp-config --json
```

Optional packages (`numpy`, `pandas`, `pyarrow`, `alpaca-py`, `databento`, `yfinance`) are documented in `pyproject.toml` and `requirements.txt`.

---

## Directory Map

| Path | Purpose |
| :--- | :--- |
| `CONSTITUTION.md` | Binding North Star v2.5 lab governance template (R1–R5 Reality Gate, IS pre-screen, weekly OOS cap, Seat 6 live wall) |
| `north_star.template.json` | Configurable starting capital, 3 capital tiers (`$10k–$25k` / `$25k–$100k` / `$100k+`), fee model, and `auto_promote_to_stage_2_live: false` |
| `agents/` | 7 universal North Star v2.5 role prompts (`north_star_strategist`, `hypothesis_architect`, `builder_coder`, `adversarial_auditor`, `stress_tester`, `ic_chair`, `risk_sentinel`) |
| `audits/audit_engine.py` | Deterministic AST anti-cheat code audit (`--mode code`) & pure-stdlib DSR/walk-forward/cost-stress gauntlet (`--mode stat`) |
| `execution/config.template.json` | Paper-safe, `PAUSED` default cockpit config (`ai_execution: false`, `-1.5%` daily kill-switch, `15%` max DD, `30` paper min days, `SGOV` sweep) |
| `execution/risk_cage.py` | Deterministic kill-switch, drawdown halt, position cap, `SGOV` sweep allocator, `remote_pause_requested`, typed `RESUME`, and AI-origin blocker |
| `execution/sentinel.py` | VIX/VIX3M term-structure & macro calendar monitor with `--dry-run`, `--json`, and offline sample mode |
| `data/db_schema.py` | Non-destructive SQLite schema initializer (`algo_*` tables + North Star v2.5 `lab_runs`, `lab_knowledge`, `lab_knowledge_fts`, `lab_research_papers`, `lab_oos_queue`, `lab_oos_unseals`) |
| `data/market_data.py` | Multi-provider adapter (Alpaca Free, Tiingo, Polygon/Massive, Databento CME with cost-preview guard, public macro/crypto) |
| `data/cost_tracker.py` | `data/cost_ledger.json` tracker (`tradelocal_software_monthly_usd: 0.0`, credit pools, budget meter, `SGOV` yield offset, scale hurdle table) |
| `data/mcp_bridge.py` | Read-only stdio MCP helper delegating to `tradelocal.py mcp --db <lab>/data/trading.db --privacy-r-only` |
| `data/macro_calendar.sample.json` | Educational sample macro release calendar fixture (refresh annually) |
| `examples/calibration_sma_paper.py` | Paper-only synthetic SMA/IBS calibration fixture — **NOT a live trading strategy** |
| `missions/`, `hypotheses/`, `memos/` | Structured Markdown templates for the research-to-paper workflow |
| `lab_kit_manifest.json` | Machine-readable kit version, license, inventory, and recommended data tiers |

---

## License

MIT License — Copyright (c) 2026 TradeLocal.ai Contributors. See [`LICENSE`](LICENSE).
