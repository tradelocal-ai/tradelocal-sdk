/**
 * TradeLocal.ai Universal JS Indicator Plugin: Session Levels (PDH / PDL / PDC / Opening Range).
 * Runs identically in both Web (/chart/) and Desktop charts with zero dependencies.
 */

export const meta = {
  id: "session-levels-lite",
  name: "Session Levels (PDH/PDL/OR)",
  placement: "overlay",
  params: {
    openingRangeBars: 3,
  },
};

function utcDayKey(ts) {
  const raw = Number(ts);
  if (!Number.isFinite(raw)) return "unknown";
  const ms = raw > 1e11 ? raw : raw * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function computeSessionStats(bars, openingRangeBars = 3) {
  if (!Array.isArray(bars) || bars.length < 2) return null;
  const groups = [];
  let curKey = null;
  let curBars = [];
  for (const b of bars) {
    const k = utcDayKey(b.time);
    if (k !== curKey) {
      if (curBars.length) groups.push({ day: curKey, bars: curBars });
      curKey = k;
      curBars = [b];
    } else {
      curBars.push(b);
    }
  }
  if (curBars.length) groups.push({ day: curKey, bars: curBars });

  const todayGroup = groups[groups.length - 1];
  const priorGroup = groups.length >= 2 ? groups[groups.length - 2] : null;

  const todayOpen = todayGroup.bars[0].open;
  let todayHigh = -Infinity;
  let todayLow = Infinity;
  for (const b of todayGroup.bars) {
    if (b.high > todayHigh) todayHigh = b.high;
    if (b.low < todayLow) todayLow = b.low;
  }
  const lastBar = todayGroup.bars[todayGroup.bars.length - 1];

  let pdh = null;
  let pdl = null;
  let pdc = null;
  if (priorGroup) {
    pdh = -Infinity;
    pdl = Infinity;
    for (const b of priorGroup.bars) {
      if (b.high > pdh) pdh = b.high;
      if (b.low < pdl) pdl = b.low;
    }
    pdc = priorGroup.bars[priorGroup.bars.length - 1].close;
  }

  let orHigh = null;
  let orLow = null;
  let orFrom = null;
  let orTo = null;
  if (todayGroup.bars.length >= 2) {
    const slice = todayGroup.bars.slice(0, Math.max(1, Math.min(openingRangeBars, todayGroup.bars.length)));
    orHigh = Math.max(...slice.map((b) => b.high));
    orLow = Math.min(...slice.map((b) => b.low));
    orFrom = slice[0].time;
    orTo = todayGroup.bars[todayGroup.bars.length - 1].time;
  }

  return {
    day: todayGroup.day,
    priorDay: priorGroup?.day || null,
    lastPrice: lastBar.close,
    todayOpen,
    todayHigh,
    todayLow,
    todayStartTime: todayGroup.bars[0].time,
    pdh,
    pdl,
    pdc,
    orHigh,
    orLow,
    orFrom,
    orTo,
    sessionCount: groups.length,
    recentDays: groups.slice(-5).reverse().map((g) => {
      const hi = Math.max(...g.bars.map((b) => b.high));
      const lo = Math.min(...g.bars.map((b) => b.low));
      const op = g.bars[0].open;
      const cl = g.bars[g.bars.length - 1].close;
      return {
        day: g.day,
        open: op,
        high: hi,
        low: lo,
        close: cl,
        rangePct: op > 0 ? ((hi - lo) / op) * 100 : 0,
      };
    }),
  };
}

export function compute(bars, params = {}) {
  const stats = computeSessionStats(bars, Number(params.openingRangeBars || meta.params.openingRangeBars));
  if (!stats) return { lines: [], zones: [], summary: [] };

  const lines = [];
  const zones = [];
  const summary = [];

  if (stats.pdh != null) {
    lines.push({
      price: stats.pdh,
      color: "#E06C75",
      label: `PDH ${stats.pdh.toFixed(2)}`,
      lineStyle: "dashed",
      lineWidth: 1.2,
      fromTime: stats.todayStartTime,
    });
    summary.push({ label: "PDH", value: stats.pdh.toFixed(2), color: "#E06C75" });
  }
  if (stats.pdl != null) {
    lines.push({
      price: stats.pdl,
      color: "#6AB070",
      label: `PDL ${stats.pdl.toFixed(2)}`,
      lineStyle: "dashed",
      lineWidth: 1.2,
      fromTime: stats.todayStartTime,
    });
    summary.push({ label: "PDL", value: stats.pdl.toFixed(2), color: "#6AB070" });
  }
  if (stats.pdc != null) {
    lines.push({
      price: stats.pdc,
      color: "#94A3B8",
      label: `PDC ${stats.pdc.toFixed(2)}`,
      lineStyle: "dotted",
      lineWidth: 1,
      fromTime: stats.todayStartTime,
    });
  }
  lines.push({
    price: stats.todayOpen,
    color: "#E5C983",
    label: `Open ${stats.todayOpen.toFixed(2)}`,
    lineStyle: "solid",
    lineWidth: 1,
    fromTime: stats.todayStartTime,
  });

  if (stats.orHigh != null && stats.orLow != null && stats.orFrom != null && stats.orTo != null && stats.orHigh > stats.orLow) {
    zones.push({
      fromTime: stats.orFrom,
      toTime: stats.orTo,
      high: stats.orHigh,
      low: stats.orLow,
      color: "rgba(229, 201, 131, 0.09)",
      borderColor: "rgba(229, 201, 131, 0.42)",
      label: "OR",
    });
  }

  return { lines, zones, summary };
}
