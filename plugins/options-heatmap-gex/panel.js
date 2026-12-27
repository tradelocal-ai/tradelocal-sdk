/**
 * TradeLocal.ai Universal JS Panel Plugin: Options Heatmap & GEX.
 * Strike-by-expiration Volume, Open Interest, Vol/OI, and Net Gamma Exposure (GEX) heatmap
 * with Expiration OI/Volume bar chart, Call/Put Walls, Zero-Gamma Flip, Max Pain,
 * offline CSV/JSON import, and 1-click chart overlay pinning.
 *
 * Security: network=false, ai_execution=false; all live data flows strictly through
 * TradeLocal's allowlisted read-only `ctx.getOptionsChain()` RPC bridge.
 */

const QUICK_TICKERS = ["BTC-USD", "ETH-USD", "SOL-USD", "SPY", "QQQ"];

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fmtNum(v, decimals = 1) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 1e-9) return "—";
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(a >= 1e5 ? 1 : 2)}K`;
  if (a >= 100) return `${sign}${Math.round(a)}`;
  if (a >= 10) return `${sign}${a.toFixed(decimals === 0 ? 0 : 1)}`;
  return `${sign}${a.toFixed(decimals === 0 ? 0 : 2)}`;
}

function fmtUsdCompact(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 1e-6) return "—";
  const sign = n < 0 ? "-" : "+";
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(1)}K`;
  return `${sign}$${a.toFixed(0)}`;
}

function fmtStrike(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1000 && Math.abs(n - Math.round(n)) < 1e-6) {
    return Math.round(n).toLocaleString();
  }
  if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
  return n.toFixed(2);
}

function fmtSpot(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1000) return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n.toFixed(2);
}

function fmtExpShort(iso) {
  const parts = String(iso || "").split("-");
  if (parts.length !== 3) return String(iso || "");
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const yr = parts[0].slice(2);
  const label = `${MONTH_SHORT[m] || parts[1]} ${d}`;
  const nowYr = String(new Date().getUTCFullYear()).slice(2);
  return yr !== nowYr ? `${label} '${yr}` : label;
}

function normSymbol(raw) {
  const s = String(raw || "").trim().toUpperCase().replace(/^\^/, "");
  if (!s) return "BTC-USD";
  if (s === "BTC" || s === "BTCUSD" || s === "BTCUSDT" || s === "XBT") return "BTC-USD";
  if (s === "ETH" || s === "ETHUSD" || s === "ETHUSDT") return "ETH-USD";
  if (s === "SOL" || s === "SOLUSD" || s === "SOLUSDT") return "SOL-USD";
  return s;
}

function erfApprox(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function bsGamma(spot, strike, expIso, iv) {
  if (!(spot > 0 && strike > 0)) return 0;
  const sigma = iv > 0.01 ? iv : 0.3;
  const ms = Date.parse(`${expIso}T20:00:00Z`);
  const tYr = Number.isFinite(ms) ? Math.max(1 / 3650, (ms - Date.now()) / (365.25 * 86400000)) : 7 / 365.25;
  const st = Math.sqrt(tYr);
  const d1 = (Math.log(spot / strike) + (0.045 + 0.5 * sigma * sigma) * tYr) / (sigma * st);
  const pdf = Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
  return pdf / (spot * sigma * st);
}

function buildFallbackOfflineChain(symbol = "SPY") {
  const sym = normSymbol(symbol);
  const isCrypto = sym === "BTC-USD" || sym === "ETH-USD" || sym === "SOL-USD";
  const spot = sym === "QQQ" ? 680.84 : sym === "BTC-USD" ? 50314.43 : sym === "ETH-USD" ? 2860.0 : 740.23;
  const step = isCrypto ? (sym === "BTC-USD" ? 1000 : 50) : 1;
  const center = Math.round(spot / step) * step;
  const today = new Date();
  const exps = [];
  for (const off of [1, 2, 4, 8, 12, 19]) {
    const d = new Date(today.getTime() + off * 86400000);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    if (!exps.includes(iso)) exps.push(iso);
  }
  const contracts = [];
  for (let ei = 0; ei < exps.length; ei += 1) {
    const expIso = exps[ei];
    const decay = 1 / (1 + 0.5 * ei);
    for (let i = -8; i <= 8; i += 1) {
      const k = center + i * step;
      const bell = Math.exp(-0.5 * ((k - spot) / (3.2 * step)) ** 2);
      const scale = isCrypto ? 100 : 38000;
      const cw = i === 5 ? 2.6 : i === 0 ? 1.6 : 1;
      const pw = i === -5 ? 2.4 : i === -1 ? 1.5 : 1;
      const iv = isCrypto ? 0.58 : 0.16;
      const g = bsGamma(spot, k, expIso, iv);
      contracts.push({
        expiration: expIso,
        strike: k,
        side: "call",
        volume: Math.round(scale * decay * (0.2 + bell) * cw),
        open_interest: Math.round(scale * 0.95 * (0.25 + bell) * cw),
        iv,
        delta: Number((0.5 * (1 + erfApprox(((spot - k) / (spot * iv * 0.35)) / Math.SQRT2))).toFixed(4)),
        gamma: Number(g.toFixed(8)),
        bid: 1.5,
        ask: 1.6,
        last: 1.55,
      });
      contracts.push({
        expiration: expIso,
        strike: k,
        side: "put",
        volume: Math.round(scale * decay * (0.2 + bell) * pw),
        open_interest: Math.round(scale * 0.88 * (0.25 + bell) * pw),
        iv,
        delta: Number((0.5 * (1 + erfApprox(((spot - k) / (spot * iv * 0.35)) / Math.SQRT2)) - 1).toFixed(4)),
        gamma: Number(g.toFixed(8)),
        bid: 1.4,
        ask: 1.5,
        last: 1.45,
      });
    }
  }
  return {
    ok: true,
    symbol: sym,
    underlying: sym.replace(/-USD$/, ""),
    spot,
    as_of_ts_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    provider: "sample",
    provider_label: "Sample Snapshot",
    feed_mode: "offline_sample",
    delayed_notice: "Offline preview snapshot",
    is_sample: true,
    multiplier: isCrypto ? 1 : 100,
    expirations: exps,
    contracts,
    available_providers: [],
  };
}

function parseImportedSnapshotText(text, fallbackSymbol) {
  const trimmed = String(text || "").trim();
  if (!trimmed) throw new Error("Imported file is empty.");
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed);
    const contractsRaw = Array.isArray(parsed) ? parsed : parsed.contracts;
    if (!Array.isArray(contractsRaw) || !contractsRaw.length) {
      throw new Error("JSON must contain a non-empty contracts array.");
    }
    const spot = num(parsed.spot, 0);
    const contracts = contractsRaw
      .map((c) => ({
        expiration: String(c.expiration || c.exp || "").slice(0, 10),
        strike: num(c.strike, 0),
        side: String(c.side || c.type || "call").toLowerCase().startsWith("p") ? "put" : "call",
        volume: Math.max(0, num(c.volume, 0)),
        open_interest: Math.max(0, num(c.open_interest ?? c.oi, 0)),
        iv: c.iv != null ? num(c.iv, 0) : null,
        delta: num(c.delta, 0),
        gamma: num(c.gamma, 0),
        bid: c.bid != null ? num(c.bid, 0) : null,
        ask: c.ask != null ? num(c.ask, 0) : null,
        last: c.last != null ? num(c.last, 0) : null,
      }))
      .filter((c) => c.expiration && c.strike > 0);
    const exps = Array.from(new Set(contracts.map((c) => c.expiration))).sort();
    const sym = normSymbol(parsed.symbol || fallbackSymbol || "CUSTOM");
    return {
      ok: true,
      symbol: sym,
      underlying: sym.replace(/-USD$/, ""),
      spot: spot || contracts[Math.floor(contracts.length / 2)].strike,
      as_of_ts_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      provider: "local_import",
      provider_label: "Local Snapshot Import",
      feed_mode: "offline_import",
      delayed_notice: "Imported locally from file (100% offline)",
      is_sample: false,
      multiplier: num(parsed.multiplier, sym.endsWith("-USD") ? 1 : 100),
      expirations: exps,
      contracts,
    };
  }

  // Parse CSV: expiration,strike,side,volume,open_interest[,iv,delta,gamma,bid,ask,spot,symbol]
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("CSV must have a header row and at least one contract row.");
  const cols = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const idx = (names) => {
    for (const n of names) {
      const i = cols.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };
  const iExp = idx(["expiration", "exp", "expiry", "expiration_date"]);
  const iStrike = idx(["strike", "strike_price"]);
  const iSide = idx(["side", "type", "option_type", "cp"]);
  const iVol = idx(["volume", "vol", "total_volume"]);
  const iOi = idx(["open_interest", "oi", "openinterest"]);
  const iIv = idx(["iv", "implied_volatility", "mark_iv"]);
  const iDelta = idx(["delta"]);
  const iGamma = idx(["gamma"]);
  const iBid = idx(["bid"]);
  const iAsk = idx(["ask"]);
  const iSpot = idx(["spot", "underlying_price", "underlying"]);
  const iSym = idx(["symbol", "ticker"]);
  if (iExp < 0 || iStrike < 0 || iSide < 0) {
    throw new Error("CSV requires expiration, strike, and side columns.");
  }

  let spot = 0;
  let sym = normSymbol(fallbackSymbol || "IMPORT");
  const contracts = [];
  for (let r = 1; r < lines.length; r += 1) {
    const parts = lines[r].split(",").map((p) => p.trim());
    const exp = String(parts[iExp] || "").slice(0, 10);
    const strike = num(parts[iStrike], 0);
    if (!exp || strike <= 0) continue;
    if (iSpot >= 0 && spot <= 0) spot = num(parts[iSpot], 0);
    if (iSym >= 0 && parts[iSym]) sym = normSymbol(parts[iSym]);
    const side = String(parts[iSide] || "").toLowerCase().startsWith("p") ? "put" : "call";
    const ivRaw = iIv >= 0 ? num(parts[iIv], 0) : 0;
    const iv = ivRaw > 2.5 ? ivRaw / 100 : ivRaw;
    contracts.push({
      expiration: exp,
      strike,
      side,
      volume: iVol >= 0 ? Math.max(0, num(parts[iVol], 0)) : 0,
      open_interest: iOi >= 0 ? Math.max(0, num(parts[iOi], 0)) : 0,
      iv: iv > 0 ? iv : null,
      delta: iDelta >= 0 ? num(parts[iDelta], 0) : 0,
      gamma: iGamma >= 0 ? num(parts[iGamma], 0) : 0,
      bid: iBid >= 0 ? num(parts[iBid], 0) : null,
      ask: iAsk >= 0 ? num(parts[iAsk], 0) : null,
      last: null,
    });
  }
  if (!contracts.length) throw new Error("No valid option rows parsed from CSV.");
  const allK = Array.from(new Set(contracts.map((c) => c.strike))).sort((a, b) => a - b);
  if (spot <= 0) spot = allK[Math.floor(allK.length / 2)];
  for (const c of contracts) {
    if (!(c.gamma > 0)) c.gamma = bsGamma(spot, c.strike, c.expiration, c.iv || 0.25);
  }
  const exps = Array.from(new Set(contracts.map((c) => c.expiration))).sort();
  return {
    ok: true,
    symbol: sym,
    underlying: sym.replace(/-USD$/, ""),
    spot,
    as_of_ts_utc: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    provider: "local_import",
    provider_label: "Local CSV Import",
    feed_mode: "offline_import",
    delayed_notice: "Imported locally from CSV (100% offline)",
    is_sample: false,
    multiplier: sym.endsWith("-USD") ? 1 : 100,
    expirations: exps,
    contracts,
  };
}

function computeChainAnalytics(chain, filters) {
  const spot = num(chain?.spot, 0);
  const mult = Math.max(1, num(chain?.multiplier, 100));
  const rawExps = Array.isArray(chain?.expirations) ? chain.expirations : [];
  const contracts = Array.isArray(chain?.contracts) ? chain.contracts : [];

  // Horizon filtering
  const nowMs = Date.now();
  let exps = rawExps;
  if (filters.horizon === "next") {
    exps = rawExps.slice(0, 2);
  } else if (filters.horizon === "1w") {
    const cut = nowMs + 8 * 86400000;
    const f = rawExps.filter((e) => Date.parse(`${e}T23:59:59Z`) <= cut);
    exps = f.length ? f : rawExps.slice(0, 3);
  } else if (filters.horizon === "1m") {
    const cut = nowMs + 35 * 86400000;
    const f = rawExps.filter((e) => Date.parse(`${e}T23:59:59Z`) <= cut);
    exps = f.length ? f : rawExps.slice(0, 8);
  }
  exps = exps.slice(0, 10);
  const expSet = new Set(exps);

  const visibleContracts = contracts.filter((c) => expSet.has(c.expiration));

  // Build strike list around spot
  const allStrikes = Array.from(new Set(visibleContracts.map((c) => Number(c.strike)).filter((k) => k > 0))).sort(
    (a, b) => a - b
  );
  let strikes = allStrikes;
  if (filters.window !== "all" && allStrikes.length > 0) {
    const half = filters.window === "10" ? 10 : 20;
    const ref = spot > 0 ? spot : allStrikes[Math.floor(allStrikes.length / 2)];
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < allStrikes.length; i += 1) {
      const d = Math.abs(allStrikes[i] - ref);
      if (d < bestDist) {
        bestDist = d;
        nearestIdx = i;
      }
    }
    const lo = Math.max(0, nearestIdx - half);
    const hi = Math.min(allStrikes.length, nearestIdx + half + 1);
    strikes = allStrikes.slice(lo, hi);
  }
  const strikeSet = new Set(strikes);

  // Build lookup matrix + strike aggregates + expiration aggregates
  const cellMap = new Map();
  const byStrike = new Map();
  const byExp = new Map();
  for (const e of exps) {
    byExp.set(e, { exp: e, callVol: 0, putVol: 0, callOi: 0, putOi: 0, callGex: 0, putGex: 0 });
  }

  let totalCallVol = 0;
  let totalPutVol = 0;
  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalNetGex = 0;

  for (const c of visibleContracts) {
    const k = Number(c.strike);
    const exp = String(c.expiration);
    const side = c.side === "put" ? "put" : "call";
    const vol = Math.max(0, num(c.volume, 0));
    const oi = Math.max(0, num(c.open_interest, 0));
    let gamma = num(c.gamma, 0);
    if (!(gamma > 0) && spot > 0 && k > 0) {
      gamma = bsGamma(spot, k, exp, num(c.iv, 0.25));
    }
    const gexSigned = (side === "call" ? 1 : -1) * gamma * oi * mult * spot * spot * 0.01;
    const volOi = oi > 0 ? vol / oi : vol > 0 ? vol : 0;
    const enriched = { ...c, volume: vol, open_interest: oi, gamma, gex: gexSigned, volOi };

    cellMap.set(`${k}|${exp}|${side}`, enriched);

    const eAgg = byExp.get(exp);
    if (eAgg) {
      if (side === "call") {
        eAgg.callVol += vol;
        eAgg.callOi += oi;
        eAgg.callGex += gexSigned;
      } else {
        eAgg.putVol += vol;
        eAgg.putOi += oi;
        eAgg.putGex += gexSigned;
      }
    }

    if (!byStrike.has(k)) {
      byStrike.set(k, { strike: k, callVol: 0, putVol: 0, callOi: 0, putOi: 0, callGex: 0, putGex: 0, netGex: 0, totalVol: 0 });
    }
    const sAgg = byStrike.get(k);
    if (side === "call") {
      sAgg.callVol += vol;
      sAgg.callOi += oi;
      sAgg.callGex += gexSigned;
      totalCallVol += vol;
      totalCallOi += oi;
    } else {
      sAgg.putVol += vol;
      sAgg.putOi += oi;
      sAgg.putGex += gexSigned;
      totalPutVol += vol;
      totalPutOi += oi;
    }
    sAgg.netGex += gexSigned;
    sAgg.totalVol += vol;
    totalNetGex += gexSigned;
  }

  // Call Wall, Put Wall, Top Vol Strike, Zero-Gamma Flip, Max Pain
  const strikeRows = Array.from(byStrike.values()).sort((a, b) => a.strike - b.strike);
  let callWall = null;
  let bestCallScore = -1;
  let putWall = null;
  let bestPutScore = -1;
  let topVolumeStrike = null;
  let bestVol = -1;

  for (const row of strikeRows) {
    const cScore = Math.abs(row.callGex) > 1 ? row.callGex : row.callOi;
    const pScore = Math.abs(row.putGex) > 1 ? Math.abs(row.putGex) : row.putOi;
    if (cScore > bestCallScore && (spot <= 0 || row.strike >= spot * 0.92)) {
      bestCallScore = cScore;
      callWall = row.strike;
    }
    if (pScore > bestPutScore && (spot <= 0 || row.strike <= spot * 1.08)) {
      bestPutScore = pScore;
      putWall = row.strike;
    }
    if (row.totalVol > bestVol) {
      bestVol = row.totalVol;
      topVolumeStrike = row.strike;
    }
  }

  // Zero-Gamma Flip (cumulative net GEX crossing zero across strikes)
  let zeroGamma = null;
  if (strikeRows.length >= 2) {
    let cum = 0;
    let prevCum = null;
    let prevK = null;
    let bestCandidate = null;
    let bestDist = Infinity;
    for (const row of strikeRows) {
      cum += row.netGex;
      if (prevCum !== null && prevK !== null && ((prevCum < 0 && cum >= 0) || (prevCum > 0 && cum <= 0))) {
        const frac = Math.abs(prevCum) / (Math.abs(prevCum) + Math.abs(cum) || 1);
        const crossK = prevK + frac * (row.strike - prevK);
        const dist = spot > 0 ? Math.abs(crossK - spot) : 0;
        if (dist < bestDist) {
          bestDist = dist;
          bestCandidate = crossK;
        }
      }
      prevCum = cum;
      prevK = row.strike;
    }
    if (bestCandidate !== null) {
      zeroGamma = Number(bestCandidate.toFixed(2));
    }
  }

  // Max Pain (strike minimizing total intrinsic payout across visible OI)
  let maxPain = null;
  let minPayout = Infinity;
  for (const cand of strikeRows) {
    let payout = 0;
    for (const r of strikeRows) {
      if (cand.strike > r.strike) payout += (cand.strike - r.strike) * r.callOi;
      if (cand.strike < r.strike) payout += (r.strike - cand.strike) * r.putOi;
    }
    if (payout < minPayout && (totalCallOi + totalPutOi > 0)) {
      minPayout = payout;
      maxPain = cand.strike;
    }
  }

  // Compute max cell intensity over visible strikes/exps
  let maxCallVal = 0;
  let maxPutVal = 0;
  let maxAbsGex = 0;
  for (const k of strikes) {
    if (!strikeSet.has(k)) continue;
    for (const e of exps) {
      const cCell = cellMap.get(`${k}|${e}|call`);
      const pCell = cellMap.get(`${k}|${e}|put`);
      if (filters.metric === "volume") {
        if (cCell) maxCallVal = Math.max(maxCallVal, cCell.volume);
        if (pCell) maxPutVal = Math.max(maxPutVal, pCell.volume);
      } else if (filters.metric === "oi") {
        if (cCell) maxCallVal = Math.max(maxCallVal, cCell.open_interest);
        if (pCell) maxPutVal = Math.max(maxPutVal, pCell.open_interest);
      } else if (filters.metric === "vol_oi") {
        if (cCell) maxCallVal = Math.max(maxCallVal, Math.min(20, cCell.volOi));
        if (pCell) maxPutVal = Math.max(maxPutVal, Math.min(20, pCell.volOi));
      } else if (filters.metric === "gex") {
        if (cCell) maxAbsGex = Math.max(maxAbsGex, Math.abs(cCell.gex));
        if (pCell) maxAbsGex = Math.max(maxAbsGex, Math.abs(pCell.gex));
      }
    }
  }

  const pcRatioVol = totalCallVol > 0 ? totalPutVol / totalCallVol : 0;
  const pcRatioOi = totalCallOi > 0 ? totalPutOi / totalCallOi : 0;

  return {
    spot,
    mult,
    exps,
    strikes,
    cellMap,
    expSummary: exps.map((e) => byExp.get(e)),
    totalCallVol,
    totalPutVol,
    totalCallOi,
    totalPutOi,
    totalNetGex,
    pcRatio: filters.metric === "volume" ? pcRatioVol : pcRatioOi,
    callWall,
    putWall,
    zeroGamma,
    maxPain,
    topVolumeStrike,
    maxCallVal: maxCallVal || 1,
    maxPutVal: maxPutVal || 1,
    maxAbsGex: maxAbsGex || 1,
  };
}

function heatBg(val, maxVal, colorType, scaleMode) {
  const a = Math.abs(num(val, 0));
  if (!(a > 0 && maxVal > 0)) return "transparent";
  const raw = Math.min(1, a / maxVal);
  const norm = scaleMode === "linear" ? raw : Math.sqrt(raw);
  const alpha = (0.08 + norm * 0.62).toFixed(3);
  if (colorType === "call") return `rgba(59, 130, 246, ${alpha})`;
  if (colorType === "put") return `rgba(206, 109, 81, ${alpha})`;
  if (colorType === "pos") return `rgba(106, 176, 112, ${alpha})`;
  return `rgba(206, 109, 81, ${alpha})`;
}

export function mount(container, ctx = {}) {
  const esc =
    typeof ctx.esc === "function"
      ? ctx.esc
      : (s) =>
          String(s ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");

  let destroyed = false;
  let loadSeq = 0;

  const activeChartSym = typeof ctx.getSymbol === "function" ? ctx.getSymbol() : "BTC-USD";
  const initialSym = normSymbol(activeChartSym);

  const state = {
    symbol: initialSym || "BTC-USD",
    provider: "auto",
    metric: "volume", // "volume" | "oi" | "gex" | "vol_oi"
    horizon: "1m", // "next" | "1w" | "1m" | "all"
    side: "both", // "both" | "call" | "put"
    window: "10", // "10" | "20" | "all"
    scale: "sqrt", // "sqrt" | "linear"
    loading: false,
    error: "",
    chain: buildFallbackOfflineChain(initialSym || "BTC-USD"),
    selectedKey: "",
  };

  function getStyles() {
    return `
      <style>
        .oh-wrap {
          font-family: var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif);
          color: var(--text-primary, #F4F4F5);
          background: var(--bg-canvas, #09090B);
          padding: 20px 24px 28px;
          min-height: 100%;
          box-sizing: border-box;
        }
        .oh-head {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 14px;
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        .oh-title-row {
          display: flex;
          align-items: baseline;
          gap: 12px;
          flex-wrap: wrap;
        }
        .oh-title {
          font-size: 18px;
          font-weight: 600;
          letter-spacing: -0.02em;
          margin: 0;
        }
        .oh-sub {
          font-size: 12px;
          color: var(--text-secondary, #A1A1AA);
        }
        .oh-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .oh-btn {
          font-family: inherit;
          font-size: 12px;
          font-weight: 500;
          padding: 6px 11px;
          border-radius: 6px;
          border: 1px solid var(--border-hairline, rgba(255,255,255,0.1));
          background: transparent;
          color: var(--text-primary, #F4F4F5);
          cursor: pointer;
          transition: background 120ms ease;
        }
        .oh-btn:hover { background: var(--bg-hover, rgba(255,255,255,0.06)); }
        .oh-btn-primary {
          background: var(--accent-primary, #E5C983);
          color: var(--accent-primary-ink, #09090B);
          border-color: transparent;
          font-weight: 600;
        }
        .oh-btn-primary:hover { filter: brightness(0.95); background: var(--accent-primary, #E5C983); }
        .oh-btn:disabled { opacity: 0.4; cursor: not-allowed; pointer-events: none; }
        .oh-gate-stage {
          position: relative;
        }
        .oh-blurred {
          filter: blur(5px);
          opacity: 0.42;
          pointer-events: none;
          user-select: none;
        }
        .oh-gate-overlay {
          position: absolute;
          inset: 0;
          z-index: 6;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px 16px;
        }
        .oh-gate-card {
          width: 100%;
          max-width: 440px;
          background: var(--bg-surface, #111114);
          border: 1px solid var(--border-hairline, rgba(255,255,255,0.12));
          border-radius: 8px;
          padding: 22px 24px;
          text-align: center;
        }
        .oh-gate-title {
          font-size: 16px;
          font-weight: 600;
          letter-spacing: -0.015em;
          color: var(--text-primary, #F4F4F5);
          margin: 0 0 8px;
        }
        .oh-gate-copy {
          font-size: 13px;
          line-height: 1.5;
          color: var(--text-secondary, #A1A1AA);
          margin: 0 0 18px;
        }
        .oh-gate-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 8px;
        }
        .oh-ticker-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 12px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        .oh-tickers {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-wrap: wrap;
        }
        .oh-tab {
          font-family: inherit;
          font-size: 12px;
          font-weight: 500;
          padding: 5px 9px;
          border: 0;
          border-bottom: 2px solid transparent;
          background: transparent;
          color: var(--text-secondary, #A1A1AA);
          cursor: pointer;
        }
        .oh-tab:hover { color: var(--text-primary, #F4F4F5); background: var(--bg-hover, rgba(255,255,255,0.04)); border-radius: 4px 4px 0 0; }
        .oh-tab.active {
          color: var(--text-primary, #F4F4F5);
          border-bottom-color: var(--accent-primary, #E5C983);
        }
        .oh-input {
          font-family: var(--font-mono, ui-monospace, monospace);
          font-size: 12px;
          width: 96px;
          padding: 5px 8px;
          border-radius: 6px;
          border: 1px solid var(--border-hairline, rgba(255,255,255,0.1));
          background: transparent;
          color: var(--text-primary, #F4F4F5);
          text-transform: uppercase;
        }
        .oh-select {
          font-family: inherit;
          font-size: 12px;
          padding: 5px 8px;
          border-radius: 6px;
          border: 1px solid var(--border-hairline, rgba(255,255,255,0.1));
          background: var(--bg-canvas, #09090B);
          color: var(--text-primary, #F4F4F5);
        }
        .oh-kpis {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          padding: 16px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        @media (max-width: 720px) {
          .oh-wrap { padding: 14px 12px 24px; }
          .oh-kpis { grid-template-columns: 1fr; gap: 10px; }
        }
        .oh-kpi-label {
          font-size: 12px;
          color: var(--text-secondary, #A1A1AA);
          margin-bottom: 4px;
        }
        .oh-kpi-val {
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 17px;
          font-weight: 600;
          letter-spacing: -0.02em;
        }
        .oh-kpi-meta {
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 11px;
          color: var(--text-muted, #71717A);
          margin-top: 2px;
        }
        .oh-filters {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px 18px;
          padding: 10px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        .oh-filter-group {
          display: flex;
          align-items: center;
          gap: 2px;
          flex-wrap: wrap;
        }
        .oh-inspector {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px 16px;
          padding: 9px 0;
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 11px;
          color: var(--text-secondary, #A1A1AA);
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.06));
        }
        .oh-table-scroll {
          overflow-x: auto;
          margin-top: 8px;
          border-bottom: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        .oh-table {
          width: 100%;
          border-collapse: collapse;
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 11px;
        }
        .oh-table th, .oh-table td {
          padding: 5px 7px;
          text-align: right;
          white-space: nowrap;
          border-bottom: 1px solid rgba(255,255,255,0.04);
        }
        .oh-table thead th {
          color: var(--text-secondary, #A1A1AA);
          font-weight: 500;
          background: var(--bg-canvas, #09090B);
        }
        .oh-table th.oh-exp-h {
          text-align: center;
          border-left: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
          color: var(--text-primary, #F4F4F5);
        }
        .oh-table th.oh-sub-c { color: #60A5FA; border-left: 1px solid var(--border-hairline, rgba(255,255,255,0.08)); font-size: 10px; }
        .oh-table th.oh-sub-p { color: #CE6D51; font-size: 10px; }
        .oh-table th.oh-sticky, .oh-table td.oh-sticky {
          position: sticky;
          left: 0;
          z-index: 2;
          background: var(--bg-canvas, #09090B);
          text-align: left;
          padding-right: 12px;
          border-right: 1px solid var(--border-hairline, rgba(255,255,255,0.09));
          font-weight: 600;
        }
        .oh-table td.oh-cell {
          cursor: pointer;
          border-left: 1px solid rgba(255,255,255,0.03);
          color: var(--text-primary, #F4F4F5);
        }
        .oh-table td.oh-cell.oh-sep {
          border-left: 1px solid var(--border-hairline, rgba(255,255,255,0.08));
        }
        .oh-table td.oh-cell.oh-empty {
          color: var(--text-muted, #52525B);
        }
        .oh-table td.oh-cell:hover, .oh-table td.oh-cell.oh-selected {
          outline: 1px solid var(--accent-primary, #E5C983);
          outline-offset: -1px;
        }
        .oh-spot-row td {
          padding: 4px 8px;
          background: rgba(229, 201, 131, 0.12);
          border-top: 1px solid rgba(229, 201, 131, 0.55);
          border-bottom: 1px solid rgba(229, 201, 131, 0.55);
          color: var(--accent-primary, #E5C983);
          text-align: left;
          font-weight: 600;
          font-size: 11px;
        }
        .oh-wall-tag {
          margin-left: 6px;
          font-size: 10px;
          font-weight: 500;
        }
        .oh-pos { color: var(--pos, #6AB070); }
        .oh-neg { color: var(--neg, #CE6D51); }
        .oh-gold { color: var(--accent-primary, #E5C983); }
        .oh-exp-section {
          padding-top: 18px;
        }
        .oh-exp-head {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          margin-bottom: 10px;
          gap: 12px;
        }
        .oh-exp-title {
          font-size: 13px;
          font-weight: 600;
          color: var(--text-primary, #F4F4F5);
        }
        .oh-legend {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 11px;
          color: var(--text-secondary, #A1A1AA);
        }
        .oh-dot {
          display: inline-block;
          width: 7px;
          height: 7px;
          border-radius: 50%;
          margin-right: 5px;
        }
        .oh-notice {
          margin-top: 14px;
          font-size: 12px;
          color: var(--text-secondary, #A1A1AA);
          line-height: 1.5;
        }
      </style>
    `;
  }

  function renderExpChart(analytics) {
    const rows = analytics.expSummary || [];
    if (!rows.length) return "";
    const isGex = state.metric === "gex";
    const isOi = state.metric === "oi";
    const title = isGex
      ? "Gamma exposure by expiration"
      : isOi
        ? "Open interest by expiration"
        : "Volume by expiration";

    const vals = rows.map((r) => ({
      exp: r.exp,
      c: isGex ? Math.abs(r.callGex) : isOi ? r.callOi : r.callVol,
      p: isGex ? Math.abs(r.putGex) : isOi ? r.putOi : r.putVol,
    }));
    const maxV = Math.max(1, ...vals.flatMap((v) => [v.c, v.p]));
    const W = Math.max(380, vals.length * 76);
    const H = 136;
    const padB = 24;
    const padT = 12;
    const chartH = H - padB - padT;
    const groupW = W / vals.length;
    const barW = Math.min(20, Math.max(8, groupW * 0.28));

    const gridLines = [0.25, 0.5, 0.75, 1]
      .map((f) => {
        const y = (padT + chartH * (1 - f)).toFixed(1);
        return `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="rgba(255,255,255,0.05)" stroke-width="1" />`;
      })
      .join("");

    const barsSvg = vals
      .map((v, idx) => {
        const cx = idx * groupW + groupW / 2;
        const cH = (v.c / maxV) * chartH;
        const pH = (v.p / maxV) * chartH;
        const cY = padT + chartH - cH;
        const pY = padT + chartH - pH;
        return `
          <rect x="${(cx - barW - 2).toFixed(1)}" y="${cY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, cH).toFixed(1)}" fill="${isGex ? "#6AB070" : "#3B82F6"}" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Calls: ${esc(isGex ? fmtUsdCompact(v.c) : fmtNum(v.c))}</title>
          </rect>
          <rect x="${(cx + 2).toFixed(1)}" y="${pY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, pH).toFixed(1)}" fill="#CE6D51" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Puts: ${esc(isGex ? fmtUsdCompact(-v.p) : fmtNum(v.p))}</title>
          </rect>
          <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="#A1A1AA" font-size="10" font-family="ui-monospace, monospace">${esc(fmtExpShort(v.exp))}</text>
        `;
      })
      .join("");

    return `
      <div class="oh-exp-section">
        <div class="oh-exp-head">
          <div class="oh-exp-title">${esc(title)}</div>
          <div class="oh-legend">
            <span><i class="oh-dot" style="background:${isGex ? "#6AB070" : "#3B82F6"};"></i>Calls</span>
            <span><i class="oh-dot" style="background:#CE6D51;"></i>Puts</span>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="min-width:${Math.min(W, 560)}px;display:block;">
            ${gridLines}
            ${barsSvg}
          </svg>
        </div>
      </div>
    `;
  }

  function renderInspector(analytics) {
    const c = state.selectedKey ? analytics.cellMap.get(state.selectedKey) : null;
    if (!c) {
      return `
        <div class="oh-inspector" id="oh-inspector">
          <span>Hover or click any cell to inspect Volume, Open Interest, IV, Delta, Gamma, and Net GEX.</span>
          <span>Total Vol ${esc(fmtNum(analytics.totalCallVol + analytics.totalPutVol))} · Total OI ${esc(fmtNum(analytics.totalCallOi + analytics.totalPutOi))}</span>
        </div>
      `;
    }
    const sideLabel = c.side === "call" ? "Call" : "Put";
    return `
      <div class="oh-inspector" id="oh-inspector">
        <span style="color:var(--text-primary,#F4F4F5);font-weight:600;">${esc(state.chain.symbol)} ${esc(fmtExpShort(c.expiration))} · ${esc(fmtStrike(c.strike))} ${sideLabel}</span>
        <span>Vol ${esc(fmtNum(c.volume))} · OI ${esc(fmtNum(c.open_interest))} · Vol/OI ${esc(c.volOi ? c.volOi.toFixed(2) + "x" : "—")} · IV ${esc(c.iv ? (c.iv * 100).toFixed(1) + "%" : "—")} · Δ ${esc(c.delta.toFixed(2))} · Γ ${esc(c.gamma.toFixed(5))} · GEX ${esc(fmtUsdCompact(c.gex))}</span>
      </div>
    `;
  }

  function render() {
    if (destroyed) return;
    const chain = state.chain || buildFallbackOfflineChain(state.symbol);
    const analytics = computeChainAnalytics(chain, state);
    const showCalls = state.side === "both" || state.side === "call";
    const showPuts = state.side === "both" || state.side === "put";
    const colSpanPerExp = (showCalls ? 1 : 0) + (showPuts ? 1 : 0);
    const totalCols = 1 + analytics.exps.length * colSpanPerExp;

    const isSample = Boolean(chain.is_sample);
    const isAirplaneGate = isSample && /airplane mode/i.test(String(chain.delayed_notice || ""));
    const statusDotColor = isSample
      ? "#A1A1AA"
      : chain.feed_mode === "delayed_15m" || chain.feed_mode === "byo_delayed"
        ? "#E5C983"
        : "#6AB070";
    const feedModeSuffix =
      chain.feed_mode === "public_live" || chain.feed_mode === "byo_live"
        ? "Live"
        : chain.feed_mode === "delayed_15m" || chain.feed_mode === "byo_delayed"
          ? "15m delayed"
          : chain.feed_mode === "offline_import"
            ? "Offline"
            : "";
    const feedSummary = isSample
      ? isAirplaneGate
        ? "Airplane Mode on"
        : "Connect free data"
      : feedModeSuffix
        ? `${chain.provider_label || chain.provider || "Options Feed"} · ${feedModeSuffix}`
        : (chain.provider_label || chain.provider || "Options Feed");

    const cwDist =
      analytics.callWall && analytics.spot > 0
        ? `${(((analytics.callWall - analytics.spot) / analytics.spot) * 100).toFixed(1)}%`
        : "";
    const pwDist =
      analytics.putWall && analytics.spot > 0
        ? `${(((analytics.putWall - analytics.spot) / analytics.spot) * 100).toFixed(1)}%`
        : "";

    let spotInserted = false;
    const bodyRowsHtml = [];
    for (let i = 0; i < analytics.strikes.length; i += 1) {
      const k = analytics.strikes[i];
      if (!spotInserted && analytics.spot > 0 && k > analytics.spot) {
        spotInserted = true;
        bodyRowsHtml.push(`
          <tr class="oh-spot-row">
            <td colspan="${totalCols}">${esc(chain.symbol)} · Spot ${esc(fmtSpot(analytics.spot))}</td>
          </tr>
        `);
      }

      const wallMark =
        analytics.callWall !== null && Math.abs(k - analytics.callWall) < 1e-6
          ? `<span class="oh-wall-tag oh-pos">CW</span>`
          : analytics.putWall !== null && Math.abs(k - analytics.putWall) < 1e-6
            ? `<span class="oh-wall-tag oh-neg">PW</span>`
            : analytics.maxPain !== null && Math.abs(k - analytics.maxPain) < 1e-6
              ? `<span class="oh-wall-tag oh-gold">MP</span>`
              : "";

      let cellsHtml = `<td class="oh-sticky">${esc(fmtStrike(k))}${wallMark}</td>`;
      for (const exp of analytics.exps) {
        if (showCalls) {
          const ck = `${k}|${exp}|call`;
          const cell = analytics.cellMap.get(ck);
          const rawVal = !cell
            ? 0
            : state.metric === "volume"
              ? cell.volume
              : state.metric === "oi"
                ? cell.open_interest
                : state.metric === "vol_oi"
                  ? cell.volOi
                  : cell.gex;
          const displayVal = !cell || Math.abs(rawVal) < 1e-9
            ? "—"
            : state.metric === "gex"
              ? fmtUsdCompact(rawVal)
              : state.metric === "vol_oi"
                ? `${rawVal.toFixed(1)}x`
                : fmtNum(rawVal);
          const bg =
            state.metric === "gex"
              ? heatBg(rawVal, analytics.maxAbsGex, rawVal >= 0 ? "pos" : "neg", state.scale)
              : heatBg(rawVal, state.metric === "vol_oi" ? Math.min(20, analytics.maxCallVal) : analytics.maxCallVal, "call", state.scale);
          const selCls = state.selectedKey === ck ? " oh-selected" : "";
          const empCls = displayVal === "—" ? " oh-empty" : "";
          cellsHtml += `<td class="oh-cell oh-sep${selCls}${empCls}" data-cell-key="${esc(ck)}" style="background:${bg};">${esc(displayVal)}</td>`;
        }
        if (showPuts) {
          const pk = `${k}|${exp}|put`;
          const cell = analytics.cellMap.get(pk);
          const rawVal = !cell
            ? 0
            : state.metric === "volume"
              ? cell.volume
              : state.metric === "oi"
                ? cell.open_interest
                : state.metric === "vol_oi"
                  ? cell.volOi
                  : cell.gex;
          const displayVal = !cell || Math.abs(rawVal) < 1e-9
            ? "—"
            : state.metric === "gex"
              ? fmtUsdCompact(rawVal)
              : state.metric === "vol_oi"
                ? `${rawVal.toFixed(1)}x`
                : fmtNum(rawVal);
          const bg =
            state.metric === "gex"
              ? heatBg(rawVal, analytics.maxAbsGex, rawVal >= 0 ? "pos" : "neg", state.scale)
              : heatBg(rawVal, state.metric === "vol_oi" ? Math.min(20, analytics.maxPutVal) : analytics.maxPutVal, "put", state.scale);
          const selCls = state.selectedKey === pk ? " oh-selected" : "";
          const empCls = displayVal === "—" ? " oh-empty" : "";
          const sepCls = !showCalls ? " oh-sep" : "";
          cellsHtml += `<td class="oh-cell${sepCls}${selCls}${empCls}" data-cell-key="${esc(pk)}" style="background:${bg};">${esc(displayVal)}</td>`;
        }
      }
      bodyRowsHtml.push(`<tr>${cellsHtml}</tr>`);
    }

    const expHeadersTop = analytics.exps
      .map((e) => `<th class="oh-exp-h" colspan="${colSpanPerExp}">${esc(fmtExpShort(e))}</th>`)
      .join("");
    const expHeadersSub = analytics.exps
      .map(
        () =>
          `${showCalls ? `<th class="oh-sub-c">Calls</th>` : ""}${showPuts ? `<th class="oh-sub-p"${!showCalls ? ' style="border-left:1px solid var(--border-hairline,rgba(255,255,255,0.08));"' : ""}>Puts</th>` : ""}`
      )
      .join("");

    const provOptions = [
      { id: "auto", label: "Auto feed" },
      { id: "deribit", label: "Deribit Public (Free)" },
      { id: "okx", label: "OKX Public (Free)" },
      { id: "schwab", label: "Charles Schwab (BYO)" },
      { id: "tradier", label: "Tradier (BYO)" },
      { id: "alpaca", label: "Alpaca (BYO)" },
      { id: "delayed_commercial", label: "OPRA 15m Delayed" },
      { id: "sample", label: "Offline Sample" },
    ];

    container.innerHTML = `
      ${getStyles()}
      <div class="oh-wrap">
        <div class="oh-head">
          <div class="oh-title-row">
            <h1 class="oh-title">${esc(chain.symbol)} Options Heatmap</h1>
            <span class="oh-sub"><i class="oh-dot" style="background:${statusDotColor};"></i>${esc(feedSummary)}${state.loading ? " · Updating…" : ""}</span>
          </div>
          <div class="oh-actions">
            <input type="file" id="oh-import-file" accept=".csv,.json,text/csv,application/json" style="display:none;" />
            <button type="button" class="oh-btn" id="oh-btn-import">Import CSV/JSON</button>
            <button type="button" class="oh-btn" id="oh-btn-refresh">Refresh</button>
            <button type="button" class="oh-btn oh-btn-primary" id="oh-btn-pin"${isSample ? " disabled" : ""}>Pin levels to chart</button>
          </div>
        </div>

        <div class="oh-ticker-bar">
          <div class="oh-tickers">
            ${QUICK_TICKERS.map(
              (t) => `<button type="button" class="oh-tab${state.symbol === t ? " active" : ""}" data-oh-ticker="${esc(t)}">${esc(t)}</button>`
            ).join("")}
            <input type="text" class="oh-input" id="oh-sym-input" value="${esc(state.symbol)}" placeholder="Ticker…" aria-label="Options ticker" />
            <button type="button" class="oh-btn" id="oh-btn-go">Load</button>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <select class="oh-select" id="oh-provider-select" aria-label="Options feed provider">
              ${provOptions.map((o) => `<option value="${esc(o.id)}"${state.provider === o.id ? " selected" : ""}>${esc(o.label)}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="oh-gate-stage">
          ${
            isSample
              ? `
                <div class="oh-gate-overlay" id="oh-gate-overlay">
                  <div class="oh-gate-card">
                    <h2 class="oh-gate-title">${esc(isAirplaneGate ? "Airplane Mode is on" : `Connect free data for ${chain.symbol}`)}</h2>
                    <p class="oh-gate-copy">${
                      isAirplaneGate
                        ? "Turn off Airplane Mode for live crypto options, connect a free US feed, or import a local CSV/JSON options snapshot."
                        : `US equity options require a free personal feed key — Alpaca ($0, no deposit), Tradier Sandbox ($0, 15m delayed), or Charles Schwab ($0 with funded account).`
                    }</p>
                    <div class="oh-gate-actions">
                      ${
                        !isAirplaneGate
                          ? `<button type="button" class="oh-btn oh-btn-primary" id="oh-gate-connect">Connect free data</button>`
                          : ""
                      }
                      <button type="button" class="oh-btn" id="oh-gate-btc">View live BTC-USD (Free)</button>
                      <button type="button" class="oh-btn" id="oh-gate-import">Import CSV/JSON</button>
                    </div>
                  </div>
                </div>
              `
              : ""
          }
          <div class="${isSample ? "oh-blurred" : ""}"${isSample ? ' aria-hidden="true"' : ""}>
            <div class="oh-kpis">
              <div>
                <div class="oh-kpi-label">Call wall / Put wall</div>
                <div class="oh-kpi-val">
                  <span class="oh-pos">${esc(analytics.callWall !== null ? fmtStrike(analytics.callWall) : "—")}</span>
                  <span style="color:var(--text-muted,#52525B);margin:0 4px;">/</span>
                  <span class="oh-neg">${esc(analytics.putWall !== null ? fmtStrike(analytics.putWall) : "—")}</span>
                </div>
                <div class="oh-kpi-meta">${cwDist || pwDist ? `${cwDist ? `CW ${cwDist}` : ""}${cwDist && pwDist ? " · " : ""}${pwDist ? `PW ${pwDist}` : ""}` : "Top gamma/OI concentration"}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Net gamma exposure</div>
                <div class="oh-kpi-val ${analytics.totalNetGex >= 0 ? "oh-pos" : "oh-neg"}">${esc(fmtUsdCompact(analytics.totalNetGex))}</div>
                <div class="oh-kpi-meta">Zero-gamma flip ${esc(analytics.zeroGamma !== null ? fmtSpot(analytics.zeroGamma) : "—")}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Put / Call ratio & Max pain</div>
                <div class="oh-kpi-val">${esc(analytics.pcRatio > 0 ? analytics.pcRatio.toFixed(2) : "—")} <span class="oh-gold" style="font-size:14px;margin-left:6px;">${esc(analytics.maxPain !== null ? fmtStrike(analytics.maxPain) : "—")}</span></div>
                <div class="oh-kpi-meta">Top vol magnet ${esc(analytics.topVolumeStrike !== null ? fmtStrike(analytics.topVolumeStrike) : "—")}</div>
              </div>
            </div>

            <div class="oh-filters">
              <div class="oh-filter-group">
                ${[
                  ["volume", "Volume"],
                  ["oi", "Open interest"],
                  ["gex", "Net GEX"],
                  ["vol_oi", "Vol / OI"],
                ]
                  .map(([k, lbl]) => `<button type="button" class="oh-tab${state.metric === k ? " active" : ""}" data-oh-metric="${k}">${lbl}</button>`)
                  .join("")}
              </div>
              <div class="oh-filter-group">
                ${[
                  ["next", "Next"],
                  ["1w", "1W"],
                  ["1m", "1M"],
                  ["all", "All"],
                ]
                  .map(([k, lbl]) => `<button type="button" class="oh-tab${state.horizon === k ? " active" : ""}" data-oh-horizon="${k}">${lbl}</button>`)
                  .join("")}
              </div>
              <div class="oh-filter-group">
                ${[
                  ["both", "Calls & Puts"],
                  ["call", "Calls"],
                  ["put", "Puts"],
                ]
                  .map(([k, lbl]) => `<button type="button" class="oh-tab${state.side === k ? " active" : ""}" data-oh-side="${k}">${lbl}</button>`)
                  .join("")}
              </div>
              <div class="oh-filter-group">
                ${[
                  ["10", "±10"],
                  ["20", "±20"],
                  ["all", "All"],
                ]
                  .map(([k, lbl]) => `<button type="button" class="oh-tab${state.window === k ? " active" : ""}" data-oh-window="${k}">${lbl}</button>`)
                  .join("")}
                <button type="button" class="oh-tab${state.scale === "sqrt" ? " active" : ""}" data-oh-scale="sqrt" style="margin-left:6px;">Sqrt</button>
                <button type="button" class="oh-tab${state.scale === "linear" ? " active" : ""}" data-oh-scale="linear">Linear</button>
              </div>
            </div>

            ${renderInspector(analytics)}

            ${
              state.error
                ? `<div class="oh-notice" style="color:var(--neg,#CE6D51);">${esc(state.error)}</div>`
                : ""
            }

            <div class="oh-table-scroll">
              ${
                analytics.strikes.length && analytics.exps.length
                  ? `
                    <table class="oh-table">
                      <thead>
                        <tr>
                          <th class="oh-sticky" rowspan="2">Strike</th>
                          ${expHeadersTop}
                        </tr>
                        <tr>
                          ${expHeadersSub}
                        </tr>
                      </thead>
                      <tbody>
                        ${bodyRowsHtml.join("")}
                      </tbody>
                    </table>
                  `
                  : `<div class="oh-notice">No contracts match the current filters. Try switching to All strikes or All expirations.</div>`
              }
            </div>

            ${renderExpChart(analytics)}
          </div>
        </div>

        ${
          !isSample && chain.delayed_notice
            ? `<div class="oh-notice">${esc(chain.delayed_notice)}</div>`
            : ""
        }
      </div>
    `;

    bindEvents(analytics);
  }

  function bindEvents(analytics) {
    if (typeof container.querySelector !== "function") return;
    const on = (el, ev, fn) => {
      if (el && typeof el.addEventListener === "function") el.addEventListener(ev, fn);
    };

    container.querySelectorAll("[data-oh-ticker]").forEach((btn) => {
      on(btn, "click", () => {
        state.symbol = normSymbol(btn.getAttribute("data-oh-ticker"));
        state.selectedKey = "";
        loadChain();
      });
    });

    const symInput = container.querySelector("#oh-sym-input");
    const submitSym = () => {
      if (!symInput) return;
      const next = normSymbol(symInput.value);
      if (next) {
        state.symbol = next;
        state.selectedKey = "";
        loadChain();
      }
    };
    on(container.querySelector("#oh-btn-go"), "click", submitSym);
    on(symInput, "keydown", (ev) => {
      if (ev.key === "Enter") submitSym();
    });

    on(container.querySelector("#oh-provider-select"), "change", (ev) => {
      state.provider = String(ev.target.value || "auto");
      loadChain();
    });

    on(container.querySelector("#oh-btn-refresh"), "click", () => loadChain());

    on(container.querySelector("#oh-btn-pin"), "click", async () => {
      const sym = normSymbol(state.chain?.symbol || state.symbol);
      const payload = {
        symbol: sym,
        spot: analytics.spot,
        callWall: analytics.callWall,
        putWall: analytics.putWall,
        zeroGamma: analytics.zeroGamma,
        maxPain: analytics.maxPain,
        topVolumeStrike: analytics.topVolumeStrike,
        netGex: analytics.totalNetGex,
        pcRatio: analytics.pcRatio,
        providerLabel: state.chain?.provider_label || "",
        updatedAt: new Date().toISOString(),
      };
      if (typeof ctx.getSetting === "function" && typeof ctx.setSetting === "function") {
        const prevMap = ctx.getSetting("pinned_levels_by_symbol", {}) || {};
        const nextMap = { ...(typeof prevMap === "object" ? prevMap : {}), [sym]: payload };
        ctx.setSetting("pinned_levels_by_symbol", nextMap);
        ctx.setSetting("pinned_levels", payload);
      }
      if (typeof ctx.showToast === "function") {
        ctx.showToast(`Pinned ${sym} Call/Put Walls & GEX to chart`);
      }
      if (typeof ctx.openChart === "function") {
        await ctx.openChart({ symbol: sym, enableIndicator: "options-heatmap-gex" });
      }
    });

    const fileInput = container.querySelector("#oh-import-file");
    on(container.querySelector("#oh-btn-import"), "click", () => {
      if (fileInput) fileInput.click();
    });
    on(container.querySelector("#oh-gate-import"), "click", () => {
      if (fileInput) fileInput.click();
    });
    on(container.querySelector("#oh-gate-connect"), "click", async () => {
      if (typeof ctx.openConnections === "function") {
        await ctx.openConnections();
      } else if (typeof ctx.showToast === "function") {
        ctx.showToast("Open Plugins -> Connections -> Market Data to connect Alpaca, Tradier, or Schwab.");
      }
    });
    on(container.querySelector("#oh-gate-btc"), "click", () => {
      state.symbol = "BTC-USD";
      state.provider = "auto";
      state.selectedKey = "";
      loadChain();
    });
    on(fileInput, "change", () => {
      const file = fileInput?.files?.[0];
      if (!file || typeof FileReader === "undefined") return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state.chain = parseImportedSnapshotText(String(reader.result || ""), state.symbol);
          state.symbol = state.chain.symbol;
          state.error = "";
          state.selectedKey = "";
          if (typeof ctx.showToast === "function") {
            ctx.showToast(`Imported ${state.chain.contracts.length} contracts for ${state.chain.symbol}`);
          }
          render();
        } catch (err) {
          state.error = err instanceof Error ? err.message : "Could not parse imported options file.";
          render();
        }
      };
      reader.readAsText(file);
    });

    container.querySelectorAll("[data-oh-metric]").forEach((btn) => {
      on(btn, "click", () => {
        state.metric = btn.getAttribute("data-oh-metric") || "volume";
        render();
      });
    });
    container.querySelectorAll("[data-oh-horizon]").forEach((btn) => {
      on(btn, "click", () => {
        state.horizon = btn.getAttribute("data-oh-horizon") || "1m";
        render();
      });
    });
    container.querySelectorAll("[data-oh-side]").forEach((btn) => {
      on(btn, "click", () => {
        state.side = btn.getAttribute("data-oh-side") || "both";
        render();
      });
    });
    container.querySelectorAll("[data-oh-window]").forEach((btn) => {
      on(btn, "click", () => {
        state.window = btn.getAttribute("data-oh-window") || "10";
        render();
      });
    });
    container.querySelectorAll("[data-oh-scale]").forEach((btn) => {
      on(btn, "click", () => {
        state.scale = btn.getAttribute("data-oh-scale") || "sqrt";
        render();
      });
    });

    const inspectorEl = container.querySelector("#oh-inspector");
    container.querySelectorAll("[data-cell-key]").forEach((td) => {
      const updateHover = () => {
        const key = td.getAttribute("data-cell-key") || "";
        const c = analytics.cellMap.get(key);
        if (!c || !inspectorEl) return;
        const sideLabel = c.side === "call" ? "Call" : "Put";
        inspectorEl.innerHTML = `
          <span style="color:var(--text-primary,#F4F4F5);font-weight:600;">${esc(state.chain.symbol)} ${esc(fmtExpShort(c.expiration))} · ${esc(fmtStrike(c.strike))} ${sideLabel}</span>
          <span>Vol ${esc(fmtNum(c.volume))} · OI ${esc(fmtNum(c.open_interest))} · Vol/OI ${esc(c.volOi ? c.volOi.toFixed(2) + "x" : "—")} · IV ${esc(c.iv ? (c.iv * 100).toFixed(1) + "%" : "—")} · Δ ${esc(c.delta.toFixed(2))} · Γ ${esc(c.gamma.toFixed(5))} · GEX ${esc(fmtUsdCompact(c.gex))}</span>
        `;
      };
      on(td, "mouseenter", updateHover);
      on(td, "click", () => {
        state.selectedKey = td.getAttribute("data-cell-key") || "";
        render();
      });
    });
  }

  async function loadChain() {
    if (destroyed) return;
    const seq = ++loadSeq;
    state.loading = true;
    state.error = "";
    render();

    if (typeof ctx.getOptionsChain !== "function") {
      state.loading = false;
      state.chain = buildFallbackOfflineChain(state.symbol);
      render();
      return;
    }

    try {
      let spotHint = null;
      if (typeof ctx.getBars === "function") {
        try {
          const bars = await ctx.getBars({ symbol: state.symbol, limit: 5 });
          if (Array.isArray(bars) && bars.length) {
            const closePx = Number(bars[bars.length - 1]?.close || 0);
            if (Number.isFinite(closePx) && closePx > 0) spotHint = closePx;
          }
        } catch {
          /* optional spot hint */
        }
      }
      const res = await ctx.getOptionsChain({
        symbol: state.symbol,
        provider: state.provider,
        maxExpirations: 10,
        strikeCount: 44,
        ...(spotHint ? { spotHint } : {}),
      });
      if (destroyed || seq !== loadSeq) return;
      if (res && res.ok !== false && Array.isArray(res.contracts) && res.contracts.length) {
        state.chain = res;
        state.symbol = normSymbol(res.symbol || state.symbol);
        state.error = "";
      } else {
        state.chain = buildFallbackOfflineChain(state.symbol);
        state.error = res?.error ? String(res.error) : "";
      }
    } catch (err) {
      if (destroyed || seq !== loadSeq) return;
      state.chain = buildFallbackOfflineChain(state.symbol);
      state.error = err instanceof Error ? err.message : "Unable to load options chain.";
    } finally {
      if (!destroyed && seq === loadSeq) {
        state.loading = false;
        render();
      }
    }
  }

  let offSymbol = null;
  let offProviders = null;
  if (typeof ctx.onEvent === "function") {
    offSymbol = ctx.onEvent("symbol:changed", (detail) => {
      if (detail?.symbol) {
        const nextSym = normSymbol(detail.symbol);
        if (nextSym && nextSym !== state.symbol) {
          state.symbol = nextSym;
          state.selectedKey = "";
          loadChain();
        }
      }
    });
    offProviders = ctx.onEvent("providers:updated", () => {
      loadChain();
    });
  }

  // Render immediately for zero blank frames and headless SDK verification
  render();
  if (typeof ctx.getOptionsChain === "function") {
    loadChain();
  }

  return () => {
    destroyed = true;
    if (typeof offSymbol === "function") {
      try {
        offSymbol();
      } catch {
        /* ignore */
      }
    }
    if (typeof offProviders === "function") {
      try {
        offProviders();
      } catch {
        /* ignore */
      }
    }
  };
}
