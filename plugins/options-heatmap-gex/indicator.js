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
    enableLiveRefresh: 1,
    showWalls: 1,
    showZeroGamma: 1,
    showMaxPain: 1,
    showTopVol: 1,
    showGammaBand: 1,
    showExpectedMove: 1,
    showExpectedMove2Sigma: 1,
    showToClose: 1,
    showStrikeOi: 1,
    showSignedGexLadder: 1,
    showGexHeatmap: 1,
    showMmPressure: 1,
    showIvCandles: 0,
    showSkewSubpane: 0,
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

function fmtGexBarLabel(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 1e3) return "";
  const sign = n > 0 ? "+" : "";
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(1)}b`;
  if (a >= 1e8) return `${sign}.${Math.round(a / 1e7)}b`;
  if (a >= 1e6) return `${sign}${Math.round(a / 1e6)}m`;
  return `${sign}${Math.round(a / 1e3)}k`;
}

export function compute(bars, params = {}, ctx = {}) {
  if (!Array.isArray(bars) || !bars.length) {
    return { lines: [], zones: [], summary: [] };
  }

  const getSetting = typeof ctx.getSetting === "function" ? ctx.getSetting : () => null;
  const chartSym = normSym(ctx.symbol || (typeof ctx.getSymbol === "function" ? ctx.getSymbol() : ""));
  const isReplayMode = getSetting("replay_mode", false) === true;
  const replaySnap = getSetting("replay_gex_snapshot", null);
  const inReplayOverride =
    isReplayMode || Boolean(replaySnap && typeof replaySnap === "object" && !Array.isArray(replaySnap));

  let levels = null;
  if (inReplayOverride) {
    if (replaySnap && typeof replaySnap === "object" && !Array.isArray(replaySnap) && Object.keys(replaySnap).length > 0) {
      levels = replaySnap;
    }
  } else {
    const bySym = getSetting("pinned_levels_by_symbol", null);
    const lastPinned = getSetting("pinned_levels", null);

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
        const cashFallback = {
          ES: ["SPX", "SPY"],
          "ES1!": ["SPX", "SPY"],
          "ES=F": ["SPX", "SPY"],
          MES: ["SPX", "SPY"],
          "MES1!": ["SPX", "SPY"],
          SP500: ["SPX", "SPY"],
          NQ: ["NDX", "QQQ"],
          "NQ1!": ["NDX", "QQQ"],
          "NQ=F": ["NDX", "QQQ"],
          MNQ: ["NDX", "QQQ"],
          "MNQ1!": ["NDX", "QQQ"],
          XYZ100: ["NDX", "QQQ"],
        };
        if (!levels && cashFallback[chartSym]) {
          for (const cashKey of cashFallback[chartSym]) {
            const src = bySym[cashKey];
            if (!src || typeof src !== "object") continue;
            const scale = cashKey === "SPY" ? 10 : cashKey === "QQQ" ? 40 : 1;
            const sc = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number((Number(v) * scale).toFixed(2)) : v);
            const srcEm = src.expectedMove && typeof src.expectedMove === "object" ? src.expectedMove : null;
            levels = {
              ...src,
              symbol: chartSym,
              basisSourceSymbol: cashKey,
              basisScale: scale,
              spot: sc(src.spot),
              callWall: sc(src.callWall),
              putWall: sc(src.putWall),
              zeroGamma: sc(src.zeroGamma),
              maxPain: sc(src.maxPain),
              topVolumeStrike: sc(src.topVolumeStrike),
              strikeOi: Array.isArray(src.strikeOi)
                ? src.strikeOi.map((r) => ({ ...r, strike: sc(r.strike) }))
                : [],
              strikeGex: Array.isArray(src.strikeGex)
                ? src.strikeGex.map((r) => ({ ...r, strike: sc(r.strike) }))
                : [],
              gexHeatmapColumns: Array.isArray(src.gexHeatmapColumns)
                ? src.gexHeatmapColumns.map((col) => ({
                    time: col.time,
                    levels: Array.isArray(col.levels)
                      ? col.levels.map((lv) => ({ price: sc(lv.price), value: lv.value }))
                      : [],
                  }))
                : [],
              ...(src.toCloseMove && typeof src.toCloseMove === "object"
                ? {
                    toCloseMove: {
                      ...src.toCloseMove,
                      moveUsd: Number.isFinite(Number(src.toCloseMove.moveUsd))
                        ? Number((Number(src.toCloseMove.moveUsd) * scale).toFixed(2))
                        : src.toCloseMove.moveUsd,
                      fullDayUsd: Number.isFinite(Number(src.toCloseMove.fullDayUsd))
                        ? Number((Number(src.toCloseMove.fullDayUsd) * scale).toFixed(2))
                        : src.toCloseMove.fullDayUsd,
                      upper: sc(src.toCloseMove.upper),
                      lower: sc(src.toCloseMove.lower),
                    },
                  }
                : {}),
              ...(srcEm
                ? {
                    expectedMove: {
                      ...srcEm,
                      moveUsd: Number.isFinite(Number(srcEm.moveUsd)) ? Number((Number(srcEm.moveUsd) * scale).toFixed(2)) : srcEm.moveUsd,
                      upper1Sigma: sc(srcEm.upper1Sigma),
                      lower1Sigma: sc(srcEm.lower1Sigma),
                      upper2Sigma: sc(srcEm.upper2Sigma),
                      lower2Sigma: sc(srcEm.lower2Sigma),
                    },
                  }
                : {}),
            };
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
  }

  const showExpectedMove = Number(params.showExpectedMove ?? 1) !== 0;
  const showExpectedMove2Sigma = showExpectedMove && Number(params.showExpectedMove2Sigma ?? 1) !== 0;
  const showToClose = Number(params.showToClose ?? 1) !== 0;
  const showStrikeOi = Number(params.showStrikeOi ?? 1) !== 0;
  const showSignedGexLadder = Number(params.showSignedGexLadder ?? 1) !== 0;
  const showGexHeatmap = Number(params.showGexHeatmap ?? 1) !== 0;
  const showMmPressure = Number(params.showMmPressure ?? 1) !== 0;
  const showIvCandles = Number(params.showIvCandles ?? 0) !== 0;
  const showSkewSubpane = Number(params.showSkewSubpane ?? 0) !== 0;
  const gexPalette = levels?.gexPalette === "obsidian" ? "obsidian" : "deepgamma";

  let barColors = [];
  if (showIvCandles && bars.length >= 12) {
    const win = 16;
    const rvSeries = [];
    for (let i = 0; i < bars.length; i += 1) {
      if (i < win) {
        rvSeries.push(null);
        continue;
      }
      let sumSq = 0;
      let cnt = 0;
      for (let j = i - win + 1; j <= i; j += 1) {
        const prevC = Number(bars[j - 1]?.close);
        const curC = Number(bars[j]?.close);
        if (prevC > 0 && curC > 0) {
          const r = Math.log(curC / prevC);
          sumSq += r * r;
          cnt += 1;
        }
      }
      rvSeries.push(cnt > 2 ? Math.sqrt((sumSq / cnt) * 365 * 6) : null);
    }
    const validRvs = rvSeries.filter((v) => v !== null).sort((a, b) => a - b);
    if (validRvs.length >= 4) {
      const p25 = validRvs[Math.floor(validRvs.length * 0.25)];
      const p75 = validRvs[Math.floor(validRvs.length * 0.75)];
      const p90 = validRvs[Math.floor(validRvs.length * 0.90)];
      for (let i = 0; i < bars.length; i += 1) {
        const v = rvSeries[i];
        if (v === null) continue;
        let color = "#6AB070";
        if (v >= p90) color = "#CE6D51";
        else if (v >= p75) color = "#E5C983";
        else if (v <= p25) color = "#88D0F5";
        barColors.push({ time: Number(bars[i].time), color });
      }
    }
  }

  let subpaneData = null;
  if (showSkewSubpane && bars.length) {
    const atmIvPct = Number(levels?.atmIv || levels?.expectedMove?.atmIv || 0) * 100;
    const rrVal = Number(levels?.skew25dRr);
    const rrSeries = [];
    const baseRr = Number.isFinite(rrVal) ? rrVal : -3.5;
    for (let i = 0; i < bars.length; i += 1) {
      const prevC = Number(bars[Math.max(0, i - 1)]?.close || bars[i]?.close || 1);
      const curC = Number(bars[i]?.close || prevC);
      const drift = prevC > 0 ? ((curC - prevC) / prevC) * 40 : 0;
      rrSeries.push(Number((baseRr + drift).toFixed(2)));
    }
    const atmTxt = atmIvPct > 0 ? `ATM IV ${atmIvPct.toFixed(1)}%` : "Options Skew";
    const rrTxt = Number.isFinite(rrVal) ? `25D RR ${rrVal >= 0 ? "+" : ""}${rrVal.toFixed(1)}` : "25D RR";
    subpaneData = {
      id: "options_skew_strip",
      title: `${atmTxt} · ${rrTxt}`,
      zeroLine: 0,
      series: [{ name: "25D RR", color: "#E5C983", lineWidth: 1.4, values: rrSeries }],
    };
  }

  if (showMmPressure && !subpaneData && bars.length && Array.isArray(levels?.mmPressureSeries) && levels.mmPressureSeries.length >= 2) {
    const mmPts = levels.mmPressureSeries
      .map((p) => {
        if (Array.isArray(p) && p.length >= 2) {
          return {
            time: Number(p[0]),
            value: Number(p[1]),
            signal: p.length >= 3 && p[2] != null ? Number(p[2]) : null,
          };
        }
        if (p && typeof p === "object") {
          return {
            time: Number(p.time),
            value: Number(p.value),
            signal: p.signal != null ? Number(p.signal) : null,
          };
        }
        return null;
      })
      .filter((p) => p && Number.isFinite(p.time) && Number.isFinite(p.value))
      .sort((a, b) => a.time - b.time);
    if (mmPts.length >= 2) {
      const mmVals = new Array(bars.length).fill(null);
      const sigVals = new Array(bars.length).fill(null);
      let pi = 0;
      let matchedBars = 0;
      const firstPtT = Number(mmPts[0].time);
      for (let bi = 0; bi < bars.length; bi += 1) {
        const btRaw = Number(bars[bi]?.time || 0);
        const btMs = btRaw > 1e11 ? btRaw : btRaw * 1000;
        if (btMs < firstPtT - 3600000) continue;
        while (pi + 1 < mmPts.length && Number(mmPts[pi + 1].time) <= btMs) pi += 1;
        mmVals[bi] = Number(mmPts[pi].value);
        if (mmPts[pi].signal != null && Number.isFinite(Number(mmPts[pi].signal))) {
          sigVals[bi] = Number(mmPts[pi].signal);
        }
        matchedBars += 1;
      }
      // On higher timeframes (e.g., 1D chart viewing intraday session MM Pressure), span the curve cleanly across the latest bars
      if (matchedBars < 4) {
        mmVals.fill(null);
        sigVals.fill(null);
        const span = Math.min(bars.length, Math.max(12, Math.min(mmPts.length, 48)));
        const startBi = Math.max(0, bars.length - span);
        for (let offset = 0; offset < span; offset += 1) {
          const frac = span > 1 ? offset / (span - 1) : 1;
          const srcIdx = Math.min(mmPts.length - 1, Math.round(frac * (mmPts.length - 1)));
          mmVals[startBi + offset] = Number(mmPts[srcIdx].value);
          if (mmPts[srcIdx].signal != null && Number.isFinite(Number(mmPts[srcIdx].signal))) {
            sigVals[startBi + offset] = Number(mmPts[srcIdx].signal);
          }
        }
      }
      const lastMm = mmPts[mmPts.length - 1].value;
      const hasSig = sigVals.some((v) => v !== null);
      subpaneData = {
        id: "options_mm_pressure",
        title: `MM Pressure ${fmtCompactUsd(lastMm)}`,
        style: "mm_pressure",
        format: "usd_compact",
        palette: gexPalette,
        zeroLine: 0,
        series: [
          {
            name: "MM Pressure",
            color: lastMm >= 0 ? (gexPalette === "obsidian" ? "#6AB070" : "#2DD4BF") : (gexPalette === "obsidian" ? "#CE6D51" : "#EC4899"),
            positiveColor: gexPalette === "obsidian" ? "#6AB070" : "#2DD4BF",
            negativeColor: gexPalette === "obsidian" ? "#CE6D51" : "#EC4899",
            lineWidth: 1.5,
            fill: "area",
            values: mmVals,
          },
          ...(hasSig
            ? [
                {
                  name: "Signal",
                  color: "#E5C983",
                  lineWidth: 1.1,
                  fill: "none",
                  values: sigVals,
                },
              ]
            : []),
        ],
      };
    }
  }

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
    const upper2 = Number((anchor + move * 2).toFixed(4));
    const lower2 = Number(Math.max(step, anchor - move * 2).toFixed(4));
    const estLines = [
      { price: upper, color: "#6AB070", label: `Est. Call Magnet ${fmtLevel(upper)}`, lineStyle: "dashed", lineWidth: 1.1, fromTime: firstTime },
      { price: anchor, color: "#E5C983", label: `Strike Anchor ${fmtLevel(anchor)}`, lineStyle: "dotted", lineWidth: 1, fromTime: firstTime },
      { price: lower, color: "#CE6D51", label: `Est. Put Magnet ${fmtLevel(lower)}`, lineStyle: "dashed", lineWidth: 1.1, fromTime: firstTime },
    ];
    const estZones = [];
    const estHlines = [];
    const estPlots = [];
    const estBands = [];
    if (showExpectedMove) {
      if (lastTime > emFromTime) {
        estZones.push({
          fromTime: emFromTime,
          toTime: lastTime,
          high: upper,
          low: lower,
          color: "rgba(56, 189, 248, 0.08)",
          borderColor: "rgba(56, 189, 248, 0.45)",
          borderStyle: "dashed",
          label: "EM ±1σ (ATR)",
        });
      }
      estHlines.push(
        { price: upper, color: "#38BDF8", label: `Expected Move +1σ`, lineStyle: "dashed", lineWidth: 1.1 },
        { price: lower, color: "#38BDF8", label: `Expected Move -1σ`, lineStyle: "dashed", lineWidth: 1.1 }
      );
      estPlots.push(
        { id: "em_plus_1", name: "Expected Move +1σ", price: upper, color: "#38BDF8" },
        { id: "em_minus_1", name: "Expected Move -1σ", price: lower, color: "#38BDF8" }
      );
      if (showExpectedMove2Sigma) {
        if (lastTime > emFromTime) {
          estZones.push({
            fromTime: emFromTime,
            toTime: lastTime,
            high: upper2,
            low: lower2,
            color: "rgba(56, 189, 248, 0.04)",
            borderColor: "rgba(56, 189, 248, 0.25)",
            borderStyle: "dotted",
            label: "±2σ Band",
          });
        }
        estLines.push(
          { price: upper2, color: "#38BDF8", label: `Expected Move +2σ ${fmtLevel(upper2)}`, lineStyle: "dotted", lineWidth: 1, fromTime: emFromTime },
          { price: lower2, color: "#38BDF8", label: `Expected Move -2σ ${fmtLevel(lower2)}`, lineStyle: "dotted", lineWidth: 1, fromTime: emFromTime }
        );
        estHlines.push(
          { price: upper2, color: "#38BDF8", label: `Expected Move +2σ`, lineStyle: "dotted", lineWidth: 1 },
          { price: lower2, color: "#38BDF8", label: `Expected Move -2σ`, lineStyle: "dotted", lineWidth: 1 }
        );
        estPlots.push(
          { id: "em_plus_2", name: "Expected Move +2σ", price: upper2, color: "#38BDF8" },
          { id: "em_minus_2", name: "Expected Move -2σ", price: lower2, color: "#38BDF8" }
        );
      }
      estBands.push({
        sigma1: { upper, lower },
        ...(showExpectedMove2Sigma ? { sigma2: { upper: upper2, lower: lower2 } } : {}),
        dte: null,
        expBucket: null,
        basisSymbol: chartSym || null,
      });
    }
    const estSummary = [
      { label: "Options GEX", value: "Pin chain in Heatmap", color: "#94A3B8" },
      { label: "Est. Band", value: `${fmtLevel(lower)} – ${fmtLevel(upper)}`, color: "#E5C983" },
    ];
    if (showExpectedMove) {
      estSummary.push({ label: "EM ±1σ", value: `${fmtLevel(lower)} – ${fmtLevel(upper)}`, color: "#38BDF8" });
    }
    return {
      series: [],
      plots: estPlots,
      markers: [],
      hlines: estHlines,
      lines: estLines,
      zones: estZones,
      summary: estSummary,
      sideHistograms: [],
      barColors,
      subpaneData,
      expectedMoveBands: estBands,
      meta: {
        symbol: chartSym || null,
        basisSymbol: null,
        netGex: null,
        netDex: null,
        netVanna: null,
        netCharm: null,
        dealerReadout: "Pin chain in Heatmap",
      },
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
  const hlines = [];
  const plots = [];
  const expectedMoveBands = [];
  if (showExpectedMove && em && typeof em === "object") {
    const emUpper = Number(em.upper1Sigma);
    const emLower = Number(em.lower1Sigma);
    if (isPlausible(emUpper) && isPlausible(emLower) && emUpper > emLower) {
      const emFromTime = Number(bars[Math.max(0, bars.length - 30)]?.time || firstTime);
      const pctNum = Number(em.movePct);
      const dteNum = Number(em.dte);
      const pctTxt = Number.isFinite(pctNum) && pctNum > 0 ? `±${pctNum.toFixed(1)}%` : "";
      const dteTxt = em.expBucket === "0dte"
        ? "0DTE"
        : em.expBucket === "1dte"
          ? "1DTE"
          : Number.isFinite(dteNum) && dteNum > 0
            ? `${dteNum >= 1 ? Math.round(dteNum) : dteNum.toFixed(2)}d`
            : "";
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
      hlines.push(
        { price: emUpper, color: "#38BDF8", label: "Expected Move +1σ", lineStyle: "dashed", lineWidth: 1.1 },
        { price: emLower, color: "#38BDF8", label: "Expected Move -1σ", lineStyle: "dashed", lineWidth: 1.1 }
      );
      plots.push(
        { id: "em_plus_1", name: "Expected Move +1σ", price: emUpper, color: "#38BDF8" },
        { id: "em_minus_1", name: "Expected Move -1σ", price: emLower, color: "#38BDF8" }
      );

      const emMoveUsd = Number(em.moveUsd);
      const halfSpan = (emUpper - emLower) * 0.5;
      const midAnchor = (emUpper + emLower) * 0.5;
      const rawUpper2 = Number(em.upper2Sigma);
      const rawLower2 = Number(em.lower2Sigma);
      const emUpper2 = Number.isFinite(rawUpper2) && rawUpper2 > emUpper ? rawUpper2 : Number((midAnchor + halfSpan * 2).toFixed(4));
      const emLower2 = Number.isFinite(rawLower2) && rawLower2 >= 0 && rawLower2 < emLower ? rawLower2 : Number(Math.max(0.01, midAnchor - halfSpan * 2).toFixed(4));

      if (showExpectedMove2Sigma && isPlausible(emUpper2) && isPlausible(emLower2) && emUpper2 > emLower2) {
        if (lastTime > emFromTime) {
          zones.push({
            fromTime: emFromTime,
            toTime: lastTime,
            high: emUpper2,
            low: emLower2,
            color: "rgba(56, 189, 248, 0.04)",
            borderColor: "rgba(56, 189, 248, 0.25)",
            borderStyle: "dotted",
            label: "±2σ Band",
          });
        }
        lines.push(
          {
            price: emUpper2,
            color: "#38BDF8",
            label: `Expected Move +2σ ${fmtLevel(emUpper2)}`,
            lineStyle: "dotted",
            lineWidth: 1,
            fromTime: emFromTime,
          },
          {
            price: emLower2,
            color: "#38BDF8",
            label: `Expected Move -2σ ${fmtLevel(emLower2)}`,
            lineStyle: "dotted",
            lineWidth: 1,
            fromTime: emFromTime,
          }
        );
        hlines.push(
          { price: emUpper2, color: "#38BDF8", label: "Expected Move +2σ", lineStyle: "dotted", lineWidth: 1 },
          { price: emLower2, color: "#38BDF8", label: "Expected Move -2σ", lineStyle: "dotted", lineWidth: 1 }
        );
        plots.push(
          { id: "em_plus_2", name: "Expected Move +2σ", price: emUpper2, color: "#38BDF8" },
          { id: "em_minus_2", name: "Expected Move -2σ", price: emLower2, color: "#38BDF8" }
        );
      }

      expectedMoveBands.push({
        sigma1: { upper: emUpper, lower: emLower },
        ...(showExpectedMove2Sigma && isPlausible(emUpper2) && isPlausible(emLower2) ? { sigma2: { upper: emUpper2, lower: emLower2 } } : {}),
        dte: Number.isFinite(dteNum) ? dteNum : null,
        expBucket: em.expBucket || null,
        basisSymbol: levels.basisSourceSymbol ? chartSym : (levels.symbol || chartSym || null),
      });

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

  const tc = levels.toCloseMove;
  if (showToClose && tc && typeof tc === "object") {
    const tcUp = Number(tc.upper ?? tc.upper1Sigma);
    const tcDn = Number(tc.lower ?? tc.lower1Sigma);
    const rawTcMv = Number(tc.moveUsd);
    const tcMv = Number.isFinite(rawTcMv) && rawTcMv > 0
      ? rawTcMv
      : (isPlausible(tcUp) && isPlausible(tcDn) && tcUp > tcDn ? Number(((tcUp - tcDn) * 0.5).toFixed(2)) : NaN);
    const tcFrom = Number(bars[Math.max(0, bars.length - 24)]?.time || firstTime);
    const pfx = String(tc.labelPrefix || "To close");
    if (isPlausible(tcUp) && Number.isFinite(tcMv) && tcMv > 0) {
      lines.push({
        price: tcUp,
        color: "#E5C983",
        label: `${pfx} +${fmtLevel(tcMv)}`,
        lineStyle: "dotted",
        lineWidth: 1.2,
        fromTime: tcFrom,
      });
    }
    if (isPlausible(tcDn) && Number.isFinite(tcMv) && tcMv > 0) {
      lines.push({
        price: tcDn,
        color: "#E5C983",
        label: `${pfx} -${fmtLevel(tcMv)}`,
        lineStyle: "solid",
        lineWidth: 1.2,
        fromTime: tcFrom,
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

  const sideHistograms = [];
  if (showStrikeOi) {
    if (showSignedGexLadder && Array.isArray(levels.strikeGex) && levels.strikeGex.length) {
      for (const row of levels.strikeGex.slice(0, 120)) {
        if (!row) continue;
        const price = Number(row.strike);
        if (!isPlausible(price)) continue;
        const netGex = Number(row.netGex || 0);
        sideHistograms.push({
          price,
          callValue: Math.max(0, Number(row.callOi || 0)),
          putValue: Math.max(0, Number(row.putOi || 0)),
          netValue: Number.isFinite(netGex) ? netGex : 0,
          hGexValue: Number.isFinite(Number(row.hGex)) ? Number(row.hGex) : 0,
          highlight: Boolean(row.highlight),
          label: typeof row.label === "string" && row.label ? row.label : fmtGexBarLabel(netGex),
          palette: gexPalette,
        });
      }
    } else if (Array.isArray(levels.strikeOi)) {
      for (const row of levels.strikeOi.slice(0, 120)) {
        if (!row) continue;
        const price = Number(row.strike);
        if (!isPlausible(price)) continue;
        sideHistograms.push({
          price,
          callValue: Math.max(0, Number(row.callOi || 0)),
          putValue: Math.max(0, Number(row.putOi || 0)),
        });
      }
    }
  }

  let gexHeatmap = null;
  if (showGexHeatmap) {
    if (Array.isArray(levels.gexHeatmapColumns) && levels.gexHeatmapColumns.length) {
      const validCols = [];
      for (const col of levels.gexHeatmapColumns.slice(-160)) {
        const rawLvls = Array.isArray(col?.levels) ? col.levels : Array.isArray(col?.cells) ? col.cells : null;
        if (!col || !rawLvls) continue;
        const lvls = rawLvls
          .map((lv) =>
            Array.isArray(lv)
              ? { price: Number(lv[0]), value: Number(lv[1]) }
              : { price: Number(lv?.price), value: Number(lv?.value) }
          )
          .filter((lv) => isPlausible(lv.price) && Number.isFinite(lv.value))
          .slice(0, 64);
        if (lvls.length) {
          validCols.push({ time: Number(col.time || lastTime), levels: lvls });
        }
      }
      if (validCols.length) {
        gexHeatmap = {
          palette: gexPalette,
          opacity: 0.34,
          spanAll: validCols.length === 1,
          columns: validCols,
        };
      }
    } else if (Array.isArray(levels.strikeGex) && levels.strikeGex.length) {
      const lvls = levels.strikeGex
        .filter((r) => r && isPlausible(r.strike) && Number.isFinite(Number(r.netGex)))
        .slice(0, 64)
        .map((r) => ({ price: Number(r.strike), value: Number(r.netGex) }));
      if (lvls.length) {
        gexHeatmap = {
          palette: gexPalette,
          opacity: 0.28,
          spanAll: true,
          columns: [{ time: lastTime, levels: lvls }],
        };
      }
    }
  }

  if (Number.isFinite(Number(levels.skew25dRr))) {
    const rr = Number(levels.skew25dRr);
    summary.push({
      label: "25D RR",
      value: `${rr >= 0 ? "+" : ""}${rr.toFixed(1)}`,
      color: rr >= 0 ? "#6AB070" : "#CE6D51",
    });
  }

  const dealerParts = [];
  if (Number.isFinite(Number(levels.netDex))) dealerParts.push(`DEX ${fmtCompactUsd(levels.netDex)}`);
  if (Number.isFinite(Number(levels.netVanna))) dealerParts.push(`Vanna ${fmtCompactUsd(levels.netVanna)}`);
  if (Number.isFinite(Number(levels.netCharm))) dealerParts.push(`Charm ${fmtCompactUsd(levels.netCharm)}`);

  return {
    series: [],
    plots,
    markers: [],
    hlines,
    lines,
    zones,
    summary,
    sideHistograms,
    barColors,
    subpaneData,
    gexHeatmap,
    expectedMoveBands,
    meta: {
      symbol: levels.symbol || chartSym || null,
      basisSymbol: levels.basisSourceSymbol ? chartSym : null,
      basisSourceSymbol: levels.basisSourceSymbol || null,
      basisSpread: Number.isFinite(Number(levels.basisSpread)) ? Number(levels.basisSpread) : null,
      providerLabel: typeof levels.providerLabel === "string" ? levels.providerLabel : "",
      horizon: typeof levels.horizon === "string" ? levels.horizon : "",
      updatedAt: typeof levels.updatedAt === "string" ? levels.updatedAt : "",
      isLive: Boolean(levels.isLive),
      netGex: Number.isFinite(Number(levels.netGex)) ? Number(levels.netGex) : null,
      netDex: Number.isFinite(Number(levels.netDex)) ? Number(levels.netDex) : null,
      netVanna: Number.isFinite(Number(levels.netVanna)) ? Number(levels.netVanna) : null,
      netCharm: Number.isFinite(Number(levels.netCharm)) ? Number(levels.netCharm) : null,
      dealerReadout: dealerParts.join(" · "),
    },
  };
}
