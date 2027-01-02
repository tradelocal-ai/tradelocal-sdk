# {{LAB_NAME}} — Research Lab Constitution (North Star v2.5)

**Status:** TEMPLATE (Bind upon Lab initialization) · **Tier:** `{{TIER}}` · **Starting Capital:** `${{STARTING_EQUITY_USD}}` · **Execution Policy:** `ai_execution: false` (permanent) · **Live Auto-Promotion:** `auto_promote_to_stage_2_live: false` (Seat 6 Hard Human Live Wall)

This constitution governs every mission, hypothesis, backtest, audit report, stress test, risk check, and paper/local execution workflow inside **{{LAB_NAME}}**. Any artifact violating a single clause below is **AUTOMATICALLY REJECTED** regardless of backtest return or Sharpe ratio.

---

## Core Architectural Boundary

> **Probabilistic upstream, deterministic downstream.**
> AI assistants research, draft code, perform blind code reviews, and summarize results offline. Deterministic Python math handles 100% of backtesting, order netting, risk gating, and bookkeeping.

- **`ai_execution: false` (Permanent Core Law):** TradeLocal Core and this lab kit permanently forbid AI/LLM-originated order generation, sizing, modification, or transmission.
- **Seat 6 Hard Human Live Wall (`auto_promote_to_stage_2_live: false`):** Research automation may prepare verified candidates for Stage 1 paper tracking (`>= {{PAPER_MIN_DAYS}}` calendar days), but **never promotes any algo to live real-money execution**. Live promotion is strictly a manual human decision.
- **ToS-Safe AI Tooling Only:** Connect AI assistants solely through official local CLIs via TradeLocal's read-only Local MCP (`tradelocal-mcp`), your own provider API keys (BYOK), or local open-weight models (e.g., Ollama). **NEVER proxy, scrape, extract, or share consumer AI subscription OAuth tokens.**
- **Local Data Ownership:** Your lab SQLite database (`data/trading.db`), `north_star.json`, configs, research notes, and cached bars remain 100% local on your machine. Software rent is `$0/mo` forever.

---

## Lab Parameters (Configured by Setup Wizard or Owner)

| Parameter | Configured Value | Hard Floor / Ceiling |
| :--- | :--- | :--- |
| Lab Name | `{{LAB_NAME}}` | Local workspace label |
| Lab Tier | `{{TIER}}` | `starter_free` / `multi_asset` / `institutional_data` |
| Starting Reference Equity | `${{STARTING_EQUITY_USD}}` | Mapped to Capital Tier (`$10k–$25k` / `$25k–$100k` / `$100k+`) |
| Daily Loss Kill-Switch | `{{DAILY_LOSS_PCT}}%` | Cannot be looser than `-1.5%` |
| Max Portfolio Drawdown | `{{MAX_DRAWDOWN_PCT}}%` | Cannot exceed `15.0%` |
| Minimum Paper Forward Test | `{{PAPER_MIN_DAYS}}` calendar days | Cannot be fewer than `30` days |
| Idle Cash Sweep (`SGOV` / T-Bill ETF) | `{{SGOV_SWEEP}}` | Preserves total gross exposure `<= 1.00x` |
| Weekly OOS Unseal Cap | `5 / week` (`north_star.json`) | Excess finalists wait in `QUEUED_FOR_OOS` |
| Stage 2 Live Auto-Promotion | `false` | **Locked permanently (Seat 6 Human Live Wall)** |
| AI Execution Flag | `false` | **Locked permanently** |

---

## The 6 Non-Negotiable Lab Laws

### Law 1 — Zero AI Order Execution (`ai_execution: false`)
1. No LLM, prompt, MCP server, or AI agent may generate, size, approve, or transmit a paper or live order.
2. Every strategy module, manifest, execution config, `north_star.json`, and database row MUST enforce `ai_execution: false` (SQLite `CHECK (ai_execution = 0)`).
3. Resuming from `PAUSED` to `ACTIVE` requires an explicit human-typed `RESUME` confirmation after incident review. There is no automated LLM resume path.

### Law 2 — Simplicity First (`<= 3` Core Rules)
1. Each candidate strategy MUST contain **at most 3 core indicators or structural rules** (`core_rules <= 3`).
2. Each rule MUST state a falsifiable economic rationale in plain English: **who is on the other side of the trade, why they accept inferior execution, and when the edge breaks**.
3. Over-parameterized black boxes, stacked filter chains, and unexplained magic thresholds are rejected on sight.

### Law 3 — Strict Causality & Realistic Friction
1. **Causality (`.shift(1)`):** Signals computed using bar `t` close/high/low/volume MUST shift by at least one bar before trading bar `t+1`. Every strategy MUST pass the deterministic future-bar perturbation test (`max_delta == 0.0`).
2. **Data Hygiene:** Use split/dividend-adjusted series, strictly monotonic unique ISO-8601 UTC timestamps, explicit NaN checks (zero backward-filling), and survivorship-bias awareness for single-stock universes.
3. **Mandatory Friction Floors (`north_star.json` fee model):** Zero-friction backtests fail automatically:
   - Spot equities & ETFs: `>= 2.0 bps` slippage per side (`>= 4.0 bps` round trip) + commission (`>= 0.5 bps/side` default).
   - 24/7 Spot crypto: `>= 2.0 bps` floor; conservative taker default `10.0 bps` slippage + `5.0 bps` commission per side (`30.0 bps` RT).
   - Exchange-traded futures: `>= 0.50 bps` slippage per side (`>= 1` tick) + `>= 0.10 bps` exchange/clearing commission per side, charged on both turnover and contract rolls.

### Law 4 — Statistical Honesty, IS Pre-Screen & Weekly OOS Discipline
1. **IS Pre-Screen (`0` OOS Burned):** Every candidate first runs a deterministic In-Sample (Train/Validation) pre-screen verifying gross-vs-net edge and capital-tier sizing **before touching the sealed OOS lockbox (`0` OOS burned)**. Weak ideas fail cheaply in IS and log lessons directly into `lab_knowledge`.
2. **Weekly OOS Unseal Cap & `QUEUED_FOR_OOS`:** Reserve at least the final **30%** of history as an untouched Out-of-Sample (OOS) lockbox. Unseal at most `max_oos_unseals_per_week` (default `5` per rolling 7 days, tracked in `lab_oos_unseals`). Once the weekly cap is hit, additional code-audited finalists are placed in `lab_oos_queue` with status **`QUEUED_FOR_OOS`** until budget refreshes.
3. **Gross-vs-Net `REFINE` vs. `PIVOT` Loop:** Every completed run logs a structured scientific finding to `lab_knowledge` (`lab_knowledge_fts`):
   - **`REFINE`:** Positive gross bps per trade (`gross_bps_per_trade > 0`) defeated by turnover drag, ticket minimums, or discrete sizing triggers a targeted execution/instrument refinement in In-Sample only (`0` OOS burned).
   - **`PIVOT`:** Near-zero/negative gross signal, causality failure, or sealed OOS collapse closes the family in `audits/dead_end_registry.json` and pivots Agent 0 to an orthogonal mechanism.
4. **Statistical Gauntlet Checklist:**
   - Financing-adjusted excess returns over the risk-free rate (T-bill proxy), with total funded return (`SGOV` sweep) reported separately.
   - Total trial count `N` and **Deflated Sharpe Ratio (DSR)** logged (max `3` sealed OOS checks per hypothesis ID).
   - Sufficient sample size (`total_trades >= 150` target, `oos_trades >= 45`).
   - Positive risk-adjusted excess return (Tier A flagship target `oos_excess_sharpe > 0.75`, or Tier B orthogonal diversifier `> 0.55` with low correlation `<= 0.15` to existing algos).
   - Peak-to-trough max drawdown `< {{MAX_DRAWDOWN_PCT}}%` (ceiling `15.0%`) full-sample and OOS.
   - Outlier resilience (`net_pnl_ex_top5 > 0`, `profit_factor_ex_top5 > 1.0`), `±20%` parameter wobble stability, and `2x` / `3x` friction stress survival.

### Law 5 — Blind Independent Code Audit & Capital-Tier Reality Gate (`R1–R5`)
1. Whenever possible, use **separate model families or separate clean sessions** for Builder vs. Auditor roles — no builder session grades its own strategy code.
2. The **Adversarial Auditor (Agent 3)** MUST execute `audits/audit_engine.py --mode code` (100% PnL-blind) and inspect raw source code **before** viewing any Sharpe ratio, equity curve, or trade PnL.
3. The **Stress Tester (Agent 4)** executes `--mode stat` and the **North Star Capital-Tier Reality Gate (`R1–R5`)** ONLY after `CODE_AUDIT` records `"verdict": "PASS"`:
   - **R1 — Discrete Capital Sizing & Lot Floor:** Realistic share/contract increments at `${{STARTING_EQUITY_USD}}`.
   - **R2 — Fill-Rate Feasibility:** Signal fill rate clears the active capital tier floor (`>= 80%` Tier 1, `>= 85%` Tier 2, `>= 90%` Tier 3).
   - **R3 — Gross-vs-Net Cost Survival:** Gross edge clears effective round-trip friction (`>= 1.5x` cost ratio) and stays coherent under `2x` / `3x` friction stress.
   - **R4 — Discrete Drawdown & Funded Growth:** Full-sample and OOS max drawdown `< {{MAX_DRAWDOWN_PCT}}%` with positive discrete net growth.
   - **R5 — Paper Readiness & Correlation:** `paper_min_days >= 30`, cross-algo correlation `<= 0.55`, and `ai_execution: false`.
4. Every audit artifact records the exact model identifier (or deterministic-only mode) transparently.

### Law 6 — Hard Risk Cage, Paper-First Lifecycle & Seat 6 Hard Human Live Wall
1. **Stage 1 — Paper Forward Test (`PAPER_TESTING`):** Every approved candidate runs live-market paper simulation for at least **`{{PAPER_MIN_DAYS}}` calendar days** (floor: `30`), logging reconciled fills and realized slippage deltas to `data/trading.db`. Calibration fixtures (`examples/calibration_sma_paper.py`) are permanently blocked from live mode.
2. **Seat 6 — Hard Human Live Wall (`auto_promote_to_stage_2_live: false`):** No agent, loop, or background script may promote any strategy to live real-money execution. Initial human-approved live allocation is capped at `<= 5.0%` of equity (or risk-normalized up to `<= 20.0%` on accounts `<= $25,000` only when historical worst-day risk times allocation stays `<= 0.35%` of equity). Scaling requires fresh human review after `60+` live sessions.
3. **Stage 3 — Hard Kill-Switch & Max Drawdown Halt:** Breaching **`{{DAILY_LOSS_PCT}}%` daily loss** (never looser than `-1.5%`) OR **`{{MAX_DRAWDOWN_PCT}}%` max drawdown** (ceiling `15.0%`) immediately flips `status = "PAUSED"`, halts new entries, signals emergency flattening, and records a `CRITICAL` event in `algo_risk_events`.
4. **One-Way Pause & Remote Pause:** `execution/sentinel.py` and `remote_pause_requested: true` may only transition `ACTIVE -> PAUSED`. Only an explicit human-typed `RESUME` restores `ACTIVE`.
5. **Idle Cash Sweep (`{{SGOV_SWEEP}}`):** When enabled, unallocated cash beyond the reserve buffer may be allocated to a short-duration T-bill ETF (`SGOV`/`BIL`) while enforcing `total_gross_exposure <= 1.00x`.

---

## North Star v2.5 Closed-Loop Research Pipeline

```text
north_star.json + data/trading.db (Read-Only via TradeLocal Local MCP, --privacy-r-only)
   |
   v  0. agents/north_star_strategist.md   -> missions/MISSION_YYYYMMDD.md  [REFINE vs. PIVOT]
   |
   v  1. agents/hypothesis_architect.md    -> hypotheses/HYP_XXX.md         [<= 3 core rules]
   |
   v  2. agents/builder_coder.md           -> strategies/<id>.py            [Causal + IS Pre-Screen, 0 OOS burned]
   |
   v  3. agents/adversarial_auditor.md     -> audits/CODE_AUDIT_<id>.json   [100% PnL-BLIND]
   |
   v  4. agents/stress_tester.md           -> Weekly OOS Cap / QUEUED_FOR_OOS
   |                                       -> audits/STAT_AUDIT_<id>.json   [Sealed OOS + Reality Gate R1–R5]
   |                                       -> lab_knowledge + dead_end_registry.json
   |
   v  5. agents/ic_chair.md                -> memos/MEMO_<id>.md            [1-page IC review memo]
   |
   v  Seat 6 — Hard Human Live Wall        -> {{PAPER_MIN_DAYS}}d Paper -> Human-Only Live Approval
   ^
   |  6. agents/risk_sentinel.md           -> execution/sentinel.py         [One-Way ACTIVE -> PAUSED]
```

---

## Technical Invariants

- All timestamps in SQLite, JSON reports, and audit logs use **ISO-8601 UTC** (`YYYY-MM-DDTHH:MM:SSZ`).
- All SQLite write connections enable `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`.
- All external AI access to `data/trading.db` uses read-only SQLite URIs (`?mode=ro`) with `PRAGMA query_only = ON;` and `--privacy-r-only` redaction by default.
- Never commit API keys, secrets JSON files, broker tokens, or `.env` files to version control.
