# Investment Committee Memo — `MEMO_<SLEEVE_ID>`

- **Sleeve ID:** `<SLEEVE_ID>`
- **Hypothesis Ref:** `HYP_XXX`
- **Rule Count:** `X / 3`
- **Blind Code Audit:** `PASS` (`audits/CODE_AUDIT_<id>.json`)
- **Statistical Gauntlet:** `PASS` (`audits/STAT_AUDIT_<id>.json`)
- **Recommended Action:** `APPROVE FOR 30-DAY PAPER FORWARD TEST` | `HOLD / REJECT`
- **Execution Policy:** `ai_execution: false` (permanent)
- **Prepared (UTC):** `YYYY-MM-DDTHH:MM:SSZ`

---

## 1. Economic Edge (Plain English)

3–4 concise sentences describing the market mechanism, counterparty, and exact `<= 3` rules.

## 2. Scorecard (Verbatim From Audit JSON)

| Metric | In-Sample | Out-of-Sample | Full Sample | Threshold |
| :--- | :--- | :--- | :--- | :--- |
| Trades | | | | `>= 150` target |
| Excess Sharpe (net) | | | | `> 0.75` (Tier A) |
| Max Drawdown | | | | `< 15.0%` |
| CAGR | | | | Report |
| Deflated Sharpe (`DSR`) | — | | — | Log with trial count `N` |

## 3. Robustness Highlights

- **Blind Causality Audit:** `.shift(1)` verified, future-bar perturbation `max_delta = 0.0`, friction floors enforced.
- **Top-5 Trade Removal:** Full `net_pnl_ex_top5` / `profit_factor_ex_top5`.
- **Cost Stress (`2x` / `3x`):** OOS excess Sharpe under doubled & tripled friction.
- **Walk-Forward:** Positive fold count and pass rate.

## 4. Key Risks & Failure Modes

- Concrete conditions expected to cause losses or regime breakdown.
- How `execution/sentinel.py` and `execution/risk_cage.py` cap downside.

## 5. Paper-First & Risk-Cage Plan

- **Stage 1:** Minimum `30` calendar days live-market paper trading (`PAPER_TESTING`).
- **Stage 2:** Live starter cap `<= 5.0%` equity (never authorized by this memo alone).
- **Kill-Switch:** `-1.5%` daily loss / `15.0%` max drawdown / one-way `PAUSED`.

## 6. Model Audit Transparency

- **Builder Session / Model:**
- **Auditor Session / Model:**

## 7. Human Owner Sign-Off

- `[ ] APPROVE FOR 30-DAY PAPER FORWARD TEST`
- `[ ] REJECT`
- **Date (UTC):**
- **Notes:**
