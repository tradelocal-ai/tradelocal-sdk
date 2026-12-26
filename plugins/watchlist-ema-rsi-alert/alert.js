/**
 * TradeLocal.ai Starter Alert Plugin: Watchlist EMA Cross + RSI Filter
 * Deterministic evaluation + vendor-native webhook payload builders.
 */

export const meta = {
  id: "watchlist-ema-rsi-alert",
  name: "Watchlist EMA Cross + RSI Alert",
  params: {
    fast_period: 9,
    slow_period: 21,
    period: 14,
    rsi_min: 50,
    rsi_max: 78,
    direction: "cross_over",
  },
};

export function buildWebhookPayloads(event = {}) {
  const symbol = String(event.symbol || "SYM");
  const timeframe = String(event.timeframe || "1H");
  const price = event.price != null ? Number(event.price).toFixed(2) : "—";
  const reason = String(event.reason || "alert_triggered");
  const ts = String(event.ts_utc || event.ts || "");
  const text = `[TradeLocal] ${symbol} (${timeframe}) ${reason} @ ${price} ${ts}`.trim();
  return {
    discord: {
      content: text,
      embeds: [
        {
          title: `${symbol} · ${timeframe}`,
          description: reason,
          fields: [
            { name: "Price", value: price, inline: true },
            { name: "Time (UTC)", value: ts || "latest", inline: true },
          ],
        },
      ],
    },
    slack: { text },
    telegram: { text, disable_web_page_preview: true },
    ntfy: { topic: "tradelocal-alerts", title: `${symbol} ${timeframe}`, message: text },
  };
}

export function evaluateAlert(payload = {}, ta = globalThis.ta) {
  const bars = Array.isArray(payload.bars) ? payload.bars : [];
  const p = { ...meta.params, ...(payload.params || {}) };
  const slowLen = Math.max(3, Math.floor(Number(p.slow_period || 21)));
  const fastLen = Math.max(2, Math.min(slowLen - 1, Math.floor(Number(p.fast_period || 9))));
  const rsiLen = Math.max(2, Math.floor(Number(p.period || 14)));
  if (bars.length < Math.max(slowLen, rsiLen) + 2 || !ta) {
    return { triggered: false, reason: "insufficient_bars" };
  }

  const closes = bars.map((b) => Number(b.close));
  const fast = ta.ema(closes, fastLen);
  const slow = ta.ema(closes, slowLen);
  const rsiVals = ta.rsi(closes, rsiLen);
  const last = bars.length - 1;

  const isCrossDown = String(p.direction || "cross_over") === "cross_under";
  const crossSeries = isCrossDown ? ta.crossunder(fast, slow) : ta.crossover(fast, slow);
  const crossed = Boolean(crossSeries[last]);
  const rsiNow = rsiVals[last];
  const rsiOk =
    rsiNow !== null &&
    (isCrossDown
      ? rsiNow <= Number(p.rsi_min ?? 50) && rsiNow >= 100 - Number(p.rsi_max ?? 78)
      : rsiNow >= Number(p.rsi_min ?? 50) && rsiNow <= Number(p.rsi_max ?? 78));

  const triggered = crossed && rsiOk;
  const symbol = String(payload.symbol || "SYM");
  const timeframe = String(payload.timeframe || "1H");
  const barTs = String(bars[last].ts_utc || bars[last].time || last);
  const dedupeKey = `${symbol}:${timeframe}:${p.direction || "cross_over"}:${barTs}`;
  const reason = triggered ? `ema_${fastLen}_${slowLen}_${p.direction || "cross_over"}_rsi_${rsiNow.toFixed(1)}` : "no_trigger";

  return {
    triggered,
    reason,
    price: Number(bars[last].close),
    metric_value: rsiNow !== null ? Number(rsiNow.toFixed(2)) : null,
    dedupe_key: dedupeKey,
    payloads: triggered ? buildWebhookPayloads({ symbol, timeframe, price: bars[last].close, reason, ts_utc: barTs }) : null,
  };
}
