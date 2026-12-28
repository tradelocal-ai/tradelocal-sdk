/**
 * TradeLocal.ai Universal JS Indicator: Options Levels & GEX Overlay.
 * Plots Call Wall, Put Wall, Zero-Gamma Flip, Max Pain, and Top Volume Magnet
 * pinned from the Options Heatmap & GEX panel directly onto live candlesticks.
 * Runs 100% offline with zero network calls across Desktop, Web, and Mobile.
 */

export const meta = {
  id: "options-heatmap-gex",
  name: "Options Levels & GEX",
  placement: "overlay",
  params: {
    showWalls: 1,
    showZeroGamma: 1,
    showMaxPain: 1,
    showTopVol: 1,
    showGammaBand: 1,
    showExpectedMove: 1,
  },
};

function normSym(raw) {
  const s = String(raw || "").trim().toUpperCase().replace(/^\^/, "");
  if (!s) return "";
  if (s === "BTC" || s === "BTCUSD" || s === "BTCUSDT" || s === "XBT") return "BTC-USD";
  if (s === "ETH" || s === "ETHUSD" || s === "ETHUSDT") return "ETH-USD";
  if (s === "SOL" || s === "SOLUSD" || s === "SOLUSDT") return "SOL-USD";
  return s;
}

function fmtLevel(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return n.toFixed(2);
}

function fmtCompactUsd(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "+";
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

export function compute(bars, params = {}, ctx = {}) {
  if (!Array.isArray(bars) || !bars.length) {
    return { lines: [], zones: [], summary: [] };
  }

  const getSetting = typeof ctx.getSetting === "function" ? ctx.getSetting : () => null;
  const chartSym = normSym(ctx.symbol || (typeof ctx.getSymbol === "function" ? ctx.getSymbol() : ""));
  const bySym = getSetting("pinned_levels_by_symbol", null);
  const lastPinned = getSetting("pinned_levels", null);

  let levels = null;
  if (bySym && typeof bySym === "object") {
    if (chartSym && bySym[chartSym]) {
      levels = bySym[chartSym];
    } else if (chartSym && chartSym.endsWith("-USD") && bySym[chartSym.slice(0, -4)]) {
      levels = bySym[chartSym.slice(0, -4)];
    } else if (chartSym) {
      const aliasMap = {
        ES: ["ES1!", "ES=F", "MES1!", "SP500"],
        "ES1!": ["ES", "ES=F", "MES1!", "SP500"],
        "ES=F": ["ES1!", "ES", "MES1!", "SP500"],
        MES: ["MES1!", "ES1!", "ES"],
        "MES1!": ["MES", "ES1!", "ES"],
        SP500: ["ES1!", "ES"],
        NQ: ["NQ1!", "NQ=F", "MNQ1!", "XYZ100"],
        "NQ1!": ["NQ", "NQ=F", "MNQ1!", "XYZ100"],
        "NQ=F": ["NQ1!", "NQ", "MNQ1!", "XYZ100"],
        MNQ: ["MNQ1!", "NQ1!", "NQ"],
        "MNQ1!": ["MNQ", "NQ1!", "NQ"],
        XYZ100: ["NQ1!", "NQ"],
      };
      for (const alt of aliasMap[chartSym] || []) {
        if (bySym[alt]) {
          levels = bySym[alt];
          break;
        }
      }
    }
  }
  if (!levels && lastPinned && typeof lastPinned === "object") {
    const pinnedSym = normSym(lastPinned.symbol || "");
    if (!chartSym || !pinnedSym || pinnedSym === chartSym) {
      levels = lastPinned;
    }
  }

  const showExpectedMove = Number(params.showExpectedMove ?? 1) !== 0;

  if (!levels || typeof levels !== "object") {
    const firstTime = Number(bars[Math.max(0, bars.length - 80)]?.time || bars[0]?.time || 0);
    const lastTime = Number(bars[bars.length - 1]?.time || firstTime);
    const emFromTime = Number(bars[Math.max(0, bars.length - 30)]?.time || firstTime);
    const lastClose = Number(bars[bars.length - 1]?.close || 0);
    if (!(lastClose > 0)) return { lines: [], zones: [], summary: [] };
    const step = lastClose >= 10000 ? 1000 : lastClose >= 1000 ? 50 : lastClose >= 250 ? 5 : lastClose >= 25 ? 1 : 0.5;
    const atrSeries = typeof ctx.ta?.atr === "function" ? ctx.ta.atr(bars, 14) : [];
    const lastAtr = Number(atrSeries[atrSeries.length - 1] || lastClose * 0.015);
    const move = Math.max(step, Math.round((lastAtr * 1.5) / step) * step);
    const anchor = Math.round(lastClose / step) * step;
    const upper = Number((anchor + move).toFixed(4));
    const lower = Number(Math.max(step, anchor - move).toFixed(4));
    const estZones =
      showExpectedMove && lastTime > emFromTime
        ? [
            {
              fromTime: emFromTime,
              toTime: lastTime,
              high: upper,
              low: lower,
              color: "rgba(56, 189, 248, 0.08)",
              borderColor: "rgba(56, 189, 248, 0.45)",
              borderStyle: "dashed",
              label: "EM ±1σ (ATR)",
            },
          ]
        : [];
    const estSummary = [
      { label: "Options GEX", value: "Pin chain in Heatmap", color: "#94A3B8" },
      { label: "Est. Band", value: `${fmtLevel(lower)} – ${fmtLevel(upper)}`, color: "#E5C983" },
    ];
    if (showExpectedMove) {
      estSummary.push({ label: "EM ±1σ", value: `${fmtLevel(lower)} – ${fmtLevel(upper)}`, color: "#38BDF8" });
    }
    return {
      lines: [
        { price: upper, color: "#6AB070", label: `Est. Call Magnet ${fmtLevel(upper)}`, lineStyle: "dashed", lineWidth: 1.1, fromTime: firstTime },
        { price: anchor, color: "#E5C983", label: `Strike Anchor ${fmtLevel(anchor)}`, lineStyle: "dotted", lineWidth: 1, fromTime: firstTime },
        { price: lower, color: "#CE6D51", label: `Est. Put Magnet ${fmtLevel(lower)}`, lineStyle: "dashed", lineWidth: 1.1, fromTime: firstTime },
      ],
      zones: estZones,
      summary: estSummary,
    };
  }

  const firstTime = Number(bars[Math.max(0, bars.length - 80)]?.time || bars[0]?.time || 0);
  const lastTime = Number(bars[bars.length - 1]?.time || firstTime);
  const lastClose = Number(bars[bars.length - 1]?.close || 0);

  const showWalls = Number(params.showWalls ?? 1) !== 0;
  const showZeroGamma = Number(params.showZeroGamma ?? 1) !== 0;
  const showMaxPain = Number(params.showMaxPain ?? 1) !== 0;
  const showTopVol = Number(params.showTopVol ?? 1) !== 0;
  const showGammaBand = Number(params.showGammaBand ?? 1) !== 0;

  const isPlausible = (px) => {
    const n = Number(px);
    if (!Number.isFinite(n) || n <= 0) return false;
    if (!(lastClose > 0)) return true;
    const ratio = n / lastClose;
    return ratio >= 0.25 && ratio <= 4.0;
  };

  const lines = [];
  const zones = [];
  const summary = [];

  const callWall = Number(levels.callWall);
  const putWall = Number(levels.putWall);
  const zeroGamma = Number(levels.zeroGamma);
  const maxPain = Number(levels.maxPain);
  const topVol = Number(levels.topVolumeStrike);

  if (showWalls && isPlausible(callWall)) {
    lines.push({
      price: callWall,
      color: "#6AB070",
      label: `Call Wall ${fmtLevel(callWall)}`,
      lineStyle: "solid",
      lineWidth: 1.5,
      fromTime: firstTime,
    });
    summary.push({ label: "Call Wall", value: fmtLevel(callWall), color: "#6AB070" });
  }

  if (showWalls && isPlausible(putWall)) {
    lines.push({
      price: putWall,
      color: "#CE6D51",
      label: `Put Wall ${fmtLevel(putWall)}`,
      lineStyle: "solid",
      lineWidth: 1.5,
      fromTime: firstTime,
    });
    summary.push({ label: "Put Wall", value: fmtLevel(putWall), color: "#CE6D51" });
  }

  if (showZeroGamma && isPlausible(zeroGamma)) {
    lines.push({
      price: zeroGamma,
      color: "#E5C983",
      label: `Zero Gamma ${fmtLevel(zeroGamma)}`,
      lineStyle: "dashed",
      lineWidth: 1.25,
      fromTime: firstTime,
    });
    summary.push({ label: "0G Flip", value: fmtLevel(zeroGamma), color: "#E5C983" });
  }

  if (showMaxPain && isPlausible(maxPain)) {
    lines.push({
      price: maxPain,
      color: "#94A3B8",
      label: `Max Pain ${fmtLevel(maxPain)}`,
      lineStyle: "dotted",
      lineWidth: 1,
      fromTime: firstTime,
    });
    summary.push({ label: "Max Pain", value: fmtLevel(maxPain), color: "#94A3B8" });
  }

  if (
    showTopVol &&
    isPlausible(topVol) &&
    Math.abs(topVol - callWall) > 1e-6 &&
    Math.abs(topVol - putWall) > 1e-6
  ) {
    lines.push({
      price: topVol,
      color: "#4E8FD9",
      label: `Vol Magnet ${fmtLevel(topVol)}`,
      lineStyle: "dashed",
      lineWidth: 1,
      fromTime: firstTime,
    });
  }

  if (showGammaBand && isPlausible(callWall) && isPlausible(zeroGamma) && callWall > zeroGamma && lastTime > firstTime) {
    zones.push({
      fromTime: firstTime,
      toTime: lastTime,
      high: callWall,
      low: zeroGamma,
      color: "rgba(106, 176, 112, 0.06)",
      borderColor: "rgba(106, 176, 112, 0.25)",
      label: "+GEX",
    });
  }

  const em = levels.expectedMove;
  if (showExpectedMove && em && typeof em === "object") {
    const emUpper = Number(em.upper1Sigma);
    const emLower = Number(em.lower1Sigma);
    if (isPlausible(emUpper) && isPlausible(emLower) && emUpper > emLower) {
      const emFromTime = Number(bars[Math.max(0, bars.length - 30)]?.time || firstTime);
      const pctNum = Number(em.movePct);
      const dteNum = Number(em.dte);
      const pctTxt = Number.isFinite(pctNum) && pctNum > 0 ? `±${pctNum.toFixed(1)}%` : "";
      const dteTxt = Number.isFinite(dteNum) && dteNum > 0 ? `${dteNum >= 1 ? Math.round(dteNum) : dteNum.toFixed(1)}d` : "";
      const emMeta = [pctTxt, dteTxt].filter(Boolean).join(" · ");
      const zoneLabel = emMeta ? `EM ±1σ (${emMeta})` : "EM ±1σ";
      if (lastTime > emFromTime) {
        zones.push({
          fromTime: emFromTime,
          toTime: lastTime,
          high: emUpper,
          low: emLower,
          color: "rgba(56, 189, 248, 0.08)",
          borderColor: "rgba(56, 189, 248, 0.45)",
          borderStyle: "dashed",
          label: zoneLabel,
        });
      }
      lines.push(
        {
          price: emUpper,
          color: "#38BDF8",
          label: `EM +1σ ${fmtLevel(emUpper)}`,
          lineStyle: "dashed",
          lineWidth: 1.1,
          fromTime: emFromTime,
        },
        {
          price: emLower,
          color: "#38BDF8",
          label: `EM -1σ ${fmtLevel(emLower)}`,
          lineStyle: "dashed",
          lineWidth: 1.1,
          fromTime: emFromTime,
        }
      );
      const emMoveUsd = Number(em.moveUsd);
      const sumVal =
        Number.isFinite(emMoveUsd) && emMoveUsd > 0
          ? `±${fmtLevel(emMoveUsd)}${pctTxt ? ` (${pctTxt})` : ""}`
          : `${fmtLevel(emLower)} – ${fmtLevel(emUpper)}`;
      summary.push({
        label: "EM ±1σ",
        value: sumVal,
        color: "#38BDF8",
      });
    }
  }

  if (Number.isFinite(Number(levels.netGex))) {
    const ng = Number(levels.netGex);
    summary.push({
      label: "Net GEX",
      value: fmtCompactUsd(ng),
      color: ng >= 0 ? "#6AB070" : "#CE6D51",
    });
  }

  return { lines, zones, summary };
}
