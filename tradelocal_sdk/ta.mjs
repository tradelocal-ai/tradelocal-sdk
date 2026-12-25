/**
 * TradeLocal Plugin SDK — MIT Zero-Dependency Technical Analysis Helpers (`ta.*`).
 *
 * Pure JavaScript, zero external dependencies, MIT-licensed.
 * Mirrors the exact frozen `ctx.ta` / `ta` helper object injected into
 * TradeLocal Desktop & Web Universal JS indicator and panel sandboxes.
 */

export function createTaToolkit() {
  const toSeries = (values) => {
    if (!Array.isArray(values)) return [];
    const n = values.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const item = values[i];
      if (item === null || item === undefined || item === "") {
        out[i] = null;
      } else if (typeof item === "object") {
        const c = Number(item.close);
        out[i] = Number.isFinite(c) ? c : null;
      } else {
        const num = Number(item);
        out[i] = Number.isFinite(num) ? num : null;
      }
    }
    return out;
  };

  const sma = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    for (let i = p - 1; i < n; i++) {
      let sum = 0;
      let valid = true;
      for (let j = i - p + 1; j <= i; j++) {
        if (src[j] === null) {
          valid = false;
          break;
        }
        sum += src[j];
      }
      if (valid) out[i] = sum / p;
    }
    return out;
  };

  const ema = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    let run = 0;
    let sum = 0;
    let seedIdx = -1;
    for (let i = 0; i < n; i++) {
      if (src[i] === null) {
        run = 0;
        sum = 0;
        continue;
      }
      sum += src[i];
      run++;
      if (run === p) {
        seedIdx = i;
        break;
      }
    }
    if (seedIdx === -1) return out;
    let prevVal = sum / p;
    out[seedIdx] = prevVal;
    const k = 2 / (p + 1);
    for (let i = seedIdx + 1; i < n; i++) {
      if (src[i] === null) continue;
      prevVal = src[i] * k + prevVal * (1 - k);
      out[i] = prevVal;
    }
    return out;
  };

  const rma = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    let run = 0;
    let sum = 0;
    let seedIdx = -1;
    for (let i = 0; i < n; i++) {
      if (src[i] === null) {
        run = 0;
        sum = 0;
        continue;
      }
      sum += src[i];
      run++;
      if (run === p) {
        seedIdx = i;
        break;
      }
    }
    if (seedIdx === -1) return out;
    let prevVal = sum / p;
    out[seedIdx] = prevVal;
    for (let i = seedIdx + 1; i < n; i++) {
      if (src[i] === null) continue;
      prevVal = (prevVal * (p - 1) + src[i]) / p;
      out[i] = prevVal;
    }
    return out;
  };

  const rsi = (values, period = 14) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 14));
    const out = new Array(n).fill(null);
    if (n <= p) return out;
    const gains = new Array(n).fill(null);
    const losses = new Array(n).fill(null);
    for (let i = 1; i < n; i++) {
      if (src[i] === null || src[i - 1] === null) continue;
      const delta = src[i] - src[i - 1];
      gains[i] = delta > 0 ? delta : 0;
      losses[i] = delta < 0 ? -delta : 0;
    }
    const avgGain = rma(gains, p);
    const avgLoss = rma(losses, p);
    for (let i = 0; i < n; i++) {
      if (avgGain[i] === null || avgLoss[i] === null) continue;
      if (avgLoss[i] === 0 && avgGain[i] === 0) out[i] = 50;
      else if (avgLoss[i] === 0) out[i] = 100;
      else out[i] = 100 - 100 / (1 + avgGain[i] / avgLoss[i]);
    }
    return out;
  };

  const atr = (bars, period = 14) => {
    if (!Array.isArray(bars) || !bars.length) return [];
    const n = bars.length;
    const p = Math.max(1, Math.floor(Number(period) || 14));
    const tr = new Array(n).fill(null);
    let prevClose = null;
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (!b || typeof b !== "object") continue;
      const h = Number(b.high);
      const l = Number(b.low);
      const c = Number(b.close);
      if (Number.isFinite(h) && Number.isFinite(l)) {
        const hl = Math.abs(h - l);
        if (prevClose === null) {
          tr[i] = hl;
        } else {
          tr[i] = Math.max(hl, Math.abs(h - prevClose), Math.abs(l - prevClose));
        }
      }
      if (Number.isFinite(c)) prevClose = c;
    }
    return rma(tr, p);
  };

  const stdev = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    for (let i = p - 1; i < n; i++) {
      let sum = 0;
      let valid = true;
      for (let j = i - p + 1; j <= i; j++) {
        if (src[j] === null) {
          valid = false;
          break;
        }
        sum += src[j];
      }
      if (!valid) continue;
      const mean = sum / p;
      let sq = 0;
      for (let j = i - p + 1; j <= i; j++) {
        const d = src[j] - mean;
        sq += d * d;
      }
      out[i] = Math.sqrt(Math.max(0, sq / p));
    }
    return out;
  };

  const macd = (values, fast = 12, slow = 26, signal = 9) => {
    const f = Math.max(1, Math.floor(Number(fast) || 12));
    const s = Math.max(1, Math.floor(Number(slow) || 26));
    const sig = Math.max(1, Math.floor(Number(signal) || 9));
    const emaFast = ema(values, f);
    const emaSlow = ema(values, s);
    const n = emaFast.length;
    const macdLine = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (emaFast[i] !== null && emaSlow[i] !== null) {
        macdLine[i] = emaFast[i] - emaSlow[i];
      }
    }
    const signalLine = ema(macdLine, sig);
    const histogram = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (macdLine[i] !== null && signalLine[i] !== null) {
        histogram[i] = macdLine[i] - signalLine[i];
      }
    }
    return { macd: macdLine, signal: signalLine, histogram };
  };

  const bollinger = (values, period = 20, mult = 2) => {
    const p = Math.max(1, Math.floor(Number(period) || 20));
    const m = Number.isFinite(Number(mult)) ? Number(mult) : 2;
    const middle = sma(values, p);
    const sd = stdev(values, p);
    const n = middle.length;
    const upper = new Array(n).fill(null);
    const lower = new Array(n).fill(null);
    for (let i = 0; i < n; i++) {
      if (middle[i] !== null && sd[i] !== null) {
        upper[i] = middle[i] + m * sd[i];
        lower[i] = middle[i] - m * sd[i];
      }
    }
    return { upper, middle, lower };
  };

  const vwap = (bars) => {
    if (!Array.isArray(bars) || !bars.length) return [];
    const n = bars.length;
    const out = new Array(n).fill(null);
    let prevDay = null;
    let cumPV = 0;
    let cumV = 0;
    let cumTP = 0;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      if (!b || typeof b !== "object") continue;
      const h = Number(b.high);
      const l = Number(b.low);
      const c = Number(b.close);
      if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
      const rawT = Number(b.time);
      const dayKey = Number.isFinite(rawT) ? Math.floor((rawT > 1e11 ? rawT / 1000 : rawT) / 86400) : 0;
      if (prevDay !== null && dayKey !== prevDay) {
        cumPV = 0;
        cumV = 0;
        cumTP = 0;
        count = 0;
      }
      prevDay = dayKey;
      const tp = (h + l + c) / 3;
      const vol = Number(b.volume);
      const v = Number.isFinite(vol) && vol > 0 ? vol : 0;
      cumPV += tp * v;
      cumV += v;
      cumTP += tp;
      count += 1;
      out[i] = cumV > 0 ? cumPV / cumV : cumTP / count;
    }
    return out;
  };

  const supertrend = (bars, period = 10, mult = 3) => {
    if (!Array.isArray(bars) || !bars.length) return { trend: [], line: [] };
    const n = bars.length;
    const p = Math.max(1, Math.floor(Number(period) || 10));
    const m = Number.isFinite(Number(mult)) ? Number(mult) : 3;
    const atrVals = atr(bars, p);
    const trend = new Array(n).fill(null);
    const line = new Array(n).fill(null);
    let prevFinalUpper = null;
    let prevFinalLower = null;
    let prevTrend = null;
    let prevClose = null;
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const h = Number(b?.high);
      const l = Number(b?.low);
      const c = Number(b?.close);
      const a = atrVals[i];
      if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || a === null) {
        if (Number.isFinite(c)) prevClose = c;
        continue;
      }
      const hl2 = (h + l) / 2;
      const basicUpper = hl2 + m * a;
      const basicLower = hl2 - m * a;
      const finalUpper =
        prevFinalUpper === null || basicUpper < prevFinalUpper || (prevClose !== null && prevClose > prevFinalUpper)
          ? basicUpper
          : prevFinalUpper;
      const finalLower =
        prevFinalLower === null || basicLower > prevFinalLower || (prevClose !== null && prevClose < prevFinalLower)
          ? basicLower
          : prevFinalLower;
      let dir;
      if (prevTrend === null) {
        dir = c >= hl2 ? 1 : -1;
      } else if (prevTrend === 1) {
        dir = c < finalLower ? -1 : 1;
      } else {
        dir = c > finalUpper ? 1 : -1;
      }
      trend[i] = dir;
      line[i] = dir === 1 ? finalLower : finalUpper;
      prevFinalUpper = finalUpper;
      prevFinalLower = finalLower;
      prevTrend = dir;
      prevClose = c;
    }
    return { trend, line };
  };

  const highest = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    for (let i = p - 1; i < n; i++) {
      let maxV = -Infinity;
      let valid = true;
      for (let j = i - p + 1; j <= i; j++) {
        if (src[j] === null) {
          valid = false;
          break;
        }
        if (src[j] > maxV) maxV = src[j];
      }
      if (valid) out[i] = maxV;
    }
    return out;
  };

  const lowest = (values, period) => {
    const src = toSeries(values);
    const n = src.length;
    const p = Math.max(1, Math.floor(Number(period) || 1));
    const out = new Array(n).fill(null);
    if (n < p) return out;
    for (let i = p - 1; i < n; i++) {
      let minV = Infinity;
      let valid = true;
      for (let j = i - p + 1; j <= i; j++) {
        if (src[j] === null) {
          valid = false;
          break;
        }
        if (src[j] < minV) minV = src[j];
      }
      if (valid) out[i] = minV;
    }
    return out;
  };

  const resolveCrossArrays = (a, b) => {
    const aIsArr = Array.isArray(a);
    const bIsArr = Array.isArray(b);
    if (!aIsArr && !bIsArr) return { sa: [], sb: [], n: 0 };
    const sa = aIsArr ? toSeries(a) : null;
    const sb = bIsArr ? toSeries(b) : null;
    const n = aIsArr && bIsArr ? Math.min(sa.length, sb.length) : aIsArr ? sa.length : sb.length;
    const aScalar = aIsArr ? null : Number.isFinite(Number(a)) ? Number(a) : null;
    const bScalar = bIsArr ? null : Number.isFinite(Number(b)) ? Number(b) : null;
    return {
      sa: sa || new Array(n).fill(aScalar),
      sb: sb || new Array(n).fill(bScalar),
      n,
    };
  };

  const crossover = (a, b) => {
    const { sa, sb, n } = resolveCrossArrays(a, b);
    const out = new Array(n).fill(false);
    for (let i = 1; i < n; i++) {
      if (sa[i - 1] !== null && sa[i] !== null && sb[i - 1] !== null && sb[i] !== null) {
        out[i] = sa[i - 1] <= sb[i - 1] && sa[i] > sb[i];
      }
    }
    return out;
  };

  const crossunder = (a, b) => {
    const { sa, sb, n } = resolveCrossArrays(a, b);
    const out = new Array(n).fill(false);
    for (let i = 1; i < n; i++) {
      if (sa[i - 1] !== null && sa[i] !== null && sb[i - 1] !== null && sb[i] !== null) {
        out[i] = sa[i - 1] >= sb[i - 1] && sa[i] < sb[i];
      }
    }
    return out;
  };

  const prev = (values, shift = 1) => {
    if (!Array.isArray(values)) return [];
    const n = values.length;
    const s = Math.max(0, Math.floor(Number(shift) || 0));
    const out = new Array(n).fill(null);
    for (let i = s; i < n; i++) {
      out[i] = values[i - s];
    }
    return out;
  };

  return Object.freeze({
    sma,
    ema,
    rma,
    rsi,
    atr,
    macd,
    bollinger,
    vwap,
    supertrend,
    stdev,
    highest,
    lowest,
    crossover,
    crossunder,
    prev,
  });
}

export const ta = createTaToolkit();
export const {
  sma,
  ema,
  rma,
  rsi,
  atr,
  macd,
  bollinger,
  vwap,
  supertrend,
  stdev,
  highest,
  lowest,
  crossover,
  crossunder,
  prev,
} = ta;
