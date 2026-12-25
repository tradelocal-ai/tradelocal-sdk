# TradeLocal SDK (`tradelocal-sdk`)

Official **MIT-licensed SDK** for building **TradeLocal.ai** **Local Agents** and **Deterministic Plugins**.

> **Probabilistic upstream, deterministic downstream.**
> **Agents think. Plugins compute. You pull the trigger.**

*Created by Stoic Edge.*

- **SDK License:** MIT ([`LICENSE`](LICENSE)) — schemas, validator & self-test CLI, read-only MCP server, 3 Day-1 showcase Local Agents, and 15 starter Deterministic Plugins.
- **Host App:** TradeLocal.ai Core is proprietary Closed-Core (**Free Core `$0` forever** with zero artificial caps on local features; optional TradeLocal Pro at `$29/mo` or `$249/yr`; users own `data/trading.db` 100% forever).
- **Zero Core Leakage:** This repository contains zero `core/`, `ui/`, `plugins_official/`, or `data/` files.

---

## Quick Start (AI-Proof Self-Test CLI)

```bash
# Run the full SDK test suite
pytest -q

# Validate + execute every deterministic starter plugin against fixture data
python3 -m tradelocal_sdk test --all plugins --json

# Validate + math-first dry-run every showcase Local Agent (with R-Only privacy check)
python3 -m tradelocal_sdk test --all agents --json

# Test a single custom plugin or Local Agent before installing it
python3 -m tradelocal_sdk test ./agents/rule-auditor --json
python3 -m tradelocal_sdk test ./plugins/ema-ribbon-study --json

# Static schema & security audit only
python3 -m tradelocal_sdk validate ./plugins/session-levels-lite --json

# Start the read-only MIT MCP server for AI coding assistants (Claude Code, Cursor, Codex, Antigravity)
python3 -m tradelocal_sdk mcp-config --json
python3 -m tradelocal_sdk mcp
```

---

## 2-Layer Extensibility Architecture (5 Clean Sockets)

TradeLocal.ai never AI-washes deterministic utilities as "Agents." Every module declares an explicit `kind` (`"plugin"` vs. `"agent"`):

| Layer | Socket | Runtime | Runs On | What It Builds |
| :--- | :--- | :--- | :--- | :--- |
| **Upstream · Local Agents** (`kind: "agent"`) | **`agent`** *(legacy aliases: `ai_pack`, `ai_prompt_pack`)* | Declarative JSON (`agent.json`) | Desktop (`Agents ⌘J`) | Bounded, math-first Local Agents invoking strictly allowlisted read-only `tradelocal-mcp` tools (`sql_access: "readonly_uri"`, `privacy_mode_default: true`, `max_steps: 1..6`, `ai_execution: false`) |
| **Downstream · Deterministic Plugins** (`kind: "plugin"`) | **`indicator`** | Universal JS (`indicator.js`) | Web + Desktop | Custom chart overlays, lines, shaded zones, and markers |
| | **`panel`** | Universal JS (`panel.js`) or Declarative JSON (`panel.json`) | Web + Desktop | Custom side panels & live calculators (zero-script declarative JSON runs safely under Restricted Mode ON) |
| | **`data`** | Local Python (`plugin.py`, TET contract) | Desktop | Custom OHLCV data feeds (`transform_query -> extract_raw -> normalize_records` with `as_of_ts_utc` hygiene) & chart timeline events |
| | **`broker`** | Local Python (`connector.json` + `plugin.py`) | Desktop | Local loopback (`127.0.0.1`) broker connectors (human-in-the-loop, `ai_execution: false`) |

*(All legacy v1 hook names — `chart_study`, `workspace_panel`, `data_provider`, `event_source`, `broker_connector`, `broker_csv_adapter`, `ai_pack`, `ai_prompt_pack`, and `screener_rule` — remain 100% supported.)*

---

## Day-1 Showcase Local Agents (`agents/`)

All 3 showcase Local Agents are pure Tier A declarative JSON specs safe under **Restricted Mode: ON**, **Airplane Mode: ON**, and **R-Only Privacy Mode**:

1. **`agents/rule-auditor`** — Behavioral & Rule Auditor (`post_session_debrief` + `tilt_rule_break_audit` modes; Cost of Tilt, cap breaches, MAE/MFE exit leaks).
2. **`agents/pre-market-prep`** — Pre-Market Prep (`daily_guardrail_card` <160-word checklist from drawdown headroom, session leaks, cached bars, and catalyst pins).
3. **`agents/thesis-premortem`** — Adversarial Filing & Thesis Pre-Mortem (Bull structural conditions · Bear counter-thesis · Risk Manager R-multiple audit; zero buy/sell calls).

---

## What Is Included

| Path | Contents |
| :--- | :--- |
| `schemas/manifest.schema.json` | JSON Schema Draft 2020-12 for SDK v1.1 manifests (`kind: "plugin" \| "agent"`, 5 canonical sockets, bounded agent guardrails) |
| `schemas/agent.schema.json` | JSON Schema Draft 2020-12 for Tier A declarative `agent.json` specs & the 10 read-only `tradelocal-mcp` tools |
| `schemas/panel.schema.json` | JSON Schema Draft 2020-12 for zero-JS declarative `panel.json` side panels |
| `schemas/adapter.schema.json` | JSON Schema Draft 2020-12 for Tier A declarative broker CSV `adapter.json` |
| `tradelocal_sdk/validator.py` | Standalone pure-stdlib schema, anti-AI-washing, agent-policy, and AST security validator (`--json`) |
| `tradelocal_sdk/tester.py` | End-to-end self-test runner executing JS, Python TET, declarative panels, and math-first Local Agent + R-Only dry-runs (`--json`) |
| `tradelocal_sdk/mcp_server.py` | Read-only MIT JSON-RPC 2.0 stdio MCP server (6 resources, 4 tools, 4 prompts) |
| `tradelocal_sdk/ta.mjs` | Zero-dependency MIT technical analysis helpers (`ctx.ta`: 15 frozen functions) |
| `agents/` | 3 official Day-1 Free Core Showcase Local Agents (`rule-auditor`, `pre-market-prep`, `thesis-premortem`) |
| `plugins/` | Official starter Deterministic Plugins (`ema-ribbon-study`, `session-levels-lite`, `example-declarative-panel`, `example-tet-data-provider`, `tradelocal-news-calendar`, `tradelocal-edgar-events`, `local-gateway-reference`, 6 built-in broker CSV adapters, `trader-review-prompts`, `example-chart-study`) |
| `tests/test_sdk.py` | Automated validation, execution, anti-AI-washing, and security boundary tests |

Contact: `TradeLocal.ai <hello@tradelocal.ai>`.
