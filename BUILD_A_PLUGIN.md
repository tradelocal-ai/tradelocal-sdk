# Build a Plugin with `tradelocal-sdk` (5 Clean Sockets)

TradeLocal.ai plugins plug into **5 clean, versioned sockets** with a strict trust boundary and crash isolation so a broken plugin can never crash Core charts or corrupt `data/trading.db`.

## The 5 Sockets

1. **`indicator` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["indicator"]`, `"runtime": "js"`, `"entrypoint_indicator": "indicator.js"`.
   - Export `compute(bars, params, ctx)` returning `{ series, lines, zones, markers, summary }`.
   - Includes a built-in frozen, zero-dependency MIT technical analysis helper toolkit on both `ctx.ta` and global `ta` (see below).
   - Reference: [`plugins/ema-ribbon-study/`](plugins/ema-ribbon-study/).
2. **`panel` (Universal JS — Runs on Web + Desktop):**
   - Declare `"slots": ["panel"]`, `"runtime": "js"`, `"entrypoint_ui": "panel.js"`.
   - Export `mount(container, ctx)` receiving `{ host, ta, getBars, getSymbol, getTimeframe, esc, getSetting, setSetting, showToast }`.
   - Reference: [`plugins/session-levels-lite/`](plugins/session-levels-lite/).
3. **`data` (Local Python — Desktop):**
   - Declare `"slots": ["data"]` (or `"data_provider"` / `"event_source"`), `"entrypoint_py": "plugin.py"`.
   - Register via `ctx.register_hook("data", ...)` or `ctx.register_event_source(...)`.
   - Route ALL outbound calls through `ctx.http_get(url)` with exact hostnames in `"allowed_hosts"`. Read keys via `ctx.get_secret("KEY_NAME")`.
   - References: [`plugins/tradelocal-news-calendar/`](plugins/tradelocal-news-calendar/), [`plugins/tradelocal-edgar-events/`](plugins/tradelocal-edgar-events/).
4. **`broker` (Local Python — Desktop Loopback):**
   - Declare `"slots": ["broker"]`, `"connector_spec": "connector.json"`, `"entrypoint_py": "plugin.py"`, `"ai_execution": false`.
   - Register via `ctx.register_broker_connector({...})` with lifecycle callbacks (`on_connect`, `on_disconnect`, `on_submit`, `on_cancel`, `on_update`).
   - Reference: [`plugins/local-gateway-reference/`](plugins/local-gateway-reference/).
5. **`ai_pack` (Declarative JSON — Zero Code):**
   - Declare `"tier": "declarative"`, `"slots": ["ai_pack"]`, `"prompt_spec": "prompts.json"`.
   - Pure JSON read-only SQLite review templates using `{{ledger_summary_json}}` and `{{session_aggregates_json}}`.
   - Reference: [`plugins/trader-review-prompts/`](plugins/trader-review-prompts/).

## Built-In MIT `ta.*` Helper Toolkit (Universal JS)

Every Universal JS `indicator` and `panel` plugin automatically receives a frozen, zero-dependency, MIT-licensed `ta` helper object on both `ctx.ta` and `globalThis.ta` (inside the Desktop runtime, Web Charts Web Worker sandbox, and `tradelocal_sdk` local test runner):

| Helper | Signature | Returns |
| :--- | :--- | :--- |
| Moving Averages | `ta.sma(values, period)`, `ta.ema(values, period)`, `ta.rma(values, period)` | `(number \| null)[]` (Wilder smoothing for `rma`) |
| Oscillators & Volatility | `ta.rsi(values, period = 14)`, `ta.atr(bars, period = 14)`, `ta.stdev(values, period)` | `(number \| null)[]` |
| Bands & Trend | `ta.macd(values, fast = 12, slow = 26, signal = 9)` | `{ macd, signal, histogram }` |
| | `ta.bollinger(values, period = 20, mult = 2)` | `{ upper, middle, lower }` |
| | `ta.vwap(bars)` | `(number \| null)[]` (UTC session-anchored) |
| | `ta.supertrend(bars, period = 10, mult = 3)` | `{ trend, line }` (`trend` is `1` / `-1` / `null`) |
| Extremes & Signals | `ta.highest(values, period)`, `ta.lowest(values, period)` | `(number \| null)[]` |
| | `ta.crossover(a, b)`, `ta.crossunder(a, b)` | `boolean[]` (supports series or scalar threshold) |
| | `ta.prev(values, shift = 1)` | shifted array (`null`-padded) |

Series helpers (`sma`, `ema`, `rma`, `rsi`, `macd`, `bollinger`, `stdev`, `highest`, `lowest`) accept either a `number[]` array or raw OHLCV `bars` (automatically extracting `.close`).

```js
export const meta = { id: "ema-rsi-signal", name: "EMA + RSI Signal", params: { fast: 9, slow: 21, rsiLen: 14 } };

export function compute(bars, params, ctx) {
  const closes = bars.map((b) => b.close);
  const fast = ctx.ta.ema(closes, params.fast);
  const slow = ctx.ta.ema(closes, params.slow);
  const rsi = ctx.ta.rsi(closes, params.rsiLen);
  const bullCross = ctx.ta.crossover(fast, slow);

  const markers = [];
  for (let i = 0; i < bars.length; i++) {
    if (bullCross[i] && rsi[i] != null && rsi[i] < 70) {
      markers.push({ time: bars[i].time, price: bars[i].low, position: "belowBar", color: "#6AB070", text: "Cross +" });
    }
  }
  return {
    series: [
      { id: "fast", name: `EMA ${params.fast}`, color: "#E5C983", values: fast },
      { id: "slow", name: `EMA ${params.slow}`, color: "#38BDF8", values: slow },
    ],
    markers,
  };
}
```

## Two-Layer Trust Boundary

- **Official Verified Free Plugins:** Offline Universal JS indicators/panels and declarative specs run safely out of the box even while Restricted Mode is ON.
- **Community & Local Plugins (`plugins_local/`):** Tier A declarative JSON runs safely by default. Tier B code plugins (Python/JS) stay blocked while Restricted Mode is ON until you opt in explicitly.

## Mandatory Self-Test (For Humans & AI Assistants)

Before installing or sharing any plugin, run:

```bash
python3 -m tradelocal_sdk test ./path/to/my-plugin --json
```

Pass criteria: `"passed": true`, zero compliance/AST findings, zero `core.*` imports, `"ai_execution": false`, and live execution passing against 120 fixture bars.
