/**
 * TradeLocal.ai Starter Scanner: Momentum Regime Scanner (50–10,000 symbols)
 */

export const meta = {
  id: "momentum-regime-scanner",
  name: "Momentum Regime Scanner",
  params: {
    rsi_min: 50,
    min_rvol: 1.0,
  },
};

function fastEmaLast(bars, period) {
  const n = bars.length;
  if (n < period) return null;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += Number(bars[i].close);
  let val = sum / period;
  const k = 2 / (period + 1);
  for (let i = period; i < n; i++) {
    val = Number(bars[i].close) * k + val * (1 - k);
  }
  return val;
}

function fastRsiLast(bars, period = 14) {
  const n = bars.length;
  if (n <= period) return null;
  let gSum = 0;
  let lSum = 0;
  for (let i = 1; i <= period; i++) {
    const d = Number(bars[i].close) - Number(bars[i - 1].close);
    if (d > 0) gSum += d;
    else if (d < 0) lSum += -d;
  }
  let avgG = gSum / period;
  let avgL = lSum / period;
  for (let i = period + 1; i < n; i++) {
    const d = Number(bars[i].close) - Number(bars[i - 1].close);
    avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
    avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
  }
  if (avgG === 0 && avgL === 0) return 50;
  if (avgL === 0) return 100;
  return 100 - 100 / (1 + avgG / avgL);
}

export function scoreSymbol(symbol, bars, params = {}, _ta = globalThis.ta) {
  if (!Array.isArray(bars) || bars.length < 21) return null;
  const p = { ...meta.params, ...params };
  const n = bars.length;
  const last = bars[n - 1];
  const prev = bars[n - 2];
  const close = Number(last.close);
  const prevClose = Number(prev.close) || 1;
  const ema20 = fastEmaLast(bars, 20);
  const rsi14 = fastRsiLast(bars, 14);
  if (ema20 == null || rsi14 == null) return null;

  const volLookback = Math.min(20, n - 1);
  let volSum = 0;
  for (let i = n - 1 - volLookback; i < n - 1; i++) {
    volSum += Number(bars[i].volume || 0);
  }
  const avgVol = volLookback > 0 ? volSum / volLookback : 0;
  const vol = Number(last.volume || 0);
  const rvol = avgVol > 0 ? vol / avgVol : 1.0;

  if (close <= ema20 || rsi14 < Number(p.rsi_min ?? 50) || rvol < Number(p.min_rvol ?? 1.0)) {
    return null;
  }

  const changePct = ((close - prevClose) / prevClose) * 100;
  const emaDistPct = ((close - ema20) / ema20) * 100;
  const score = Number((emaDistPct * 2 + (rsi14 - 50) * 0.4 + rvol * 5).toFixed(2));
  const signalLabel = rvol >= 1.5 ? "Momentum + RVOL" : "Trend Regime";

  return {
    symbol,
    match: true,
    score,
    change_pct: Number(changePct.toFixed(2)),
    last_close: close,
    volume: vol,
    signal_label: signalLabel,
    metrics: {
      ema_20: Number(ema20.toFixed(4)),
      rsi_14: Number(rsi14.toFixed(2)),
      rvol: Number(rvol.toFixed(2)),
      dollar_volume: Number((close * vol).toFixed(2)),
    },
  };
}

export function evaluateScannerBatch(symbolBarsMap = {}, params = {}, ta = globalThis.ta) {
  const rows = [];
  for (const [symbol, bars] of Object.entries(symbolBarsMap)) {
    const row = scoreSymbol(symbol, bars, params, ta);
    if (row && row.match) rows.push(row);
  }
  rows.sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  return rows;
}
