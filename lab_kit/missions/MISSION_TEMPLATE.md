# Research Mission — `MISSION_YYYYMMDD`

- **Lab Name:** `{{LAB_NAME}}`
- **Mission ID:** `MISSION_YYYYMMDD`
- **Author:** Portfolio Strategist / Lab Owner
- **Created (UTC):** `YYYY-MM-DDTHH:MM:SSZ`
- **Execution Policy:** `ai_execution: false`

---

## 1. Objective

Describe the single portfolio gap or research question this mission addresses (e.g., adding a low-correlation sleeve, testing a volatility regime filter, reducing drawdown).

## 2. Target Universe & Horizon

- **Asset Class:** `SPOT` (equities/ETFs/crypto) | `FUTURES`
- **Candidate Symbols:** (liquid, split/dividend-adjusted)
- **Bar Timeframe:** (e.g., `1D`, `1H`)
- **Evaluation Split:** Train / Validation / Sealed OOS (`>= 30%` tail reserved untouched)

## 3. Existing Book Constraints

- **Current Approved Sleeves:** (list IDs or `None`)
- **Target Correlation Ceiling:** `<= 0.35` (Tier A Flagship) or `<= 0.15` (Tier B Diversifier)
- **Max Portfolio Drawdown Ceiling:** `< 15.0%`
- **Daily Loss Kill-Switch:** `-1.5%`

## 4. Data & Cost Budget

- **Required Provider:** (e.g., `alpaca_free`, `tiingo`, `polygon_massive`, `databento_cme`)
- **Estimated Metered Data Cost:** `$0.00` (or preview quote before any pull)

## 5. Success Criteria & Kill Condition

Define clearly when to stop exploring this mission (avoid open-ended parameter fishing).
