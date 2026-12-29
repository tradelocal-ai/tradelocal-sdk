/**
 * TradeLocal.ai Universal JS Indicator: Four-Stage Cycle & Base Overlay.
 * Classifies Daily (1D) and Weekly (1W) market cycles (1A/1B, 2A/2B/2C, 3A/3B,
 * 4A/4B), plots dynamic 200D/30W & 50D/10W MAs, 4-line ribbon, Stage 1/3 Base
 * Box, Pivot & ATR-guarded Structural Stop, Wyckoff/VCP markers, and Cycle Subpane.
 * Runs 100% offline with zero network calls across Desktop, Web, and Mobile.
 */

export const meta = {
  id: "stage-cycle-scanner",
  name: "Four-Stage Cycle & Base Overlay",
  placement: "overlay",
  params: {
    showSma200: 1,
    showSma50: 1,
    showRibbon: 1,
    showBaseBox: 1,
    showPivotStop: 1,
    showMarkers: 1,
    showStageCandles: 0,
    showCycleSubpane: 1,
  },
};

const STAGE_COLORS = { 1: "#94A3B8", 2: "#6AB070", 3: "#E5C983", 4: "#CE6D51" };
const STAGE_LABELS = {
  "1A": "1A · Early Base",
  "1B": "1B · Coiling",
  "2A": "2A · Breakout",
  "2B": "2B · Advancing",
  "2C": "2C · Extended",
  "3A": "3A · Topping",
  "3B": "3B · Distrib.",
  "4A": "4A · Breakdown",
  "4B": "4B · Declining",
};
const SECTOR_ABBR = {
  Technology: "Tech",
  "Information Technology": "Tech",
  "Communication Services": "Comm",
  "Consumer Discretionary": "Cons.D",
  "Consumer Staples": "Staples",
  Financials: "Fin",
  "Health Care": "Health",
  Healthcare: "Health",
  Industrials: "Indus",
  Materials: "Matls",
  "Real Estate": "REIT",
  Utilities: "Utils",
  Energy: "Energy",
};

function normSym(raw) {
  let s = String(raw || "").trim().toUpperCase().replace(/^\^/, "");
  const ci = s.lastIndexOf(":");
  if (ci >= 0 && ci < s.length - 1) s = s.slice(ci + 1);
  return s;
}

function resolvePinnedStage(bySym, sym) {
  if (!bySym || typeof bySym !== "object" || !sym) return null;
  if (bySym[sym] && typeof bySym[sym] === "object") return bySym[sym];
  const bare = sym.replace(/(?:-USD|USD|-PERP|PERP)$/i, "");
  if (bare && bare !== sym && bySym[bare] && typeof bySym[bare] === "object") return bySym[bare];
  const d2h = sym.replace(/\./g, "-");
  if (d2h !== sym && bySym[d2h]) return bySym[d2h];
  const h2d = sym.replace(/-/g, ".");
  if (h2d !== sym && bySym[h2d]) return bySym[h2d];
  return null;
}

function fmtPx(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1000) return n.toFixed(1);
  if (a >= 10) return n.toFixed(2);
  return a >= 1 ? n.toFixed(3) : n.toFixed(4);
}

function fmtSignedPct(v, d = 1) {
  const n = Number(v);
  return Number.isFinite(n) ? `${n >= 0 ? "+" : ""}${n.toFixed(d)}%` : "—";
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isPlausiblePx(px, refClose) {
  const n = Number(px);
  if (!Number.isFinite(n) || n <= 0) return false;
  if (!(refClose > 0)) return true;
  const r = n / refClose;
  return r >= 0.25 && r <= 4.0;
}

function toSec(t) {
  const n = Number(t);
  return Number.isFinite(n) ? (n > 1e11 ? n / 1000 : n) : null;
}

function detectTimeframeMode(bars, ctx) {
  const tfRaw = String(ctx.timeframe || (typeof ctx.getTimeframe === "function" ? ctx.getTimeframe() : "") || "").trim().toUpperCase();
  const diffs = [];
  for (let i = Math.max(1, bars.length - 60); i < bars.length; i += 1) {
    const t0 = toSec(bars[i - 1]?.time);
    const t1 = toSec(bars[i]?.time);
    if (t0 !== null && t1 !== null && t1 > t0) diffs.push(t1 - t0);
  }
  let med = 0;
  if (diffs.length) {
    diffs.sort((a, b) => a - b);
    med = diffs[Math.floor(diffs.length / 2)];
  }
  if (med >= 5 * 86400 || (!diffs.length && /^(1W|W|WEEK|1WK)/.test(tfRaw))) {
    return { mode: "1W", isWeekly: true, isIntraday: false };
  }
  if ((med > 0 && med < 18 * 3600) || (!diffs.length && /^\d+(S|M|H)$/.test(tfRaw))) {
    return { mode: "intraday", isWeekly: false, isIntraday: true };
  }
  return { mode: "1D", isWeekly: false, isIntraday: false };
}

function calcSma(vals, period) {
  const n = vals.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array(n).fill(null);
  if (n < p) return out;
  let sum = 0;
  let bad = 0;
  for (let i = 0; i < n; i += 1) {
    if (Number.isFinite(vals[i])) sum += vals[i];
    else bad += 1;
    if (i >= p) {
      if (Number.isFinite(vals[i - p])) sum -= vals[i - p];
      else bad -= 1;
    }
    if (i >= p - 1 && bad === 0) out[i] = sum / p;
  }
  return out;
}

function calcAtr(highs, lows, closes, period) {
  const n = closes.length;
  const p = Math.max(1, Math.floor(period));
  const out = new Array(n).fill(null);
  if (!n) return out;
  const tr = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const hl = Math.abs(highs[i] - lows[i]);
    tr[i] = i === 0 ? hl : Math.max(hl, Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
  }
  if (n < p) {
    let run = 0;
    for (let i = 0; i < n; i += 1) {
      run += tr[i];
      out[i] = run / (i + 1);
    }
    return out;
  }
  let sum = 0;
  for (let i = 0; i < p; i += 1) sum += tr[i];
  let prev = sum / p;
  out[p - 1] = prev;
  for (let i = p; i < n; i += 1) {
    prev = (prev * (p - 1) + tr[i]) / p;
    out[i] = prev;
  }
  return out;
}

function calcAdrPct(highs, lows, closes, period) {
  const pct = new Array(closes.length);
  for (let i = 0; i < closes.length; i += 1) {
    pct[i] = closes[i] > 0 ? ((highs[i] - lows[i]) / closes[i]) * 100 : 0;
  }
  return calcSma(pct, period);
}

function calcUdVolRatio(closes, vols, endIdx, lb) {
  const start = Math.max(1, endIdx - lb + 1);
  let up = 0;
  let dn = 0;
  let tot = 0;
  for (let i = start; i <= endIdx; i += 1) {
    const v = vols[i] > 0 ? vols[i] : 0;
    if (!v) continue;
    tot += v;
    if (closes[i] >= closes[i - 1]) up += v;
    else dn += v;
  }
  if (tot <= 0) return null;
  return dn <= 0 ? (up > 0 ? 3.0 : 1.0) : up / dn;
}

function findConsolidationBase(highs, lows, closes, endIdx, isWeekly) {
  const coreLen = isWeekly ? 8 : 30;
  const maxLen = isWeekly ? 52 : 120;
  const minStart = Math.max(0, endIdx - maxLen + 1);
  const coreStart = Math.max(minStart, endIdx - coreLen + 1);

  let bHigh = -Infinity;
  let bLow = Infinity;
  for (let i = coreStart; i <= endIdx; i += 1) {
    if (highs[i] > bHigh) bHigh = highs[i];
    if (lows[i] < bLow) bLow = lows[i];
  }
  if (!Number.isFinite(bHigh) || !Number.isFinite(bLow) || bHigh <= bLow) {
    const c = closes[endIdx] || 1;
    return { startIdx: coreStart, endIdx, baseHigh: c * 1.02, baseLow: c * 0.98, baseMid: c, baseDepthPct: 3.9, baseAgeBars: endIdx - coreStart + 1 };
  }

  let startIdx = coreStart;
  let breach = 0;
  for (let i = coreStart - 1; i >= minStart; i -= 1) {
    const candHi = Math.max(bHigh, highs[i]);
    const candLo = Math.min(bLow, lows[i]);
    const depth = candHi > 0 ? (candHi - candLo) / candHi : 0;
    if (closes[i] <= bHigh * 1.08 && closes[i] >= bLow * 0.92 && depth <= 0.42) {
      bHigh = candHi;
      bLow = candLo;
      startIdx = i;
      breach = 0;
    } else {
      breach += 1;
      if (breach >= 3) break;
    }
  }
  return {
    startIdx,
    endIdx,
    baseHigh: bHigh,
    baseLow: bLow,
    baseMid: (bHigh + bLow) * 0.5,
    baseDepthPct: bHigh > 0 ? ((bHigh - bLow) / bHigh) * 100 : 0,
    baseAgeBars: endIdx - startIdx + 1,
  };
}

function classifyBarAt(i, d) {
  const { closes, highs, lows, maLong, maMid, atr14, atrSlow, adrFast, adrSlow, r1, r2, r3, r4, slopeLongArr, slopeMidArr, cfg } = d;
  const close = closes[i];
  const maL = maLong[i] !== null ? maLong[i] : maMid[i];
  const maM = maMid[i] !== null ? maMid[i] : maL;
  if (!(close > 0) || !(maL > 0)) {
    return {
      stage: 1, substage: "1A", distLongPct: 0, distMidPct: 0, slopeLongPct: 0, curvLongPct: 0,
      slopeMidPct: 0, ribbonTightAtr: 0, stackOrder: 0, atrRatio: 1, adrCompress: 1,
      priorDrawdownPct: 0, priorAdvancePct: 0, dist52wHighPct: 0, hasLongMa: false, breakoutEndIdx: null,
    };
  }

  const hasLongMa = maLong[i] !== null;
  const slopeLongPct = slopeLongArr[i] !== null ? slopeLongArr[i] : (slopeMidArr[i] !== null ? slopeMidArr[i] * 0.5 : 0);
  const prevSlIdx = i - cfg.slopeLb;
  const prevSlopeLongPct = prevSlIdx >= 0 && slopeLongArr[prevSlIdx] !== null ? slopeLongArr[prevSlIdx] : slopeLongPct;
  const curvLongPct = slopeLongPct - prevSlopeLongPct;
  const slopeMidPct = slopeMidArr[i] !== null ? slopeMidArr[i] : 0;
  const distLongPct = ((close - maL) / maL) * 100;
  const distMidPct = maM > 0 ? ((close - maM) / maM) * 100 : 0;
  const atrNow = atr14[i] > 0 ? atr14[i] : close * 0.02;

  const rVals = [r1[i], r2[i], r3[i], r4[i]].filter((v) => v !== null);
  const ribbonTightAtr = rVals.length >= 2 ? (Math.max(...rVals) - Math.min(...rVals)) / atrNow : 0;
  let stackOrder = 0;
  if (r1[i] !== null && r2[i] !== null && r1[i] > r2[i]) stackOrder += 1;
  if (r2[i] !== null && r3[i] !== null && r2[i] > r3[i]) stackOrder += 1;
  if (r3[i] !== null && r4[i] !== null && r3[i] > r4[i]) stackOrder += 1;
  if (r4[i] !== null && maM !== null && r4[i] > maM) stackOrder += 1;

  // 1-year prior cycle context (252D / 52W)
  const cycStart = Math.max(0, i - cfg.cycleLb + 1);
  let cycHigh = -Infinity;
  let cycLow = Infinity;
  let cycHighIdx = cycStart;
  let cycLowIdx = cycStart;
  for (let k = cycStart; k <= i; k += 1) {
    if (highs[k] > cycHigh) { cycHigh = highs[k]; cycHighIdx = k; }
    if (lows[k] < cycLow) { cycLow = lows[k]; cycLowIdx = k; }
  }

  const recentStart = Math.max(cycStart, i - cfg.recentHighLb + 1);
  let recentHigh = -Infinity;
  let recentLow = Infinity;
  for (let k = recentStart; k <= i; k += 1) {
    if (highs[k] > recentHigh) recentHigh = highs[k];
    if (lows[k] < recentLow) recentLow = lows[k];
  }

  const priorWinEnd = Math.max(0, i - cfg.breakoutWin);
  const priorWinStart = Math.max(0, priorWinEnd - cfg.priorContextLb + 1);
  let aboveCnt = 0;
  let validCnt = 0;
  for (let k = priorWinStart; k <= priorWinEnd; k += 1) {
    const refMa = maLong[k] !== null ? maLong[k] : maMid[k];
    if (refMa !== null) {
      validCnt += 1;
      if (closes[k] > refMa) aboveCnt += 1;
    }
  }
  const pctAboveLongPrior = validCnt > 0 ? aboveCnt / validCnt : 0.5;
  const priorDrawdownPct = cycHigh > 0 ? ((recentHigh - cycHigh) / cycHigh) * 100 : 0;
  const dist52wHighPct = cycHigh > 0 ? ((close - cycHigh) / cycHigh) * 100 : 0;
  const priorAdvancePct = cycLow > 0 ? ((recentHigh - cycLow) / cycLow) * 100 : 0;

  // Pre-breakout base ceiling check for Stage 2A launch
  const preBoEnd = Math.max(0, i - cfg.breakoutWin);
  const preBoStart = Math.max(0, preBoEnd - cfg.preBreakoutLb + 1);
  let preBoHigh = -Infinity;
  let preBoLow = Infinity;
  for (let k = preBoStart; k <= preBoEnd; k += 1) {
    if (highs[k] > preBoHigh) preBoHigh = highs[k];
    if (lows[k] < preBoLow) preBoLow = lows[k];
  }
  const hasPreBo = preBoEnd > preBoStart + (cfg.isWeekly ? 3 : 10) && Number.isFinite(preBoHigh) && preBoHigh > preBoLow;
  const longMaTurning = slopeLongPct >= -0.8 || curvLongPct > 0.15;
  const freshBaseBreakout =
    hasPreBo &&
    close > preBoHigh * 1.005 &&
    close > maL &&
    close > maM &&
    slopeMidPct > 0.2 &&
    longMaTurning &&
    distLongPct <= 24 &&
    (pctAboveLongPrior < 0.72 || prevSlopeLongPct < 0.9);

  let breakoutEndIdx = null;
  if (freshBaseBreakout) {
    breakoutEndIdx = preBoEnd;
    for (let k = Math.max(1, i - cfg.breakoutWin); k <= i; k += 1) {
      if (closes[k] > preBoHigh * 1.002) {
        breakoutEndIdx = Math.max(preBoStart + 2, k - 1);
        break;
      }
    }
  }

  const localBoxPos = recentHigh > recentLow ? (close - recentLow) / (recentHigh - recentLow) : 0.5;
  const atrRatio = atrSlow[i] > 0 && atr14[i] ? atr14[i] / atrSlow[i] : 1.0;
  const adrCompress = adrSlow[i] > 0 && adrFast[i] ? adrFast[i] / adrSlow[i] : 1.0;

  const hadPriorAdvance =
    priorAdvancePct >= 25 &&
    cycLowIdx < cycHighIdx &&
    pctAboveLongPrior >= 0.60 &&
    dist52wHighPct >= -24 &&
    (prevSlopeLongPct >= 0.35 || (maM > maL * 1.015 && priorDrawdownPct > -14));

  const hadPriorDecline =
    priorDrawdownPct <= -15 ||
    (cycHighIdx < cycLowIdx && priorDrawdownPct <= -10) ||
    prevSlopeLongPct <= -0.25 ||
    pctAboveLongPrior < 0.55;

  let stage = 1;
  let substage = "1A";

  const stabilizedBase =
    close >= maM * 0.99 &&
    curvLongPct > 0.15 &&
    distLongPct >= -12 &&
    localBoxPos >= 0.40 &&
    (slopeMidPct >= -0.5 || close >= maM * 1.015);

  const isStage4 =
    !stabilizedBase && (
      (close < maL && slopeLongPct < -0.35 && (distLongPct < -2.0 || slopeMidPct < -0.45)) ||
      (close < maL && distLongPct < -5.5 && close < maM && slopeLongPct <= 0.15 && slopeMidPct < -0.8)
    );

  if (isStage4) {
    stage = 4;
    substage = slopeLongPct <= -1.2 || distLongPct <= -10 ? "4B" : "4A";
  } else if (freshBaseBreakout) {
    stage = 2;
    substage = "2A";
  } else {
    const stalling =
      (slopeLongPct < 1.5 && curvLongPct < -0.08 && (close < maM || slopeMidPct <= 0.25 || close < recentHigh * 0.965)) ||
      (curvLongPct < -0.15 && close < maM && slopeMidPct < -0.25 && close < recentHigh * 0.95) ||
      (Math.abs(slopeLongPct) <= 0.85 && close < maM && localBoxPos < 0.72) ||
      (close < maL && slopeLongPct >= -0.35 && close < maM);

    const isStage3 = hadPriorAdvance && stalling && close < recentHigh * 0.985;
    const isCoilInside =
      hadPriorDecline && !hadPriorAdvance && close <= recentHigh * 1.002 &&
      distLongPct <= 7.5 && slopeLongPct <= 0.75 && slopeLongPct >= -0.85;

    const isStage2 =
      !isStage3 && !isCoilInside && close > maL && (
        (slopeLongPct >= 0.45 && (close > maM * 0.985 || distLongPct >= 4.0)) ||
        (slopeLongPct >= 0.15 && close > maM && maM > maL * 0.995 && distLongPct >= 4.5 && slopeMidPct > 0.35)
      );

    if (isStage3) {
      stage = 3;
      substage = close < maL || slopeMidPct < -0.75 ? "3B" : "3A";
    } else if (isStage2) {
      stage = 2;
      const distMidAtr = (close - maM) / atrNow;
      if (distLongPct >= 25 || distMidAtr >= 4.5) substage = "2C";
      else if (pctAboveLongPrior < 0.65 && distLongPct <= 14 && slopeLongPct <= 1.8) substage = "2A";
      else substage = "2B";
    } else {
      stage = 1;
      const rightCoil =
        localBoxPos >= 0.50 && close >= maM * 0.985 && distLongPct >= -5.0 &&
        (slopeLongPct >= -0.55 || curvLongPct >= 0) &&
        (atrRatio <= 0.98 || adrCompress <= 0.95 || ribbonTightAtr <= 2.4);
      substage = rightCoil ? "1B" : "1A";
    }
  }

  return {
    stage, substage, distLongPct, distMidPct, slopeLongPct, curvLongPct, slopeMidPct,
    ribbonTightAtr, stackOrder, atrRatio, adrCompress, priorDrawdownPct, priorAdvancePct,
    dist52wHighPct, hasLongMa, breakoutEndIdx,
  };
}

function detectStructuralMarkers(bars, highs, lows, closes, vols, atr14, avgVol, maLong, maMid, baseMid, cfg) {
  const n = bars.length;
  const markers = [];
  const startScan = Math.max(cfg.markerWarmup, n - cfg.markerScanLen);
  const lastByType = { SC: -999, SPR: -999, VDU: -999, PP: -999, SOS: -999 };
  const cd = cfg.isWeekly ? 4 : 12;

  for (let i = startScan; i < n; i += 1) {
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    const prevC = i > 0 ? closes[i - 1] : c;
    const v = vols[i];
    const av = avgVol[i] || 0;
    const atr = atr14[i] || c * 0.02;
    const rng = h - l;
    const cPos = rng > 0 ? (c - l) / rng : 0.5;
    const maL = maLong[i] !== null ? maLong[i] : maMid[i];
    const maM = maMid[i] !== null ? maMid[i] : maL;
    const distL = maL > 0 ? ((c - maL) / maL) * 100 : 0;
    const hasVol = av > 0 && v > 0;
    let hit = null;

    // 1. SOS (Sign of Strength Breakout over multi-week range)
    if (i - lastByType.SOS >= cd && maL > 0 && c > maL && (maM === null || c > maM)) {
      const lb = cfg.isWeekly ? 12 : 45;
      let prevHi = -Infinity;
      for (let k = Math.max(0, i - lb); k < i; k += 1) if (highs[k] > prevHi) prevHi = highs[k];
      const volOk = hasVol ? v >= av * 1.4 : rng >= atr * 1.45;
      if (Number.isFinite(prevHi) && c > prevHi && prevC <= prevHi * 1.005 && cPos >= 0.62 && rng >= atr * 1.05 && volOk) {
        hit = { type: "SOS", position: "aboveBar", price: h, color: "#6AB070", text: "SOS" };
      }
    }

    // 2. SPR (Spring Undercut & Reclaim)
    if (!hit && i - lastByType.SPR >= cd && distL >= -18 && distL <= 9) {
      const lb = cfg.isWeekly ? 8 : 22;
      let priorLo = Infinity;
      for (let k = Math.max(0, i - lb); k < i - 1; k += 1) if (lows[k] < priorLo) priorLo = lows[k];
      if (Number.isFinite(priorLo) && l < priorLo * 0.999 && c > priorLo * 1.001 && cPos >= 0.50 && rng >= atr * 0.65) {
        hit = { type: "SPR", position: "belowBar", price: l, color: "#38BDF8", text: "SPR" };
      }
    }

    // 3. PP (Pocket Pivot)
    if (!hit && i - lastByType.PP >= cd && hasVol && c > prevC && cPos >= 0.55 && maM > 0 && c >= maM * 0.97 && c <= maM * 1.12) {
      const ppLb = cfg.isWeekly ? 5 : 10;
      let maxDnVol = 0;
      let dnCnt = 0;
      for (let k = Math.max(1, i - ppLb); k < i; k += 1) {
        if (closes[k] < closes[k - 1]) {
          dnCnt += 1;
          if (vols[k] > maxDnVol) maxDnVol = vols[k];
        }
      }
      if (dnCnt >= 2 && maxDnVol > 0 && v > maxDnVol && v >= av * 1.25 && distL >= -10 && distL <= 12) {
        hit = { type: "PP", position: "belowBar", price: l, color: "#A78BFA", text: "PP" };
      }
    }

    // 4. SC (Selling Climax)
    if (!hit && i - lastByType.SC >= cd && maL > 0 && c < maL) {
      const scLb = cfg.isWeekly ? 8 : 20;
      let prevLo = Infinity;
      for (let k = Math.max(0, i - scLb); k < i; k += 1) if (lows[k] < prevLo) prevLo = lows[k];
      const volSpike = hasVol ? v >= av * 1.75 : rng >= atr * 2.0;
      if (Number.isFinite(prevLo) && l <= prevLo && rng >= atr * 1.45 && cPos >= 0.35 && volSpike) {
        hit = { type: "SC", position: "belowBar", price: l, color: "#CE6D51", text: "SC" };
      }
    }

    // 5. VDU (Volume Dry-Up)
    if (!hit && i - lastByType.VDU >= cd && hasVol && baseMid > 0 && c >= baseMid * 0.98 && distL >= -8 && distL <= 10) {
      const vduLb = cfg.isWeekly ? 5 : 10;
      let isMin = true;
      for (let k = Math.max(0, i - vduLb); k < i; k += 1) {
        if (vols[k] > 0 && vols[k] < v) { isMin = false; break; }
      }
      if (isMin && v <= av * 0.58 && rng <= atr * 0.78) {
        hit = { type: "VDU", position: "belowBar", price: l, color: "#94A3B8", text: "VDU" };
      }
    }

    if (hit) {
      lastByType[hit.type] = i;
      markers.push({ time: Number(bars[i].time), price: hit.price, position: hit.position, color: hit.color, text: hit.text });
    }
  }
  return markers.slice(-25);
}

function scoreStage1Quality(info, base, ud50, ud20, markers, pinned, cfg) {
  let s = 0;
  const sl = info.slopeLongPct;
  // Base & MA (0..25)
  s += sl >= -0.45 && sl <= 0.85 ? 10 : sl >= -0.95 && sl <= 1.5 ? 6 : sl > 1.5 && info.substage === "2A" ? 7 : info.curvLongPct > 0.2 ? 5 : 0;
  s += info.curvLongPct > 0.05 ? 4 : info.curvLongPct >= -0.05 ? 2 : 0;
  s += info.distLongPct >= -3 && info.distLongPct <= 7 ? 6 : info.distLongPct >= -7 && info.distLongPct <= 14 ? 3 : 0;
  if (info.distMidPct >= -1.5) s += 5;

  // Volatility & Ribbon (0..20)
  s += info.ribbonTightAtr > 0 && info.ribbonTightAtr <= 1.2 ? 8 : info.ribbonTightAtr <= 1.8 ? 5 : info.ribbonTightAtr <= 2.5 ? 2 : 0;
  s += info.atrRatio <= 0.82 ? 6 : info.atrRatio <= 0.96 ? 4 : info.atrRatio <= 1.05 ? 2 : 0;
  s += info.adrCompress <= 0.78 ? 6 : info.adrCompress <= 0.92 ? 3 : 0;

  // Volume & Events (0..25)
  s += ud50 === null ? 5 : ud50 >= 1.35 ? 10 : ud50 >= 1.15 ? 7 : ud50 >= 1.0 ? 4 : 0;
  s += ud20 === null ? 2 : ud20 >= 1.3 ? 5 : ud20 >= 1.1 ? 3 : 0;
  const evSet = new Set(markers.map((m) => m.text));
  s += Math.min(10, (evSet.has("SPR") ? 4 : 0) + (evSet.has("VDU") ? 3 : 0) + (evSet.has("PP") ? 3 : 0) + (evSet.has("SOS") && info.substage === "2A" ? 3 : 0));

  // Base geometry (0..15)
  const span = base.baseHigh - base.baseLow;
  const boxPos = span > 0 ? (base.lastClose - base.baseLow) / span : 0.5;
  s += boxPos >= 0.65 && boxPos <= 1.25 ? 8 : boxPos >= 0.50 ? 5 : boxPos >= 0.35 ? 2 : 0;
  s += base.baseDepthPct >= 8 && base.baseDepthPct <= 36 ? 4 : base.baseDepthPct < 45 ? 2 : 0;
  if (base.baseAgeBars >= (cfg.isWeekly ? 8 : 25)) s += 3;

  // Context & Stack (0..15)
  s += info.stackOrder >= 3 ? 5 : info.stackOrder >= 2 ? 3 : 0;
  if (pinned && typeof pinned === "object") {
    const rs = Number(pinned.rs_rank);
    const pd = Number(pinned.sector_pump_dump);
    s += Number.isFinite(rs) ? (rs >= 75 ? 5 : rs >= 55 ? 3 : 0) : 3;
    s += Number.isFinite(pd) ? (pd >= 30 ? 5 : pd >= 0 ? 3 : 0) : 3;
  } else {
    s += info.priorDrawdownPct <= -18 ? 5 : info.priorDrawdownPct <= -10 ? 3 : 0;
    if (info.stage === 1 || info.substage === "2A") s += 5;
  }

  let total = Math.round(clamp(s, 0, 100));
  if (info.stage === 4) total = Math.min(total, 32);
  else if (info.stage === 3) total = Math.min(total, 44);
  else if (info.substage === "2C") total = Math.min(total, 54);
  else if (info.substage === "2B") total = Math.min(total, 72);

  const grade = total >= 85 ? "A+" : total >= 75 ? "A" : total >= 62 ? "B" : total >= 48 ? "C" : "D";
  return { score: total, grade };
}

function formatPinnedSector(pinned) {
  if (!pinned || typeof pinned !== "object") return null;
  const raw = String(pinned.sector || (Array.isArray(pinned.themes) && pinned.themes[0]) || "").trim();
  if (!raw) return null;
  const abbr = SECTOR_ABBR[raw] || raw.slice(0, 10);
  const pd = Number(pinned.sector_pump_dump);
  if (!Number.isFinite(pd)) return { text: abbr, color: "#94A3B8" };
  const r = Math.round(pd);
  if (r >= 30) return { text: `${abbr} · Pump +${r}`, color: "#6AB070" };
  if (r <= -30) return { text: `${abbr} · Dump ${r}`, color: "#CE6D51" };
  return { text: `${abbr} · ${r >= 0 ? "+" : ""}${r}`, color: "#94A3B8" };
}

export function compute(bars, params = {}, ctx = {}) {
  if (!Array.isArray(bars) || !bars.length) {
    return { series: [], lines: [], zones: [], markers: [], barColors: [], subpaneData: null, summary: [] };
  }

  const showSma200 = Number(params.showSma200 ?? 1) !== 0;
  const showSma50 = Number(params.showSma50 ?? 1) !== 0;
  const showRibbon = Number(params.showRibbon ?? 1) !== 0;
  const showBaseBox = Number(params.showBaseBox ?? 1) !== 0;
  const showPivotStop = Number(params.showPivotStop ?? 1) !== 0;
  const showMarkers = Number(params.showMarkers ?? 1) !== 0;
  const showStageCandles = Number(params.showStageCandles ?? 0) !== 0;
  const showCycleSubpane = Number(params.showCycleSubpane ?? 1) !== 0;

  const getSetting = typeof ctx.getSetting === "function" ? ctx.getSetting : () => null;
  const chartSym = normSym(ctx.symbol || (typeof ctx.getSymbol === "function" ? ctx.getSymbol() : ""));
  const pinned = resolvePinnedStage(getSetting("pinned_stage_by_symbol", null), chartSym);

  const n = bars.length;
  const tf = detectTimeframeMode(bars, ctx);
  const isWeekly = tf.isWeekly;
  const cfg = isWeekly
    ? {
        isWeekly: true, longP: 30, midP: 10, ribbonP: [2, 4, 6, 8], slopeLb: 4, midSlopeLb: 3,
        atrP: 14, atrSlowP: 26, adrFastP: 4, adrSlowP: 12, volAvgP: 10, udLongLb: 20, udShortLb: 8,
        cycleLb: 52, recentHighLb: 20, priorContextLb: 26, preBreakoutLb: 26, breakoutWin: 4,
        markerWarmup: 12, markerScanLen: 80, longName: "30W SMA", midName: "10W SMA", slopeLabel: "30W Slope", udTag: "UD20",
      }
    : {
        isWeekly: false, longP: 200, midP: 50, ribbonP: [10, 20, 30, 40], slopeLb: 20, midSlopeLb: 10,
        atrP: 14, atrSlowP: 50, adrFastP: 5, adrSlowP: 20, volAvgP: 20, udLongLb: 50, udShortLb: 20,
        cycleLb: 252, recentHighLb: 60, priorContextLb: 100, preBreakoutLb: 90, breakoutWin: 12,
        markerWarmup: 25, markerScanLen: 220, longName: "200 SMA", midName: "50 SMA", slopeLabel: "200 SMA Slope", udTag: "UD50",
      };

  const highs = new Array(n);
  const lows = new Array(n);
  const closes = new Array(n);
  const vols = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const b = bars[i] || {};
    const c = Number(b.close);
    closes[i] = Number.isFinite(c) && c > 0 ? c : (i > 0 ? closes[i - 1] : 0);
    highs[i] = Number.isFinite(Number(b.high)) ? Number(b.high) : closes[i];
    lows[i] = Number.isFinite(Number(b.low)) ? Number(b.low) : closes[i];
    vols[i] = Number.isFinite(Number(b.volume)) && Number(b.volume) > 0 ? Number(b.volume) : 0;
  }

  const lastIdx = n - 1;
  const lastClose = closes[lastIdx];
  const lastTime = Number(bars[lastIdx]?.time || 0);
  if (!(lastClose > 0)) {
    return { series: [], lines: [], zones: [], markers: [], barColors: [], subpaneData: null, summary: [] };
  }

  const maLong = calcSma(closes, cfg.longP);
  const maMid = calcSma(closes, cfg.midP);
  const r1 = calcSma(closes, cfg.ribbonP[0]);
  const r2 = calcSma(closes, cfg.ribbonP[1]);
  const r3 = calcSma(closes, cfg.ribbonP[2]);
  const r4 = calcSma(closes, cfg.ribbonP[3]);
  const atr14 = calcAtr(highs, lows, closes, cfg.atrP);
  const atrSlow = calcAtr(highs, lows, closes, cfg.atrSlowP);
  const adrFast = calcAdrPct(highs, lows, closes, cfg.adrFastP);
  const adrSlow = calcAdrPct(highs, lows, closes, cfg.adrSlowP);
  const avgVol = calcSma(vols, cfg.volAvgP);

  const slopeLongArr = new Array(n).fill(null);
  const slopeMidArr = new Array(n).fill(null);
  for (let i = 0; i < n; i += 1) {
    if (i >= cfg.slopeLb && maLong[i] !== null && maLong[i - cfg.slopeLb] > 0) {
      slopeLongArr[i] = ((maLong[i] - maLong[i - cfg.slopeLb]) / maLong[i - cfg.slopeLb]) * 100;
    }
    if (i >= cfg.midSlopeLb && maMid[i] !== null && maMid[i - cfg.midSlopeLb] > 0) {
      slopeMidArr[i] = ((maMid[i] - maMid[i - cfg.midSlopeLb]) / maMid[i - cfg.midSlopeLb]) * 100;
    }
  }

  const shared = { closes, highs, lows, maLong, maMid, atr14, atrSlow, adrFast, adrSlow, r1, r2, r3, r4, slopeLongArr, slopeMidArr, cfg };
  const cur = classifyBarAt(lastIdx, shared);

  let activeStage = cur.stage;
  let activeSubstage = cur.substage;
  if (!cur.hasLongMa && pinned && pinned.substage) {
    const pSub = String(pinned.substage).toUpperCase();
    if (STAGE_LABELS[pSub]) {
      activeSubstage = pSub;
      activeStage = Number(pSub[0]) || activeStage;
    }
  }
  const stageColor = STAGE_COLORS[activeStage] || "#94A3B8";

  // Anchor launch base before breakout bar on 2A
  const baseAnchorEnd = activeSubstage === "2A" && cur.breakoutEndIdx !== null ? cur.breakoutEndIdx : lastIdx;
  const rawBase = findConsolidationBase(highs, lows, closes, baseAnchorEnd, isWeekly);
  let baseHigh = rawBase.baseHigh;
  let baseLow = rawBase.baseLow;
  let baseMid = rawBase.baseMid;
  if (pinned) {
    const pHi = Number(pinned.base_high);
    const pLo = Number(pinned.base_low);
    const pMid = Number(pinned.base_mid);
    if (isPlausiblePx(pHi, lastClose) && isPlausiblePx(pLo, lastClose) && pHi > pLo) {
      baseHigh = pHi;
      baseLow = pLo;
      baseMid = isPlausiblePx(pMid, lastClose) && pMid > pLo && pMid < pHi ? pMid : (pHi + pLo) * 0.5;
    }
  }
  const baseDepthPct = baseHigh > 0 ? ((baseHigh - baseLow) / baseHigh) * 100 : rawBase.baseDepthPct;
  const baseStartTime = Number(bars[rawBase.startIdx]?.time || bars[0].time);

  // Series (max 6 total <= 12 limit)
  const series = [];
  if (showSma200) {
    series.push({ id: "stage_ma_long", name: cfg.longName, color: stageColor, lineWidth: 2.2, lineStyle: "solid", values: maLong });
  }
  if (showSma50) {
    series.push({ id: "stage_ma_mid", name: cfg.midName, color: "#60A5FA", lineWidth: 1.6, lineStyle: "solid", values: maMid });
  }
  if (showRibbon) {
    const rCols = ["rgba(56, 189, 248, 0.58)", "rgba(129, 140, 248, 0.50)", "rgba(167, 139, 250, 0.44)", "rgba(192, 132, 252, 0.38)"];
    const rArrs = [r1, r2, r3, r4];
    for (let k = 0; k < 4; k += 1) {
      const p = cfg.ribbonP[k];
      series.push({ id: `stage_rib_${p}`, name: isWeekly ? `${p}W SMA` : `${p} SMA`, color: rCols[k], lineWidth: 1, lineStyle: "solid", values: rArrs[k] });
    }
  }

  // Zones & Lines
  const zones = [];
  const lines = [];
  const inBaseRegime = activeStage === 1 || activeSubstage === "2A" || activeStage === 3;
  if (showBaseBox && inBaseRegime && baseHigh > baseLow && lastTime > baseStartTime) {
    const zStyle =
      activeSubstage === "1B" ? ["rgba(96, 165, 250, 0.08)", "rgba(106, 176, 112, 0.48)", "Stage 1B Base"]
      : activeSubstage === "2A" ? ["rgba(106, 176, 112, 0.07)", "rgba(106, 176, 112, 0.44)", "Stage 1 Launch Base"]
      : activeStage === 3 ? ["rgba(229, 201, 131, 0.08)", "rgba(229, 201, 131, 0.48)", "Stage 3 Top Box"]
      : ["rgba(148, 163, 184, 0.08)", "rgba(148, 163, 184, 0.44)", "Stage 1A Base"];
    zones.push({
      fromTime: baseStartTime, toTime: lastTime, high: baseHigh, low: baseLow,
      color: zStyle[0], borderColor: zStyle[1], borderStyle: "dashed", label: zStyle[2], labelPosition: "top-left",
    });
    lines.push({ price: baseMid, color: "#94A3B8", label: `BaseMid ${fmtPx(baseMid)}`, lineStyle: "dashed", lineWidth: 1, fromTime: baseStartTime });
  }

  // Pivot & Structural Stop (strict >= 1.0 * ATR14 guard) for Stage 1A / 1B / 2A
  const inPivotRegime = activeSubstage === "1A" || activeSubstage === "1B" || activeSubstage === "2A";
  const lastAtr = atr14[lastIdx] > 0 ? atr14[lastIdx] : lastClose * 0.02;
  if (showPivotStop && inPivotRegime) {
    const pivotPrice = pinned && isPlausiblePx(pinned.pivot_price, lastClose) ? Number(pinned.pivot_price) : baseHigh;
    const handleLb = isWeekly ? 5 : 15;
    let swingLow = Infinity;
    for (let k = Math.max(rawBase.startIdx, lastIdx - handleLb + 1); k <= lastIdx; k += 1) {
      if (lows[k] < swingLow) swingLow = lows[k];
    }
    let rawStop = Math.max(baseLow, Number.isFinite(swingLow) ? swingLow : baseLow);
    if (pinned && isPlausiblePx(pinned.stop_price, lastClose)) rawStop = Number(pinned.stop_price);

    const anchor = Math.min(lastClose, pivotPrice);
    let stopPrice = Math.min(rawStop, anchor - lastAtr);
    if (!(stopPrice > 0)) stopPrice = Math.max(0.01, anchor * 0.85);
    stopPrice = Number(stopPrice.toFixed(4));

    const stopFromTime = Number(bars[Math.max(rawBase.startIdx, lastIdx - (isWeekly ? 12 : 40))]?.time || baseStartTime);
    if (isPlausiblePx(pivotPrice, lastClose)) {
      lines.push({ price: pivotPrice, color: "#6AB070", label: `PIVOT ${fmtPx(pivotPrice)}`, lineStyle: "solid", lineWidth: 1.4, fromTime: baseStartTime });
    }
    if (isPlausiblePx(stopPrice, lastClose)) {
      lines.push({ price: stopPrice, color: "#CE6D51", label: `STOP ${fmtPx(stopPrice)}`, lineStyle: "dashed", lineWidth: 1.2, fromTime: stopFromTime });
    }
  }

  const markers = showMarkers
    ? detectStructuralMarkers(bars, highs, lows, closes, vols, atr14, avgVol, maLong, maMid, baseMid, cfg)
    : [];

  const barColors = [];
  if (showStageCandles && n >= cfg.midP) {
    for (let i = Math.max(cfg.midP - 1, n - 600); i < n; i += 1) {
      const st = classifyBarAt(i, shared);
      barColors.push({ time: Number(bars[i].time), color: STAGE_COLORS[st.stage] || "#94A3B8" });
    }
  }

  let subpaneData = null;
  if (showCycleSubpane && n >= 10) {
    const slopeSeries = new Array(n).fill(null);
    const oscSeries = new Array(n).fill(null);
    for (let i = 0; i < n; i += 1) {
      const sl = slopeLongArr[i] !== null ? slopeLongArr[i] : slopeMidArr[i];
      if (sl !== null && Number.isFinite(sl)) slopeSeries[i] = Number(clamp(sl, -12, 12).toFixed(2));
      const refMa = maLong[i] !== null ? maLong[i] : maMid[i];
      if (refMa !== null && atr14[i] > 0) oscSeries[i] = Number(clamp((closes[i] - refMa) / atr14[i], -12, 12).toFixed(2));
    }
    subpaneData = {
      id: "stage_cycle_osc",
      title: isWeekly ? "30W Slope % · Cycle Osc (ATR)" : "200MA Slope % · Cycle Osc (ATR)",
      zeroLine: 0,
      series: [
        { name: isWeekly ? "30W Slope %" : "200MA Slope %", color: "#60A5FA", lineWidth: 1.6, values: slopeSeries },
        { name: "Price-MA (ATR)", color: stageColor, lineWidth: 1.4, values: oscSeries },
      ],
    };
  }

  const ud50 = calcUdVolRatio(closes, vols, lastIdx, cfg.udLongLb);
  const ud20 = calcUdVolRatio(closes, vols, lastIdx, cfg.udShortLb);
  const localScore = scoreStage1Quality(
    { ...cur, stage: activeStage, substage: activeSubstage },
    { baseHigh, baseLow, baseMid, baseDepthPct, baseAgeBars: rawBase.baseAgeBars, lastClose },
    ud50, ud20, markers, pinned, cfg
  );

  let scoreVal = localScore.score;
  let gradeVal = localScore.grade;
  if (pinned && Number.isFinite(Number(pinned.stage1_score)) && (!cur.hasLongMa || Number(pinned.stage) === activeStage)) {
    scoreVal = Math.round(clamp(Number(pinned.stage1_score), 0, 100));
    gradeVal = String(pinned.grade || gradeVal).slice(0, 3);
  }

  const summary = [
    { label: "Stage", value: STAGE_LABELS[activeSubstage] || `${activeSubstage} · Stage ${activeStage}`, color: stageColor },
    { label: "Score", value: `${scoreVal}/100 ${gradeVal}`, color: scoreVal >= 75 ? "#6AB070" : scoreVal >= 55 ? "#E5C983" : "#94A3B8" },
    { label: cfg.slopeLabel, value: fmtSignedPct(cur.slopeLongPct, 1), color: cur.slopeLongPct >= 0.25 ? "#6AB070" : cur.slopeLongPct <= -0.35 ? "#CE6D51" : "#94A3B8" },
    { label: "Ribbon", value: cur.ribbonTightAtr > 0 ? `${cur.ribbonTightAtr.toFixed(1)} ATR` : "—", color: cur.ribbonTightAtr > 0 && cur.ribbonTightAtr <= 1.2 ? "#6AB070" : cur.ribbonTightAtr <= 2.2 ? "#E5C983" : "#94A3B8" },
  ];

  const ud = ud50 !== null ? ud50 : ud20;
  summary.push({
    label: "Volume",
    value: ud !== null ? `${cfg.udTag} ${ud.toFixed(1)}x` : "No Vol",
    color: ud !== null ? (ud >= 1.2 ? "#6AB070" : ud <= 0.85 ? "#CE6D51" : "#94A3B8") : "#94A3B8",
  });

  if (tf.isIntraday) {
    summary.push({ label: "Timeframe", value: "Daily (1D) min recommended", color: "#E5C983" });
  } else {
    const secBadge = formatPinnedSector(pinned);
    if (secBadge) summary.push({ label: "Sector", value: secBadge.text, color: secBadge.color });
    else if (inBaseRegime) summary.push({ label: "Base", value: `${baseDepthPct.toFixed(1)}% · ${rawBase.baseAgeBars}b`, color: stageColor });
  }

  return { series, lines, zones, markers, barColors, subpaneData, summary: summary.slice(0, 6) };
}
