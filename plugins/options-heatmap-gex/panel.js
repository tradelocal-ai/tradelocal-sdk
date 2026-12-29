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
  let s = String(raw || "").trim().toUpperCase().replace(/^\^/, "");
  if (!s) return "BTC-USD";
  if (s.startsWith("OPT:")) {
    const inst = s.slice(4);
    const mCrypto = inst.match(/^([A-Z0-9]+)-(?:\d{1,2}[A-Z]{3}\d{2}|USD(?:_UM)?-\d{6})-/);
    if (mCrypto) {
      s = mCrypto[1];
    } else {
      const mOcc = inst.match(/^([A-Z.]{1,6})\d{6}[CP]\d{8}$/);
      if (mOcc) s = mOcc[1];
      else s = inst.split("-")[0] || s;
    }
  }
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

const OPT_MONTH_CODE = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

function formatOptionInstrument(symbol, expIso, strike, side) {
  const und = normSymbol(symbol).replace(/-USD$/, "");
  const cp = String(side || "call").toLowerCase().startsWith("p") ? "P" : "C";
  const parts = String(expIso || "").slice(0, 10).split("-");
  if (["BTC", "ETH", "SOL"].includes(und) && parts.length === 3) {
    const yy = parts[0].slice(2);
    const mon = OPT_MONTH_CODE[Math.max(0, Number(parts[1]) - 1)] || "JAN";
    const dd = String(Number(parts[2]) || 1);
    const kStr = Math.abs(Number(strike) - Math.round(Number(strike))) < 1e-6 ? String(Math.round(Number(strike))) : String(strike);
    return `${und}-${dd}${mon}${yy}-${kStr}-${cp}`;
  }
  if (parts.length === 3) {
    const occK = String(Math.round(Number(strike || 0) * 1000)).padStart(8, "0");
    return `${und}${parts[0].slice(2)}${parts[1]}${parts[2]}${cp}${occK}`;
  }
  return `${und}-${strike}-${cp}`;
}

const BASIS_CASH_SPECS = {
  SPY: { cashSymbol: "SPY", futuresSymbol: "ES1!", nominalScale: 10.0, targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  SPX: { cashSymbol: "SPX", futuresSymbol: "ES1!", nominalScale: 1.0, targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  SPXW: { cashSymbol: "SPX", futuresSymbol: "ES1!", nominalScale: 1.0, targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  QQQ: { cashSymbol: "QQQ", futuresSymbol: "NQ1!", nominalScale: 40.0, targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  NDX: { cashSymbol: "NDX", futuresSymbol: "NQ1!", nominalScale: 1.0, targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
};

const BASIS_FUTURES_MAP = {
  ES: { group: "ES", futuresSymbol: "ES1!", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  "ES1!": { group: "ES", futuresSymbol: "ES1!", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  "ES=F": { group: "ES", futuresSymbol: "ES1!", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  MES: { group: "ES", futuresSymbol: "MES1!", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  "MES1!": { group: "ES", futuresSymbol: "MES1!", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  SP500: { group: "ES", futuresSymbol: "SP500", targets: ["ES1!", "ES", "ES=F", "MES", "MES1!", "SP500"] },
  NQ: { group: "NQ", futuresSymbol: "NQ1!", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  "NQ1!": { group: "NQ", futuresSymbol: "NQ1!", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  "NQ=F": { group: "NQ", futuresSymbol: "NQ1!", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  MNQ: { group: "NQ", futuresSymbol: "MNQ1!", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  "MNQ1!": { group: "NQ", futuresSymbol: "MNQ1!", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
  XYZ100: { group: "NQ", futuresSymbol: "XYZ100", targets: ["NQ1!", "NQ", "NQ=F", "MNQ", "MNQ1!", "XYZ100"] },
};

export function resolveBasisConfig(rawSymbol, spot = 0) {
  const sym = normSymbol(rawSymbol);
  const spotNum = Number(spot) || 0;
  if (BASIS_FUTURES_MAP[sym]) {
    const f = BASIS_FUTURES_MAP[sym];
    const cashSymbol =
      f.group === "ES"
        ? spotNum > 2500
          ? "SPX"
          : "SPY"
        : spotNum > 3000
          ? "NDX"
          : "QQQ";
    return {
      supported: true,
      isFuturesInput: true,
      cashSymbol,
      futuresSymbol: f.futuresSymbol,
      nominalScale: BASIS_CASH_SPECS[cashSymbol].nominalScale,
      targets: f.targets,
    };
  }
  if (BASIS_CASH_SPECS[sym]) {
    const c = BASIS_CASH_SPECS[sym];
    return {
      supported: true,
      isFuturesInput: false,
      cashSymbol: c.cashSymbol,
      futuresSymbol: c.futuresSymbol,
      nominalScale: c.nominalScale,
      targets: c.targets,
    };
  }
  return {
    supported: false,
    isFuturesInput: false,
    cashSymbol: sym,
    futuresSymbol: "",
    nominalScale: 1.0,
    targets: [],
  };
}

function normIvDecimal(raw) {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n > 3.0 ? n / 100 : n;
}

function dteDaysFromExp(expIso) {
  const ms = Date.parse(`${expIso}T20:00:00Z`);
  if (!Number.isFinite(ms)) return 7;
  return Math.max(0.25, (ms - Date.now()) / 86400000);
}

function round4(v) {
  return Number(Number(v).toFixed(4));
}

export function mapLevelCashToFutures(cashLevel, basis) {
  const lv = Number(cashLevel);
  if (!Number.isFinite(lv) || lv <= 0) return null;
  if (!basis || !basis.supported) return lv;
  const scale = Number(basis.scale_factor || 1);
  const spread = Number(basis.basis_spread || 0);
  return Number((lv * scale + spread).toFixed(2));
}

export function computeOptionsAnalytics(
  contracts,
  spot,
  symbol = "SPY",
  futuresSpot = null,
  manualOffset = 0,
  selectedExp = null
) {
  const list = Array.isArray(contracts) ? contracts : [];
  const validStrikes = list.map((c) => Number(c?.strike)).filter((k) => Number.isFinite(k) && k > 0).sort((a, b) => a - b);
  const refSpot =
    Number.isFinite(Number(spot)) && Number(spot) > 0
      ? Number(spot)
      : validStrikes.length
        ? validStrikes[Math.floor(validStrikes.length / 2)]
        : 0;

  const exps = Array.from(new Set(list.map((c) => String(c?.expiration || "").slice(0, 10)).filter(Boolean))).sort();
  const expDteMap = new Map();
  for (const exp of exps) {
    expDteMap.set(exp, dteDaysFromExp(exp));
  }

  let activeExp = "";
  if (selectedExp && exps.includes(selectedExp)) {
    activeExp = selectedExp;
  } else {
    activeExp = exps.find((e) => (expDteMap.get(e) || 0) >= 1) || exps[0] || "";
  }

  const sideOf = (c) => (String(c?.side ?? c?.type ?? "call").toLowerCase().startsWith("p") ? "put" : "call");

  // 1. IV Term Structure & Expected Move across expirations
  const iv_term_structure = [];
  for (const exp of exps) {
    const dte = expDteMap.get(exp) || 7;
    const expContracts = list.filter((c) => String(c?.expiration || "").slice(0, 10) === exp && Number(c?.strike) > 0);
    const sortedIv = expContracts
      .map((c) => ({ c, iv: normIvDecimal(c.iv), dist: Math.abs(Number(c.strike) - refSpot) }))
      .filter((x) => x.iv !== null && x.iv > 0)
      .sort((a, b) => a.dist - b.dist);
    const minD = sortedIv.length ? sortedIv[0].dist : 0;
    const atmBand = sortedIv.filter((x) => x.dist <= minD + Math.max(refSpot * 0.005, 1e-6));
    const withIv = atmBand.length ? atmBand.slice(0, 4) : sortedIv.slice(0, 4);

    let atmIv = 0;
    if (withIv.length && refSpot > 0) {
      const floorDist = Math.max(refSpot * 0.001, 1e-6);
      let wSum = 0;
      let ivSum = 0;
      for (const item of withIv) {
        const w = 1 / Math.max(item.dist, floorDist);
        wSum += w;
        ivSum += w * item.iv;
      }
      atmIv = wSum > 0 ? ivSum / wSum : 0;
    }

    // Nearest ATM straddle mid (including single-leg fallback 2 * mid)
    let straddleMid = 0;
    if (expContracts.length && refSpot > 0) {
      const midOf = (row) => {
        if (!row) return 0;
        const b = Number(row.bid);
        const a = Number(row.ask);
        if (Number.isFinite(b) && Number.isFinite(a) && b > 0 && a > 0) return (b + a) / 2;
        const l = Number(row.last);
        return Number.isFinite(l) && l > 0 ? l : 0;
      };
      const byStrikeExp = new Map();
      for (const c of expContracts) {
        const mid = midOf(c);
        if (mid <= 0) continue;
        const k = Number(c.strike);
        const rec = byStrikeExp.get(k) || {};
        rec[sideOf(c)] = mid;
        byStrikeExp.set(k, rec);
      }
      if (byStrikeExp.size > 0) {
        let bestK = -1;
        let bestDist = Infinity;
        let bestBoth = false;
        for (const [k, pair] of byStrikeExp.entries()) {
          const d = Math.abs(k - refSpot);
          const hasBoth = pair.call !== undefined && pair.put !== undefined;
          if (d < bestDist || (Math.abs(d - bestDist) < 1e-9 && hasBoth && !bestBoth)) {
            bestK = k;
            bestDist = d;
            bestBoth = hasBoth;
          }
        }
        const pair = byStrikeExp.get(bestK);
        if (pair) {
          if (pair.call !== undefined && pair.put !== undefined) straddleMid = pair.call + pair.put;
          else if (pair.call !== undefined) straddleMid = pair.call * 2;
          else if (pair.put !== undefined) straddleMid = pair.put * 2;
        }
      }
    }

    const moveUsd =
      atmIv > 0 && refSpot > 0
        ? refSpot * atmIv * Math.sqrt(dte / 365.25)
        : straddleMid > 0
          ? 0.85 * straddleMid
          : 0;
    const movePct = refSpot > 0 ? (moveUsd / refSpot) * 100 : 0;
    const upper = refSpot + moveUsd;
    const lower = Math.max(0, refSpot - moveUsd);

    const interpDelta = (wantSide, targetDelta) => {
      const pts = [];
      for (const c of expContracts) {
        if (sideOf(c) !== wantSide) continue;
        const iv = normIvDecimal(c.iv);
        if (iv === null) continue;
        let dVal = Number(c.delta);
        if (!Number.isFinite(dVal) || Math.abs(dVal) < 1e-6) {
          const k = Number(c.strike);
          if (refSpot > 0 && k > 0) {
            const tYr = Math.max(dte / 365.25, 1 / 3650);
            const st = Math.sqrt(tYr);
            const d1 = (Math.log(refSpot / k) + (0.045 + 0.5 * iv * iv) * tYr) / (iv * st);
            const cdf = 0.5 * (1 + erfApprox(d1 / Math.SQRT2));
            dVal = wantSide === "call" ? cdf : cdf - 1;
          }
        }
        if (!Number.isFinite(dVal)) continue;
        if (wantSide === "put" && dVal > 0) dVal = -dVal;
        if (Math.abs(dVal) < 0.02 || Math.abs(dVal) > 0.98) continue;
        pts.push({ d: dVal, iv });
      }
      if (!pts.length) return null;
      pts.sort((a, b) => a.d - b.d);
      for (let idx = 0; idx < pts.length - 1; idx += 1) {
        const p0 = pts[idx];
        const p1 = pts[idx + 1];
        if ((p0.d <= targetDelta && targetDelta <= p1.d) || (p1.d <= targetDelta && targetDelta <= p0.d)) {
          const sp = p1.d - p0.d;
          if (Math.abs(sp) < 1e-6) return (p0.iv + p1.iv) * 0.5;
          return p0.iv + ((targetDelta - p0.d) / sp) * (p1.iv - p0.iv);
        }
      }
      let best = pts[0];
      for (const p of pts) {
        if (Math.abs(p.d - targetDelta) < Math.abs(best.d - targetDelta)) best = p;
      }
      return Math.abs(best.d - targetDelta) <= 0.25 ? best.iv : null;
    };
    const iv25c = interpDelta("call", 0.25);
    const iv25p = interpDelta("put", -0.25);
    const rr25d = iv25c !== null && iv25p !== null ? Number(((iv25c - iv25p) * 100).toFixed(2)) : null;
    const bf25d = iv25c !== null && iv25p !== null && atmIv > 0 ? Number(((0.5 * (iv25c + iv25p) - atmIv) * 100).toFixed(2)) : null;

    iv_term_structure.push({
      expiration: exp,
      dte: Number(dte.toFixed(2)),
      atm_iv: round4(atmIv),
      expected_move_usd: round4(moveUsd),
      expected_move_pct: Number(movePct.toFixed(2)),
      upper_1sigma: round4(upper),
      lower_1sigma: round4(lower),
      straddle_mid: round4(straddleMid),
      iv_25c: iv25c !== null ? round4(iv25c) : null,
      iv_25p: iv25p !== null ? round4(iv25p) : null,
      rr_25d: rr25d,
      bf_25d: bf25d,
    });
  }

  // 2. IV Smile for activeExp
  const smileMap = new Map();
  let bestPut25 = null;
  let bestPut25Diff = Infinity;
  let bestCall25 = null;
  let bestCall25Diff = Infinity;

  if (activeExp) {
    const loBound = refSpot > 0 ? refSpot * 0.65 : 0;
    const hiBound = refSpot > 0 ? refSpot * 1.35 : Infinity;
    for (const c of list) {
      if (String(c?.expiration || "").slice(0, 10) !== activeExp) continue;
      const k = Number(c?.strike);
      if (!Number.isFinite(k) || k <= 0 || k < loBound || k > hiBound) continue;
      const iv = normIvDecimal(c.iv);
      if (iv === null) continue;
      const isPut = sideOf(c) === "put";
      if (!smileMap.has(k)) {
        smileMap.set(k, {
          strike: k,
          moneyness_pct: refSpot > 0 ? Number((((k - refSpot) / refSpot) * 100).toFixed(2)) : 0,
          call_iv: null,
          put_iv: null,
          mid_iv: null,
        });
      }
      const entry = smileMap.get(k);
      if (isPut) entry.put_iv = round4(iv);
      else entry.call_iv = round4(iv);

      const delta = Number(c.delta);
      if (Number.isFinite(delta) && delta !== 0) {
        if (isPut) {
          const dDiff = Math.abs(delta - -0.25);
          if (dDiff < bestPut25Diff) {
            bestPut25Diff = dDiff;
            bestPut25 = iv;
          }
        } else {
          const dDiff = Math.abs(delta - 0.25);
          if (dDiff < bestCall25Diff) {
            bestCall25Diff = dDiff;
            bestCall25 = iv;
          }
        }
      }
    }
  }

  const iv_smile = Array.from(smileMap.values())
    .sort((a, b) => a.strike - b.strike)
    .map((row) => {
      const vals = [row.call_iv, row.put_iv].filter((v) => v !== null);
      const mid = vals.length ? vals.reduce((acc, v) => acc + v, 0) / vals.length : null;
      return {
        ...row,
        mid_iv: mid !== null ? round4(mid) : null,
      };
    });

  // Fallback 25D skew via ~95% / ~105% moneyness if deltas were absent
  if ((bestPut25 === null || bestCall25 === null) && iv_smile.length >= 3 && refSpot > 0) {
    let nearPut = null;
    let nearPutDist = Infinity;
    let nearCall = null;
    let nearCallDist = Infinity;
    for (const row of iv_smile) {
      if (row.put_iv !== null) {
        const d = Math.abs(row.moneyness_pct - -5);
        if (d < nearPutDist) {
          nearPutDist = d;
          nearPut = row.put_iv;
        }
      }
      if (row.call_iv !== null) {
        const d = Math.abs(row.moneyness_pct - 5);
        if (d < nearCallDist) {
          nearCallDist = d;
          nearCall = row.call_iv;
        }
      }
    }
    if (bestPut25 === null) bestPut25 = nearPut;
    if (bestCall25 === null) bestCall25 = nearCall;
  }

  const skew_25d_pct =
    bestPut25 !== null && bestCall25 !== null ? Number(((bestPut25 - bestCall25) * 100).toFixed(2)) : null;

  // 3. Expected Move summary for activeExp
  const activeTerm = iv_term_structure.find((t) => t.expiration === activeExp) || iv_term_structure[0] || null;
  const expected_move = activeTerm
    ? {
        expiration: activeTerm.expiration,
        dte: activeTerm.dte,
        spot: round4(refSpot),
        atm_iv: activeTerm.atm_iv,
        move_usd: activeTerm.expected_move_usd,
        move_pct: activeTerm.expected_move_pct,
        upper_1sigma: activeTerm.upper_1sigma,
        lower_1sigma: activeTerm.lower_1sigma,
        straddle_mid: activeTerm.straddle_mid,
      }
    : null;

  // 4. Basis Mapping (SPX/SPY -> ES1!, NDX/QQQ -> NQ1!)
  const cfg = resolveBasisConfig(symbol, refSpot);
  const manualNum = Number.isFinite(Number(manualOffset)) ? Number(manualOffset) : 0;
  const futNum = Number.isFinite(Number(futuresSpot)) && Number(futuresSpot) > 0 ? Number(futuresSpot) : null;
  let basis_mapping = {
    supported: false,
    cash_symbol: cfg.cashSymbol,
    futures_symbol: cfg.futuresSymbol || null,
    scale_factor: 1.0,
    cash_spot: round4(refSpot),
    futures_spot: futNum !== null ? round4(futNum) : null,
    basis_spread: round4(manualNum),
    effective_ratio: 1.0,
    manual_basis_offset: round4(manualNum),
    targets: [],
  };
  if (cfg.supported) {
    const scale = cfg.nominalScale;
    let spread = manualNum;
    let effRatio = scale;
    if (futNum !== null && refSpot > 0) {
      spread = futNum - refSpot * scale + manualNum;
      effRatio = (futNum + manualNum) / refSpot;
    }
    basis_mapping = {
      supported: true,
      cash_symbol: cfg.cashSymbol,
      futures_symbol: cfg.futuresSymbol,
      scale_factor: Number(scale.toFixed(6)),
      cash_spot: round4(refSpot),
      futures_spot: futNum !== null ? round4(futNum) : null,
      basis_spread: round4(spread),
      effective_ratio: Number(effRatio.toFixed(6)),
      manual_basis_offset: round4(manualNum),
      targets: cfg.targets,
    };
  }

  const skew_term_structure = iv_term_structure.map((t) => ({
    expiration: t.expiration,
    dte: t.dte,
    atm_iv: t.atm_iv,
    iv_25c: t.iv_25c ?? null,
    iv_25p: t.iv_25p ?? null,
    rr_25d: t.rr_25d ?? null,
    bf_25d: t.bf_25d ?? null,
  }));

  return {
    active_expiration: activeExp,
    skew_25d_pct,
    iv_25c: activeTerm?.iv_25c ?? (bestCall25 !== null ? round4(bestCall25) : null),
    iv_25p: activeTerm?.iv_25p ?? (bestPut25 !== null ? round4(bestPut25) : null),
    skew_25d_rr:
      activeTerm?.rr_25d ??
      (bestCall25 !== null && bestPut25 !== null ? Number(((bestCall25 - bestPut25) * 100).toFixed(2)) : null),
    butterfly_25d:
      activeTerm?.bf_25d ??
      (bestCall25 !== null && bestPut25 !== null && activeTerm?.atm_iv > 0
        ? Number(((0.5 * (bestCall25 + bestPut25) - activeTerm.atm_iv) * 100).toFixed(2))
        : null),
    skew_term_structure,
    iv_smile,
    iv_term_structure,
    expected_move,
    basis_mapping,
  };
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
      const baseIv = isCrypto ? 0.58 : 0.16;
      const termMult = 0.94 + 0.028 * ei;
      const smileBump = 0.022 * Math.abs(i);
      const callIv = Number(Math.max(0.06, baseIv * termMult * (1 + smileBump - (i > 0 ? 0.012 : 0))).toFixed(4));
      const putIv = Number(Math.max(0.06, baseIv * termMult * (1 + smileBump + (i < 0 ? 0.032 : 0.008))).toFixed(4));
      const g = bsGamma(spot, k, expIso, (callIv + putIv) / 2);
      const tYr = Math.max(1 / 3650, (ei + 1) * 3 / 365.25);
      const cTime = spot * callIv * Math.sqrt(tYr) * 0.4 * Math.exp(-0.5 * (i / 5) ** 2);
      const pTime = spot * putIv * Math.sqrt(tYr) * 0.4 * Math.exp(-0.5 * (i / 5) ** 2);
      const cMid = Math.max(0.05, Number((Math.max(0, spot - k) + cTime).toFixed(2)));
      const pMid = Math.max(0.05, Number((Math.max(0, k - spot) + pTime).toFixed(2)));
      contracts.push({
        expiration: expIso,
        strike: k,
        side: "call",
        volume: Math.round(scale * decay * (0.2 + bell) * cw),
        open_interest: Math.round(scale * 0.95 * (0.25 + bell) * cw),
        iv: callIv,
        delta: Number((0.5 * (1 + erfApprox(((spot - k) / (spot * callIv * 0.35)) / Math.SQRT2))).toFixed(4)),
        gamma: Number(g.toFixed(8)),
        bid: Number(Math.max(0.01, cMid * 0.97).toFixed(2)),
        ask: Number((cMid * 1.03).toFixed(2)),
        last: cMid,
      });
      contracts.push({
        expiration: expIso,
        strike: k,
        side: "put",
        volume: Math.round(scale * decay * (0.2 + bell) * pw),
        open_interest: Math.round(scale * 0.88 * (0.25 + bell) * pw),
        iv: putIv,
        delta: Number((0.5 * (1 + erfApprox(((spot - k) / (spot * putIv * 0.35)) / Math.SQRT2)) - 1).toFixed(4)),
        gamma: Number(g.toFixed(8)),
        bid: Number(Math.max(0.01, pMid * 0.97).toFixed(2)),
        ask: Number((pMid * 1.03).toFixed(2)),
        last: pMid,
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
  const optionsAnalytics = computeOptionsAnalytics(
    contracts,
    spot,
    chain?.symbol || filters.symbol || "SPY",
    filters.futuresSpot ?? null,
    filters.manualBasisOffset ?? 0,
    filters.selectedExp || null
  );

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
    strikeOi: strikeRows.map((r) => ({
      strike: r.strike,
      callOi: Math.round(r.callOi),
      putOi: Math.round(r.putOi),
    })),
    optionsAnalytics,
  };
}

function isLightThemeActive() {
  try {
    const root = typeof document !== "undefined" ? document.documentElement : null;
    if (!root) return false;
    if (root.getAttribute?.("data-theme") === "tradelocal-light") return true;
    const cs = root.style?.colorScheme || "";
    return cs.toLowerCase().includes("light") && !cs.toLowerCase().startsWith("dark");
  } catch {
    return false;
  }
}

function heatBg(val, maxVal, colorType, scaleMode) {
  const a = Math.abs(num(val, 0));
  if (!(a > 0 && maxVal > 0)) return "transparent";
  const raw = Math.min(1, a / maxVal);
  const norm = scaleMode === "linear" ? raw : Math.sqrt(raw);
  const light = isLightThemeActive();
  const alpha = (light ? 0.08 + norm * 0.30 : 0.08 + norm * 0.56).toFixed(3);
  if (colorType === "call") return light ? `rgba(29, 78, 216, ${alpha})` : `rgba(59, 130, 246, ${alpha})`;
  if (colorType === "put") return light ? `rgba(141, 58, 33, ${alpha})` : `rgba(206, 109, 81, ${alpha})`;
  if (colorType === "pos") return light ? `rgba(47, 97, 52, ${alpha})` : `rgba(106, 176, 112, ${alpha})`;
  return light ? `rgba(141, 58, 33, ${alpha})` : `rgba(206, 109, 81, ${alpha})`;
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
  const initialChartSym = normSymbol(activeChartSym);
  const initBasisCfg = resolveBasisConfig(initialChartSym);
  const initialChainSym = initBasisCfg.isFuturesInput ? initBasisCfg.cashSymbol : (initialChartSym || "BTC-USD");

  const state = {
    chartSymbol: initialChartSym || "BTC-USD",
    symbol: initialChainSym,
    provider: "auto",
    viewMode: "heatmap", // "heatmap" | "smile" | "term"
    selectedExp: "",
    metric: "volume", // "volume" | "oi" | "gex" | "vol_oi"
    horizon: "1m", // "next" | "1w" | "1m" | "all"
    side: "both", // "both" | "call" | "put"
    window: "10", // "10" | "20" | "all"
    scale: "sqrt", // "sqrt" | "linear"
    basisMappingEnabled: initBasisCfg.isFuturesInput,
    futuresTarget: initBasisCfg.supported ? initBasisCfg.futuresSymbol : "ES1!",
    futuresSpot: null,
    manualBasisOffset: 0,
    smileHoverIdx: null,
    termHoverIdx: null,
    loading: false,
    error: "",
    chain: buildFallbackOfflineChain(initialChainSym),
    selectedKey: "",
    tapeLoading: false,
    tapeError: "",
    tapeMinUsd: 0,
    tapeData: null,
    screenerSortCol: "vol_oi",
    screenerSortDir: "desc",
    screenerSide: "both",
    screenerDte: "all",
    screenerDelta: "all",
    screenerMinOi: 0,
    screenerMaxSpread: 0,
  };

  function getStyles() {
    return `
      <style>
        .oh-wrap {
          --oh-call-ink: #60A5FA;
          --oh-sky-ink: #38BDF8;
          --oh-call-fill: #3B82F6;
          --oh-put-ink: var(--status-error-ink, var(--neg, #CE6D51));
          --oh-pos-ink: var(--status-success-ink, var(--pos, #6AB070));
          --oh-gold-ink: var(--brand-gold, var(--accent, var(--accent-primary, #E5C983)));
          --oh-spot-bg: rgba(229, 201, 131, 0.12);
          --oh-spot-border: rgba(229, 201, 131, 0.55);
          --oh-term-area: rgba(56, 189, 248, 0.10);
          font-family: var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif);
          color: var(--text-primary, #F4F4F5);
          background: var(--bg-canvas, #09090B);
          padding: 20px 24px 28px;
          min-height: 100%;
          max-width: 100%;
          overflow-x: hidden;
          box-sizing: border-box;
        }
        :root[data-theme="tradelocal-light"] .oh-wrap,
        :root[style*="color-scheme: light"] .oh-wrap {
          --oh-call-ink: #1D4ED8;
          --oh-sky-ink: #0369A1;
          --oh-call-fill: #1D4ED8;
          --oh-put-ink: var(--status-error-ink, #8D3A21);
          --oh-pos-ink: var(--status-success-ink, #2F6134);
          --oh-gold-ink: var(--brand-gold, #8C6112);
          --oh-spot-bg: rgba(140, 97, 18, 0.11);
          --oh-spot-border: rgba(140, 97, 18, 0.50);
          --oh-term-area: rgba(3, 105, 161, 0.10);
        }
        .oh-head {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 14px;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        .oh-title-row {
          display: flex;
          align-items: baseline;
          gap: 12px;
          flex-wrap: wrap;
          min-width: 0;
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
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.20));
          background: transparent;
          color: var(--text-primary, #F4F4F5);
          cursor: pointer;
          transition: background 120ms ease;
        }
        .oh-btn:hover { background: var(--bg-hover, rgba(148,163,184,0.10)); }
        .oh-btn-primary {
          background: var(--accent-primary, var(--accent, var(--brand-gold, #E5C983)));
          color: var(--accent-primary-ink, #09090B);
          border-color: transparent;
          font-weight: 600;
        }
        .oh-btn-primary:hover { filter: brightness(0.95); background: var(--accent-primary, var(--accent, var(--brand-gold, #E5C983))); }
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
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.20));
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
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        .oh-tickers {
          display: flex;
          align-items: center;
          gap: 4px;
          flex-wrap: wrap;
          min-width: 0;
        }
        .oh-subview-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 8px 0 0;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        .oh-subview-tabs {
          display: flex;
          align-items: center;
          gap: 16px;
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
        .oh-tab:hover { color: var(--text-primary, #F4F4F5); background: var(--bg-hover, rgba(148,163,184,0.08)); border-radius: 4px 4px 0 0; }
        .oh-tab.active {
          color: var(--text-primary, #F4F4F5);
          border-bottom-color: var(--brand-gold, var(--accent, var(--accent-primary, #E5C983)));
        }
        .oh-basis-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px 16px;
          padding: 10px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
          font-size: 12px;
        }
        .oh-basis-readout {
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          color: var(--text-primary, #F4F4F5);
        }
        .oh-basis-controls {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .oh-basis-label {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: var(--text-secondary, #A1A1AA);
          font-size: 11px;
        }
        .oh-input {
          font-family: var(--font-mono, ui-monospace, monospace);
          font-size: 12px;
          width: 96px;
          padding: 5px 8px;
          border-radius: 6px;
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.22));
          background: transparent;
          color: var(--text-primary, #F4F4F5);
          text-transform: uppercase;
        }
        .oh-input-num {
          width: 78px;
          text-transform: none;
          font-variant-numeric: tabular-nums;
        }
        .oh-select {
          font-family: inherit;
          font-size: 12px;
          padding: 5px 8px;
          border-radius: 6px;
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.22));
          background: var(--bg-canvas, #09090B);
          color: var(--text-primary, #F4F4F5);
        }
        .oh-kpis {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
          padding: 16px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        @media (max-width: 960px) {
          .oh-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
        }
        @media (max-width: 640px) {
          .oh-wrap { padding: 14px 12px 24px; }
          .oh-kpis { grid-template-columns: 1fr; gap: 10px; }
          .oh-subview-tabs {
            flex-wrap: nowrap;
            overflow-x: auto;
            max-width: 100%;
            gap: 8px;
            scrollbar-width: none;
          }
          .oh-subview-tabs::-webkit-scrollbar { display: none; }
          .oh-tab { white-space: nowrap; flex-shrink: 0; }
          .oh-select { max-width: 100%; }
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
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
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
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.12));
        }
        .oh-table-scroll {
          max-width: 100%;
          overflow-x: auto;
          margin-top: 8px;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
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
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.08));
        }
        .oh-table thead th {
          color: var(--text-secondary, #A1A1AA);
          font-weight: 500;
          background: var(--bg-canvas, #09090B);
        }
        .oh-table th.oh-exp-h {
          text-align: center;
          border-left: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
          color: var(--text-primary, #F4F4F5);
        }
        .oh-table th.oh-sub-c { color: var(--oh-call-ink); border-left: 1px solid var(--border-hairline, rgba(148,163,184,0.16)); font-size: 10px; }
        .oh-table th.oh-sub-p { color: var(--oh-put-ink); font-size: 10px; }
        .oh-table th.oh-sticky, .oh-table td.oh-sticky {
          position: sticky;
          left: 0;
          z-index: 2;
          background: var(--bg-canvas, #09090B);
          text-align: left;
          padding-right: 12px;
          border-right: 1px solid var(--border-hairline, rgba(148,163,184,0.18));
          font-weight: 600;
        }
        .oh-table td.oh-cell {
          cursor: pointer;
          border-left: 1px solid var(--border-hairline, rgba(148,163,184,0.06));
          color: var(--text-primary, #F4F4F5);
        }
        .oh-table td.oh-cell.oh-sep {
          border-left: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        .oh-table td.oh-cell.oh-empty {
          color: var(--text-muted, #71717A);
        }
        .oh-table td.oh-cell:hover, .oh-table td.oh-cell.oh-selected {
          outline: 1px solid var(--accent, var(--accent-primary, #E5C983));
          outline-offset: -1px;
        }
        .oh-spot-row td {
          padding: 4px 8px;
          background: var(--oh-spot-bg);
          border-top: 1px solid var(--oh-spot-border);
          border-bottom: 1px solid var(--oh-spot-border);
          color: var(--oh-gold-ink);
          text-align: left;
          font-weight: 600;
          font-size: 11px;
        }
        .oh-wall-tag {
          margin-left: 6px;
          font-size: 10px;
          font-weight: 500;
        }
        .oh-pos { color: var(--oh-pos-ink); }
        .oh-neg { color: var(--oh-put-ink); }
        .oh-gold { color: var(--oh-gold-ink); }
        .oh-sky { color: var(--oh-sky-ink); }
        .oh-call { color: var(--oh-call-ink); }
        .oh-exp-section {
          padding-top: 18px;
        }
        .oh-exp-head {
          display: flex;
          flex-wrap: wrap;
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
          flex-wrap: wrap;
          gap: 12px;
          font-size: 11px;
          color: var(--text-secondary, #A1A1AA);
        }
        .oh-dot {
          display: inline-block;
          width: 6px;
          height: 6px;
          border-radius: 50%;
          margin-right: 5px;
        }
        .oh-svg-wrap {
          width: 100%;
          max-width: 100%;
          overflow: hidden;
          padding: 8px 0;
        }
        .oh-svg-wrap svg {
          display: block;
          width: 100%;
          height: auto;
          max-width: 100%;
        }
        .oh-term-row { cursor: pointer; }
        .oh-term-row:hover { background: var(--bg-hover, rgba(148,163,184,0.08)); }
        .oh-term-row.active td { color: var(--oh-gold-ink); font-weight: 600; }
        .oh-notice {
          margin-top: 14px;
          font-size: 12px;
          color: var(--text-secondary, #A1A1AA);
          line-height: 1.5;
        }
        .oh-flow-bar {
          display: flex;
          width: 100%;
          height: 6px;
          border-radius: 3px;
          overflow: hidden;
          background: var(--border-hairline, rgba(148,163,184,0.18));
          margin: 8px 0 12px;
        }
        .oh-sort-th { cursor: pointer; user-select: none; }
        .oh-sort-th:hover { color: var(--text-primary, #F4F4F5); }
        .oh-mini-btn {
          padding: 3px 8px;
          font-size: 11px;
          border-radius: 4px;
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.22));
          background: transparent;
          color: var(--text-primary, #F4F4F5);
          cursor: pointer;
          white-space: nowrap;
        }
        .oh-mini-btn:hover { border-color: var(--oh-gold-ink); color: var(--oh-gold-ink); }
      </style>
    `;
  }

  function mapValIfBasis(v, oa) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
    if (state.basisMappingEnabled && oa?.basis_mapping?.supported) {
      return mapLevelCashToFutures(Number(v), oa.basis_mapping);
    }
    return Number(v);
  }

  function renderBasisBar(oa) {
    const bm = oa?.basis_mapping;
    if (!bm || !bm.supported) return "";
    const spreadTotal = Number(bm.basis_spread || 0);
    const spreadSign = spreadTotal >= 0 ? "+" : "";
    const futDisplay =
      bm.cash_spot > 0
        ? Number((bm.cash_spot * bm.scale_factor + spreadTotal).toFixed(2))
        : bm.futures_spot;
    const toggleLabel = state.basisMappingEnabled
      ? `Mapped to ${bm.futures_symbol} · Show Cash`
      : `Map → ${bm.futures_symbol}`;

    return `
      <div class="oh-basis-bar" id="oh-basis-bar">
        <div class="oh-basis-readout" id="oh-basis-readout">
          Cash ${esc(bm.cash_symbol)} ${esc(fmtSpot(bm.cash_spot))} → ${esc(bm.futures_symbol)} ${esc(futDisplay ? fmtSpot(futDisplay) : "—")} · Spread ${esc(`${spreadSign}${spreadTotal.toFixed(2)}`)} (×${esc(bm.scale_factor.toFixed(2))})
        </div>
        <div class="oh-basis-controls">
          <label class="oh-basis-label" for="oh-basis-offset">
            Manual Spread
            <input type="number" step="0.25" class="oh-input oh-input-num" id="oh-basis-offset" value="${esc(state.manualBasisOffset)}" aria-label="Manual basis spread offset" />
          </label>
          <button type="button" class="oh-btn${state.basisMappingEnabled ? " oh-btn-primary" : ""}" id="oh-btn-basis-toggle">${esc(toggleLabel)}</button>
        </div>
      </div>
    `;
  }

  function renderSmileView(analytics) {
    const oa = analytics.optionsAnalytics;
    const smile = oa.iv_smile || [];
    const exps = Array.from(new Set((state.chain?.contracts || []).map((c) => c.expiration).filter(Boolean))).sort();
    const activeExp = oa.active_expiration || exps[0] || "";
    const skewTxt =
      oa.skew_25d_pct !== null
        ? `${oa.skew_25d_pct >= 0 ? "+" : ""}${oa.skew_25d_pct.toFixed(2)}%`
        : "—";

    const expSelectHtml = exps.length
      ? `
        <select class="oh-select" id="oh-smile-exp" aria-label="IV Smile expiration">
          ${exps.map((e) => `<option value="${esc(e)}"${e === activeExp ? " selected" : ""}>${esc(fmtExpShort(e))} (${esc(e)})</option>`).join("")}
        </select>
      `
      : "";

    if (!smile.length) {
      return `
        <div class="oh-exp-section">
          <div class="oh-exp-head">
            <div class="oh-exp-title">IV Smile Curve</div>
            <div class="oh-legend">${expSelectHtml}</div>
          </div>
          <div class="oh-notice">No implied volatility quotes available for ${esc(activeExp || state.symbol)}.</div>
        </div>
      `;
    }

    const W = 680;
    const H = 240;
    const padL = 44;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allIvs = smile.flatMap((r) => [r.call_iv, r.put_iv, r.mid_iv].filter((v) => v !== null && v > 0));
    const minIvRaw = Math.min(...allIvs);
    const maxIvRaw = Math.max(...allIvs);
    const spanIv = Math.max(0.02, maxIvRaw - minIvRaw);
    const yMin = Math.max(0, minIvRaw - spanIv * 0.15);
    const yMax = maxIvRaw + spanIv * 0.15;

    const minK = smile[0].strike;
    const maxK = smile[smile.length - 1].strike;
    const kSpan = Math.max(1e-6, maxK - minK);

    const xOf = (k) => (smile.length === 1 ? padL + plotW / 2 : padL + ((k - minK) / kSpan) * plotW);
    const yOf = (iv) => padT + plotH * (1 - (iv - yMin) / Math.max(1e-6, yMax - yMin));

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const ivVal = yMin + f * (yMax - yMin);
      const y = yOf(ivVal).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-hairline, rgba(148,163,184,0.16))" stroke-width="1" />
        <text x="${padL - 6}" y="${(Number(y) + 3).toFixed(1)}" text-anchor="end" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${(ivVal * 100).toFixed(1)}%</text>
      `;
    }).join("");

    const spotLine =
      analytics.spot > 0 && analytics.spot >= minK && analytics.spot <= maxK
        ? `<line x1="${xOf(analytics.spot).toFixed(1)}" y1="${padT}" x2="${xOf(analytics.spot).toFixed(1)}" y2="${padT + plotH}" stroke="var(--oh-gold-ink)" stroke-width="1" stroke-dasharray="4 3" opacity="0.7" />
           <text x="${xOf(analytics.spot).toFixed(1)}" y="${padT + 10}" text-anchor="middle" fill="var(--oh-gold-ink)" font-size="9.5" font-family="ui-monospace, monospace">Spot</text>`
        : "";

    const buildPath = (key) => {
      const pts = smile
        .filter((r) => r[key] !== null && r[key] > 0)
        .map((r) => `${xOf(r.strike).toFixed(1)},${yOf(r[key]).toFixed(1)}`);
      return pts.length >= 2 ? pts.join(" ") : "";
    };
    const callPts = buildPath("call_iv");
    const putPts = buildPath("put_iv");
    const midPts = buildPath("mid_iv");

    const xLabelStep = Math.max(1, Math.ceil(smile.length / 6));
    const xTicks = smile
      .filter((_, idx) => idx % xLabelStep === 0 || idx === smile.length - 1)
      .map((r) => {
        const x = xOf(r.strike).toFixed(1);
        return `<text x="${x}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${esc(fmtStrike(r.strike))}</text>`;
      })
      .join("");

    const hoverRow =
      state.smileHoverIdx !== null && smile[state.smileHoverIdx]
        ? smile[state.smileHoverIdx]
        : smile.reduce((best, r) => (Math.abs(r.moneyness_pct) < Math.abs(best.moneyness_pct) ? r : best), smile[0]);

    const dots = smile
      .map((r, idx) => {
        const x = xOf(r.strike).toFixed(1);
        const yMid = r.mid_iv !== null ? yOf(r.mid_iv).toFixed(1) : null;
        return `
          ${yMid !== null ? `<circle cx="${x}" cy="${yMid}" r="3" fill="var(--oh-gold-ink)" />` : ""}
          <circle cx="${x}" cy="${yMid !== null ? yMid : padT + plotH / 2}" r="11" fill="transparent" data-smile-idx="${idx}" style="cursor:pointer;" />
        `;
      })
      .join("");

    const smileReadoutText = `${fmtStrike(hoverRow.strike)} (${hoverRow.moneyness_pct >= 0 ? "+" : ""}${hoverRow.moneyness_pct.toFixed(1)}%) · Call ${hoverRow.call_iv !== null ? (hoverRow.call_iv * 100).toFixed(1) + "%" : "—"} · Put ${hoverRow.put_iv !== null ? (hoverRow.put_iv * 100).toFixed(1) + "%" : "—"} · Mid ${hoverRow.mid_iv !== null ? (hoverRow.mid_iv * 100).toFixed(1) + "%" : "—"}`;

    const rrTxt = oa.skew_25d_rr !== null && oa.skew_25d_rr !== undefined ? `${oa.skew_25d_rr >= 0 ? "+" : ""}${oa.skew_25d_rr.toFixed(2)}` : "—";
    const bfTxt = oa.butterfly_25d !== null && oa.butterfly_25d !== undefined ? `${oa.butterfly_25d >= 0 ? "+" : ""}${oa.butterfly_25d.toFixed(2)}` : "—";
    return `
      <div class="oh-exp-section">
        <div class="oh-exp-head">
          <div class="oh-exp-title">IV Smile · ${esc(fmtExpShort(activeExp))}</div>
          <div class="oh-legend">
            <span><i class="oh-dot" style="background:var(--oh-call-fill);"></i>Call IV</span>
            <span><i class="oh-dot" style="background:var(--oh-put-ink);"></i>Put IV</span>
            <span><i class="oh-dot" style="background:var(--oh-gold-ink);"></i>Mid IV</span>
            <span>25Δ RR: <strong class="oh-gold">${esc(rrTxt)}</strong></span>
            <span>25Δ BF: <strong class="oh-sky">${esc(bfTxt)}</strong></span>
            <span>Put - Call: <strong class="oh-gold">${esc(skewTxt)}</strong></span>
            ${expSelectHtml}
          </div>
        </div>
        <div class="oh-inspector" id="oh-smile-readout">
          <span>${esc(smileReadoutText)}</span>
          <span>${esc(smile.length)} strikes · [${esc(fmtStrike(minK))} – ${esc(fmtStrike(maxK))}]</span>
        </div>
        <div class="oh-svg-wrap">
          <svg id="oh-smile-svg" viewBox="0 0 ${W} ${H}" width="100%" aria-label="Implied Volatility Smile Curve">
            ${yTicks}
            ${spotLine}
            ${callPts ? `<polyline fill="none" stroke="var(--oh-call-fill)" stroke-width="2" points="${callPts}" />` : ""}
            ${putPts ? `<polyline fill="none" stroke="var(--oh-put-ink)" stroke-width="2" points="${putPts}" />` : ""}
            ${midPts ? `<polyline fill="none" stroke="var(--oh-gold-ink)" stroke-width="1.6" stroke-dasharray="4 3" points="${midPts}" />` : ""}
            ${xTicks}
            ${dots}
          </svg>
        </div>
        <div class="oh-table-scroll">
          <table class="oh-table">
            <thead>
              <tr>
                <th class="oh-sticky">Strike</th>
                <th>Moneyness</th>
                <th>Call IV</th>
                <th>Put IV</th>
                <th>Mid IV</th>
              </tr>
            </thead>
            <tbody>
              ${smile
                .map(
                  (r) => `
                <tr>
                  <td class="oh-sticky">${esc(fmtStrike(r.strike))}</td>
                  <td>${esc(`${r.moneyness_pct >= 0 ? "+" : ""}${r.moneyness_pct.toFixed(2)}%`)}</td>
                  <td class="oh-call">${esc(r.call_iv !== null ? `${(r.call_iv * 100).toFixed(2)}%` : "—")}</td>
                  <td class="oh-neg">${esc(r.put_iv !== null ? `${(r.put_iv * 100).toFixed(2)}%` : "—")}</td>
                  <td class="oh-gold">${esc(r.mid_iv !== null ? `${(r.mid_iv * 100).toFixed(2)}%` : "—")}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderTermView(analytics) {
    const oa = analytics.optionsAnalytics;
    const term = oa.iv_term_structure || [];
    if (!term.length) {
      return `<div class="oh-notice">No expiration term structure data available for ${esc(state.symbol)}.</div>`;
    }
    const frontIv = term[0]?.atm_iv || 0;
    const backIv = term[term.length - 1]?.atm_iv || 0;
    const diffPct = (backIv - frontIv) * 100;
    const regime =
      term.length < 2 || Math.abs(diffPct) < 0.25
        ? { label: "Flat", dot: "var(--text-muted, #A1A1AA)" }
        : diffPct > 0
          ? { label: `Contango (+${diffPct.toFixed(1)}%)`, dot: "var(--oh-pos-ink)" }
          : { label: `Backwardation (${diffPct.toFixed(1)}%)`, dot: "var(--oh-put-ink)" };

    const W = 680;
    const H = 220;
    const padL = 44;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const ivVals = term.map((t) => t.atm_iv).filter((v) => v > 0);
    const minIv = ivVals.length ? Math.min(...ivVals) : 0.1;
    const maxIv = ivVals.length ? Math.max(...ivVals) : 0.3;
    const ivSpan = Math.max(0.02, maxIv - minIv);
    const yMin = Math.max(0, minIv - ivSpan * 0.18);
    const yMax = maxIv + ivSpan * 0.18;

    const xOf = (idx) => (term.length === 1 ? padL + plotW / 2 : padL + (idx / (term.length - 1)) * plotW);
    const yOf = (iv) => padT + plotH * (1 - (iv - yMin) / Math.max(1e-6, yMax - yMin));

    const yTicks = [0, 0.25, 0.5, 0.75, 1]
      .map((f) => {
        const v = yMin + f * (yMax - yMin);
        const y = yOf(v).toFixed(1);
        return `
          <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-hairline, rgba(148,163,184,0.16))" stroke-width="1" />
          <text x="${padL - 6}" y="${(Number(y) + 3).toFixed(1)}" text-anchor="end" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${(v * 100).toFixed(1)}%</text>
        `;
      })
      .join("");

    const validPts = term.map((t, idx) => ({ t, idx, x: xOf(idx), y: yOf(t.atm_iv || yMin) }));
    const linePts = validPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPts = validPts.length >= 2
      ? `${validPts[0].x.toFixed(1)},${padT + plotH} ${linePts} ${validPts[validPts.length - 1].x.toFixed(1)},${padT + plotH}`
      : "";

    const hoverRow =
      state.termHoverIdx !== null && term[state.termHoverIdx]
        ? term[state.termHoverIdx]
        : term.find((t) => t.expiration === oa.active_expiration) || term[0];
    const scale = state.basisMappingEnabled && oa.basis_mapping.supported ? oa.basis_mapping.scale_factor : 1;
    const hoverMoveScaled = hoverRow.expected_move_usd * scale;
    const termReadoutText = `${fmtExpShort(hoverRow.expiration)} (${Math.round(hoverRow.dte)}d) · ATM IV ${(hoverRow.atm_iv * 100).toFixed(2)}% · EM ±1σ ${state.basisMappingEnabled ? `${hoverMoveScaled.toFixed(2)} pts` : `$${hoverMoveScaled.toFixed(2)}`} (±${hoverRow.expected_move_pct.toFixed(2)}%)`;

    return `
      <div class="oh-exp-section">
        <div class="oh-exp-head">
          <div class="oh-exp-title">IV Term Structure & Expected Move (±1σ)</div>
          <div class="oh-legend">
            <span><i class="oh-dot" style="background:${regime.dot};"></i>${esc(regime.label)}</span>
          </div>
        </div>
        <div class="oh-inspector" id="oh-term-readout">
          <span>${esc(termReadoutText)}</span>
          <span>Click any row to focus EM ±1σ horizon</span>
        </div>
        <div class="oh-svg-wrap">
          <svg id="oh-term-svg" viewBox="0 0 ${W} ${H}" width="100%" aria-label="IV Term Structure Curve">
            ${yTicks}
            ${areaPts ? `<polygon fill="var(--oh-term-area)" points="${areaPts}" />` : ""}
            ${validPts.length >= 2 ? `<polyline fill="none" stroke="var(--oh-sky-ink)" stroke-width="2" points="${linePts}" />` : ""}
            ${validPts
              .map(
                (p) => `
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${p.t.expiration === oa.active_expiration ? "var(--oh-gold-ink)" : "var(--oh-sky-ink)"}" />
              <text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${Math.round(p.t.dte)}d</text>
              <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="12" fill="transparent" data-term-idx="${p.idx}" style="cursor:pointer;" />
            `
              )
              .join("")}
          </svg>
        </div>
        <div class="oh-table-scroll">
          <table class="oh-table">
            <thead>
              <tr>
                <th class="oh-sticky">Expiration</th>
                <th>DTE</th>
                <th>ATM IV</th>
                <th>25Δ RR</th>
                <th>25Δ BF</th>
                <th>EM ±1σ (${state.basisMappingEnabled ? "pts" : "$"})</th>
                <th>EM ±1σ (%)</th>
                <th>Straddle Mid</th>
              </tr>
            </thead>
            <tbody>
              ${term
                .map((r) => {
                  const isAct = r.expiration === oa.active_expiration;
                  const emScaled = r.expected_move_usd * scale;
                  const rrStr = r.rr_25d !== null && r.rr_25d !== undefined ? `${r.rr_25d >= 0 ? "+" : ""}${r.rr_25d.toFixed(2)}` : "—";
                  const bfStr = r.bf_25d !== null && r.bf_25d !== undefined ? `${r.bf_25d >= 0 ? "+" : ""}${r.bf_25d.toFixed(2)}` : "—";
                  return `
                <tr class="oh-term-row${isAct ? " active" : ""}" data-term-exp="${esc(r.expiration)}">
                  <td class="oh-sticky">${esc(fmtExpShort(r.expiration))} (${esc(r.expiration)})</td>
                  <td>${esc(r.dte >= 1 ? Math.round(r.dte) : r.dte.toFixed(2))}</td>
                  <td class="oh-sky">${esc(`${(r.atm_iv * 100).toFixed(2)}%`)}</td>
                  <td class="${Number(r.rr_25d || 0) >= 0 ? "oh-pos" : "oh-neg"}">${esc(rrStr)}</td>
                  <td>${esc(bfStr)}</td>
                  <td>${esc(state.basisMappingEnabled ? `±${emScaled.toFixed(2)}` : `±$${emScaled.toFixed(2)}`)}</td>
                  <td>${esc(`±${r.expected_move_pct.toFixed(2)}%`)}</td>
                  <td>${esc(r.straddle_mid > 0 ? `$${r.straddle_mid.toFixed(2)}` : "—")}</td>
                </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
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
        return `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="var(--border-hairline, rgba(148,163,184,0.16))" stroke-width="1" />`;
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
          <rect x="${(cx - barW - 2).toFixed(1)}" y="${cY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, cH).toFixed(1)}" fill="${isGex ? "var(--oh-pos-ink)" : "var(--oh-call-fill)"}" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Calls: ${esc(isGex ? fmtUsdCompact(v.c) : fmtNum(v.c))}</title>
          </rect>
          <rect x="${(cx + 2).toFixed(1)}" y="${pY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, pH).toFixed(1)}" fill="var(--oh-put-ink)" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Puts: ${esc(isGex ? fmtUsdCompact(-v.p) : fmtNum(v.p))}</title>
          </rect>
          <text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${esc(fmtExpShort(v.exp))}</text>
        `;
      })
      .join("");

    return `
      <div class="oh-exp-section">
        <div class="oh-exp-head">
          <div class="oh-exp-title">${esc(title)}</div>
          <div class="oh-legend">
            <span><i class="oh-dot" style="background:${isGex ? "var(--oh-pos-ink)" : "var(--oh-call-fill)"};"></i>Calls</span>
            <span><i class="oh-dot" style="background:var(--oh-put-ink);"></i>Puts</span>
          </div>
        </div>
        <div class="oh-svg-wrap">
          <svg viewBox="0 0 ${W} ${H}" width="100%" aria-label="${esc(title)}">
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

  function renderTapeView() {
    const td = state.tapeData;
    const rawTrades = Array.isArray(td?.trades) ? td.trades : [];
    const trades = rawTrades.filter((t) => Number(t?.premium_usd || 0) >= state.tapeMinUsd);
    const bull = trades.reduce((acc, t) => acc + (t.sentiment === "bullish" ? Number(t.premium_usd || 0) : 0), 0);
    const bear = trades.reduce((acc, t) => acc + (t.sentiment === "bearish" ? Number(t.premium_usd || 0) : 0), 0);
    const tot = bull + bear;
    const bullPct = tot > 0 ? ((bull / tot) * 100).toFixed(1) : "50.0";
    const bearPct = tot > 0 ? ((bear / tot) * 100).toFixed(1) : "50.0";

    return `
      <div class="oh-exp-section">
        <div class="oh-filters">
          <div class="oh-filter-group">
            ${[
              [0, "All"],
              [10000, "≥ $10K"],
              [50000, "≥ $50K"],
              [250000, "≥ $250K"],
            ]
              .map(([v, lbl]) => `<button type="button" class="oh-tab${state.tapeMinUsd === v ? " active" : ""}" data-oh-tape-min="${v}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group" style="gap:10px;">
            <span class="oh-sub">${td?.is_sample ? "Sample tape" : td?.feed_mode === "public_live" ? "Live multi-venue" : (td?.feed_mode || "Live multi-venue")}${state.tapeLoading ? " · Refreshing…" : ""}</span>
            <button type="button" class="oh-btn" id="oh-btn-tape-refresh">Refresh Tape</button>
          </div>
        </div>
        <div class="oh-inspector">
          <span>Bullish flow <strong class="oh-pos">${esc(fmtUsdCompact(bull).replace(/^\+/, ""))}</strong> (${esc(bullPct)}%)</span>
          <span>Bearish flow <strong class="oh-neg">${esc(fmtUsdCompact(bear).replace(/^\+/, ""))}</strong> (${esc(bearPct)}%)</span>
        </div>
        <div class="oh-flow-bar">
          <div style="width:${bullPct}%;background:var(--oh-pos-ink);"></div>
          <div style="width:${bearPct}%;background:var(--oh-put-ink);"></div>
        </div>
        <div class="oh-table-scroll">
          ${
            trades.length
              ? `
                <table class="oh-table">
                  <thead>
                    <tr>
                      <th class="oh-sticky">Time</th>
                      <th>Venue</th>
                      <th>Contract</th>
                      <th>Side</th>
                      <th>Size</th>
                      <th>Price</th>
                      <th>IV</th>
                      <th>Premium</th>
                      <th>Chart</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${trades
                      .slice(0, 120)
                      .map((t) => {
                        const tsTxt = String(t.ts_utc || "").slice(11, 19) || "—";
                        const ivTxt = t.mark_iv ? `${(Number(t.mark_iv) * 100).toFixed(1)}%` : "—";
                        const sideCls = t.side === "buy" ? "oh-pos" : "oh-neg";
                        const optSym = `OPT:${String(t.instrument || "").toUpperCase()}`;
                        return `
                          <tr>
                            <td class="oh-sticky">${esc(tsTxt)}</td>
                            <td>${esc(String(t.venue || "").toUpperCase())}</td>
                            <td>${esc(t.instrument)}</td>
                            <td class="${sideCls}">${esc(String(t.side || "").toUpperCase())}</td>
                            <td>${esc(fmtNum(t.size))}</td>
                            <td>${esc(Number(t.price || 0).toFixed(4))}</td>
                            <td>${esc(ivTxt)}</td>
                            <td class="${t.sentiment === "bullish" ? "oh-pos" : "oh-neg"}">${esc(fmtUsdCompact(t.premium_usd).replace(/^\+/, ""))}</td>
                            <td><button type="button" class="oh-mini-btn" data-oh-open-opt="${esc(optSym)}">Chart →</button></td>
                          </tr>
                        `;
                      })
                      .join("")}
                  </tbody>
                </table>
              `
              : state.tapeLoading
                ? `<div class="oh-notice">Loading live options tape…</div>`
                : state.tapeError
                  ? `<div class="oh-notice oh-neg">${esc(state.tapeError)}</div>`
                  : `<div class="oh-notice">${rawTrades.length ? "No fills match this notional threshold." : "No option fills returned yet — click Refresh Tape to retry."}</div>`
          }
        </div>
      </div>
    `;
  }

  function renderScreenerView(analytics) {
    const chain = state.chain || buildFallbackOfflineChain(state.symbol);
    const spot = analytics.spot || Number(chain.spot || 0);
    const nowMs = Date.now();
    const rows = [];
    for (const c of chain.contracts || []) {
      const k = Number(c?.strike);
      const exp = String(c?.expiration || "").slice(0, 10);
      if (!(k > 0) || !exp) continue;
      const side = String(c?.side || "call").toLowerCase().startsWith("p") ? "put" : "call";
      if (state.screenerSide !== "both" && side !== state.screenerSide) continue;
      const expMs = Date.parse(`${exp}T20:00:00Z`);
      const dte = Number.isFinite(expMs) ? Math.max(0.1, (expMs - nowMs) / 86400000) : 7;
      if (state.screenerDte === "0_7" && dte > 7) continue;
      if (state.screenerDte === "8_30" && (dte <= 7 || dte > 30)) continue;
      if (state.screenerDte === "30p" && dte <= 30) continue;

      const delta = Number(c?.delta || 0);
      const absD = Math.abs(delta);
      if (state.screenerDelta === "itm" && absD < 0.6) continue;
      if (state.screenerDelta === "atm" && (absD < 0.35 || absD > 0.65)) continue;
      if (state.screenerDelta === "otm" && absD >= 0.35) continue;

      const oi = Number(c?.open_interest || 0);
      if (state.screenerMinOi > 0 && oi < state.screenerMinOi) continue;
      const bid = Number(c?.bid);
      const ask = Number(c?.ask);
      const last = Number(c?.last);
      const mark = Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0 ? (bid + ask) * 0.5 : (Number.isFinite(last) && last > 0 ? last : 0);
      const spreadPct = Number.isFinite(bid) && Number.isFinite(ask) && mark > 0 && ask >= bid ? ((ask - bid) / mark) * 100 : 0;
      if (state.screenerMaxSpread > 0 && spreadPct > state.screenerMaxSpread) continue;

      const vol = Number(c?.volume || 0);
      const volOi = oi > 0 ? vol / oi : 0;
      const ivPct = normIvDecimal(c?.iv) !== null ? normIvDecimal(c?.iv) * 100 : 0;
      const inst = String(c?.instrument || c?.symbol || formatOptionInstrument(chain.symbol, exp, k, side)).toUpperCase();
      const rawChg = c?.change_pct_24h ?? c?.change_pct ?? c?.price_change_pct;
      const chg24 = rawChg != null && Number.isFinite(Number(rawChg)) ? Number(rawChg) : null;
      rows.push({
        instrument: inst,
        expiration: exp,
        strike: k,
        side,
        bid: Number.isFinite(bid) && bid > 0 ? bid : null,
        ask: Number.isFinite(ask) && ask > 0 ? ask : null,
        spread_pct: spreadPct,
        mark,
        chg24,
        iv_pct: ivPct,
        delta,
        gamma: Number(c?.gamma || 0),
        theta: Number(c?.theta || 0),
        vega: Number(c?.vega || 0),
        oi,
        volume: vol,
        vol_oi: volOi,
      });
    }

    const col = state.screenerSortCol || "vol_oi";
    const dir = state.screenerSortDir === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const av = a[col];
      const bv = b[col];
      if (typeof av === "string" || typeof bv === "string") {
        return String(av || "").localeCompare(String(bv || "")) * dir;
      }
      return ((Number(av) || 0) - (Number(bv) || 0)) * dir;
    });

    const cols = [
      ["instrument", "Contract"],
      ["expiration", "Expiry"],
      ["strike", "Strike"],
      ["side", "C/P"],
      ["bid", "Bid"],
      ["ask", "Ask"],
      ["spread_pct", "Spread %"],
      ["mark", "Mark"],
      ["chg24", "24h %"],
      ["iv_pct", "IV %"],
      ["delta", "Delta"],
      ["gamma", "Gamma"],
      ["theta", "Theta"],
      ["vega", "Vega"],
      ["oi", "OI"],
      ["volume", "Vol"],
      ["vol_oi", "Vol/OI"],
    ];

    return `
      <div class="oh-exp-section">
        <div class="oh-filters">
          <div class="oh-filter-group">
            ${[
              ["both", "All"],
              ["call", "Calls"],
              ["put", "Puts"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.screenerSide === k ? " active" : ""}" data-oh-scr-side="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group">
            ${[
              ["all", "All DTE"],
              ["0_7", "0-7d"],
              ["8_30", "8-30d"],
              ["30p", "30d+"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.screenerDte === k ? " active" : ""}" data-oh-scr-dte="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group">
            ${[
              ["all", "All Δ"],
              ["itm", "ITM"],
              ["atm", "ATM"],
              ["otm", "OTM"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.screenerDelta === k ? " active" : ""}" data-oh-scr-delta="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group" style="gap:8px;">
            <label class="oh-basis-label">Min OI <input type="number" min="0" class="oh-input oh-input-num" id="oh-scr-min-oi" value="${esc(state.screenerMinOi)}" /></label>
            <label class="oh-basis-label">Max Spr% <input type="number" min="0" step="0.5" class="oh-input oh-input-num" id="oh-scr-max-spread" value="${esc(state.screenerMaxSpread)}" /></label>
          </div>
        </div>
        <div class="oh-inspector">
          <span>${esc(rows.length)} contracts matching filters · Spot ${esc(fmtSpot(spot))}</span>
          <span>Click any column header to sort · Click Chart → to open contract candlesticks</span>
        </div>
        <div class="oh-table-scroll">
          <table class="oh-table">
            <thead>
              <tr>
                ${cols
                  .map(([key, label], idx) => {
                    const arrow = state.screenerSortCol === key ? (state.screenerSortDir === "asc" ? " ↑" : " ↓") : "";
                    return `<th class="${idx === 0 ? "oh-sticky " : ""}oh-sort-th" data-oh-scr-sort="${key}">${label}${arrow}</th>`;
                  })
                  .join("")}
                <th>Chart</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .slice(0, 120)
                .map(
                  (r) => `
                  <tr>
                    <td class="oh-sticky">${esc(r.instrument)}</td>
                    <td>${esc(fmtExpShort(r.expiration))}</td>
                    <td>${esc(fmtStrike(r.strike))}</td>
                    <td class="${r.side === "call" ? "oh-pos" : "oh-neg"}">${r.side === "call" ? "C" : "P"}</td>
                    <td>${r.bid !== null ? esc(r.bid.toFixed(4)) : "—"}</td>
                    <td>${r.ask !== null ? esc(r.ask.toFixed(4)) : "—"}</td>
                    <td>${r.spread_pct > 0 ? esc(`${r.spread_pct.toFixed(1)}%`) : "—"}</td>
                    <td>${r.mark > 0 ? esc(r.mark.toFixed(4)) : "—"}</td>
                    <td>${r.chg24 !== null ? esc(`${r.chg24 >= 0 ? "+" : ""}${r.chg24.toFixed(1)}%`) : "—"}</td>
                    <td class="oh-sky">${r.iv_pct > 0 ? esc(`${r.iv_pct.toFixed(1)}%`) : "—"}</td>
                    <td>${esc(r.delta.toFixed(2))}</td>
                    <td>${esc(r.gamma.toFixed(5))}</td>
                    <td>${esc(r.theta.toFixed(2))}</td>
                    <td>${esc(r.vega.toFixed(2))}</td>
                    <td>${esc(fmtNum(r.oi))}</td>
                    <td>${esc(fmtNum(r.volume))}</td>
                    <td class="oh-gold">${r.vol_oi > 0 ? esc(`${r.vol_oi.toFixed(2)}x`) : "—"}</td>
                    <td><button type="button" class="oh-mini-btn" data-oh-open-opt="${esc(`OPT:${r.instrument}`)}">Chart →</button></td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function render() {
    if (destroyed) return;
    const chain = state.chain || buildFallbackOfflineChain(state.symbol);
    const analytics = computeChainAnalytics(chain, state);
    const oa = analytics.optionsAnalytics;
    const em = oa.expected_move;
    const bm = oa.basis_mapping;
    const useBasis = state.basisMappingEnabled && bm.supported;
    const dispSpot = useBasis ? mapValIfBasis(analytics.spot, oa) : analytics.spot;
    const dispCallWall = useBasis ? mapValIfBasis(analytics.callWall, oa) : analytics.callWall;
    const dispPutWall = useBasis ? mapValIfBasis(analytics.putWall, oa) : analytics.putWall;
    const dispZeroGamma = useBasis ? mapValIfBasis(analytics.zeroGamma, oa) : analytics.zeroGamma;
    const dispMaxPain = useBasis ? mapValIfBasis(analytics.maxPain, oa) : analytics.maxPain;
    const dispTopVol = useBasis ? mapValIfBasis(analytics.topVolumeStrike, oa) : analytics.topVolumeStrike;
    const dispSymbolLabel = useBasis ? bm.futures_symbol : chain.symbol;

    const showCalls = state.side === "both" || state.side === "call";
    const showPuts = state.side === "both" || state.side === "put";
    const colSpanPerExp = (showCalls ? 1 : 0) + (showPuts ? 1 : 0);
    const totalCols = 1 + analytics.exps.length * colSpanPerExp;

    const isSample = Boolean(chain.is_sample);
    const gateBlocked = isSample && state.provider !== "sample" && !state.allowSamplePreview;
    const isAirplaneGate = isSample && /airplane mode/i.test(String(chain.delayed_notice || ""));
    const statusDotColor = isSample
      ? "var(--text-muted, #A1A1AA)"
      : chain.feed_mode === "delayed_15m" || chain.feed_mode === "byo_delayed"
        ? "var(--oh-gold-ink)"
        : "var(--oh-pos-ink)";
    const feedModeSuffix =
      chain.feed_mode === "public_live" || chain.feed_mode === "byo_live"
        ? "Live"
        : chain.feed_mode === "delayed_15m" || chain.feed_mode === "byo_delayed"
          ? "15m delayed"
          : chain.feed_mode === "offline_import"
            ? "Offline"
            : isSample && !gateBlocked
              ? "Sample"
              : "";
    const feedSummary = isSample
      ? gateBlocked
        ? isAirplaneGate
          ? "Airplane Mode on"
          : "Connect free data"
        : "Offline Sample Snapshot"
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

    const emMoveScaled = em ? (useBasis ? em.move_usd * bm.scale_factor : em.move_usd) : null;
    const emValStr =
      em && emMoveScaled !== null
        ? `${useBasis ? `±${emMoveScaled.toFixed(2)} pts` : `±$${emMoveScaled.toFixed(2)}`}`
        : "—";
    const emPctStr = em ? `±${em.move_pct.toFixed(1)}%` : "";
    const emMetaStr = em
      ? `${fmtExpShort(em.expiration)} · ${em.dte >= 1 ? Math.round(em.dte) : em.dte.toFixed(1)}d · IV ${(em.atm_iv * 100).toFixed(1)}%`
      : "Front expiration 1σ";

    let spotInserted = false;
    const bodyRowsHtml = [];
    for (let i = 0; i < analytics.strikes.length; i += 1) {
      const k = analytics.strikes[i];
      if (!spotInserted && analytics.spot > 0 && k > analytics.spot) {
        spotInserted = true;
        bodyRowsHtml.push(`
          <tr class="oh-spot-row">
            <td colspan="${totalCols}">${esc(dispSymbolLabel)} · Spot ${esc(fmtSpot(dispSpot))}</td>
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

      const dispK = useBasis ? mapValIfBasis(k, oa) : k;
      let cellsHtml = `<td class="oh-sticky">${esc(fmtStrike(dispK))}${wallMark}</td>`;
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
          `${showCalls ? `<th class="oh-sub-c">Calls</th>` : ""}${showPuts ? `<th class="oh-sub-p"${!showCalls ? ' style="border-left:1px solid var(--border-hairline,rgba(148,163,184,0.16));"' : ""}>Puts</th>` : ""}`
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

    const heatmapViewHtml = `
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
    `;

    const subViewContentHtml =
      state.viewMode === "smile"
        ? renderSmileView(analytics)
        : state.viewMode === "term"
          ? renderTermView(analytics)
          : state.viewMode === "tape"
            ? renderTapeView()
            : state.viewMode === "screener"
              ? renderScreenerView(analytics)
              : heatmapViewHtml;

    container.innerHTML = `
      ${getStyles()}
      <div class="oh-wrap">
        <div class="oh-head">
          <div class="oh-title-row">
            <h1 class="oh-title">${esc(dispSymbolLabel)} Options Heatmap</h1>
            <span class="oh-sub"><i class="oh-dot" style="background:${statusDotColor};"></i>${esc(feedSummary)}${state.loading ? " · Updating…" : ""}</span>
          </div>
          <div class="oh-actions">
            <input type="file" id="oh-import-file" accept=".csv,.json,text/csv,application/json" style="display:none;" />
            <button type="button" class="oh-btn" id="oh-btn-import">Import CSV/JSON</button>
            <button type="button" class="oh-btn" id="oh-btn-refresh">Refresh</button>
            <button type="button" class="oh-btn oh-btn-primary" id="oh-btn-pin"${gateBlocked ? " disabled" : ""}>Pin levels to chart</button>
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

        <div class="oh-subview-bar">
          <div class="oh-subview-tabs">
            ${[
              ["heatmap", "Heatmap"],
              ["smile", "IV Smile"],
              ["term", "Term Structure"],
              ["tape", "Trade Tape"],
              ["screener", "Screener"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.viewMode === k ? " active" : ""}" data-oh-view="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-sub">
            ${em ? `EM ±1σ: <strong class="oh-sky">${esc(emValStr)}</strong>${emPctStr ? ` (${esc(emPctStr)})` : ""}` : ""}
          </div>
        </div>

        ${renderBasisBar(oa)}

        <div class="oh-gate-stage">
          ${
            gateBlocked
              ? `
                <div class="oh-gate-overlay" id="oh-gate-overlay">
                  <div class="oh-gate-card">
                    <h2 class="oh-gate-title">${esc(isAirplaneGate ? "Airplane Mode is on" : `Connect free data for ${chain.symbol}`)}</h2>
                    <p class="oh-gate-copy">${
                      isAirplaneGate
                        ? "Turn off Airplane Mode for live crypto options, preview the offline sample snapshot, or import a local CSV/JSON options snapshot."
                        : `US equity options require a free personal feed key — Alpaca ($0, no deposit), Tradier Sandbox ($0, 15m delayed), or Charles Schwab ($0 with funded account).`
                    }</p>
                    <div class="oh-gate-actions">
                      ${
                        !isAirplaneGate
                          ? `<button type="button" class="oh-btn oh-btn-primary" id="oh-gate-connect">Connect free data</button>`
                          : ""
                      }
                      <button type="button" class="oh-btn" id="oh-gate-preview">Preview sample</button>
                      <button type="button" class="oh-btn" id="oh-gate-btc">View live BTC-USD (Free)</button>
                      <button type="button" class="oh-btn" id="oh-gate-import">Import CSV/JSON</button>
                    </div>
                  </div>
                </div>
              `
              : ""
          }
          <div class="${gateBlocked ? "oh-blurred" : ""}"${gateBlocked ? ' aria-hidden="true"' : ""}>
            <div class="oh-kpis">
              <div>
                <div class="oh-kpi-label">Call wall / Put wall</div>
                <div class="oh-kpi-val">
                  <span class="oh-pos">${esc(dispCallWall !== null ? fmtStrike(dispCallWall) : "—")}</span>
                  <span style="color:var(--text-muted,#71717A);margin:0 4px;">/</span>
                  <span class="oh-neg">${esc(dispPutWall !== null ? fmtStrike(dispPutWall) : "—")}</span>
                </div>
                <div class="oh-kpi-meta">${cwDist || pwDist ? `${cwDist ? `CW ${cwDist}` : ""}${cwDist && pwDist ? " · " : ""}${pwDist ? `PW ${pwDist}` : ""}` : "Top gamma/OI concentration"}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Net gamma exposure</div>
                <div class="oh-kpi-val ${analytics.totalNetGex >= 0 ? "oh-pos" : "oh-neg"}">${esc(fmtUsdCompact(analytics.totalNetGex))}</div>
                <div class="oh-kpi-meta">Zero-gamma flip ${esc(dispZeroGamma !== null ? fmtSpot(dispZeroGamma) : "—")}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Put / Call ratio & Max pain</div>
                <div class="oh-kpi-val">${esc(analytics.pcRatio > 0 ? analytics.pcRatio.toFixed(2) : "—")} <span class="oh-gold" style="font-size:14px;margin-left:6px;">${esc(dispMaxPain !== null ? fmtStrike(dispMaxPain) : "—")}</span></div>
                <div class="oh-kpi-meta">Top vol magnet ${esc(dispTopVol !== null ? fmtStrike(dispTopVol) : "—")}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Expected move (±1σ)</div>
                <div class="oh-kpi-val oh-sky">${esc(emValStr)} <span style="font-size:13px;font-weight:500;">${esc(emPctStr ? `(${emPctStr})` : "")}</span></div>
                <div class="oh-kpi-meta">${esc(emMetaStr)}</div>
              </div>
            </div>

            ${subViewContentHtml}
          </div>
        </div>

        ${
          !gateBlocked && chain.delayed_notice
            ? `<div class="oh-notice">${esc(chain.delayed_notice)}</div>`
            : ""
        }
      </div>
    `;

    bindEvents(analytics);
  }

  function applySelectedSymbol(rawInput) {
    const norm = normSymbol(rawInput);
    if (!norm) return;
    const cfg = resolveBasisConfig(norm);
    state.chartSymbol = norm;
    state.symbol = cfg.isFuturesInput ? cfg.cashSymbol : norm;
    state.basisMappingEnabled = cfg.isFuturesInput;
    state.futuresTarget = cfg.supported ? cfg.futuresSymbol : "ES1!";
    state.futuresSpot = null;
    state.selectedExp = "";
    state.selectedKey = "";
    state.smileHoverIdx = null;
    state.termHoverIdx = null;
    state.tapeData = null;
    state.tapeError = "";
    state.allowSamplePreview = false;
    loadChain();
    if (state.viewMode === "tape") loadTape();
  }

  function bindEvents(analytics) {
    if (typeof container.querySelector !== "function") return;
    const on = (el, ev, fn) => {
      if (el && typeof el.addEventListener === "function") el.addEventListener(ev, fn);
    };

    container.querySelectorAll("[data-oh-ticker]").forEach((btn) => {
      on(btn, "click", () => {
        applySelectedSymbol(btn.getAttribute("data-oh-ticker"));
      });
    });

    const symInput = container.querySelector("#oh-sym-input");
    const submitSym = () => {
      if (!symInput) return;
      applySelectedSymbol(symInput.value);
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

    container.querySelectorAll("[data-oh-view]").forEach((btn) => {
      on(btn, "click", () => {
        state.viewMode = btn.getAttribute("data-oh-view") || "heatmap";
        state.smileHoverIdx = null;
        state.termHoverIdx = null;
        render();
        if (
          state.viewMode === "tape" &&
          (!state.tapeData || !Array.isArray(state.tapeData.trades) || !state.tapeData.trades.length) &&
          !state.tapeLoading
        ) {
          void loadTape();
        }
      });
    });

    container.querySelectorAll("[data-oh-tape-min]").forEach((btn) => {
      on(btn, "click", () => {
        state.tapeMinUsd = Number(btn.getAttribute("data-oh-tape-min") || 0) || 0;
        render();
      });
    });
    on(container.querySelector("#oh-btn-tape-refresh"), "click", () => loadTape());
    container.querySelectorAll("[data-oh-open-opt]").forEach((btn) => {
      on(btn, "click", async () => {
        const optSym = btn.getAttribute("data-oh-open-opt") || "";
        if (optSym && typeof ctx.openChart === "function") {
          await ctx.openChart({ symbol: optSym });
        }
      });
    });
    container.querySelectorAll("[data-oh-scr-sort]").forEach((th) => {
      on(th, "click", () => {
        const col = th.getAttribute("data-oh-scr-sort") || "vol_oi";
        if (state.screenerSortCol === col) {
          state.screenerSortDir = state.screenerSortDir === "desc" ? "asc" : "desc";
        } else {
          state.screenerSortCol = col;
          state.screenerSortDir = "desc";
        }
        render();
      });
    });
    container.querySelectorAll("[data-oh-scr-side]").forEach((btn) => {
      on(btn, "click", () => {
        state.screenerSide = btn.getAttribute("data-oh-scr-side") || "both";
        render();
      });
    });
    container.querySelectorAll("[data-oh-scr-dte]").forEach((btn) => {
      on(btn, "click", () => {
        state.screenerDte = btn.getAttribute("data-oh-scr-dte") || "all";
        render();
      });
    });
    container.querySelectorAll("[data-oh-scr-delta]").forEach((btn) => {
      on(btn, "click", () => {
        state.screenerDelta = btn.getAttribute("data-oh-scr-delta") || "all";
        render();
      });
    });
    on(container.querySelector("#oh-scr-min-oi"), "change", (ev) => {
      state.screenerMinOi = Math.max(0, Number(ev.target.value) || 0);
      render();
    });
    on(container.querySelector("#oh-scr-max-spread"), "change", (ev) => {
      state.screenerMaxSpread = Math.max(0, Number(ev.target.value) || 0);
      render();
    });

    on(container.querySelector("#oh-smile-exp"), "change", (ev) => {
      state.selectedExp = String(ev.target.value || "");
      state.smileHoverIdx = null;
      render();
    });

    container.querySelectorAll("[data-term-exp]").forEach((rowEl) => {
      on(rowEl, "click", () => {
        const exp = rowEl.getAttribute("data-term-exp") || "";
        if (exp) {
          state.selectedExp = exp;
          state.termHoverIdx = null;
          render();
        }
      });
    });

    const smileReadoutEl = container.querySelector("#oh-smile-readout");
    const smilePts = analytics?.optionsAnalytics?.iv_smile || [];
    container.querySelectorAll("[data-smile-idx]").forEach((dotEl) => {
      const idx = Number(dotEl.getAttribute("data-smile-idx"));
      const updateSmileReadout = () => {
        const r = smilePts[idx];
        if (!r || !smileReadoutEl) return;
        state.smileHoverIdx = idx;
        const txt = `${fmtStrike(r.strike)} (${r.moneyness_pct >= 0 ? "+" : ""}${r.moneyness_pct.toFixed(1)}%) · Call ${r.call_iv !== null ? (r.call_iv * 100).toFixed(1) + "%" : "—"} · Put ${r.put_iv !== null ? (r.put_iv * 100).toFixed(1) + "%" : "—"} · Mid ${r.mid_iv !== null ? (r.mid_iv * 100).toFixed(1) + "%" : "—"}`;
        if (smileReadoutEl.firstElementChild) smileReadoutEl.firstElementChild.textContent = txt;
      };
      on(dotEl, "mouseenter", updateSmileReadout);
      on(dotEl, "click", updateSmileReadout);
    });

    const termReadoutEl = container.querySelector("#oh-term-readout");
    const termPts = analytics?.optionsAnalytics?.iv_term_structure || [];
    const termBm = analytics?.optionsAnalytics?.basis_mapping;
    const termScale = state.basisMappingEnabled && termBm?.supported ? termBm.scale_factor : 1;
    container.querySelectorAll("[data-term-idx]").forEach((dotEl) => {
      const idx = Number(dotEl.getAttribute("data-term-idx"));
      const updateTermReadout = () => {
        const r = termPts[idx];
        if (!r || !termReadoutEl) return;
        state.termHoverIdx = idx;
        const scaled = r.expected_move_usd * termScale;
        const txt = `${fmtExpShort(r.expiration)} (${Math.round(r.dte)}d) · ATM IV ${(r.atm_iv * 100).toFixed(2)}% · EM ±1σ ${state.basisMappingEnabled ? `${scaled.toFixed(2)} pts` : `$${scaled.toFixed(2)}`} (±${r.expected_move_pct.toFixed(2)}%)`;
        if (termReadoutEl.firstElementChild) termReadoutEl.firstElementChild.textContent = txt;
      };
      on(dotEl, "mouseenter", updateTermReadout);
      on(dotEl, "click", () => {
        const r = termPts[idx];
        if (r?.expiration) {
          state.selectedExp = r.expiration;
          state.termHoverIdx = idx;
          render();
        }
      });
    });

    on(container.querySelector("#oh-btn-basis-toggle"), "click", () => {
      state.basisMappingEnabled = !state.basisMappingEnabled;
      const bm = analytics?.optionsAnalytics?.basis_mapping;
      render();
      if (state.basisMappingEnabled && bm?.supported && state.futuresSpot === null && typeof ctx.getBars === "function") {
        (async () => {
          try {
            const fSym = state.futuresTarget || bm.futures_symbol || "ES1!";
            let fBars = await ctx.getBars({ symbol: fSym, limit: 5 });
            if ((!Array.isArray(fBars) || !fBars.length) && fSym !== bm.futures_symbol) {
              fBars = await ctx.getBars({ symbol: bm.futures_symbol, limit: 5 });
            }
            if (Array.isArray(fBars) && fBars.length) {
              const closePx = Number(fBars[fBars.length - 1]?.close || 0);
              if (Number.isFinite(closePx) && closePx > 0 && state.futuresSpot !== closePx) {
                state.futuresSpot = closePx;
                if (state.basisMappingEnabled) render();
              }
            }
          } catch {
            /* offline fallback uses nominal scale + manual offset */
          }
        })();
      }
    });

    const basisOffsetEl = container.querySelector("#oh-basis-offset");
    const syncBasisOffsetInPlace = (rawVal) => {
      const val = Number(rawVal);
      const nextOff = Number.isFinite(val) ? val : 0;
      state.manualBasisOffset = nextOff;
      state.basisManualOffset = nextOff;
      const oaNext = computeOptionsAnalytics(
        state.chain?.contracts || [],
        analytics.spot,
        state.chain?.symbol || state.symbol,
        state.futuresSpot,
        nextOff,
        state.selectedExp || null
      );
      analytics.optionsAnalytics = oaNext;
      const bm = oaNext.basis_mapping;
      const readout = container.querySelector("#oh-basis-readout");
      if (readout && bm?.supported) {
        const spreadTotal = Number(bm.basis_spread || 0);
        const spreadSign = spreadTotal >= 0 ? "+" : "";
        const futDisplay = bm.cash_spot > 0 ? Number((bm.cash_spot * bm.scale_factor + spreadTotal).toFixed(2)) : bm.futures_spot;
        readout.textContent = `Cash ${bm.cash_symbol} ${fmtSpot(bm.cash_spot)} → ${bm.futures_symbol} ${futDisplay ? fmtSpot(futDisplay) : "—"} · Spread ${spreadSign}${spreadTotal.toFixed(2)} (×${bm.scale_factor.toFixed(2)})`;
      }
    };
    on(basisOffsetEl, "input", (ev) => syncBasisOffsetInPlace(ev.target.value));
    on(basisOffsetEl, "change", (ev) => syncBasisOffsetInPlace(ev.target.value));
    on(basisOffsetEl, "keydown", (ev) => {
      if (ev.key === "Enter") {
        syncBasisOffsetInPlace(basisOffsetEl?.value);
        render();
      }
    });

    on(container.querySelector("#oh-btn-pin"), "click", async () => {
      const sym = normSymbol(state.chain?.symbol || state.symbol);
      const oa = analytics.optionsAnalytics;
      const em = oa?.expected_move;
      const bm = oa?.basis_mapping;
      const nowIso = new Date().toISOString();

      const cashEm = em
        ? {
            expiration: em.expiration,
            dte: em.dte,
            atmIv: em.atm_iv,
            moveUsd: em.move_usd,
            movePct: em.move_pct,
            upper1Sigma: em.upper_1sigma,
            lower1Sigma: em.lower_1sigma,
          }
        : null;

      const cashPayload = {
        symbol: sym,
        spot: analytics.spot,
        callWall: analytics.callWall,
        putWall: analytics.putWall,
        zeroGamma: analytics.zeroGamma,
        maxPain: analytics.maxPain,
        topVolumeStrike: analytics.topVolumeStrike,
        netGex: analytics.totalNetGex,
        pcRatio: analytics.pcRatio,
        atmIv: em?.atm_iv ?? null,
        skew25dRr: oa?.skew_25d_rr ?? null,
        strikeOi: Array.isArray(analytics.strikeOi) ? analytics.strikeOi.slice(0, 100) : [],
        ...(cashEm ? { expectedMove: cashEm } : {}),
        providerLabel: state.chain?.provider_label || "",
        updatedAt: nowIso,
      };

      let primaryPayload = cashPayload;
      let targetOpenSym = sym;

      if (typeof ctx.getSetting === "function" && typeof ctx.setSetting === "function") {
        const prevMap = ctx.getSetting("pinned_levels_by_symbol", {}) || {};
        const nextMap = { ...(typeof prevMap === "object" ? prevMap : {}), [sym]: cashPayload };

        if (bm && bm.supported && Array.isArray(bm.targets) && bm.targets.length) {
          const mappedSpot = mapLevelCashToFutures(analytics.spot, bm);
          const mappedEm = em
            ? {
                expiration: em.expiration,
                dte: em.dte,
                atmIv: em.atm_iv,
                moveUsd: Number((em.move_usd * bm.scale_factor).toFixed(2)),
                movePct: em.move_pct,
                upper1Sigma: mapLevelCashToFutures(em.upper_1sigma, bm),
                lower1Sigma: mapLevelCashToFutures(em.lower_1sigma, bm),
              }
            : null;
          const mappedBase = {
            spot: mappedSpot,
            callWall: mapLevelCashToFutures(analytics.callWall, bm),
            putWall: mapLevelCashToFutures(analytics.putWall, bm),
            zeroGamma: mapLevelCashToFutures(analytics.zeroGamma, bm),
            maxPain: mapLevelCashToFutures(analytics.maxPain, bm),
            topVolumeStrike: mapLevelCashToFutures(analytics.topVolumeStrike, bm),
            netGex: analytics.totalNetGex,
            pcRatio: analytics.pcRatio,
            basisSourceSymbol: sym,
            basisSpread: Number(Number(bm.basis_spread || 0).toFixed(2)),
            basisScale: bm.scale_factor,
            atmIv: em?.atm_iv ?? null,
            skew25dRr: oa?.skew_25d_rr ?? null,
            strikeOi: Array.isArray(analytics.strikeOi)
              ? analytics.strikeOi.slice(0, 100).map((r) => ({
                  strike: mapLevelCashToFutures(r.strike, bm),
                  callOi: r.callOi,
                  putOi: r.putOi,
                }))
              : [],
            ...(mappedEm ? { expectedMove: mappedEm } : {}),
            providerLabel: state.chain?.provider_label || "",
            updatedAt: nowIso,
          };
          for (const tSym of bm.targets) {
            nextMap[tSym] = { symbol: tSym, ...mappedBase };
          }
          if (state.basisMappingEnabled) {
            targetOpenSym = state.futuresTarget || bm.futures_symbol || bm.targets[0];
            primaryPayload = { symbol: targetOpenSym, ...mappedBase };
          }
        }

        ctx.setSetting("pinned_levels_by_symbol", nextMap);
        ctx.setSetting("pinned_levels", primaryPayload);
      }
      if (typeof ctx.showToast === "function") {
        ctx.showToast(
          bm && bm.supported
            ? `Pinned ${sym} & mapped ${bm.futures_symbol} GEX + EM ±1σ to chart`
            : `Pinned ${sym} Call/Put Walls, GEX & EM ±1σ to chart`
        );
      }
      if (typeof ctx.openChart === "function") {
        await ctx.openChart({ symbol: targetOpenSym, enableIndicator: "options-heatmap-gex" });
      }
    });

    const fileInput = container.querySelector("#oh-import-file");
    on(container.querySelector("#oh-btn-import"), "click", () => {
      if (fileInput) fileInput.click();
    });
    on(container.querySelector("#oh-gate-import"), "click", () => {
      if (fileInput) fileInput.click();
    });
    on(container.querySelector("#oh-gate-preview"), "click", () => {
      state.allowSamplePreview = true;
      render();
    });
    on(container.querySelector("#oh-gate-connect"), "click", async () => {
      if (typeof ctx.openConnections === "function") {
        await ctx.openConnections();
      } else if (typeof ctx.showToast === "function") {
        ctx.showToast("Open Plugins -> Connections -> Market Data to connect Alpaca, Tradier, or Schwab.");
      }
    });
    on(container.querySelector("#oh-gate-btc"), "click", () => {
      state.provider = "auto";
      applySelectedSymbol("BTC-USD");
    });
    on(fileInput, "change", () => {
      const file = fileInput?.files?.[0];
      if (!file || typeof FileReader === "undefined") return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          state.chain = parseImportedSnapshotText(String(reader.result || ""), state.symbol);
          state.symbol = state.chain.symbol;
          state.selectedExp = "";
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

    const basisCfg = resolveBasisConfig(state.symbol);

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
        if (basisCfg.supported && (state.basisMappingEnabled || basisCfg.isFuturesInput)) {
          try {
            const fSym = state.futuresTarget || basisCfg.futuresSymbol;
            let fBars = await ctx.getBars({ symbol: fSym, limit: 5 });
            if ((!Array.isArray(fBars) || !fBars.length) && fSym !== basisCfg.futuresSymbol) {
              fBars = await ctx.getBars({ symbol: basisCfg.futuresSymbol, limit: 5 });
            }
            if (Array.isArray(fBars) && fBars.length) {
              const fClose = Number(fBars[fBars.length - 1]?.close || 0);
              if (Number.isFinite(fClose) && fClose > 0) state.futuresSpot = fClose;
            }
          } catch {
            /* offline fallback uses nominal scale + manual offset */
          }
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

  async function loadTape() {
    if (destroyed || typeof ctx.getOptionsTape !== "function") return;
    state.tapeLoading = true;
    state.tapeError = "";
    render();
    try {
      const cur = normSymbol(state.symbol).replace(/-USD$/, "");
      const res = await ctx.getOptionsTape({ currency: cur || "BTC", minUsd: 0, limit: 120 });
      if (!destroyed && res && res.ok !== false && Array.isArray(res.trades)) {
        state.tapeData = res;
        state.tapeError = "";
      } else if (!destroyed && res?.error) {
        state.tapeError = String(res.error);
      }
    } catch (err) {
      if (!destroyed) {
        state.tapeError = err instanceof Error ? err.message : "Unable to load live options tape.";
      }
    } finally {
      if (!destroyed) {
        state.tapeLoading = false;
        render();
      }
    }
  }

  let offSymbol = null;
  let offProviders = null;
  let offTheme = null;
  if (typeof ctx.onEvent === "function") {
    offSymbol = ctx.onEvent("symbol:changed", (detail) => {
      if (detail?.symbol) {
        const nextChartSym = normSymbol(detail.symbol);
        if (nextChartSym && nextChartSym !== state.chartSymbol) {
          applySelectedSymbol(nextChartSym);
        }
      }
    });
    offProviders = ctx.onEvent("providers:updated", () => {
      loadChain();
      if (state.viewMode === "tape") loadTape();
    });
    offTheme = ctx.onEvent("theme:changed", () => {
      render();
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
    if (typeof offTheme === "function") {
      try {
        offTheme();
      } catch {
        /* ignore */
      }
    }
  };
}
