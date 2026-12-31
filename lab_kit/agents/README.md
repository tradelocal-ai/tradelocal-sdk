# Multi-Agent Research & Audit Roles

These prompt templates organize quantitative research into clear, separated roles where **no builder session grades its own strategy code** and **no AI role ever executes an order (`ai_execution: false`)**.

---

## Role Flow

```text
data/trading.db (read-only via Local MCP, --privacy-r-only)
   |
   v  1. hypothesis_architect.md  -> hypotheses/HYP_XXX.md       (<= 3 core rules, economic thesis)
   |
   v  2. builder_coder.md         -> strategies/<id>.py           (causal code + friction floors)
   |
   v  3. adversarial_auditor.md   -> audits/CODE_AUDIT_<id>.json  (BLIND to PnL, cross-session)
   |                              -> audits/STAT_AUDIT_<id>.json  (DSR, walk-forward, cost stress)
   |
   v  4. ic_chair.md              -> memos/MEMO_<id>.md           (1-page human review memo)
   |
   v  5. Human Owner              -> Approve 30-day paper or reject (NO AI approver)
   |
   ^  6. risk_sentinel.md         -> One-way ACTIVE -> PAUSED watchdog only
```

---

## ToS-Safe AI Execution Policy

- Connect official local CLIs (Claude Code, Codex, Gemini CLI, Antigravity) strictly through TradeLocal's read-only Local MCP (`data/mcp_bridge.py`), your own provider API keys (BYOK), or local open-weight models (e.g., Ollama).
- **Never proxy, extract, scrape, or share consumer AI subscription OAuth tokens.**
- Keep `"ai_execution": false` across every config, manifest, strategy, and database row.
- Record the exact model identifier (or deterministic-only execution) inside every audit report and IC memo.

---

## Files in This Folder

| File | Role | Pod | Core Rule |
| :--- | :--- | :--- | :--- |
| `hypothesis_architect.md` | Formulate plain-English falsifiable alpha hypotheses | Builder | Max 3 core rules + counterparty thesis |
| `builder_coder.md` | Implement causal Python backtests & TradeLocal plugins | Builder | Strict `.shift(1)` + mandatory friction floors |
| `adversarial_auditor.md` | Blind code review + statistical stress audit | Auditor | Must run `--mode code` BEFORE viewing PnL |
| `ic_chair.md` | Synthesize 1-page Investment Committee review memo | Auditor | Verbatim metrics only, zero number invention |
| `risk_sentinel.md` | Monitor macro events, VIX regime & liquidity | Sentinel | One-way `ACTIVE -> PAUSED` authority only |
