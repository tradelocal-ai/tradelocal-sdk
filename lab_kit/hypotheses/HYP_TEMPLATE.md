# Hypothesis — `HYP_XXX`

- **Hypothesis ID:** `HYP_XXX`
- **Mission Ref:** `MISSION_YYYYMMDD`
- **Universe / Timeframe:** (e.g., liquid ETF, `1D`)
- **Instrument Type:** `SPOT` | `FUTURES`
- **Core Rule Count:** `X / 3` (hard ceiling: 3)
- **Execution Policy:** `ai_execution: false`
- **Created (UTC):** `YYYY-MM-DDTHH:MM:SSZ`

---

## 1. Economic Edge & Counterparty Thesis

- **Mechanism (plain English):**
- **Who is on the other side of the trade?**
- **Why does expectancy exceed round-trip friction?**
- **When does this edge break?**

## 2. Exact Rules (`<= 3` Core Rules)

1. **Rule 1 (Regime / Filter):**
2. **Rule 2 (Entry Trigger):**
3. **Rule 3 (Exit / Risk Rule):**

## 3. Causal Timing & Friction Assumptions

- **Signal computed from:** bar `t - 1` (explicit `.shift(1)` lag)
- **Fill convention:** next bar open/close (`t`)
- **Position sizing:** (max gross leverage `<= 1.0x`)
- **Slippage / Commission floor:** `>= 2.0 bps` per side spot (`>= 0.50 bps` + `>= 0.10 bps` futures)

## 4. Default Parameters & `±20%` Wobble Range

| Parameter | Structural Default | Rationale | Wobble Grid (`-20%` .. `+20%`) |
| :--- | :--- | :--- | :--- |
| `param_1` | | | |
| `param_2` | | | |

## 5. Chronological Split & Trial Budget

- **In-Sample / Validation:**
- **Sealed OOS Lockbox (`>= 30%` tail):**
- **Sealed OOS Trial Budget:** `1 / 3` max

## 6. Falsification Criteria (When to Kill Immediately)

List concrete conditions under which this hypothesis is rejected without patching.
