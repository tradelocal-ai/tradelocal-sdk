/**
 * TradeLocal.ai Universal JS Indicator Plugin: EMA Ribbon (9 / 21 / 50).
 * Runs identically in both Web (/chart/) and Desktop charts with zero dependencies.
 */

export const meta = {
  id: "ema-ribbon-study",
  name: "EMA Ribbon (9/21/50)",
  placement: "overlay",
  params: {
    fast: 9,
    mid: 21,
    slow: 50,
  },
};

function calcEma(closes, period) {
  const p = Math.max(2, Math.floor(Number(period) || 9));
  const out = new Array(closes.length).fill(null);
  if (closes.length < p) return out;
  let sum = 0;
  for (let i = 0; i < p; i++) sum += closes[i];
  let prev = sum / p;
  out[p - 1] = prev;
  const k = 2 / (p + 1);
  for (let i = p; i < closes.length; i++) {
    prev = closes[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function compute(bars, params = {}) {
  if (!Array.isArray(bars) || !bars.length) {
    return { series: [], markers: [], summary: [] };
  }
  const fastP = Math.max(2, Math.floor(Number(params.fast || meta.params.fast)));
  const midP = Math.max(fastP + 1, Math.floor(Number(params.mid || meta.params.mid)));
  const slowP = Math.max(midP + 1, Math.floor(Number(params.slow || meta.params.slow)));

  const closes = bars.map((b) => Number(b.close));
  const emaFast = calcEma(closes, fastP);
  const emaMid = calcEma(closes, midP);
  const emaSlow = calcEma(closes, slowP);

  const markers = [];
  let prevState = 0; // 1 = bullish stack, -1 = bearish stack, 0 = mixed
  for (let i = 0; i < bars.length; i++) {
    const f = emaFast[i];
    const m = emaMid[i];
    const s = emaSlow[i];
    if (f == null || m == null || s == null) continue;
    const state = f > m && m > s ? 1 : f < m && m < s ? -1 : 0;
    if (state !== 0 && state !== prevState && prevState !== 0) {
      markers.push({
        time: bars[i].time,
        price: state === 1 ? bars[i].low : bars[i].high,
        position: state === 1 ? "belowBar" : "aboveBar",
        color: state === 1 ? "#6AB070" : "#E06C75",
        text: state === 1 ? "Stack +" : "Stack -",
      });
    }
    if (state !== 0) prevState = state;
  }

  const last = bars.length - 1;
  const lf = emaFast[last];
  const lm = emaMid[last];
  const ls = emaSlow[last];
  const alignment =
    lf != null && lm != null && ls != null
      ? lf > lm && lm > ls
        ? "Aligned Up"
        : lf < lm && lm < ls
          ? "Aligned Down"
          : "Mixed"
      : "Warming Up";

  return {
    series: [
      { id: "ema_fast", name: `EMA ${fastP}`, color: "#E5C983", lineWidth: 1.5, values: emaFast },
      { id: "ema_mid", name: `EMA ${midP}`, color: "#38BDF8", lineWidth: 1.5, values: emaMid },
      { id: "ema_slow", name: `EMA ${slowP}`, color: "#A78BFA", lineWidth: 1.8, values: emaSlow },
    ],
    markers: markers.slice(-18),
    summary: [
      {
        label: "Ribbon",
        value: alignment,
        color: alignment === "Aligned Up" ? "#6AB070" : alignment === "Aligned Down" ? "#E06C75" : "#E5C983",
      },
      ...(lf != null ? [{ label: `E${fastP}`, value: lf.toFixed(2), color: "#E5C983" }] : []),
      ...(lm != null ? [{ label: `E${midP}`, value: lm.toFixed(2), color: "#38BDF8" }] : []),
    ],
  };
}
