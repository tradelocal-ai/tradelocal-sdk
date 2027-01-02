# North Star v2.5 Multi-Agent Research & Audit Roles

These 7 universal prompt templates organize quantitative research into a closed-loop scientific engine where **no builder session grades its own strategy code**, **In-Sample screening burns zero OOS budget**, and **no AI role ever executes an order or promotes to live capital (`ai_execution: false`, `auto_promote_to_stage_2_live: false`)**.

---

## 7-Agent Closed-Loop Flow (North Star v2.5)

```text
north_star.json + data/trading.db (read-only via Local MCP, --privacy-r-only)
   |
   v  0. north_star_strategist.md -> missions/MISSION_YYYYMMDD.md  (REFINE vs. PIVOT, dead-end check)
   |
   v  1. hypothesis_architect.md  -> hypotheses/HYP_XXX.md         (<= 3 core rules, counterparty thesis)
   |
   v  2. builder_coder.md         -> strategies/<id>.py            (causal code + IS pre-screen, 0 OOS burned)
   |
   v  3. adversarial_auditor.md   -> audits/CODE_AUDIT_<id>.json   (100% PnL-BLIND code audit)
   |
   v  4. stress_tester.md         -> audits/STAT_AUDIT_<id>.json   (Weekly OOS cap / QUEUED_FOR_OOS + R1-R5)
   |                              -> lab_knowledge + dead_end_registry.json (closed-loop memory)
   |
   v  5. ic_chair.md              -> memos/MEMO_<id>.md            (1-page human IC review memo)
   |
   v  Seat 6 — Hard Human Live Wall -> Stage 1 Paper (30+ days) -> Manual Human Live Approval ONLY
   |
   ^  6. risk_sentinel.md         -> One-way ACTIVE -> PAUSED watchdog only
```

---

## ToS-Safe AI Execution Policy

- Connect official local CLIs (Claude Code, Codex, Gemini CLI, Antigravity) strictly through TradeLocal's read-only Local MCP (`data/mcp_bridge.py`), your own provider API keys (BYOK), or local open-weight models (e.g., Ollama).
- **Never proxy, extract, scrape, or share consumer AI subscription OAuth tokens.**
- Keep `"ai_execution": false` and `"auto_promote_to_stage_2_live": false` across every config, manifest, strategy, and database row.
- Record the exact model identifier (or deterministic-only execution) inside every audit report and IC memo.

---

## All 7 Universal Role Prompts

| # | File | Role | Pod | Core Rule |
| :---: | :--- | :--- | :--- | :--- |
| 0 | `north_star_strategist.md` | Direct `REFINE` vs. `PIVOT` missions from scientific memory | Director | Respects active capital tier, dead-end registry & weekly OOS cap |
| 1 | `hypothesis_architect.md` | Formulate plain-English falsifiable alpha hypotheses | Builder | Max 3 core rules + counterparty thesis |
| 2 | `builder_coder.md` | Implement causal Python backtests & run IS pre-screen | Builder | Strict `.shift(1)`, mandatory friction floors, `0` OOS burned |
| 3 | `adversarial_auditor.md` | 100% PnL-blind independent code review | Auditor | Must run `--mode code` BEFORE anyone inspects PnL or OOS |
| 4 | `stress_tester.md` | Sealed OOS gauntlet + Capital-Tier Reality Gate (`R1–R5`) | Auditor | Enforces weekly OOS cap (`QUEUED_FOR_OOS`) & Gross-vs-Net cues |
| 5 | `ic_chair.md` | Synthesize 1-page Investment Committee review memo | Auditor | Verbatim metrics only, zero number invention, Seat 6 live wall |
| 6 | `risk_sentinel.md` | Monitor macro events, VIX regime & drawdown headroom | Sentinel | One-way `ACTIVE -> PAUSED` authority only |
