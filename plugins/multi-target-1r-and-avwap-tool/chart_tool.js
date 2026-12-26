/**
 * TradeLocal.ai Starter Chart Tool: Multi-Target 1R Risk Box & Anchored VWAP
 * Pure coordinate/price math — zero DOM, window, or network calls.
 */

export const meta = {
  toolId: "multi_target_1r_and_avwap",
  label: "1R Multi-Target + AVWAP",
  anchorCount: 2,
  defaultConfig: {
    rMultiples: [1, 2, 3],
    showAvwap: true,
    riskColor: "#CE6D51",
    rewardColor: "#6AB070",
    entryColor: "#E5C983",
    avwapColor: "#38BDF8",
  },
};

function resolveBarIndex(bars, anchor) {
  if (!bars.length || !anchor) return 0;
  const t = Number(anchor.time);
  if (Number.isFinite(t)) {
    if (t <= Number(bars[0].time)) return 0;
    if (t >= Number(bars[bars.length - 1].time)) return bars.length - 1;
    let lo = 0;
    let hi = bars.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (Number(bars[mid].time) < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  const idx = Number(anchor.barIndex);
  if (Number.isFinite(idx)) return Math.max(0, Math.min(bars.length - 1, Math.floor(idx)));
  return 0;
}

export function computePrimitives(drawing = {}, bars = [], _helpers = {}) {
  const empty = { lines: [], rects: [], polylines: [], labels: [], histogramBins: [] };
  if (!drawing || !Array.isArray(drawing.anchors) || !drawing.anchors.length || !Array.isArray(bars) || !bars.length) {
    return empty;
  }

  const firstT = Number(bars[0].time);
  const lastT = Number(bars[bars.length - 1].time);
  const a0 = drawing.anchors[0];
  const a1 = drawing.anchors[1] || a0;
  const rawT0 = Number(a0?.time);
  const rawT1 = Number(a1?.time);
  if (
    Number.isFinite(rawT0) &&
    rawT0 > lastT &&
    (!Number.isFinite(rawT1) || rawT1 > lastT)
  ) {
    return empty;
  }

  const idxA = resolveBarIndex(bars, a0);
  const idxB = drawing.anchors[1] ? resolveBarIndex(bars, a1) : idxA;
  const startIdx = Math.min(idxA, idxB);

  const clampedA = Math.max(
    firstT,
    Math.min(lastT, Number.isFinite(rawT0) ? rawT0 : Number(bars[idxA].time))
  );
  const clampedB = Math.max(
    firstT,
    Math.min(lastT, Number.isFinite(rawT1) ? rawT1 : Number(bars[bars.length - 1].time))
  );
  const clampedT0 = Math.min(clampedA, clampedB);
  const clampedT1 = Math.max(clampedA, clampedB);

  const entryPrice = Number(a0.price);
  const stopPrice = Number(a1.price);
  if (!Number.isFinite(entryPrice) || !Number.isFinite(stopPrice)) {
    return empty;
  }

  const cfg = { ...meta.defaultConfig, ...(drawing.config || {}) };
  const riskDist = Math.abs(entryPrice - stopPrice) || Math.max(entryPrice * 0.005, 1e-4);
  const dir = entryPrice >= stopPrice ? 1 : -1;
  const rMultiples = Array.isArray(cfg.rMultiples) && cfg.rMultiples.length ? cfg.rMultiples : [1, 2, 3];
  const maxR = Math.max(...rMultiples.map((r) => Number(r) || 1));
  const maxTarget = entryPrice + dir * riskDist * maxR;

  const rects = [
    {
      t0: clampedT0,
      t1: clampedT1,
      p0: entryPrice,
      p1: stopPrice,
      fill: cfg.riskColor,
      alpha: 0.16,
    },
    {
      t0: clampedT0,
      t1: clampedT1,
      p0: entryPrice,
      p1: maxTarget,
      fill: cfg.rewardColor,
      alpha: 0.10,
    },
  ];

  const lines = [
    {
      t0: clampedT0,
      t1: clampedT1,
      p0: entryPrice,
      p1: entryPrice,
      color: cfg.entryColor,
      width: 1.5,
      dashed: false,
    },
    {
      t0: clampedT0,
      t1: clampedT1,
      p0: stopPrice,
      p1: stopPrice,
      color: cfg.riskColor,
      width: 1.25,
      dashed: true,
    },
  ];

  const labels = [
    { time: clampedT0, price: entryPrice, text: `Entry ${entryPrice.toFixed(2)}`, color: cfg.entryColor },
    { time: clampedT0, price: stopPrice, text: `Stop -1R`, color: cfg.riskColor },
  ];

  for (const rRaw of rMultiples) {
    const r = Number(rRaw);
    if (!Number.isFinite(r) || r <= 0) continue;
    const target = entryPrice + dir * riskDist * r;
    lines.push({
      t0: clampedT0,
      t1: clampedT1,
      p0: target,
      p1: target,
      color: cfg.rewardColor,
      width: 1.1,
      dashed: true,
    });
    labels.push({
      time: clampedT1,
      price: target,
      text: `${r}R (${target.toFixed(2)})`,
      color: cfg.rewardColor,
    });
  }

  const polylines = [];
  if (cfg.showAvwap !== false) {
    let cumPV = 0;
    let cumV = 0;
    let cumTP = 0;
    let count = 0;
    const points = [];
    for (let i = startIdx; i < bars.length; i++) {
      const b = bars[i];
      const h = Number(b.high);
      const l = Number(b.low);
      const c = Number(b.close);
      if (!Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) continue;
      const tp = (h + l + c) / 3;
      const v = Math.max(0, Number(b.volume) || 0);
      cumPV += tp * v;
      cumV += v;
      cumTP += tp;
      count += 1;
      const avwap = cumV > 0 ? cumPV / cumV : cumTP / count;
      points.push({ time: Number(b.time), barIndex: i, price: avwap });
    }
    if (points.length) {
      polylines.push({ points, color: cfg.avwapColor, width: 1.5 });
    }
  }

  return { lines, rects, polylines, labels, histogramBins: [] };
}
