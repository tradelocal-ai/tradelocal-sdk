/**
 * TradeLocal.ai Universal JS Indicator: Momentum + SMA 20/200.
 * Offline chart overlay for desktop and web charts.
 */

export const meta = {
  id: "momentum-sma-20-200",
  name: "Momentum + SMA 20/200",
  placement: "overlay",
  params: {
    momentumPeriod: 10,
    fastSma: 20,
    slowSma: 200,
  },
};

function cleanPeriod(value, fallback, max = 5000) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : fallback;
}

function calcSma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  let invalidCount = 0;

  for (let i = 0; i < values.length; i++) {
    const current = values[i];
    if (current == null || !Number.isFinite(current)) invalidCount++;
    else sum += current;

    const expiredIndex = i - period;
    if (expiredIndex >= 0) {
      const expired = values[expiredIndex];
      if (expired == null || !Number.isFinite(expired)) invalidCount--;
      else sum -= expired;
    }

    if (i >= period - 1 && invalidCount === 0) out[i] = sum / period;
  }
  return out;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return "Warming up";
  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(2)}%`;
}

export function compute(bars, params = {}) {
  if (!Array.isArray(bars) || bars.length === 0) {
    return { series: [], markers: [], summary: [] };
  }

  const momentumPeriod = cleanPeriod(params.momentumPeriod ?? meta.params.momentumPeriod, 10);
  const fastPeriod = cleanPeriod(params.fastSma ?? meta.params.fastSma, 20);
  const slowPeriod = cleanPeriod(params.slowSma ?? meta.params.slowSma, 200);
  const closes = bars.map((bar) => {
    const close = Number(bar?.close);
    return Number.isFinite(close) ? close : null;
  });

  const smaFast = calcSma(closes, fastPeriod);
  const smaSlow = calcSma(closes, slowPeriod);
  const momentum = new Array(closes.length).fill(null);
  for (let i = momentumPeriod; i < closes.length; i++) {
    const current = closes[i];
    const previous = closes[i - momentumPeriod];
    if (current != null && previous != null && previous !== 0) {
      momentum[i] = ((current - previous) / Math.abs(previous)) * 100;
    }
  }

  const markers = [];
  let lastConfirmedBias = 0;
  for (let i = 0; i < bars.length; i++) {
    const close = closes[i];
    const fast = smaFast[i];
    const slow = smaSlow[i];
    const roc = momentum[i];
    if (close == null || fast == null || slow == null || roc == null) continue;

    const bias = close > fast && fast > slow && roc > 0
      ? 1
      : close < fast && fast < slow && roc < 0
        ? -1
        : 0;
    if (bias !== 0 && lastConfirmedBias !== 0 && bias !== lastConfirmedBias) {
      markers.push({
        time: bars[i].time,
        price: bias > 0 ? bars[i].low : bars[i].high,
        position: bias > 0 ? "belowBar" : "aboveBar",
        color: bias > 0 ? "#6AB070" : "#E06C75",
        text: bias > 0 ? "Momentum +" : "Momentum -",
      });
    }
    if (bias !== 0) lastConfirmedBias = bias;
  }

  const last = closes.length - 1;
  const closeNow = closes[last];
  const fastNow = smaFast[last];
  const slowNow = smaSlow[last];
  const momentumNow = momentum[last];
  const ready = closeNow != null && fastNow != null && slowNow != null && momentumNow != null;
  const biasNow = ready && closeNow > fastNow && fastNow > slowNow && momentumNow > 0
    ? "Bullish"
    : ready && closeNow < fastNow && fastNow < slowNow && momentumNow < 0
      ? "Bearish"
      : ready
        ? "Mixed"
        : "Warming up";
  const closePosition = closeNow == null || fastNow == null || slowNow == null
    ? "Warming up"
    : closeNow > fastNow && closeNow > slowNow
      ? "Above both"
      : closeNow < fastNow && closeNow < slowNow
        ? "Below both"
        : "Between / mixed";

  const biasColor = biasNow === "Bullish" ? "#6AB070" : biasNow === "Bearish" ? "#E06C75" : "#E5C983";
  return {
    series: [
      { id: "sma_20", name: `SMA ${fastPeriod}`, color: "#38BDF8", lineWidth: 1.7, values: smaFast },
      { id: "sma_200", name: `SMA ${slowPeriod}`, color: "#E5C983", lineWidth: 2, values: smaSlow },
    ],
    markers: markers.slice(-12),
    summary: [
      { label: "Momentum bias", value: biasNow, color: biasColor },
      { label: `ROC ${momentumPeriod}`, value: formatPercent(momentumNow), color: momentumNow > 0 ? "#6AB070" : momentumNow < 0 ? "#E06C75" : "#E5C983" },
      { label: "Close vs SMAs", value: closePosition, color: closePosition === "Above both" ? "#6AB070" : closePosition === "Below both" ? "#E06C75" : "#E5C983" },
    ],
  };
}
