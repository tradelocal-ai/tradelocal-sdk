# {{LAB_NAME}} — Research Lab Constitution

**Status:** TEMPLATE (Bind upon Lab initialization) · **Tier:** `{{TIER}}` · **Starting Capital:** `${{STARTING_EQUITY_USD}}` · **Execution Policy:** `ai_execution: false` (permanent)

This constitution governs every hypothesis, backtest, audit report, risk check, and paper/local execution workflow inside **{{LAB_NAME}}**. Any artifact violating a single clause below is **AUTOMATICALLY REJECTED** regardless of backtest return or Sharpe ratio.

---

## Core Architectural Boundary

> **Probabilistic upstream, deterministic downstream.**
> AI assistants research, draft code, perform blind code reviews, and summarize results offline. Deterministic Python math handles 100% of backtesting, order netting, risk gating, and bookkeeping.

- **`ai_execution: false` (Permanent Core Law):** TradeLocal Core and this lab kit permanently forbid AI/LLM-originated order generation, sizing, modification, or transmission.
- **ToS-Safe AI Tooling Only:** Connect AI assistants solely through official local CLIs via TradeLocal's read-only Local MCP (`tradelocal-mcp`), your own provider API keys (BYOK), or local open-weight models (e.g., Ollama). **NEVER proxy, scrape, extract, or share consumer AI subscription OAuth tokens.**
- **Local Data Ownership:** Your lab SQLite database (`data/trading.db`), configs, research notes, and cached bars remain 100% local on your machine. Software rent is `$0/mo` forever.

---

## Lab Parameters (Configured by Setup Wizard or Owner)

| Parameter | Configured Value | Hard Floor / Ceiling |
| :--- | :--- | :--- |
| Lab Name | `{{LAB_NAME}}` | Local workspace label |
| Lab Tier | `{{TIER}}` | `starter_free` / `multi_asset` / `institutional_data` |
| Starting Reference Equity | `${{STARTING_EQUITY_USD}}` | Must be `> 0` |
| Daily Loss Kill-Switch | `{{DAILY_LOSS_PCT}}%` | Cannot be looser than `-1.5%` |
| Max Portfolio Drawdown | `{{MAX_DRAWDOWN_PCT}}%` | Cannot exceed `15.0%` |
| Minimum Paper Forward Test | `{{PAPER_MIN_DAYS}}` calendar days | Cannot be fewer than `30` days |
| Idle Cash Sweep (`SGOV` / T-Bill ETF) | `{{SGOV_SWEEP}}` | Preserves total gross exposure `<= 1.00x` |
| AI Execution Flag | `false` | **Locked permanently** |

---

## The 6 Non-Negotiable Lab Laws

### Law 1 — Zero AI Order Execution (`ai_execution: false`)
1. No LLM, prompt, MCP server, or AI agent may generate, size, approve, or transmit a paper or live order.
2. Every strategy module, manifest, execution config, and database sleeve row MUST enforce `ai_execution: false` (SQLite `CHECK (ai_execution = 0)`).
3. Resuming from `PAUSED` to `ACTIVE` requires an explicit human-typed `RESUME` confirmation after incident review. There is no automated LLM resume path.

### Law 2 — Simplicity First (`<= 3` Core Rules)
1. Each candidate strategy MUST contain **at most 3 core indicators or structural rules** (`core_rules <= 3`).
2. Each rule MUST state a falsifiable economic rationale in plain English: **who is on the other side of the trade, why they accept inferior execution, and when the edge breaks**.
3. Over-parameterized black boxes, stacked filter chains, and unexplained magic thresholds are rejected on sight.

### Law 3 — Strict Causality & Realistic Friction
1. **Causality (`.shift(1)`):** Signals computed using bar `t` close/high/low/volume MUST shift by at least one bar before trading bar `t+1`. Every strategy MUST pass the deterministic future-bar perturbation test (`max_delta == 0.0`).
2. **Data Hygiene:** Use split/dividend-adjusted series, strictly monotonic unique ISO-8601 UTC timestamps, explicit NaN checks (zero backward-filling), and survivorship-bias awareness for single-stock universes.
3. **Mandatory Friction Floors:** Zero-friction backtests fail automatically:
   - Spot equities & ETFs: `>= 2.0 bps` slippage per side (`>= 4.0 bps` round trip) + commission (`>= 0.5 bps/side` default).
   - 24/7 Spot crypto: `>= 2.0 bps` floor; conservative taker default `10.0 bps` slippage + `5.0 bps` commission per side (`30.0 bps` RT).
   - Exchange-traded futures: `>= 0.50 bps` slippage per side (`>= 1` tick) + `>= 0.10 bps` exchange/clearing commission per side, charged on both turnover and contract rolls.

### Law 4 — Statistical Honesty & Out-of-Sample Discipline
1. Evaluate strategies on **financing-adjusted excess returns** over the risk-free rate (T-bill proxy), and report **total funded return** separately when idle cash earns `SGOV`/T-bill sweep yield.
2. Reserve at least the final **30%** of history as an untouched Out-of-Sample (OOS) lockbox (recommended 3-way split: Train / Validation / Sealed OOS).
3. Record total trial count `N` and **Deflated Sharpe Ratio (DSR)** for every OOS evaluation. Budget: at most `3` sealed OOS checks per hypothesis ID.
4. Minimum quantitative checklist before Investment Committee review:
   - Sufficient sample size (`total_trades >= 150` target, `oos_trades >= 45`).
   - Positive risk-adjusted excess return (Tier A flagship target `oos_excess_sharpe > 0.75`, or Tier B orthogonal diversifier `> 0.55` with low correlation `<= 0.15` to existing sleeves).
   - Peak-to-trough max drawdown `< {{MAX_DRAWDOWN_PCT}}%` (ceiling `15.0%`) full-sample and OOS.
   - Outlier resilience: remains net profitable after removing the top 5 winning trades (`net_pnl_ex_top5 > 0`, `profit_factor_ex_top5 > 1.0`).
   - Parameter stability: `±20%` wobble across core numeric inputs stays predominantly profitable with no catastrophic drawdown spike.
   - Friction stress: remains viable under `2x` assumed round-trip costs (and inspect `3x`).

### Law 5 — Blind Independent Code Audit
1. Whenever possible, use **separate model families or separate clean sessions** for Builder vs. Auditor roles — no builder session grades its own strategy code.
2. The **Adversarial Auditor** MUST execute `audits/audit_engine.py --mode code` (100% PnL-blind) and inspect raw source code **before** viewing any Sharpe ratio, equity curve, or trade PnL.
3. Statistical evaluation (`--mode stat`) runs only after `CODE_AUDIT` records `"verdict": "PASS"`.
4. Every audit artifact records the exact model identifier (or deterministic-only mode) transparently.

### Law 6 — Hard Risk Cage & Paper-First Lifecycle
1. **Stage 1 — Paper Forward Test (`PAPER_TESTING`):** Every approved candidate runs live-market paper simulation for at least **`{{PAPER_MIN_DAYS}}` calendar days** (floor: `30`), logging reconciled fills and realized slippage deltas to `data/trading.db`. Calibration fixtures (`examples/calibration_sma_paper.py`) are permanently blocked from live mode.
2. **Stage 2 — Starter Live Cap (`STARTER_LIVE`):** Initial live allocation per sleeve is capped at `<= 5.0%` of equity (or risk-normalized up to `<= 20.0%` on accounts `<= $25,000` only when historical worst-day risk times allocation stays `<= 0.35%` of equity). Scaling requires fresh human review after `60+` live sessions.
3. **Stage 3 — Hard Kill-Switch & Max Drawdown Halt:** Breaching **`{{DAILY_LOSS_PCT}}%` daily loss** (never looser than `-1.5%`) OR **`{{MAX_DRAWDOWN_PCT}}%` max drawdown** (ceiling `15.0%`) immediately flips `status = "PAUSED"`, halts new entries, signals emergency flattening, and records a `CRITICAL` event in `algo_risk_events`.
4. **One-Way Pause & Remote Pause:** `execution/sentinel.py` and `remote_pause_requested: true` may only transition `ACTIVE -> PAUSED`. Only an explicit human-typed `RESUME` restores `ACTIVE`.
5. **Idle Cash Sweep (`{{SGOV_SWEEP}}`):** When enabled, unallocated cash beyond the reserve buffer may be allocated to a short-duration T-bill ETF (`SGOV`/`BIL`) while enforcing `total_gross_exposure <= 1.00x`.

---

## Research-to-Paper Pipeline

```text
data/trading.db (Read-Only via TradeLocal Local MCP, --privacy-r-only)
   |
   v  missions/MISSION_YYYYMMDD.md          [Portfolio Mandate]
   |
   v  hypotheses/HYP_XXX.md                 [Hypothesis Architect — <= 3 rules]
   |
   v  strategies/<id>.py                    [Builder Coder — causal + friction floor]
   |
   v  audits/audit_engine.py --mode code    [Adversarial Auditor — BLIND to PnL]
   |
   v  audits/audit_engine.py --mode stat    [Statistical Gauntlet — DSR, WF, Cost Stress]
   |
   v  memos/MEMO_<id>.md                    [IC Chair — 1-page review memo]
   |
   v  Human Owner Sign-Off                  [No AI Agent Approves Capital]
   |
   v  execution/risk_cage.py                [{{PAPER_MIN_DAYS}}d Paper -> Capped Live]
   ^
   |  execution/sentinel.py                 [One-Way ACTIVE -> PAUSED Watchdog]
```

---

## Technical Invariants

- All timestamps in SQLite, JSON reports, and audit logs use **ISO-8601 UTC** (`YYYY-MM-DDTHH:MM:SSZ`).
- All SQLite write connections enable `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`.
- All external AI access to `data/trading.db` uses read-only SQLite URIs (`?mode=ro`) with `PRAGMA query_only = ON;` and `--privacy-r-only` redaction by default.
- Never commit API keys, secrets JSON files, broker tokens, or `.env` files to version control.
