/**
 * TradeLocal.ai Universal JS Panel Plugin: Options Heatmap & GEX.
 * Strike-by-expiration Volume, Open Interest, Vol/OI, and Net Gamma Exposure (GEX) heatmap
 * with Expiration OI/Volume bar chart, Call/Put Walls, Zero-Gamma Flip, Max Pain,
 * offline CSV/JSON import, and 1-click chart overlay pinning.
 *
 * Security: network=false, ai_execution=false; all live data flows strictly through
 * TradeLocal's allowlisted read-only `ctx.getOptionsChain()` RPC bridge.
 */

const QUICK_TICKERS = ["BTC-USD", "ETH-USD", "SOL-USD", "SPX", "SPY", "QQQ"];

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

function isCryptoSymbol(raw) {
  const s = normSymbol(raw);
  return s === "BTC-USD" || s === "ETH-USD" || s === "SOL-USD";
}

function getEtClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const y = Number(map.year || now.getUTCFullYear());
  const m = Number(map.month || 1);
  const d = Number(map.day || 1);
  const hh = Number(map.hour || 0);
  const mm = Number(map.minute || 0);
  const ss = Number(map.second || 0);
  return {
    isoDate: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    wallMsUtc: Date.UTC(y, m - 1, d, hh, mm, ss),
  };
}

function marketTodayIso(isCrypto = false) {
  if (isCrypto) return new Date().toISOString().slice(0, 10);
  return getEtClock().isoDate;
}

function computeExpDteAndBucket(expIso, isCrypto = false) {
  const clean = String(expIso || "").trim().slice(0, 10);
  const mExp = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!mExp) return { dteVal: 7.0, expBucket: "term" };
  const expY = Number(mExp[1]);
  const expM = Number(mExp[2]);
  const expD = Number(mExp[3]);
  const todayIso = marketTodayIso(isCrypto);
  const calDiff = Math.round((Date.UTC(expY, expM - 1, expD) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
  const expBucket = calDiff <= 0 ? "0dte" : calDiff === 1 ? "1dte" : "term";
  if (isCrypto) {
    const expMs = Date.UTC(expY, expM - 1, expD, 20, 0, 0);
    return { dteVal: Math.max(0.02, (expMs - Date.now()) / 86400000), expBucket };
  }
  const { wallMsUtc } = getEtClock();
  const expWallMs = Date.UTC(expY, expM - 1, expD, 16, 0, 0);
  return { dteVal: Math.max(0.02, (expWallMs - wallMsUtc) / 86400000), expBucket };
}

function bsGreeksFull(spot, strike, expIso, iv, side = "call", isCrypto = false) {
  if (!(spot > 0 && strike > 0)) {
    return { delta: 0, gamma: 0, theta: 0, vega: 0, vanna: 0, charm: 0 };
  }
  const sigma = Math.max(0.01, Math.min(5, iv > 1e-4 ? iv : isCrypto ? 0.55 : 0.24));
  const { dteVal } = computeExpDteAndBucket(expIso, isCrypto);
  const tYr = Math.max(1 / 3650, dteVal / 365.25);
  const r = isCrypto ? 0 : 0.045;
  const st = Math.sqrt(tYr);
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * tYr) / (sigma * st);
  const d2 = d1 - sigma * st;
  const pdf = Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
  const cdf = 0.5 * (1 + erfApprox(d1 / Math.SQRT2));
  const isC = String(side || "call").toLowerCase().startsWith("c");
  const term1 = -(spot * pdf * sigma) / (2 * st);
  let th = isC
    ? (term1 - r * strike * Math.exp(-r * tYr) * (0.5 * (1 + erfApprox(d2 / Math.SQRT2)))) / 365
    : (term1 + r * strike * Math.exp(-r * tYr) * (0.5 * (1 + erfApprox(-d2 / Math.SQRT2)))) / 365;
  if (th > 0) th = -Math.abs(th);
  const vanna = -pdf * (d2 / sigma);
  const charmAnnual = -pdf * ((2 * r * tYr - d2 * sigma * st) / (2 * tYr * sigma * st));
  const charm = charmAnnual / 365.25;
  return {
    delta: Number((isC ? cdf : cdf - 1).toFixed(5)),
    gamma: Number((pdf / (spot * sigma * st)).toFixed(8)),
    theta: Number(th.toFixed(4)),
    vega: Number((spot * pdf * st * 0.01).toFixed(4)),
    vanna: Number(vanna.toFixed(6)),
    charm: Number(charm.toFixed(6)),
  };
}

function bsGamma(spot, strike, expIso, iv) {
  return bsGreeksFull(spot, strike, expIso, iv, "call", false).gamma;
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

function dteDaysFromExp(expIso, isCrypto = false) {
  return computeExpDteAndBucket(expIso, isCrypto).dteVal;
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
  selectedExp = null,
  multiplier = null
) {
  const list = Array.isArray(contracts) ? contracts : [];
  const isCrypto = isCryptoSymbol(symbol);
  const multVal = multiplier !== null && Number(multiplier) > 0 ? Number(multiplier) : isCrypto ? 1 : 100;
  const validStrikes = list.map((c) => Number(c?.strike)).filter((k) => Number.isFinite(k) && k > 0).sort((a, b) => a - b);
  const refSpot =
    Number.isFinite(Number(spot)) && Number(spot) > 0
      ? Number(spot)
      : validStrikes.length
        ? validStrikes[Math.floor(validStrikes.length / 2)]
        : 0;

  const exps = Array.from(new Set(list.map((c) => String(c?.expiration || "").slice(0, 10)).filter(Boolean))).sort();
  const expDteMap = new Map();
  const expBucketMap = new Map();
  for (const exp of exps) {
    const info = computeExpDteAndBucket(exp, isCrypto);
    expDteMap.set(exp, info.dteVal);
    expBucketMap.set(exp, info.expBucket);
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
  let totalNetGexUsd = 0;
  let totalDexUsd = 0;
  let totalVannaUsd = 0;
  let totalCharmUsd = 0;
  for (const exp of exps) {
    const dte = expDteMap.get(exp) ?? 7;
    const expBucket = expBucketMap.get(exp) || "term";
    const dteDisp = dte < 1 ? Number(dte.toFixed(4)) : Number(dte.toFixed(2));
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
        ? refSpot * atmIv * Math.sqrt(dteDisp / 365.25)
        : straddleMid > 0
          ? 0.85 * straddleMid
          : 0;
    const movePct = refSpot > 0 ? (moveUsd / refSpot) * 100 : 0;
    const upper = refSpot + moveUsd;
    const lower = Math.max(0, refSpot - moveUsd);
    const upper2 = refSpot + 2 * moveUsd;
    const lower2 = Math.max(0, refSpot - 2 * moveUsd);

    for (const c of expContracts) {
      const kC = Number(c.strike);
      const oiC = Math.max(0, num(c.open_interest ?? c.oi, 0));
      if (!(oiC > 0 && refSpot > 0 && kC > 0)) continue;
      const sideC = sideOf(c);
      let dC = c.delta != null && Number.isFinite(Number(c.delta)) ? Number(c.delta) : null;
      let gC = c.gamma != null && Number.isFinite(Number(c.gamma)) ? Number(c.gamma) : null;
      let vaC = c.vanna != null && Number.isFinite(Number(c.vanna)) ? Number(c.vanna) : null;
      let chC = c.charm != null && Number.isFinite(Number(c.charm)) ? Number(c.charm) : null;
      if (dC === null || Math.abs(dC) < 1e-9 || gC === null || gC <= 0 || vaC === null || chC === null) {
        const ivNorm = normIvDecimal(c.iv);
        const estIv = ivNorm !== null && ivNorm > 0.01 ? ivNorm : isCrypto ? 0.55 : 0.24;
        const bs = bsGreeksFull(refSpot, kC, exp, estIv, sideC, isCrypto);
        if (dC === null || Math.abs(dC) < 1e-9) dC = bs.delta;
        if (gC === null || gC <= 0) gC = bs.gamma;
        if (vaC === null) vaC = bs.vanna;
        if (chC === null) chC = bs.charm;
      }
      if (sideC === "put" && dC > 0) dC = -dC;
      const dealerSign = sideC === "call" ? 1 : -1;
      totalNetGexUsd += dealerSign * gC * oiC * multVal * refSpot * refSpot * 0.01;
      totalDexUsd += dC * oiC * multVal * refSpot;
      totalVannaUsd += dealerSign * oiC * multVal * vaC * refSpot * 0.01;
      totalCharmUsd += dealerSign * oiC * multVal * chC * refSpot;
    }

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
      exp_bucket: expBucket,
      dte: dteDisp,
      atm_iv: round4(atmIv),
      expected_move_usd: round4(moveUsd),
      expected_move_pct: Number(movePct.toFixed(2)),
      upper_1sigma: round4(upper),
      lower_1sigma: round4(lower),
      upper_2sigma: round4(upper2),
      lower_2sigma: round4(lower2),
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
        exp_bucket: activeTerm.exp_bucket,
        dte: activeTerm.dte,
        spot: round4(refSpot),
        atm_iv: activeTerm.atm_iv,
        move_usd: activeTerm.expected_move_usd,
        move_pct: activeTerm.expected_move_pct,
        upper_1sigma: activeTerm.upper_1sigma,
        lower_1sigma: activeTerm.lower_1sigma,
        upper_2sigma: activeTerm.upper_2sigma,
        lower_2sigma: activeTerm.lower_2sigma,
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
    exp_bucket: t.exp_bucket,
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
    total_net_gex_usd: Number(totalNetGexUsd.toFixed(2)),
    total_dex_usd: Number(totalDexUsd.toFixed(2)),
    total_vanna_usd: Number(totalVannaUsd.toFixed(2)),
    total_charm_usd: Number(totalCharmUsd.toFixed(2)),
    basis_mapping,
  };
}

function buildFallbackOfflineChain(symbol = "SPY") {
  const sym = normSymbol(symbol);
  const isCrypto = sym === "BTC-USD" || sym === "ETH-USD" || sym === "SOL-USD";
  const spot =
    sym === "SPX" || sym === "SPXW"
      ? 7445.0
      : sym === "NDX"
        ? 25600.0
        : sym === "QQQ"
          ? 680.84
          : sym === "BTC-USD"
            ? 50314.43
            : sym === "ETH-USD"
              ? 2860.0
              : 740.23;
  const step = isCrypto
    ? sym === "BTC-USD"
      ? 1000
      : 50
    : sym === "SPX" || sym === "SPXW"
      ? 5
      : sym === "NDX"
        ? 25
        : 1;
  const center = Math.round(spot / step) * step;
  const baseIso = marketTodayIso(isCrypto);
  const baseDayMs = Date.parse(`${baseIso}T12:00:00Z`);
  const exps = [];
  for (const off of [0, 1, 2, 4, 8, 12, 19]) {
    const d = new Date(baseDayMs + off * 86400000);
    if (off >= 2) {
      while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
    }
    const iso = d.toISOString().slice(0, 10);
    if (!exps.includes(iso)) exps.push(iso);
  }
  const contracts = [];
  for (let ei = 0; ei < exps.length; ei += 1) {
    const expIso = exps[ei];
    const decay = 1 / (1 + 0.5 * ei);
    const { dteVal } = computeExpDteAndBucket(expIso, isCrypto);
    const tYr = Math.max(1 / 3650, dteVal / 365.25);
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
      const gc = bsGreeksFull(spot, k, expIso, callIv, "call", isCrypto);
      const gp = bsGreeksFull(spot, k, expIso, putIv, "put", isCrypto);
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
        delta: gc.delta,
        gamma: gc.gamma,
        theta: gc.theta,
        vega: gc.vega,
        vanna: gc.vanna,
        charm: gc.charm,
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
        delta: gp.delta,
        gamma: gp.gamma,
        theta: gp.theta,
        vega: gp.vega,
        vanna: gp.vanna,
        charm: gp.charm,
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
  const chainSym = String(chain?.symbol || filters.symbol || "SPY");
  const isCrypto = isCryptoSymbol(chainSym);
  const rawExps = Array.isArray(chain?.expirations) ? chain.expirations : [];
  const contracts = Array.isArray(chain?.contracts) ? chain.contracts : [];

  // Horizon filtering (preserving 0DTE & 1DTE in market TZ)
  const nowMs = Date.now();
  let exps = rawExps;
  let horizonFallbackNotice = "";
  if (filters.horizon === "0dte" || filters.horizon === "1dte") {
    const matched = rawExps.filter((e) => computeExpDteAndBucket(e, isCrypto).expBucket === filters.horizon);
    if (matched.length) {
      exps = matched;
    } else {
      exps = rawExps.slice(0, 1);
      if (exps.length) {
        horizonFallbackNotice = `No ${filters.horizon.toUpperCase()} expiration listed today for ${normSymbol(chainSym)} — showing nearest expiration (${fmtExpShort(exps[0])}).`;
      }
    }
  } else if (filters.horizon === "next") {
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
    byExp.set(e, { exp: e, callVol: 0, putVol: 0, callOi: 0, putOi: 0, callGex: 0, putGex: 0, callDex: 0, putDex: 0, callVanna: 0, putVanna: 0, callCharm: 0, putCharm: 0 });
  }

  let totalCallVol = 0;
  let totalPutVol = 0;
  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalNetGex = 0;
  let totalDex = 0;
  let totalVanna = 0;
  let totalCharm = 0;

  for (const c of visibleContracts) {
    const k = Number(c.strike);
    const exp = String(c.expiration);
    const side = c.side === "put" ? "put" : "call";
    const vol = Math.max(0, num(c.volume, 0));
    const oi = Math.max(0, num(c.open_interest ?? c.oi, 0));
    let delta = c.delta != null && Number.isFinite(Number(c.delta)) ? Number(c.delta) : null;
    let gamma = c.gamma != null && Number.isFinite(Number(c.gamma)) ? Number(c.gamma) : null;
    let vanna = c.vanna != null && Number.isFinite(Number(c.vanna)) ? Number(c.vanna) : null;
    let charm = c.charm != null && Number.isFinite(Number(c.charm)) ? Number(c.charm) : null;
    if ((delta === null || Math.abs(delta) < 1e-9 || gamma === null || gamma <= 0 || vanna === null || charm === null) && spot > 0 && k > 0) {
      const ivNorm = normIvDecimal(c.iv);
      const bs = bsGreeksFull(spot, k, exp, ivNorm !== null && ivNorm > 0.01 ? ivNorm : isCrypto ? 0.55 : 0.24, side, isCrypto);
      if (delta === null || Math.abs(delta) < 1e-9) delta = bs.delta;
      if (gamma === null || gamma <= 0) gamma = bs.gamma;
      if (vanna === null) vanna = bs.vanna;
      if (charm === null) charm = bs.charm;
    }
    delta = num(delta, 0);
    if (side === "put" && delta > 0) delta = -delta;
    gamma = num(gamma, 0);
    vanna = num(vanna, 0);
    charm = num(charm, 0);

    const dealerSign = side === "call" ? 1 : -1;
    const gexSigned = dealerSign * gamma * oi * mult * spot * spot * 0.01;
    const dexUsd = delta * oi * mult * spot;
    const vannaUsd = dealerSign * oi * mult * vanna * spot * 0.01;
    const charmUsd = dealerSign * oi * mult * charm * spot;
    const volOi = oi > 0 ? vol / oi : vol > 0 ? vol : 0;
    const enriched = {
      ...c,
      volume: vol,
      open_interest: oi,
      delta,
      gamma,
      vanna,
      charm,
      gex: gexSigned,
      dex: dexUsd,
      vannaUsd,
      charmUsd,
      volOi,
    };

    cellMap.set(`${k}|${exp}|${side}`, enriched);

    const eAgg = byExp.get(exp);
    if (eAgg) {
      if (side === "call") {
        eAgg.callVol += vol;
        eAgg.callOi += oi;
        eAgg.callGex += gexSigned;
        eAgg.callDex += dexUsd;
        eAgg.callVanna += vannaUsd;
        eAgg.callCharm += charmUsd;
      } else {
        eAgg.putVol += vol;
        eAgg.putOi += oi;
        eAgg.putGex += gexSigned;
        eAgg.putDex += dexUsd;
        eAgg.putVanna += vannaUsd;
        eAgg.putCharm += charmUsd;
      }
    }

    if (!byStrike.has(k)) {
      byStrike.set(k, { strike: k, callVol: 0, putVol: 0, callOi: 0, putOi: 0, callGex: 0, putGex: 0, netGex: 0, netDex: 0, netVanna: 0, netCharm: 0, totalVol: 0 });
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
    sAgg.netDex += dexUsd;
    sAgg.netVanna += vannaUsd;
    sAgg.netCharm += charmUsd;
    sAgg.totalVol += vol;
    totalNetGex += gexSigned;
    totalDex += dexUsd;
    totalVanna += vannaUsd;
    totalCharm += charmUsd;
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
  let maxAbsDex = 0;
  let maxAbsVanna = 0;
  let maxAbsCharm = 0;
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
      } else if (filters.metric === "dex") {
        if (cCell) maxAbsDex = Math.max(maxAbsDex, Math.abs(cCell.dex));
        if (pCell) maxAbsDex = Math.max(maxAbsDex, Math.abs(pCell.dex));
      } else if (filters.metric === "vanna") {
        if (cCell) maxAbsVanna = Math.max(maxAbsVanna, Math.abs(cCell.vannaUsd));
        if (pCell) maxAbsVanna = Math.max(maxAbsVanna, Math.abs(pCell.vannaUsd));
      } else if (filters.metric === "charm") {
        if (cCell) maxAbsCharm = Math.max(maxAbsCharm, Math.abs(cCell.charmUsd));
        if (pCell) maxAbsCharm = Math.max(maxAbsCharm, Math.abs(pCell.charmUsd));
      }
    }
  }

  const pcRatioVol = totalCallVol > 0 ? totalPutVol / totalCallVol : 0;
  const pcRatioOi = totalCallOi > 0 ? totalPutOi / totalCallOi : 0;
  const activeHorizonExp =
    filters.selectedExp && expSet.has(filters.selectedExp)
      ? filters.selectedExp
      : (filters.horizon === "0dte" || filters.horizon === "1dte" || filters.horizon === "next") && exps.length
        ? exps[0]
        : null;
  const optionsAnalytics = computeOptionsAnalytics(
    contracts,
    spot,
    chainSym,
    filters.futuresSpot ?? null,
    filters.manualBasisOffset ?? 0,
    activeHorizonExp,
    mult
  );
  const gexProfile = computeHedgingGexProfile(strikeRows, spot);
  const toCloseMove = computeRemainingToCloseMove(
    spot,
    optionsAnalytics?.expected_move?.atm_iv || (isCrypto ? 0.55 : 0.16),
    isCrypto
  );

  return {
    spot,
    mult,
    exps,
    horizonFallbackNotice,
    strikes,
    cellMap,
    expSummary: exps.map((e) => byExp.get(e)),
    totalCallVol,
    totalPutVol,
    totalCallOi,
    totalPutOi,
    totalNetGex,
    totalDex,
    totalVanna,
    totalCharm,
    pcRatio: filters.metric === "volume" ? pcRatioVol : pcRatioOi,
    callWall,
    putWall,
    zeroGamma,
    maxPain,
    topVolumeStrike,
    maxCallVal: maxCallVal || 1,
    maxPutVal: maxPutVal || 1,
    maxAbsGex: maxAbsGex || 1,
    maxAbsDex: maxAbsDex || 1,
    maxAbsVanna: maxAbsVanna || 1,
    maxAbsCharm: maxAbsCharm || 1,
    strikeOi: strikeRows.map((r) => ({
      strike: r.strike,
      callOi: Math.round(r.callOi),
      putOi: Math.round(r.putOi),
    })),
    strikeGex: gexProfile.rows,
    highlightStrike: gexProfile.highlightStrike,
    toCloseMove,
    optionsAnalytics,
  };
}

export function fmtGexCompact(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) < 1e3) return "0";
  const sign = n > 0 ? "+" : "-";
  const a = Math.abs(n);
  if (a >= 1e9) return `${sign}${(a / 1e9).toFixed(1)}b`;
  if (a >= 1e8) return `${sign}.${Math.round(a / 1e7)}b`;
  if (a >= 1e6) return `${sign}${Math.round(a / 1e6)}m`;
  return `${sign}${Math.round(a / 1e3)}k`;
}

export function computeRemainingToCloseMove(spot, atmIv, isCrypto = false, now = new Date()) {
  const s = Number(spot);
  if (!(s > 0)) return null;
  const sigma = Math.max(0.04, Math.min(3.0, Number(atmIv) > 0.01 ? Number(atmIv) : isCrypto ? 0.55 : 0.16));
  const fullDayUsd = Number((s * sigma * Math.sqrt(1 / (isCrypto ? 365 : 252))).toFixed(2));
  let hoursLeft = isCrypto ? 24 : 6.5;
  let labelPrefix = isCrypto ? "To expiry" : "To close";
  let sessionPhase = "rth";
  if (isCrypto) {
    const utcMins = now.getUTCHours() * 60 + now.getUTCMinutes();
    const targetMins = 8 * 60; // 08:00 UTC Deribit/OKX daily settlement
    const remMins = utcMins < targetMins ? targetMins - utcMins : 24 * 60 - utcMins + targetMins;
    hoursLeft = Math.max(0.25, Math.min(24, remMins / 60));
  } else {
    const et = getEtClock(now);
    const d = new Date(et.wallMsUtc);
    const curMin = d.getUTCHours() * 60 + d.getUTCMinutes();
    const openMin = 9 * 60 + 30;
    const closeMin = 16 * 60;
    if (curMin >= openMin && curMin < closeMin) {
      hoursLeft = Math.max(0.12, Math.min(6.5, (closeMin - curMin) / 60));
      sessionPhase = "rth";
      labelPrefix = "To close";
    } else if (curMin < openMin) {
      hoursLeft = 6.5;
      sessionPhase = "pre_market";
      labelPrefix = "Session EM";
    } else {
      hoursLeft = 6.5;
      sessionPhase = "after_hours";
      labelPrefix = "Next session";
    }
  }
  const denomHours = isCrypto ? 365 * 24 : 252 * 6.5;
  const moveUsd = Number((s * sigma * Math.sqrt(hoursLeft / denomHours)).toFixed(2));
  return {
    moveUsd,
    fullDayUsd,
    upper: Number((s + moveUsd).toFixed(2)),
    lower: Number(Math.max(0.01, s - moveUsd).toFixed(2)),
    hoursLeft: Number(hoursLeft.toFixed(2)),
    sessionPhase,
    labelPrefix,
  };
}

export function computeHedgingGexProfile(strikeRows, spot = 0) {
  if (!Array.isArray(strikeRows) || !strikeRows.length) {
    return { rows: [], highlightStrike: null, maxAbsNet: 0, maxAbsH: 0 };
  }
  const sorted = strikeRows.slice().sort((a, b) => a.strike - b.strike);
  let stepSum = 0;
  let stepCnt = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    const d = sorted[i].strike - sorted[i - 1].strike;
    if (d > 0) {
      stepSum += d;
      stepCnt += 1;
    }
  }
  const avgStep = stepCnt > 0 ? stepSum / stepCnt : Math.max(1, spot * 0.002);
  const bw = Math.max(avgStep * 1.65, spot > 0 ? spot * 0.0028 : avgStep * 2);

  let highlightStrike = null;
  let bestSpotMag = -1;
  let fallbackStrike = null;
  let bestGlobalMag = -1;
  for (const r of sorted) {
    const mag = Math.abs(num(r.netGex, 0));
    if (mag > bestGlobalMag) {
      bestGlobalMag = mag;
      fallbackStrike = r.strike;
    }
    if (spot > 0 && Math.abs(r.strike - spot) <= Math.max(avgStep * 3.5, spot * 0.025)) {
      if (mag > bestSpotMag) {
        bestSpotMag = mag;
        highlightStrike = r.strike;
      }
    }
  }
  if (highlightStrike === null) highlightStrike = fallbackStrike;

  let maxAbsNet = 0;
  let maxAbsH = 0;
  const rows = sorted.map((r) => {
    let hNum = 0;
    let wSum = 0;
    for (const o of sorted) {
      const z = (r.strike - o.strike) / (bw || 1);
      if (Math.abs(z) > 3.5) continue;
      const w = Math.exp(-0.5 * z * z);
      hNum += w * num(o.netGex, 0);
      wSum += w;
    }
    const hGex = wSum > 0 ? hNum / Math.sqrt(wSum) : num(r.netGex, 0);
    const netGex = num(r.netGex, 0);
    maxAbsNet = Math.max(maxAbsNet, Math.abs(netGex));
    maxAbsH = Math.max(maxAbsH, Math.abs(hGex));
    const absLbl = fmtGexCompact(netGex);
    const cleanLbl = netGex < 0 ? absLbl.replace(/^-/, "") : absLbl;
    return {
      strike: r.strike,
      callOi: Math.round(num(r.callOi, 0)),
      putOi: Math.round(num(r.putOi, 0)),
      callGex: Number(num(r.callGex, 0).toFixed(2)),
      putGex: Number(num(r.putGex, 0).toFixed(2)),
      netGex: Number(netGex.toFixed(2)),
      hGex: Number(hGex.toFixed(2)),
      highlight: highlightStrike !== null && Math.abs(r.strike - highlightStrike) < 1e-6,
      label: cleanLbl,
    };
  });
  return { rows, highlightStrike, maxAbsNet, maxAbsH };
}

export function computeIntradayGexSurface(chain, bars, recordedSnapshots = [], filters = {}) {
  const sym = normSymbol(chain?.symbol || filters.symbol || "BTC-USD");
  const isCrypto = isCryptoSymbol(sym);
  const mult = num(chain?.multiplier, isCrypto ? 1 : 100);
  const spotNow = num(chain?.spot, 0);
  const rawContracts = Array.isArray(chain?.contracts) ? chain.contracts : [];

  const allExps = Array.from(new Set(rawContracts.map((c) => c.expiration).filter(Boolean))).sort();
  let chosenExps = allExps;
  const hz = String(filters.horizon || "1m").toLowerCase();
  if (hz === "0dte" || hz === "1dte") {
    const matched = allExps.filter((e) => computeExpDteAndBucket(e, isCrypto).expBucket === hz);
    chosenExps = matched.length ? matched : allExps.slice(0, 1);
  } else if (hz === "next") {
    chosenExps = allExps.slice(0, 2);
  } else if (hz === "1w") {
    const cut = Date.now() + 8 * 86400000;
    chosenExps = allExps.filter((e) => Date.parse(`${e}T23:59:59Z`) <= cut);
    if (!chosenExps.length) chosenExps = allExps.slice(0, 3);
  } else if (hz === "1m") {
    const cut = Date.now() + 34 * 86400000;
    chosenExps = allExps.filter((e) => Date.parse(`${e}T23:59:59Z`) <= cut);
    if (!chosenExps.length) chosenExps = allExps.slice(0, 6);
  }
  const expSet = new Set(chosenExps);
  const scopedContracts = rawContracts.filter((c) => expSet.has(c.expiration) && num(c.strike, 0) > 0);

  const uniqueStrikes = Array.from(new Set(scopedContracts.map((c) => num(c.strike, 0)))).sort((a, b) => a - b);
  let visibleStrikes = uniqueStrikes;
  if (uniqueStrikes.length > 26 && spotNow > 0) {
    let atmIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < uniqueStrikes.length; i += 1) {
      const d = Math.abs(uniqueStrikes[i] - spotNow);
      if (d < bestD) {
        bestD = d;
        atmIdx = i;
      }
    }
    const half = 12;
    visibleStrikes = uniqueStrikes.slice(Math.max(0, atmIdx - half), Math.min(uniqueStrikes.length, atmIdx + half + 1));
  }
  const strikeSet = new Set(visibleStrikes);

  // Build normalized price timeline from loaded bars (or deterministic spot-anchored fallback)
  let timelineBars = Array.isArray(bars)
    ? bars
        .map((b) => {
          const tRaw = num(b?.time, 0);
          const tMs = tRaw > 1e11 ? Math.round(tRaw) : Math.round(tRaw * 1000);
          const close = num(b?.close, 0);
          const open = num(b?.open, close);
          const high = num(b?.high, Math.max(open, close));
          const low = num(b?.low, Math.min(open, close));
          return tMs > 0 && close > 0 ? { time: tMs, open, high, low, close } : null;
        })
        .filter(Boolean)
    : [];

  let usesSyntheticBars = false;
  if (timelineBars.length < 8 && spotNow > 0) {
    usesSyntheticBars = true;
    const stepMs = filters.tf === "15m" ? 900000 : filters.tf === "5m" ? 300000 : 60000;
    const nowMs = Date.now();
    const count = 72;
    const emEst = Math.max(spotNow * 0.004, visibleStrikes.length >= 2 ? (visibleStrikes[visibleStrikes.length - 1] - visibleStrikes[0]) * 0.25 : spotNow * 0.005);
    const startPx = spotNow + emEst * 0.42;
    timelineBars = [];
    let px = startPx;
    for (let i = 0; i < count; i += 1) {
      const frac = i / (count - 1);
      const target = startPx + (spotNow - startPx) * frac;
      const wave = Math.sin(i * 0.47) * emEst * 0.05 + Math.cos(i * 0.19) * emEst * 0.035;
      const nextPx = i === count - 1 ? spotNow : Number((target + wave * (1 - frac * 0.5)).toFixed(2));
      timelineBars.push({
        time: nowMs - (count - 1 - i) * stepMs,
        open: px,
        high: Math.max(px, nextPx),
        low: Math.min(px, nextPx),
        close: nextPx,
      });
      px = nextPx;
    }
  } else if (timelineBars.length > 96) {
    timelineBars = timelineBars.slice(-96);
  }

  // Re-anchor intraday bar curve onto chain spot when sample preview spot differs slightly from live index feed
  const lastBarPx = timelineBars.length ? timelineBars[timelineBars.length - 1].close : spotNow;
  const relDiff = spotNow > 0 && lastBarPx > 0 ? Math.abs(lastBarPx - spotNow) / spotNow : 0;
  if (spotNow > 0 && lastBarPx > 0 && (relDiff > 0.08 || (Boolean(chain?.is_sample) && relDiff > 0.002))) {
    const deltaOffset = spotNow - lastBarPx;
    const useMult = relDiff > 0.08;
    const scale = spotNow / lastBarPx;
    timelineBars = timelineBars.map((b) => ({
      time: b.time,
      open: Number((useMult ? b.open * scale : b.open + deltaOffset).toFixed(2)),
      high: Number((useMult ? b.high * scale : b.high + deltaOffset).toFixed(2)),
      low: Number((useMult ? b.low * scale : b.low + deltaOffset).toFixed(2)),
      close: Number((useMult ? b.close * scale : b.close + deltaOffset).toFixed(2)),
    }));
  }

  // Pre-aggregate OI & weighted IV per (strike, exp, side) for fast deterministic Black-Scholes repricing
  const contractBuckets = scopedContracts
    .filter((c) => strikeSet.has(num(c.strike, 0)) && (num(c.open_interest, 0) > 0 || num(c.volume, 0) > 0))
    .map((c) => ({
      strike: num(c.strike, 0),
      expiration: c.expiration,
      side: String(c.side || "call").toLowerCase().startsWith("p") ? "put" : "call",
      oi: Math.max(num(c.open_interest, 0), num(c.volume, 0) * 0.35),
      vol: num(c.volume, 0),
      iv: Math.max(0.05, Math.min(3.5, num(c.iv, isCrypto ? 0.55 : 0.18))),
      expMs: Date.parse(`${c.expiration}T${isCrypto ? "08:00:00Z" : "20:00:00Z"}`) || (Date.now() + 86400000),
    }));

  const validSnaps = (Array.isArray(recordedSnapshots) ? recordedSnapshots : [])
    .filter((s) => s && Number.isFinite(Number(s.ts)) && Array.isArray(s.strikes) && s.strikes.length)
    .slice()
    .sort((a, b) => Number(a.ts) - Number(b.ts));
  const firstRecTs = validSnaps.length >= 2 ? Number(validSnaps[0].ts) : null;

  const rRate = isCrypto ? 0 : 0.045;
  const openPx = timelineBars.length ? timelineBars[0].open : spotNow;
  const columns = [];
  const mmPressure = [];
  let firstRecordedIdx = -1;
  let snapCursor = 0;

  for (let i = 0; i < timelineBars.length; i += 1) {
    const bar = timelineBars[i];
    const px = bar.close;
    const isRealRec = firstRecTs !== null && bar.time >= firstRecTs - 65000;
    if (isRealRec && firstRecordedIdx < 0) firstRecordedIdx = i;

    let levels = [];
    let colNetGex = 0;
    let colMmPressure = 0;

    if (isRealRec && validSnaps.length) {
      while (snapCursor + 1 < validSnaps.length && Number(validSnaps[snapCursor + 1].ts) <= bar.time + 30000) {
        snapCursor += 1;
      }
      const snap = validSnaps[snapCursor];
      levels = snap.strikes
        .filter((s) => strikeSet.has(num(s.strike, 0)) || strikeSet.size === 0)
        .map((s) => ({ price: num(s.strike, 0), value: num(s.netGex, 0) }));
      colNetGex = num(snap.netGex, 0);
      colMmPressure = Number.isFinite(Number(snap.mmPressure)) ? Number(snap.mmPressure) : colNetGex;
    } else {
      const byK = new Map();
      for (const k of visibleStrikes) byK.set(k, 0);
      let hedgeFlow = 0;
      for (const cb of contractBuckets) {
        const tYr = Math.max(1 / 3650, (cb.expMs - bar.time) / (365.25 * 86400000));
        const st = Math.sqrt(tYr);
        const d1 = (Math.log(px / cb.strike) + (rRate + 0.5 * cb.iv * cb.iv) * tYr) / (cb.iv * st);
        const pdf = Math.exp(-0.5 * d1 * d1) / Math.sqrt(2 * Math.PI);
        const gamma = pdf / (px * cb.iv * st);
        const dealerSign = cb.side === "call" ? 1 : -1;
        const gex = dealerSign * gamma * cb.oi * mult * px * px * 0.01;
        byK.set(cb.strike, (byK.get(cb.strike) || 0) + gex);
        colNetGex += gex;
        // Forced hedging flow as spot drifts away from session open
        hedgeFlow += dealerSign * gamma * cb.oi * mult * px * (px - openPx) * 0.045;
      }
      levels = Array.from(byK.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([price, value]) => ({ price, value: Number(value.toFixed(2)) }));
      colMmPressure = colNetGex + hedgeFlow;
    }

    columns.push({ time: bar.time, spot: px, netGex: Number(colNetGex.toFixed(2)), levels });
    mmPressure.push({ time: bar.time, value: Number(colMmPressure.toFixed(2)) });
  }

  // Compute smooth EMA signal curve on MM Pressure
  const mmSignal = [];
  let ema = mmPressure.length ? mmPressure[0].value : 0;
  const kEma = 2 / (9 + 1);
  for (let i = 0; i < mmPressure.length; i += 1) {
    ema = i === 0 ? mmPressure[i].value : mmPressure[i].value * kEma + ema * (1 - kEma);
    mmSignal.push({ time: mmPressure[i].time, value: Number(ema.toFixed(2)) });
  }

  const mmPressureSeries = mmPressure.map((p, idx) => ({
    time: p.time,
    value: p.value,
    signal: mmSignal[idx]?.value ?? p.value,
  }));

  const modeLabel = chain?.is_sample
    ? "Sample preview · connect Schwab, tastytrade, or Tradier for live SPX"
    : validSnaps.length >= 2
      ? `Live · ${validSnaps.length} snapshots recorded`
      : usesSyntheticBars
        ? "Live chain · Spot-repriced preview (loading intraday bars…)"
        : "Live chain · Spot-repriced session curve (recording every 30s)";

  return {
    symbol: sym,
    isCrypto,
    bars: timelineBars,
    strikes: visibleStrikes,
    columns,
    mmPressure,
    mmSignal,
    mmPressureSeries,
    recordedCount: validSnaps.length,
    firstRecordedIdx,
    usesSyntheticBars,
    modeLabel,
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
    loading: typeof ctx.getOptionsChain === "function",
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
    gexTf: "1m", // "1m" | "5m" | "15m"
    gexPalette: "deepgamma", // "deepgamma" | "obsidian"
    gexAutoRecord: true,
    gexBars: [],
    gexBarsSymbol: "",
    gexBarsTf: "",
    gexBarsLoading: false,
    gexRecordedSnapshots: [],
    gexLoadedSnapKey: "",
    gexHover: null,
    gexLastSurface: null,
  };
  let gexPollTimer = null;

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
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          padding: 16px 0;
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
        }
        @media (max-width: 960px) {
          .oh-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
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
          .oh-input { max-width: 100%; }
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
        .oh-gex-studio {
          margin-top: 8px;
          max-width: 100%;
        }
        .oh-gex-readout {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 6px 14px;
          padding: 8px 0;
          font-family: var(--font-mono, ui-monospace, monospace);
          font-variant-numeric: tabular-nums;
          font-size: 11px;
          color: var(--text-secondary, #A1A1AA);
          border-bottom: 1px solid var(--border-hairline, rgba(148,163,184,0.12));
        }
        .oh-gex-canvas-wrap {
          position: relative;
          width: 100%;
          max-width: 100%;
          height: 490px;
          margin-top: 6px;
          border: 1px solid var(--border-hairline, rgba(148,163,184,0.16));
          border-radius: 6px;
          overflow: hidden;
          background: var(--bg-canvas, #07080C);
        }
        .oh-gex-canvas {
          width: 100%;
          height: 100%;
          display: block;
          cursor: crosshair;
        }
        .oh-gex-legend {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px 16px;
          padding: 8px 0 2px;
          font-size: 11px;
          color: var(--text-muted, #71717A);
        }
        .oh-gex-swatch {
          display: inline-block;
          width: 8px;
          height: 8px;
          border-radius: 2px;
          margin-right: 4px;
          vertical-align: -1px;
        }
        @media (max-width: 640px) {
          .oh-gex-canvas-wrap { height: 420px; }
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

  function gexStorageKey(sym) {
    const s = normSymbol(sym || state.symbol);
    const day = marketTodayIso(isCryptoSymbol(s));
    return `gex_intraday_v1:${s}:${day}`;
  }

  function renderIntradayGexView(analytics) {
    const surface = computeIntradayGexSurface(
      state.chain,
      state.gexBars,
      state.gexRecordedSnapshots,
      { symbol: state.symbol, horizon: state.horizon, tf: state.gexTf }
    );
    state.gexLastSurface = surface;

    const bm = analytics.optionsAnalytics?.basis_mapping;
    const scalePrice = (px) => (state.basisMappingEnabled && bm?.supported ? mapLevelCashToFutures(px, bm) : px);
    const tc = analytics.toCloseMove;
    const lastMm = surface.mmPressure.length ? surface.mmPressure[surface.mmPressure.length - 1].value : analytics.totalNetGex;
    const isObs = state.gexPalette === "obsidian";
    const posSw = isObs ? "#6AB070" : "#2DD4BF";
    const negSw = isObs ? "#CE6D51" : "#EC4899";

    const tcText = tc
      ? `${tc.labelPrefix} ±${fmtSpot(state.basisMappingEnabled && bm?.supported ? tc.moveUsd * bm.scale_factor : tc.moveUsd)} · Exp. move ~${fmtSpot(state.basisMappingEnabled && bm?.supported ? tc.fullDayUsd * bm.scale_factor : tc.fullDayUsd)}`
      : "";

    const readoutDefault = `${esc(state.basisMappingEnabled && bm?.supported ? bm.futures_symbol : state.symbol)} ${esc(state.gexTf)} · Spot ${esc(fmtSpot(scalePrice(analytics.spot)))} · MM Pressure ${esc(fmtUsdCompact(lastMm))}${tcText ? ` · ${esc(tcText)}` : ""}`;

    return `
      <div class="oh-gex-studio" id="oh-gex-studio">
        <div class="oh-filters">
          <div class="oh-filter-group">
            ${[
              ["1m", "1m"],
              ["5m", "5m"],
              ["15m", "15m"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.gexTf === k ? " active" : ""}" data-oh-gex-tf="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group">
            ${[
              ["0dte", "0DTE"],
              ["1dte", "1DTE"],
              ["next", "Next 2"],
              ["1w", "1W"],
              ["1m", "1M"],
              ["all", "All"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.horizon === k ? " active" : ""}" data-oh-horizon="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-filter-group">
            <button type="button" class="oh-tab${state.gexPalette === "deepgamma" ? " active" : ""}" data-oh-gex-pal="deepgamma">DeepGamma</button>
            <button type="button" class="oh-tab${state.gexPalette === "obsidian" ? " active" : ""}" data-oh-gex-pal="obsidian">Obsidian</button>
            <button type="button" class="oh-tab${state.gexAutoRecord ? " active" : ""}" id="oh-gex-autorec" style="margin-left:6px;">${state.gexAutoRecord ? "Auto 30s · On" : "Auto 30s · Off"}</button>
            ${state.gexRecordedSnapshots.length ? `<button type="button" class="oh-tab" id="oh-gex-clear">Clear log (${state.gexRecordedSnapshots.length})</button>` : ""}
          </div>
        </div>

        <div class="oh-gex-readout" id="oh-gex-readout">
          <span id="oh-gex-readout-main" style="color:var(--text-primary,#F4F4F5);">${readoutDefault}</span>
          <span>${esc(surface.modeLabel)}</span>
        </div>

        <div class="oh-gex-canvas-wrap" id="oh-gex-canvas-wrap">
          <canvas class="oh-gex-canvas" id="oh-gex-canvas" aria-label="Intraday GEX Heatmap, MM Pressure, H-GEX and GEX Ladder"></canvas>
        </div>

        <div class="oh-gex-legend">
          <div>
            <span><i class="oh-gex-swatch" style="background:${negSw};"></i>Negative GEX (amplifying / continuation)</span>
            <span style="margin-left:12px;"><i class="oh-gex-swatch" style="background:${posSw};"></i>Positive GEX (stabilizing / pin)</span>
            <span style="margin-left:12px;"><i class="oh-gex-swatch" style="background:#E5C983;"></i>Dominant spot strike &amp; To-close EM</span>
          </div>
          <div>Hover chart for strike GEX, H-GEX &amp; MM Pressure</div>
        </div>
      </div>
    `;
  }

  function drawIntradayGexCanvas(canvas, surface, analytics, hoverPt = null) {
    if (!canvas || typeof canvas.getContext !== "function" || !surface) return;
    let c2d = null;
    try {
      c2d = canvas.getContext("2d");
    } catch {
      return;
    }
    if (!c2d) return;

    const wrap = canvas.parentElement;
    const cssW = Math.max(300, Math.round(wrap?.clientWidth || canvas.clientWidth || 920));
    const cssH = Math.max(360, Math.round(wrap?.clientHeight || canvas.clientHeight || 540));
    const dpr = Math.min(2, (typeof window !== "undefined" && Number(window.devicePixelRatio)) || 1);
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);

    const light = isLightThemeActive();
    const isObs = state.gexPalette === "obsidian";
    const bgCanvas = light ? "#F6F2E7" : "#07080C";
    const bgSub = light ? "#EDE7D7" : "#090A0F";
    const hairline = light ? "rgba(20, 21, 18, 0.14)" : "rgba(255, 255, 255, 0.09)";
    const guideLine = light ? "rgba(20, 21, 18, 0.09)" : "rgba(255, 255, 255, 0.07)";
    const textPrimary = light ? "#1B1E17" : "#F4F4F5";
    const textMuted = light ? "#56594D" : "#9CA3AF";
    const goldHex = light ? "#8C6112" : "#E5C983";
    const goldBright = light ? "#B47A10" : "#FACC15";
    const posRgb = isObs
      ? (light ? "47,97,52" : "106,176,112")
      : (light ? "15,118,110" : "45,212,191");
    const negRgb = isObs
      ? (light ? "141,58,33" : "206,109,81")
      : (light ? "190,24,93" : "236,72,153");
    const posHex = isObs ? (light ? "#2F6134" : "#6AB070") : (light ? "#0F766E" : "#2DD4BF");
    const negHex = isObs ? (light ? "#8D3A21" : "#CE6D51") : (light ? "#BE185D" : "#EC4899");

    c2d.fillStyle = bgCanvas;
    c2d.fillRect(0, 0, cssW, cssH);

    const bm = analytics.optionsAnalytics?.basis_mapping;
    const useBasis = Boolean(state.basisMappingEnabled && bm?.supported);
    const mapPx = (v) => (useBasis ? mapLevelCashToFutures(v, bm) : v);

    const compact = cssW < 620;
    const axisW = compact ? 54 : 58;
    const hGexW = compact ? 0 : Math.round(Math.min(112, Math.max(74, cssW * 0.115)));
    const ladderW = compact ? Math.round(Math.min(110, cssW * 0.28)) : Math.round(Math.min(198, Math.max(136, cssW * 0.195)));
    const mainW = Math.max(120, cssW - axisW - hGexW - ladderW);
    const mainTop = 28;
    const mainH = Math.round(cssH * (compact ? 0.67 : 0.72)) - mainTop;
    const mmTop = mainTop + mainH;
    const mmH = cssH - mmTop;
    const axisLeft = mainW;
    const hGexLeft = mainW + axisW;
    const ladderLeft = hGexLeft + hGexW;

    const bars = surface.bars || [];
    const cols = surface.columns || [];
    const strikeRows = (analytics.strikeGex || []).map((r) => ({
      ...r,
      dispStrike: mapPx(r.strike),
    }));
    const spotDisp = mapPx(analytics.spot);
    const tc = analytics.toCloseMove;
    const tcScale = useBasis ? bm.scale_factor : 1;
    const tcUp = tc ? mapPx(tc.upper) : null;
    const tcDn = tc ? mapPx(tc.lower) : null;

    // Price domain encompassing bars, nearby strikes, and to-close band
    let pMin = Infinity;
    let pMax = -Infinity;
    for (const b of bars) {
      const hi = mapPx(b.high);
      const lo = mapPx(b.low);
      if (lo < pMin) pMin = lo;
      if (hi > pMax) pMax = hi;
    }
    for (const r of strikeRows) {
      if (spotDisp > 0 && Math.abs(r.dispStrike - spotDisp) <= Math.max(spotDisp * 0.035, (pMax - pMin) * 1.4 || spotDisp * 0.02)) {
        if (r.dispStrike < pMin) pMin = r.dispStrike;
        if (r.dispStrike > pMax) pMax = r.dispStrike;
      }
    }
    if (tcUp && tcUp > pMax) pMax = tcUp;
    if (tcDn && tcDn < pMin) pMin = tcDn;
    if (!Number.isFinite(pMin) || !Number.isFinite(pMax) || pMax <= pMin) {
      const c = spotDisp > 0 ? spotDisp : 100;
      pMin = c * 0.99;
      pMax = c * 1.01;
    }
    const padP = (pMax - pMin) * 0.08;
    pMin -= padP;
    pMax += padP;
    const priceToY = (p) => mainTop + ((pMax - p) / (pMax - pMin)) * mainH;
    const yToPrice = (y) => pMax - ((y - mainTop) / (mainH || 1)) * (pMax - pMin);

    // 1. Main Panel: Time x Strike GEX Heatmap
    const plotRightPad = compact ? 16 : 64;
    const plotSpanW = Math.max(40, mainW - plotRightPad);
    const idxToX = (idx) => (cols.length <= 1 ? plotSpanW * 0.5 : (idx / (cols.length - 1)) * plotSpanW);

    let maxAbsHeat = 0;
    for (const c of cols) {
      for (const lv of c.levels || []) {
        const a = Math.abs(num(lv.value, 0));
        if (a > maxAbsHeat) maxAbsHeat = a;
      }
    }

    c2d.save();
    c2d.beginPath();
    c2d.rect(0, mainTop, mainW, mainH);
    c2d.clip();

    if (maxAbsHeat > 0 && cols.length) {
      for (let ci = 0; ci < cols.length; ci += 1) {
        const xC = idxToX(ci);
        const xPrev = ci > 0 ? (idxToX(ci - 1) + xC) * 0.5 : 0;
        const xNext = ci + 1 < cols.length ? (xC + idxToX(ci + 1)) * 0.5 : mainW;
        const colW = Math.max(2, xNext - xPrev + 0.6);
        const lvls = (cols[ci].levels || []).map((lv) => ({ price: mapPx(lv.price), value: lv.value })).sort((a, b) => a.price - b.price);
        for (let li = 0; li < lvls.length; li += 1) {
          const lv = lvls[li];
          const val = num(lv.value, 0);
          if (Math.abs(val) < maxAbsHeat * 0.03) continue;
          const prevPx = li > 0 ? lvls[li - 1].price : lv.price - (lvls[li + 1] ? lvls[li + 1].price - lv.price : (pMax - pMin) * 0.04);
          const nextPx = li + 1 < lvls.length ? lvls[li + 1].price : lv.price + (lvls[li - 1] ? lv.price - lvls[li - 1].price : (pMax - pMin) * 0.04);
          const yTop = priceToY((lv.price + nextPx) * 0.5);
          const yBot = priceToY((lv.price + prevPx) * 0.5);
          const bandTop = Math.min(yTop, yBot);
          const bandH = Math.max(5, Math.abs(yBot - yTop) * 1.15);
          if (bandTop + bandH < mainTop || bandTop > mainTop + mainH) continue;
          const norm = Math.pow(Math.min(1, Math.abs(val) / maxAbsHeat), 0.62);
          const maxA = light ? 0.55 : 0.72;
          const alpha = Number((0.06 + norm * maxA).toFixed(3));
          const rgb = val >= 0 ? posRgb : negRgb;
          const grad = c2d.createLinearGradient(0, bandTop, 0, bandTop + bandH);
          grad.addColorStop(0, `rgba(${rgb}, 0)`);
          grad.addColorStop(0.5, `rgba(${rgb}, ${alpha})`);
          grad.addColorStop(1, `rgba(${rgb}, 0)`);
          c2d.fillStyle = grad;
          c2d.fillRect(xPrev, bandTop, colW, bandH);
        }
      }
    }

    // Subtle horizontal price grid
    const gridSteps = 8;
    const rawStep = (pMax - pMin) / gridSteps;
    const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, rawStep))));
    const niceMult = rawStep / pow10 >= 5 ? 5 : rawStep / pow10 >= 2 ? 2 : 1;
    const priceStep = niceMult * pow10;
    const firstTick = Math.ceil(pMin / priceStep) * priceStep;
    c2d.strokeStyle = guideLine;
    c2d.lineWidth = 1;
    for (let tick = firstTick; tick <= pMax; tick += priceStep) {
      const y = Math.round(priceToY(tick)) + 0.5;
      c2d.beginPath();
      c2d.moveTo(0, y);
      c2d.lineTo(mainW, y);
      c2d.stroke();
    }

    // Live recording boundary tick if real recorded snapshots began mid-session
    if (surface.firstRecordedIdx > 0 && surface.firstRecordedIdx < cols.length) {
      const rx = Math.round(idxToX(surface.firstRecordedIdx)) + 0.5;
      c2d.save();
      c2d.setLineDash([4, 4]);
      c2d.strokeStyle = light ? "rgba(140, 97, 18, 0.65)" : "rgba(229, 201, 131, 0.55)";
      c2d.beginPath();
      c2d.moveTo(rx, mainTop);
      c2d.lineTo(rx, mainTop + mainH);
      c2d.stroke();
      c2d.setLineDash([]);
      c2d.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
      c2d.fillStyle = goldHex;
      c2d.textAlign = "left";
      c2d.textBaseline = "top";
      c2d.fillText("Live capture", Math.min(mainW - 76, rx + 4), mainTop + 4);
      c2d.restore();
    }

    // Expected Move / To Close reference lines
    if (tc && tcUp && tcDn) {
      const yUp = Math.round(priceToY(tcUp)) + 0.5;
      const yDn = Math.round(priceToY(tcDn)) + 0.5;
      const dispTcMove = Number((tc.moveUsd * tcScale).toFixed(1));
      const dispFullMove = Number((tc.fullDayUsd * tcScale).toFixed(1));
      c2d.save();
      c2d.strokeStyle = goldBright;
      c2d.lineWidth = 1.25;
      c2d.setLineDash([3, 3]);
      c2d.beginPath();
      c2d.moveTo(0, yUp);
      c2d.lineTo(mainW, yUp);
      c2d.stroke();
      c2d.setLineDash([]);
      c2d.beginPath();
      c2d.moveTo(Math.max(0, plotSpanW - 32), yDn);
      c2d.lineTo(mainW, yDn);
      c2d.stroke();

      c2d.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      const lblUp = `${tc.labelPrefix} +${dispTcMove}`;
      const lblEm = `Exp. move ~${dispFullMove}`;
      const lblDn = `${tc.labelPrefix} -${dispTcMove}`;
      const drawTag = (txt, y, bg, fg) => {
        const tw = c2d.measureText(txt).width;
        const tx = Math.max(4, mainW - tw - 8);
        c2d.fillStyle = bg;
        c2d.fillRect(tx - 3, y - 6, tw + 6, 12);
        c2d.fillStyle = fg;
        c2d.textAlign = "left";
        c2d.textBaseline = "middle";
        c2d.fillText(txt, tx, y);
      };
      drawTag(lblUp, yUp - 7, light ? "rgba(246,242,231,0.92)" : "rgba(15,15,20,0.86)", goldBright);
      drawTag(lblEm, yUp + 6, light ? "rgba(246,242,231,0.92)" : "rgba(15,15,20,0.86)", textPrimary);
      drawTag(lblDn, yDn, light ? "rgba(246,242,231,0.92)" : "rgba(15,15,20,0.86)", goldBright);
      c2d.restore();
    }

    // Price line (segmented up green / down blue-cyan just like DeepGamma)
    if (bars.length >= 2) {
      c2d.save();
      c2d.lineWidth = 1.65;
      c2d.lineJoin = "round";
      c2d.lineCap = "round";
      for (let i = 1; i < bars.length; i += 1) {
        const x0 = idxToX(i - 1);
        const y0 = priceToY(mapPx(bars[i - 1].close));
        const x1 = idxToX(i);
        const y1 = priceToY(mapPx(bars[i].close));
        const isUp = bars[i].close >= bars[i - 1].close;
        c2d.strokeStyle = isUp ? (light ? "#15803D" : "#22C55E") : (light ? "#1D4ED8" : "#38BDF8");
        c2d.beginPath();
        c2d.moveTo(x0, y0);
        c2d.lineTo(x1, y1);
        c2d.stroke();
      }
      // Last spot callout badge at tip of series
      const lastB = bars[bars.length - 1];
      const lx = idxToX(bars.length - 1);
      const ly = priceToY(mapPx(lastB.close));
      c2d.fillStyle = "#38BDF8";
      c2d.beginPath();
      c2d.arc(lx, ly, 2.8, 0, Math.PI * 2);
      c2d.fill();
      const pxTxt = fmtSpot(mapPx(lastB.close));
      c2d.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      const tw = c2d.measureText(pxTxt).width;
      const bx = Math.min(mainW - tw - 10, lx + 6);
      c2d.fillStyle = light ? "#1D4ED8" : "#2563EB";
      c2d.fillRect(bx, ly - 7, tw + 8, 14);
      c2d.fillStyle = "#F8FAFC";
      c2d.textAlign = "left";
      c2d.textBaseline = "middle";
      c2d.fillText(pxTxt, bx + 4, ly);
      c2d.restore();
    }
    c2d.restore();

    // 2. Price Y-Axis Gutter
    c2d.save();
    c2d.fillStyle = bgCanvas;
    c2d.fillRect(axisLeft, mainTop, axisW, mainH);
    c2d.strokeStyle = hairline;
    c2d.lineWidth = 1;
    c2d.beginPath();
    c2d.moveTo(Math.round(axisLeft) + 0.5, 0);
    c2d.lineTo(Math.round(axisLeft) + 0.5, cssH);
    c2d.stroke();
    c2d.font = '500 9.5px "JetBrains Mono", ui-monospace, monospace';
    c2d.fillStyle = textMuted;
    c2d.textAlign = "center";
    c2d.textBaseline = "middle";
    for (let tick = firstTick; tick <= pMax; tick += priceStep) {
      const y = priceToY(tick);
      if (y < mainTop + 8 || y > mainTop + mainH - 8) continue;
      c2d.fillText(tick >= 1000 ? tick.toFixed(0) : tick.toFixed(2), axisLeft + axisW * 0.5, y);
    }
    if (spotDisp > 0) {
      const sy = Math.max(mainTop + 8, Math.min(mainTop + mainH - 8, priceToY(spotDisp)));
      c2d.fillStyle = light ? "#1B1E17" : "#F4F4F5";
      c2d.fillRect(axisLeft + 2, sy - 7, axisW - 4, 14);
      c2d.fillStyle = light ? "#F6F2E7" : "#07080C";
      c2d.font = `600 ${compact && spotDisp >= 10000 ? "8.5px" : "9.5px"} "JetBrains Mono", ui-monospace, monospace`;
      const spotAxisTxt = compact && spotDisp >= 10000 ? Math.round(spotDisp).toString() : spotDisp.toFixed(2);
      c2d.fillText(spotAxisTxt, axisLeft + axisW * 0.5, sy);
    }
    c2d.restore();

    // 3. Bottom-Left Panel: MM Pressure
    c2d.save();
    c2d.fillStyle = bgSub;
    c2d.fillRect(0, mmTop, mainW + axisW, mmH);
    c2d.strokeStyle = hairline;
    c2d.lineWidth = 1;
    c2d.beginPath();
    c2d.moveTo(0, Math.round(mmTop) + 0.5);
    c2d.lineTo(mainW + axisW, Math.round(mmTop) + 0.5);
    c2d.stroke();

    const mmPts = surface.mmPressure || [];
    const sigPts = surface.mmSignal || [];
    if (mmPts.length >= 2) {
      let mMin = 0;
      let mMax = 0;
      for (const p of mmPts) {
        if (p.value < mMin) mMin = p.value;
        if (p.value > mMax) mMax = p.value;
      }
      if (Math.abs(mMax - mMin) < 1e-6) {
        mMin -= 1e6;
        mMax += 1e6;
      }
      const mPad = (mMax - mMin) * 0.12;
      mMin -= mPad;
      mMax += mPad;
      const mPlotTop = mmTop + 16;
      const mPlotH = Math.max(24, mmH - 22);
      const valToMY = (v) => mPlotTop + ((mMax - v) / (mMax - mMin)) * mPlotH;
      const lastMm = mmPts[mmPts.length - 1].value;
      const isNegMm = lastMm < 0;
      const lastX = idxToX(mmPts.length - 1);

      c2d.save();
      c2d.beginPath();
      c2d.rect(0, mmTop + 1, mainW, mmH - 1);
      c2d.clip();

      // Luminous directional backdrop behind silhouette (matching DeepGamma MM Pressure)
      const bgGrad = c2d.createLinearGradient(0, mPlotTop, 0, mPlotTop + mPlotH);
      if (isNegMm) {
        bgGrad.addColorStop(0, `rgba(${negRgb}, ${light ? 0.42 : 0.72})`);
        bgGrad.addColorStop(1, `rgba(${negRgb}, ${light ? 0.16 : 0.24})`);
      } else {
        bgGrad.addColorStop(0, `rgba(${posRgb}, ${light ? 0.42 : 0.70})`);
        bgGrad.addColorStop(1, `rgba(${posRgb}, ${light ? 0.14 : 0.22})`);
      }
      c2d.fillStyle = bgGrad;
      c2d.fillRect(0, mPlotTop, Math.max(10, lastX), mPlotH);

      // Cutout silhouette beneath curve
      c2d.beginPath();
      c2d.moveTo(0, mPlotTop + mPlotH);
      for (let i = 0; i < mmPts.length; i += 1) {
        c2d.lineTo(idxToX(i), valToMY(mmPts[i].value));
      }
      c2d.lineTo(lastX, mPlotTop + mPlotH);
      c2d.closePath();
      c2d.fillStyle = bgCanvas;
      c2d.fill();

      // Zero line
      if (mMin < 0 && mMax > 0) {
        const zy = Math.round(valToMY(0)) + 0.5;
        c2d.setLineDash([3, 3]);
        c2d.strokeStyle = hairline;
        c2d.beginPath();
        c2d.moveTo(0, zy);
        c2d.lineTo(mainW, zy);
        c2d.stroke();
        c2d.setLineDash([]);
      }

      // Main pressure edge + thin gold EMA signal curve
      c2d.beginPath();
      c2d.strokeStyle = isNegMm ? negHex : posHex;
      c2d.lineWidth = 1.4;
      mmPts.forEach((p, idx) => (idx === 0 ? c2d.moveTo(idxToX(idx), valToMY(p.value)) : c2d.lineTo(idxToX(idx), valToMY(p.value))));
      c2d.stroke();

      c2d.beginPath();
      c2d.strokeStyle = goldBright;
      c2d.lineWidth = 1.1;
      sigPts.forEach((p, idx) => (idx === 0 ? c2d.moveTo(idxToX(idx), valToMY(p.value)) : c2d.lineTo(idxToX(idx), valToMY(p.value))));
      c2d.stroke();
      c2d.restore();

      // Right-edge MM Pressure axis ticks
      c2d.font = '500 9.5px "JetBrains Mono", ui-monospace, monospace';
      c2d.fillStyle = textMuted;
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      const ticks = [mMax, (mMax + mMin) * 0.5, mMin];
      for (const tv of ticks) {
        const ty = Math.max(mPlotTop + 4, Math.min(mPlotTop + mPlotH - 4, valToMY(tv)));
        c2d.fillText(fmtGexCompact(tv), axisLeft + axisW * 0.5, ty);
      }
    }
    c2d.font = '600 10px "Inter", system-ui, sans-serif';
    c2d.fillStyle = textPrimary;
    c2d.textAlign = "left";
    c2d.textBaseline = "top";
    c2d.fillText("MM Pressure", 8, mmTop + 4);
    c2d.restore();

    // 4. Center-Right Panel: H - GEX Smooth Hedging Distribution Curve
    if (hGexW > 0) {
      c2d.save();
      c2d.fillStyle = bgCanvas;
      c2d.fillRect(hGexLeft, 0, hGexW, cssH);
      c2d.strokeStyle = hairline;
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.moveTo(Math.round(hGexLeft) + 0.5, 0);
      c2d.lineTo(Math.round(hGexLeft) + 0.5, cssH);
      c2d.stroke();

      c2d.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      c2d.fillStyle = textMuted;
      c2d.textAlign = "center";
      c2d.textBaseline = "top";
      c2d.fillText("H - GEX", hGexLeft + hGexW * 0.5, 4);

      let maxAbsH = 0;
      for (const r of strikeRows) maxAbsH = Math.max(maxAbsH, Math.abs(num(r.hGex, 0)));
      if (maxAbsH > 0 && strikeRows.length >= 2) {
        const baseX = Math.round(hGexLeft + hGexW * 0.28) + 0.5;
        const maxSpan = Math.max(18, hGexW * 0.62);
        const pts = strikeRows
          .map((r) => ({ y: priceToY(r.dispStrike), val: num(r.hGex, 0) }))
          .filter((p) => p.y >= mainTop - 30 && p.y <= mainTop + mainH + 30)
          .sort((a, b) => a.y - b.y);
        if (pts.length >= 2) {
          const domNeg = pts.reduce((acc, p) => acc + p.val, 0) < 0;
          const rgb = domNeg ? negRgb : posRgb;
          c2d.save();
          c2d.beginPath();
          c2d.rect(hGexLeft + 1, mainTop, hGexW - 2, mainH);
          c2d.clip();

          // Filled smooth curve
          c2d.beginPath();
          c2d.moveTo(baseX, pts[0].y);
          for (let i = 0; i < pts.length; i += 1) {
            const pxX = baseX + (Math.abs(pts[i].val) / maxAbsH) * maxSpan;
            if (i === 0) {
              c2d.lineTo(pxX, pts[i].y);
            } else {
              const prevX = baseX + (Math.abs(pts[i - 1].val) / maxAbsH) * maxSpan;
              c2d.quadraticCurveTo(prevX, pts[i - 1].y, (prevX + pxX) * 0.5, (pts[i - 1].y + pts[i].y) * 0.5);
            }
          }
          const lastP = pts[pts.length - 1];
          c2d.lineTo(baseX + (Math.abs(lastP.val) / maxAbsH) * maxSpan, lastP.y);
          c2d.lineTo(baseX, lastP.y);
          c2d.closePath();
          const hGrad = c2d.createLinearGradient(baseX, 0, hGexLeft + hGexW, 0);
          hGrad.addColorStop(0, `rgba(${rgb}, 0.08)`);
          hGrad.addColorStop(1, `rgba(${rgb}, ${light ? 0.52 : 0.72})`);
          c2d.fillStyle = hGrad;
          c2d.fill();
          c2d.strokeStyle = `rgba(${rgb}, 0.9)`;
          c2d.lineWidth = 1.25;
          c2d.stroke();

          // Dotted gold inner contour
          c2d.beginPath();
          c2d.setLineDash([2, 3]);
          c2d.strokeStyle = goldBright;
          c2d.lineWidth = 1;
          pts.forEach((p, idx) => {
            const gx = baseX + (Math.abs(p.val) / maxAbsH) * maxSpan * 0.55;
            if (idx === 0) c2d.moveTo(gx, p.y);
            else c2d.lineTo(gx, p.y);
          });
          c2d.stroke();
          c2d.setLineDash([]);

          // Spot pointer triangle/dot
          if (spotDisp > 0) {
            const sy = priceToY(spotDisp);
            c2d.fillStyle = "#38BDF8";
            c2d.beginPath();
            c2d.arc(baseX + maxSpan * 0.88, sy, 3.2, 0, Math.PI * 2);
            c2d.fill();
          }
          c2d.restore();
        }
      }
      c2d.restore();
    }

    // 5. Far-Right Panel: GEX (MM) Signed Strike-Level Ladder
    c2d.save();
    c2d.fillStyle = bgCanvas;
    c2d.fillRect(ladderLeft, 0, ladderW, cssH);
    c2d.strokeStyle = hairline;
    c2d.lineWidth = 1;
    c2d.beginPath();
    c2d.moveTo(Math.round(ladderLeft) + 0.5, 0);
    c2d.lineTo(Math.round(ladderLeft) + 0.5, cssH);
    c2d.stroke();

    c2d.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    c2d.fillStyle = textMuted;
    c2d.textAlign = "center";
    c2d.textBaseline = "top";
    c2d.fillText("GEX (MM)", ladderLeft + ladderW * 0.5, 4);

    const zeroX = Math.round(ladderLeft + ladderW * 0.60) + 0.5;
    const negSpan = Math.max(24, zeroX - ladderLeft - 8);
    const posSpan = Math.max(18, cssW - zeroX - 8);

    // H / M / 0 / M / H guide lines on row 2 below header (zero header collision)
    const guides = [
      [ladderLeft + 10, "H"],
      [ladderLeft + negSpan * 0.52, "M"],
      [zeroX, ""],
      [zeroX + posSpan * 0.55, "M"],
      [cssW - 10, "H"],
    ];
    c2d.font = '500 8.5px "JetBrains Mono", ui-monospace, monospace';
    for (const [gx, gLbl] of guides) {
      c2d.strokeStyle = gLbl ? guideLine : hairline;
      c2d.beginPath();
      c2d.moveTo(Math.round(gx) + 0.5, mainTop);
      c2d.lineTo(Math.round(gx) + 0.5, mainTop + mainH);
      c2d.stroke();
      if (gLbl && !compact) {
        c2d.fillStyle = textMuted;
        c2d.textAlign = "center";
        c2d.textBaseline = "top";
        c2d.fillText(gLbl, gx, 16);
      }
    }

    let maxAbsNet = 0;
    for (const r of strikeRows) maxAbsNet = Math.max(maxAbsNet, Math.abs(num(r.netGex, 0)));
    if (maxAbsNet > 0) {
      const barH = Math.max(6, Math.min(14, Math.round(mainH / Math.max(18, strikeRows.length * 1.35))));
      let lastLblY = -999;
      c2d.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
      for (const r of strikeRows) {
        const y = priceToY(r.dispStrike);
        if (y < mainTop + 4 || y > mainTop + mainH - 4) continue;
        const nv = num(r.netGex, 0);
        if (Math.abs(nv) < maxAbsNet * 0.015) continue;
        const frac = Math.min(1, Math.abs(nv) / maxAbsNet);
        const by = Math.round(y - barH * 0.5);
        const isGold = Boolean(r.highlight);
        const barW = nv >= 0 ? Math.max(2, Math.round(frac * posSpan)) : Math.max(2, Math.round(frac * negSpan));
        const barX = nv >= 0 ? Math.round(zeroX) + 1 : Math.round(zeroX) - barW;
        c2d.fillStyle = isGold
          ? (light ? "rgba(180, 122, 16, 0.90)" : "rgba(234, 179, 8, 0.88)")
          : nv >= 0
            ? `rgba(${posRgb}, ${light ? 0.72 : 0.78})`
            : `rgba(${negRgb}, ${light ? 0.72 : 0.82})`;
        c2d.fillRect(barX, by, barW, barH);
        if (isGold) {
          c2d.strokeStyle = goldBright;
          c2d.strokeRect(barX, by, barW, barH);
        }
        if (r.label && (isGold || frac >= 0.16) && Math.abs(y - lastLblY) >= 12) {
          lastLblY = y;
          const lw = c2d.measureText(r.label).width;
          c2d.textBaseline = "middle";
          const fitsInside = barW >= lw + 8 && barH >= 9;
          if (fitsInside) {
            c2d.fillStyle = isGold ? (light ? "#FBF8F0" : "#07080C") : (light ? "#FBF8F0" : "#07080C");
            c2d.textAlign = nv >= 0 ? "right" : "left";
            c2d.fillText(r.label, nv >= 0 ? barX + barW - 4 : barX + 4, y);
          } else {
            c2d.fillStyle = isGold ? goldBright : textPrimary;
            if (nv >= 0) {
              const outX = barX + barW + 3;
              if (outX + lw <= cssW - 3) {
                c2d.textAlign = "left";
                c2d.fillText(r.label, outX, y);
              } else {
                c2d.textAlign = "right";
                c2d.fillText(r.label, cssW - 3, y);
              }
            } else {
              const outX = barX - 3;
              if (outX - lw >= ladderLeft + 3) {
                c2d.textAlign = "right";
                c2d.fillText(r.label, outX, y);
              } else {
                c2d.textAlign = "left";
                c2d.fillText(r.label, ladderLeft + 3, y);
              }
            }
          }
        }
      }
    }
    c2d.restore();

    // 6. Interactive Crosshair overlay + Readout update
    if (hoverPt && hoverPt.x >= 0 && hoverPt.x <= mainW && hoverPt.y >= mainTop && hoverPt.y <= cssH) {
      c2d.save();
      c2d.setLineDash([3, 3]);
      c2d.strokeStyle = light ? "rgba(27,30,23,0.45)" : "rgba(244,244,245,0.40)";
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.moveTo(Math.round(hoverPt.x) + 0.5, mainTop);
      c2d.lineTo(Math.round(hoverPt.x) + 0.5, cssH);
      if (hoverPt.y <= mainTop + mainH) {
        c2d.moveTo(0, Math.round(hoverPt.y) + 0.5);
        c2d.lineTo(cssW, Math.round(hoverPt.y) + 0.5);
      }
      c2d.stroke();
      c2d.restore();

      const colIdx = Math.max(0, Math.min(cols.length - 1, Math.round((hoverPt.x / (plotSpanW || 1)) * Math.max(1, cols.length - 1))));
      const col = cols[colIdx];
      const mmV = surface.mmPressure?.[colIdx]?.value ?? 0;
      const hoverPx = hoverPt.y <= mainTop + mainH ? yToPrice(hoverPt.y) : mapPx(col?.spot || analytics.spot);
      let nearStrike = null;
      let bestDist = Infinity;
      for (const r of strikeRows) {
        const d = Math.abs(r.dispStrike - hoverPx);
        if (d < bestDist) {
          bestDist = d;
          nearStrike = r;
        }
      }
      const readoutEl = container.querySelector("#oh-gex-readout-main");
      if (readoutEl && col) {
        const tsStr = new Date(col.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        readoutEl.textContent = `${tsStr} · Price ${fmtSpot(mapPx(col.spot))} · Strike ${nearStrike ? fmtStrike(nearStrike.dispStrike) : "—"} Net GEX ${nearStrike ? fmtUsdCompact(nearStrike.netGex) : "—"} · H-GEX ${nearStrike ? fmtUsdCompact(nearStrike.hGex) : "—"} · MM Pressure ${fmtUsdCompact(mmV)}`;
      }
    }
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
    const termReadoutText = `${fmtExpShort(hoverRow.expiration)} (${hoverRow.exp_bucket === "0dte" ? "0DTE" : hoverRow.exp_bucket === "1dte" ? "1DTE" : `${Math.round(hoverRow.dte)}d`}) · ATM IV ${(hoverRow.atm_iv * 100).toFixed(2)}% · EM ±1σ ${state.basisMappingEnabled ? `${hoverMoveScaled.toFixed(2)} pts` : `$${hoverMoveScaled.toFixed(2)}`} (±${hoverRow.expected_move_pct.toFixed(2)}%) · ±2σ ${state.basisMappingEnabled ? `${(hoverMoveScaled * 2).toFixed(2)} pts` : `$${(hoverMoveScaled * 2).toFixed(2)}`}`;

    return `
      <div class="oh-exp-section">
        <div class="oh-exp-head">
          <div class="oh-exp-title">IV Term Structure & Expected Move (±1σ / ±2σ)</div>
          <div class="oh-legend">
            <span><i class="oh-dot" style="background:${regime.dot};"></i>${esc(regime.label)}</span>
          </div>
        </div>
        <div class="oh-inspector" id="oh-term-readout">
          <span>${esc(termReadoutText)}</span>
          <span>Click any row to focus EM ±1σ/±2σ horizon</span>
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
              <text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary, #A1A1AA)" font-size="10" font-family="ui-monospace, monospace">${p.t.exp_bucket === "0dte" ? "0D" : p.t.exp_bucket === "1dte" ? "1D" : `${Math.round(p.t.dte)}d`}</text>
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
                <th>EM ±2σ (${state.basisMappingEnabled ? "pts" : "$"})</th>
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
                  const dteLbl = r.exp_bucket === "0dte" ? `0D (${r.dte.toFixed(2)})` : r.exp_bucket === "1dte" ? `1D (${r.dte.toFixed(2)})` : r.dte >= 1 ? Math.round(r.dte) : r.dte.toFixed(2);
                  return `
                <tr class="oh-term-row${isAct ? " active" : ""}" data-term-exp="${esc(r.expiration)}">
                  <td class="oh-sticky">${esc(fmtExpShort(r.expiration))} (${esc(r.expiration)})</td>
                  <td>${esc(dteLbl)}</td>
                  <td class="oh-sky">${esc(`${(r.atm_iv * 100).toFixed(2)}%`)}</td>
                  <td class="${Number(r.rr_25d || 0) >= 0 ? "oh-pos" : "oh-neg"}">${esc(rrStr)}</td>
                  <td>${esc(bfStr)}</td>
                  <td>${esc(state.basisMappingEnabled ? `±${emScaled.toFixed(2)}` : `±$${emScaled.toFixed(2)}`)}</td>
                  <td>${esc(state.basisMappingEnabled ? `±${(emScaled * 2).toFixed(2)}` : `±$${(emScaled * 2).toFixed(2)}`)}</td>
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
    const isDex = state.metric === "dex";
    const isVanna = state.metric === "vanna";
    const isCharm = state.metric === "charm";
    const isDollarGreek = isGex || isDex || isVanna || isCharm;
    const isOi = state.metric === "oi";
    const title = isGex
      ? "Gamma exposure by expiration"
      : isDex
        ? "Delta exposure (DEX) by expiration"
        : isVanna
          ? "Vanna exposure by expiration"
          : isCharm
            ? "Charm exposure by expiration"
            : isOi
              ? "Open interest by expiration"
              : "Volume by expiration";

    const vals = rows.map((r) => ({
      exp: r.exp,
      c: isGex ? Math.abs(r.callGex) : isDex ? Math.abs(r.callDex) : isVanna ? Math.abs(r.callVanna) : isCharm ? Math.abs(r.callCharm) : isOi ? r.callOi : r.callVol,
      p: isGex ? Math.abs(r.putGex) : isDex ? Math.abs(r.putDex) : isVanna ? Math.abs(r.putVanna) : isCharm ? Math.abs(r.putCharm) : isOi ? r.putOi : r.putVol,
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
          <rect x="${(cx - barW - 2).toFixed(1)}" y="${cY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, cH).toFixed(1)}" fill="${isDollarGreek ? "var(--oh-pos-ink)" : "var(--oh-call-fill)"}" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Calls: ${esc(isDollarGreek ? fmtUsdCompact(v.c) : fmtNum(v.c))}</title>
          </rect>
          <rect x="${(cx + 2).toFixed(1)}" y="${pY.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, pH).toFixed(1)}" fill="var(--oh-put-ink)" opacity="0.85" rx="2">
            <title>${esc(fmtExpShort(v.exp))} Puts: ${esc(isDollarGreek ? fmtUsdCompact(-v.p) : fmtNum(v.p))}</title>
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
            <span><i class="oh-dot" style="background:${isDollarGreek ? "var(--oh-pos-ink)" : "var(--oh-call-fill)"};"></i>Calls</span>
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
          <span>Hover or click any cell to inspect Vol, OI, IV, Delta, Gamma, GEX, DEX, Vanna, and Charm.</span>
          <span>Total Vol ${esc(fmtNum(analytics.totalCallVol + analytics.totalPutVol))} · Total OI ${esc(fmtNum(analytics.totalCallOi + analytics.totalPutOi))}</span>
        </div>
      `;
    }
    const sideLabel = c.side === "call" ? "Call" : "Put";
    return `
      <div class="oh-inspector" id="oh-inspector">
        <span style="color:var(--text-primary,#F4F4F5);font-weight:600;">${esc(state.chain.symbol)} ${esc(fmtExpShort(c.expiration))} · ${esc(fmtStrike(c.strike))} ${sideLabel}</span>
        <span>Vol ${esc(fmtNum(c.volume))} · OI ${esc(fmtNum(c.open_interest))} · IV ${esc(c.iv ? (c.iv * 100).toFixed(1) + "%" : "—")} · Δ ${esc(c.delta.toFixed(2))} · Γ ${esc(c.gamma.toFixed(5))} · GEX ${esc(fmtUsdCompact(c.gex))} · DEX ${esc(fmtUsdCompact(c.dex))} · Vanna ${esc(fmtUsdCompact(c.vannaUsd))} · Charm ${esc(fmtUsdCompact(c.charmUsd))}</span>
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
    const isConnectingNew = Boolean(
      state.loading && (isSample || normSymbol(chain.symbol) !== state.symbol)
    );
    const gateBlocked = !isConnectingNew && isSample && state.provider !== "sample" && !state.allowSamplePreview;
    const isAirplaneGate = isSample && /airplane mode/i.test(String(chain.delayed_notice || ""));
    const statusDotColor = isConnectingNew
      ? "var(--oh-gold-ink)"
      : isSample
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
    const feedSummary = isConnectingNew
      ? "Connecting…"
      : isSample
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
    const em2MoveScaled = emMoveScaled !== null ? emMoveScaled * 2 : null;
    const emValStr =
      em && emMoveScaled !== null
        ? `${useBasis ? `±${emMoveScaled.toFixed(2)} pts` : `±$${emMoveScaled.toFixed(2)}`}`
        : "—";
    const em2ValStr =
      em && em2MoveScaled !== null
        ? `${useBasis ? `±${em2MoveScaled.toFixed(2)} pts` : `±$${em2MoveScaled.toFixed(2)}`}`
        : "—";
    const emPctStr = em ? `±${em.move_pct.toFixed(1)}%` : "";
    const emBucketLbl = em?.exp_bucket === "0dte" ? "0DTE" : em?.exp_bucket === "1dte" ? "1DTE" : `${em ? (em.dte >= 1 ? `${Math.round(em.dte)}d` : `${em.dte.toFixed(2)}d`) : ""}`;
    const emMetaStr = em
      ? `${fmtExpShort(em.expiration)} · ${emBucketLbl} · IV ${(em.atm_iv * 100).toFixed(1)}%`
      : "Front expiration ±1σ / ±2σ";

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
      const isSignedGreek = state.metric === "gex" || state.metric === "dex" || state.metric === "vanna" || state.metric === "charm";
      const metricValue = (cell) => {
        if (!cell) return 0;
        if (state.metric === "volume") return cell.volume;
        if (state.metric === "oi") return cell.open_interest;
        if (state.metric === "vol_oi") return cell.volOi;
        if (state.metric === "dex") return cell.dex;
        if (state.metric === "vanna") return cell.vannaUsd;
        if (state.metric === "charm") return cell.charmUsd;
        return cell.gex;
      };
      const metricMaxAbs =
        state.metric === "dex"
          ? analytics.maxAbsDex
          : state.metric === "vanna"
            ? analytics.maxAbsVanna
            : state.metric === "charm"
              ? analytics.maxAbsCharm
              : analytics.maxAbsGex;
      for (const exp of analytics.exps) {
        if (showCalls) {
          const ck = `${k}|${exp}|call`;
          const cell = analytics.cellMap.get(ck);
          const rawVal = metricValue(cell);
          const displayVal = !cell || Math.abs(rawVal) < 1e-9
            ? "—"
            : isSignedGreek
              ? fmtUsdCompact(rawVal)
              : state.metric === "vol_oi"
                ? `${rawVal.toFixed(1)}x`
                : fmtNum(rawVal);
          const bg = isSignedGreek
            ? heatBg(rawVal, metricMaxAbs, rawVal >= 0 ? "pos" : "neg", state.scale)
            : heatBg(rawVal, state.metric === "vol_oi" ? Math.min(20, analytics.maxCallVal) : analytics.maxCallVal, "call", state.scale);
          const selCls = state.selectedKey === ck ? " oh-selected" : "";
          const empCls = displayVal === "—" ? " oh-empty" : "";
          cellsHtml += `<td class="oh-cell oh-sep${selCls}${empCls}" data-cell-key="${esc(ck)}" style="background:${bg};">${esc(displayVal)}</td>`;
        }
        if (showPuts) {
          const pk = `${k}|${exp}|put`;
          const cell = analytics.cellMap.get(pk);
          const rawVal = metricValue(cell);
          const displayVal = !cell || Math.abs(rawVal) < 1e-9
            ? "—"
            : isSignedGreek
              ? fmtUsdCompact(rawVal)
              : state.metric === "vol_oi"
                ? `${rawVal.toFixed(1)}x`
                : fmtNum(rawVal);
          const bg = isSignedGreek
            ? heatBg(rawVal, metricMaxAbs, rawVal >= 0 ? "pos" : "neg", state.scale)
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
      { id: "tastytrade", label: "tastytrade (BYO)" },
      { id: "alpaca", label: "Alpaca (BYO)" },
      { id: "public", label: "Public.com (BYO)" },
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
            ["dex", "Net DEX"],
            ["vanna", "Vanna"],
            ["charm", "Charm"],
            ["vol_oi", "Vol / OI"],
          ]
            .map(([k, lbl]) => `<button type="button" class="oh-tab${state.metric === k ? " active" : ""}" data-oh-metric="${k}">${lbl}</button>`)
            .join("")}
        </div>
        <div class="oh-filter-group">
          ${[
            ["0dte", "0DTE"],
            ["1dte", "1DTE"],
            ["next", "Next 2"],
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
          : analytics.horizonFallbackNotice
            ? `<div class="oh-notice" id="oh-horizon-notice">${esc(analytics.horizonFallbackNotice)}</div>`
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
      state.viewMode === "intraday_gex"
        ? renderIntradayGexView(analytics)
        : state.viewMode === "smile"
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
              ["intraday_gex", "Intraday GEX"],
              ["smile", "IV Smile"],
              ["term", "Term Structure"],
              ["tape", "Trade Tape"],
              ["screener", "Screener"],
            ]
              .map(([k, lbl]) => `<button type="button" class="oh-tab${state.viewMode === k ? " active" : ""}" data-oh-view="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <div class="oh-sub">
            ${em ? `EM ±1σ: <strong class="oh-sky">${esc(emValStr)}</strong> · ±2σ: <strong class="oh-sky">${esc(em2ValStr)}</strong>${emPctStr ? ` (${esc(emPctStr)})` : ""} · P/C ${esc(analytics.pcRatio > 0 ? analytics.pcRatio.toFixed(2) : "—")}` : ""}
          </div>
        </div>

        ${renderBasisBar(oa)}

        <div class="oh-gate-stage">
          ${
            isConnectingNew
              ? `
                <div class="oh-gate-overlay" id="oh-loading-overlay">
                  <div class="oh-gate-card">
                    <h2 class="oh-gate-title">Loading ${esc(state.symbol)} options…</h2>
                    <p class="oh-gate-copy">Fetching live chain, open interest, and dealer Greeks.</p>
                  </div>
                </div>
              `
              : gateBlocked
                ? `
                  <div class="oh-gate-overlay" id="oh-gate-overlay">
                    <div class="oh-gate-card">
                      <h2 class="oh-gate-title">${esc(isAirplaneGate ? "Airplane Mode is on" : `Connect free data for ${chain.symbol}`)}</h2>
                      <p class="oh-gate-copy">${
                        isAirplaneGate
                          ? "Turn off Airplane Mode for live crypto options, preview the offline sample snapshot, or import a local CSV/JSON options snapshot."
                          : `US equity options require a free personal feed key — tastytrade ($0), Alpaca ($0, no deposit), Tradier Sandbox ($0, 15m delayed), or Charles Schwab ($0 with funded account).`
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
          <div class="${gateBlocked || isConnectingNew ? "oh-blurred" : ""}"${gateBlocked || isConnectingNew ? ' aria-hidden="true"' : ""}>
            <div class="oh-kpis">
              <div>
                <div class="oh-kpi-label">Call wall / Put wall</div>
                <div class="oh-kpi-val">
                  <span class="oh-pos">${esc(dispCallWall !== null ? fmtStrike(dispCallWall) : "—")}</span>
                  <span style="color:var(--text-muted,#71717A);margin:0 4px;">/</span>
                  <span class="oh-neg">${esc(dispPutWall !== null ? fmtStrike(dispPutWall) : "—")}</span>
                </div>
                <div class="oh-kpi-meta">${cwDist || pwDist ? `${cwDist ? `CW ${cwDist}` : ""}${cwDist && pwDist ? " · " : ""}${pwDist ? `PW ${pwDist}` : ""} · ` : ""}0G ${esc(dispZeroGamma !== null ? fmtSpot(dispZeroGamma) : "—")} · MP ${esc(dispMaxPain !== null ? fmtStrike(dispMaxPain) : "—")}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Dealer GEX / DEX</div>
                <div class="oh-kpi-val">
                  <span class="${analytics.totalNetGex >= 0 ? "oh-pos" : "oh-neg"}">${esc(fmtUsdCompact(analytics.totalNetGex))}</span>
                  <span style="color:var(--text-muted,#71717A);margin:0 4px;">·</span>
                  <span class="${analytics.totalDex >= 0 ? "oh-pos" : "oh-neg"}" style="font-size:14px;">${esc(fmtUsdCompact(analytics.totalDex))}</span>
                </div>
                <div class="oh-kpi-meta">Vanna ${esc(fmtUsdCompact(analytics.totalVanna))} · Charm ${esc(fmtUsdCompact(analytics.totalCharm))}</div>
              </div>
              <div>
                <div class="oh-kpi-label">Expected move (±1σ / ±2σ)</div>
                <div class="oh-kpi-val oh-sky">${esc(emValStr)} <span style="font-size:12px;font-weight:500;">(${esc(em2ValStr)} 2σ)</span></div>
                <div class="oh-kpi-meta">${esc(emMetaStr)}${emPctStr ? ` · ${esc(emPctStr)}` : ""} · Top Vol ${esc(dispTopVol !== null ? fmtStrike(dispTopVol) : "—")}</div>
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
    state.gexBars = [];
    state.gexBarsSymbol = "";
    state.gexRecordedSnapshots = [];
    state.gexLoadedSnapKey = "";
    state.gexHover = null;
    loadChain();
    if (state.viewMode === "tape") loadTape();
    if (state.viewMode === "intraday_gex") {
      void loadRecordedGexSnapshots();
      void loadGexBars();
    }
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

    on(container.querySelector("#oh-btn-refresh"), "click", () => loadChain({ forceRefresh: true }));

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
        if (state.viewMode === "intraday_gex") {
          void loadRecordedGexSnapshots();
          void loadGexBars();
          syncGexAutoTimer();
        } else {
          syncGexAutoTimer();
        }
      });
    });

    if (state.viewMode === "intraday_gex") {
      const gexCanvas = container.querySelector("#oh-gex-canvas");
      if (gexCanvas && state.gexLastSurface) {
        drawIntradayGexCanvas(gexCanvas, state.gexLastSurface, analytics, state.gexHover);
        const onMove = (ev) => {
          const rect = typeof gexCanvas.getBoundingClientRect === "function" ? gexCanvas.getBoundingClientRect() : null;
          if (!rect) return;
          const clientX = ev.touches?.[0]?.clientX ?? ev.clientX;
          const clientY = ev.touches?.[0]?.clientY ?? ev.clientY;
          state.gexHover = { x: clientX - rect.left, y: clientY - rect.top };
          drawIntradayGexCanvas(gexCanvas, state.gexLastSurface, analytics, state.gexHover);
        };
        on(gexCanvas, "mousemove", onMove);
        on(gexCanvas, "touchstart", onMove);
        on(gexCanvas, "mouseleave", () => {
          state.gexHover = null;
          drawIntradayGexCanvas(gexCanvas, state.gexLastSurface, analytics, null);
        });
      }
      container.querySelectorAll("[data-oh-gex-tf]").forEach((btn) => {
        on(btn, "click", () => {
          const nextTf = btn.getAttribute("data-oh-gex-tf") || "1m";
          if (nextTf !== state.gexTf) {
            state.gexTf = nextTf;
            state.gexBarsTf = "";
            render();
            void loadGexBars();
          }
        });
      });
      container.querySelectorAll("[data-oh-gex-pal]").forEach((btn) => {
        on(btn, "click", () => {
          state.gexPalette = btn.getAttribute("data-oh-gex-pal") === "obsidian" ? "obsidian" : "deepgamma";
          render();
        });
      });
      on(container.querySelector("#oh-gex-autorec"), "click", () => {
        state.gexAutoRecord = !state.gexAutoRecord;
        syncGexAutoTimer();
        render();
      });
      on(container.querySelector("#oh-gex-clear"), "click", async () => {
        state.gexRecordedSnapshots = [];
        if (typeof ctx.setData === "function") {
          try {
            await ctx.setData(gexStorageKey(state.symbol), []);
          } catch {
            /* ignore */
          }
        }
        render();
      });
    }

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

    const persistPinnedLevelsToChart = async ({ openChart = true, showToastMsg = true, onlyIfAlreadyPinned = false } = {}) => {
      if (!state.chain || !Array.isArray(state.chain.contracts) || !state.chain.contracts.length) return false;
      const curAnalytics = computeChainAnalytics(state.chain, {
        metric: state.metric,
        horizon: state.horizon,
        side: state.side,
        window: state.window,
        scale: state.scale,
        selectedExp: state.selectedExp,
        futuresSpot: state.futuresSpot,
        manualBasisOffset: state.manualBasisOffset,
      });
      const sym = normSymbol(state.chain?.symbol || state.symbol);
      const oa = curAnalytics.optionsAnalytics;
      const em = oa?.expected_move;
      const bm = oa?.basis_mapping;

      if (onlyIfAlreadyPinned && typeof ctx.getSetting === "function") {
        const existingMap = ctx.getSetting("pinned_levels_by_symbol", {}) || {};
        const targetsToCheck = [sym, ...(bm && bm.supported && Array.isArray(bm.targets) ? bm.targets : [])];
        const alreadyPinned = targetsToCheck.some((t) => existingMap && typeof existingMap === "object" && Boolean(existingMap[t]));
        if (!alreadyPinned) return false;
      }

      const nowIso = new Date().toISOString();

      const cashEm = em
        ? {
            expiration: em.expiration,
            expBucket: em.exp_bucket || "term",
            dte: em.dte,
            atmIv: em.atm_iv,
            moveUsd: em.move_usd,
            movePct: em.move_pct,
            upper1Sigma: em.upper_1sigma,
            lower1Sigma: em.lower_1sigma,
            upper2Sigma: em.upper_2sigma,
            lower2Sigma: em.lower_2sigma,
          }
        : null;

      const pinSurface =
        !onlyIfAlreadyPinned && state.gexLastSurface && state.gexLastSurface.symbol === sym
          ? state.gexLastSurface
          : computeIntradayGexSurface(state.chain, state.gexBars, state.gexRecordedSnapshots, {
              symbol: sym,
              horizon: state.horizon,
              tf: state.gexTf,
            });
      const rawCols = Array.isArray(pinSurface?.columns) ? pinSurface.columns : [];
      const colStride = Math.max(1, Math.ceil(rawCols.length / 40));
      const cashHeatmapCols = [];
      for (let ci = 0; ci < rawCols.length; ci += colStride) {
        const col = rawCols[ci];
        cashHeatmapCols.push({
          time: col.time,
          levels: (col.levels || []).slice(0, 28).map((lv) => ({ price: lv.price, value: Math.round(lv.value) })),
        });
      }
      if (rawCols.length && cashHeatmapCols[cashHeatmapCols.length - 1]?.time !== rawCols[rawCols.length - 1].time) {
        const lastCol = rawCols[rawCols.length - 1];
        cashHeatmapCols.push({
          time: lastCol.time,
          levels: (lastCol.levels || []).slice(0, 28).map((lv) => ({ price: lv.price, value: Math.round(lv.value) })),
        });
      }
      const rawMm = Array.isArray(pinSurface?.mmPressureSeries) ? pinSurface.mmPressureSeries : [];
      const mmStride = Math.max(1, Math.ceil(rawMm.length / 64));
      const cashMmSeries = [];
      for (let mi = 0; mi < rawMm.length; mi += mmStride) {
        const pt = rawMm[mi];
        cashMmSeries.push({ time: pt.time, value: Math.round(pt.value), signal: Math.round(pt.signal ?? pt.value) });
      }
      if (rawMm.length && cashMmSeries[cashMmSeries.length - 1]?.time !== rawMm[rawMm.length - 1].time) {
        const lastMm = rawMm[rawMm.length - 1];
        cashMmSeries.push({ time: lastMm.time, value: Math.round(lastMm.value), signal: Math.round(lastMm.signal ?? lastMm.value) });
      }

      const cashPayload = {
        symbol: sym,
        spot: curAnalytics.spot,
        callWall: curAnalytics.callWall,
        putWall: curAnalytics.putWall,
        zeroGamma: curAnalytics.zeroGamma,
        maxPain: curAnalytics.maxPain,
        topVolumeStrike: curAnalytics.topVolumeStrike,
        netGex: curAnalytics.totalNetGex,
        netDex: curAnalytics.totalDex,
        netVanna: curAnalytics.totalVanna,
        netCharm: curAnalytics.totalCharm,
        pcRatio: curAnalytics.pcRatio,
        atmIv: em?.atm_iv ?? null,
        skew25dRr: oa?.skew_25d_rr ?? null,
        strikeOi: Array.isArray(curAnalytics.strikeOi) ? curAnalytics.strikeOi.slice(0, 100) : [],
        strikeGex: Array.isArray(curAnalytics.strikeGex) ? curAnalytics.strikeGex.slice(0, 100) : [],
        gexHeatmapColumns: cashHeatmapCols,
        mmPressureSeries: cashMmSeries,
        gexPalette: state.gexPalette,
        horizon: state.horizon,
        provider: state.provider,
        manualBasisOffset: Number(state.manualBasisOffset || 0),
        isLive: !state.chain?.is_sample,
        ...(curAnalytics.toCloseMove ? { toCloseMove: curAnalytics.toCloseMove } : {}),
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
          const mappedSpot = mapLevelCashToFutures(curAnalytics.spot, bm);
          const mappedEm = em
            ? {
                expiration: em.expiration,
                expBucket: em.exp_bucket || "term",
                dte: em.dte,
                atmIv: em.atm_iv,
                moveUsd: Number((em.move_usd * bm.scale_factor).toFixed(2)),
                movePct: em.move_pct,
                upper1Sigma: mapLevelCashToFutures(em.upper_1sigma, bm),
                lower1Sigma: mapLevelCashToFutures(em.lower_1sigma, bm),
                upper2Sigma: mapLevelCashToFutures(em.upper_2sigma, bm),
                lower2Sigma: mapLevelCashToFutures(em.lower_2sigma, bm),
              }
            : null;
          const mappedBase = {
            spot: mappedSpot,
            callWall: mapLevelCashToFutures(curAnalytics.callWall, bm),
            putWall: mapLevelCashToFutures(curAnalytics.putWall, bm),
            zeroGamma: mapLevelCashToFutures(curAnalytics.zeroGamma, bm),
            maxPain: mapLevelCashToFutures(curAnalytics.maxPain, bm),
            topVolumeStrike: mapLevelCashToFutures(curAnalytics.topVolumeStrike, bm),
            netGex: curAnalytics.totalNetGex,
            netDex: curAnalytics.totalDex,
            netVanna: curAnalytics.totalVanna,
            netCharm: curAnalytics.totalCharm,
            pcRatio: curAnalytics.pcRatio,
            basisSourceSymbol: sym,
            basisSpread: Number(Number(bm.basis_spread || 0).toFixed(2)),
            basisScale: bm.scale_factor,
            manualBasisOffset: Number(state.manualBasisOffset || 0),
            atmIv: em?.atm_iv ?? null,
            skew25dRr: oa?.skew_25d_rr ?? null,
            strikeOi: Array.isArray(curAnalytics.strikeOi)
              ? curAnalytics.strikeOi.slice(0, 100).map((r) => ({
                  strike: mapLevelCashToFutures(r.strike, bm),
                  callOi: r.callOi,
                  putOi: r.putOi,
                }))
              : [],
            strikeGex: Array.isArray(curAnalytics.strikeGex)
              ? curAnalytics.strikeGex.slice(0, 100).map((r) => ({
                  ...r,
                  strike: mapLevelCashToFutures(r.strike, bm),
                }))
              : [],
            mmPressureSeries: cashMmSeries,
            gexPalette: state.gexPalette,
            horizon: state.horizon,
            provider: state.provider,
            isLive: !state.chain?.is_sample,
            ...(curAnalytics.toCloseMove
              ? {
                  toCloseMove: {
                    ...curAnalytics.toCloseMove,
                    moveUsd: Number((curAnalytics.toCloseMove.moveUsd * bm.scale_factor).toFixed(2)),
                    fullDayUsd: Number((curAnalytics.toCloseMove.fullDayUsd * bm.scale_factor).toFixed(2)),
                    upper: mapLevelCashToFutures(curAnalytics.toCloseMove.upper, bm),
                    lower: mapLevelCashToFutures(curAnalytics.toCloseMove.lower, bm),
                  },
                }
              : {}),
            ...(mappedEm ? { expectedMove: mappedEm } : {}),
            providerLabel: state.chain?.provider_label || "",
            updatedAt: nowIso,
          };
          const primaryFutTarget = bm.futures_symbol || bm.targets[0];
          const mappedHeatmapCols = cashHeatmapCols.map((col) => ({
            time: col.time,
            levels: col.levels.map((lv) => ({
              price: mapLevelCashToFutures(lv.price, bm),
              value: lv.value,
            })),
          }));
          for (const tSym of bm.targets) {
            const isPrimaryFut = tSym === primaryFutTarget || tSym === state.futuresTarget;
            nextMap[tSym] = {
              symbol: tSym,
              ...mappedBase,
              gexHeatmapColumns: isPrimaryFut ? mappedHeatmapCols : mappedHeatmapCols.slice(-1),
            };
          }
          if (state.basisMappingEnabled) {
            targetOpenSym = state.futuresTarget || primaryFutTarget;
            primaryPayload = {
              symbol: targetOpenSym,
              ...mappedBase,
              gexHeatmapColumns: mappedHeatmapCols,
            };
          }
        }

        ctx.setSetting("pinned_levels_by_symbol", nextMap);
        ctx.setSetting("pinned_levels", primaryPayload);
      }
      if (showToastMsg && typeof ctx.showToast === "function") {
        ctx.showToast(
          bm && bm.supported
            ? `Pinned ${sym} & mapped ${bm.futures_symbol} GEX + EM ±1σ to chart`
            : `Pinned ${sym} Call/Put Walls, GEX & EM ±1σ to chart`
        );
      }
      if (openChart && typeof ctx.openChart === "function") {
        await ctx.openChart({
          symbol: targetOpenSym,
          ...(state.viewMode === "intraday_gex" ? { timeframe: state.gexTf || "1m" } : {}),
          enableIndicator: "options-heatmap-gex",
        });
      }
      return true;
    };
    state._persistPinnedLevels = persistPinnedLevelsToChart;

    on(container.querySelector("#oh-btn-pin"), "click", async () => {
      await persistPinnedLevelsToChart({ openChart: true, showToastMsg: true, onlyIfAlreadyPinned: false });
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
          <span>Vol ${esc(fmtNum(c.volume))} · OI ${esc(fmtNum(c.open_interest))} · IV ${esc(c.iv ? (c.iv * 100).toFixed(1) + "%" : "—")} · Δ ${esc(c.delta.toFixed(2))} · Γ ${esc(c.gamma.toFixed(5))} · GEX ${esc(fmtUsdCompact(c.gex))} · DEX ${esc(fmtUsdCompact(c.dex))} · Vanna ${esc(fmtUsdCompact(c.vannaUsd))} · Charm ${esc(fmtUsdCompact(c.charmUsd))}</span>
        `;
      };
      on(td, "mouseenter", updateHover);
      on(td, "click", () => {
        state.selectedKey = td.getAttribute("data-cell-key") || "";
        render();
      });
    });
  }

  async function loadRecordedGexSnapshots() {
    if (destroyed || typeof ctx.getData !== "function") return;
    const key = gexStorageKey(state.symbol);
    if (state.gexLoadedSnapKey === key) return;
    state.gexLoadedSnapKey = key;
    try {
      const saved = await ctx.getData(key, []);
      if (!destroyed && gexStorageKey(state.symbol) === key && Array.isArray(saved)) {
        state.gexRecordedSnapshots = saved.slice(-390);
        if (state.viewMode === "intraday_gex") render();
      }
    } catch {
      /* ignore */
    }
  }

  async function appendRecordedGexSnapshot(chainObj) {
    if (destroyed || !chainObj || chainObj.is_sample || !Array.isArray(chainObj.contracts) || !chainObj.contracts.length) {
      return;
    }
    const sym = normSymbol(chainObj.symbol || state.symbol);
    const snapAnalytics = computeChainAnalytics(chainObj, {
      metric: "gex",
      horizon: state.horizon,
      side: "both",
      window: "20",
      scale: "sqrt",
      selectedExp: state.selectedExp,
      futuresSpot: state.futuresSpot,
      manualBasisOffset: state.manualBasisOffset,
    });
    const nowTs = Date.now();
    const prev = state.gexRecordedSnapshots[state.gexRecordedSnapshots.length - 1];
    if (prev && nowTs - Number(prev.ts || 0) < 12000) return;
    const prevNet = prev ? Number(prev.netGex || 0) : snapAnalytics.totalNetGex;
    const prevMm = prev ? Number(prev.mmPressure || prevNet) : snapAnalytics.totalNetGex;
    const deltaGex = snapAnalytics.totalNetGex - prevNet;
    const snapEntry = {
      ts: nowTs,
      spot: snapAnalytics.spot,
      netGex: Number(snapAnalytics.totalNetGex.toFixed(2)),
      mmPressure: Number((prev ? prevMm + deltaGex : snapAnalytics.totalNetGex).toFixed(2)),
      strikes: (snapAnalytics.strikeGex || []).slice(0, 64).map((r) => ({
        strike: r.strike,
        netGex: r.netGex,
      })),
    };
    const nextList = [...state.gexRecordedSnapshots, snapEntry].slice(-390);
    state.gexRecordedSnapshots = nextList;
    if (typeof ctx.setData === "function") {
      try {
        await ctx.setData(gexStorageKey(sym), nextList);
      } catch {
        /* ignore */
      }
    }
  }

  async function loadGexBars() {
    if (destroyed || typeof ctx.getBars !== "function") return;
    const sym = normSymbol(state.symbol);
    const tf = state.gexTf || "1m";
    if (state.gexBarsSymbol === sym && state.gexBarsTf === tf && state.gexBars.length >= 8) return;
    state.gexBarsLoading = true;
    const candidates =
      sym === "SPX" || sym === "SPXW"
        ? ["SPX-USD", "SPX", "ES1!", "SPY"]
        : sym === "NDX"
          ? ["NDX-USD", "NDX", "NQ1!", "QQQ"]
          : [sym];
    try {
      for (const cand of candidates) {
        const res = await ctx.getBars({ symbol: cand, timeframe: tf, limit: 120 });
        if (destroyed || normSymbol(state.symbol) !== sym || state.gexTf !== tf) return;
        if (Array.isArray(res) && res.length >= 8) {
          state.gexBars = res;
          state.gexBarsSymbol = sym;
          state.gexBarsTf = tf;
          break;
        }
      }
    } catch {
      /* fallback uses spot-anchored session curve */
    } finally {
      if (!destroyed) {
        state.gexBarsLoading = false;
        if (state.viewMode === "intraday_gex") render();
      }
    }
  }

  function syncGexAutoTimer() {
    if (gexPollTimer) {
      clearInterval(gexPollTimer);
      gexPollTimer = null;
    }
    if (
      destroyed ||
      state.viewMode !== "intraday_gex" ||
      !state.gexAutoRecord ||
      typeof ctx.getOptionsChain !== "function"
    ) {
      return;
    }
    gexPollTimer = setInterval(() => {
      if (destroyed || state.viewMode !== "intraday_gex" || !state.gexAutoRecord) return;
      if (state.chain?.is_sample || state.chain?.feed_mode === "offline_sample") return;
      void loadChain({ forceRefresh: true, silent: true });
    }, 30000);
  }

  async function loadChain(opts = {}) {
    if (destroyed) return;
    const seq = ++loadSeq;
    const forceRefresh = Boolean(opts && opts.forceRefresh);
    const silent = Boolean(opts && opts.silent);
    if (!silent) {
      state.loading = true;
      state.error = "";
      render();
    }

    const basisCfg = resolveBasisConfig(state.symbol);

    if (typeof ctx.getOptionsChain !== "function") {
      state.loading = false;
      state.chain = buildFallbackOfflineChain(state.symbol);
      render();
      return;
    }

    try {
      // Launch live options fetch immediately — never block behind sequential bar-history calls.
      const chainPromise = ctx.getOptionsChain({
        symbol: state.symbol,
        provider: state.provider,
        maxExpirations: 10,
        strikeCount: 44,
        ...(forceRefresh ? { refresh: true } : {}),
      });

      // Fetch futures basis spot in parallel when basis mapping is active (non-blocking if slower than options).
      if (
        typeof ctx.getBars === "function" &&
        basisCfg.supported &&
        (state.basisMappingEnabled || basisCfg.isFuturesInput)
      ) {
        const fSym = state.futuresTarget || basisCfg.futuresSymbol;
        (async () => {
          try {
            let fBars = await ctx.getBars({ symbol: fSym, limit: 5 });
            if ((!Array.isArray(fBars) || !fBars.length) && fSym !== basisCfg.futuresSymbol) {
              fBars = await ctx.getBars({ symbol: basisCfg.futuresSymbol, limit: 5 });
            }
            if (!destroyed && seq === loadSeq && Array.isArray(fBars) && fBars.length) {
              const fClose = Number(fBars[fBars.length - 1]?.close || 0);
              if (Number.isFinite(fClose) && fClose > 0 && fClose !== state.futuresSpot) {
                state.futuresSpot = fClose;
                if (!state.loading) render();
              }
            }
          } catch {
            /* offline fallback uses nominal scale + manual offset */
          }
        })();
      }

      const res = await chainPromise;
      if (destroyed || seq !== loadSeq) return;
      if (res && res.ok !== false && Array.isArray(res.contracts) && res.contracts.length) {
        state.chain = res;
        state.symbol = normSymbol(res.symbol || state.symbol);
        state.error = "";
        if (!res.is_sample) {
          void appendRecordedGexSnapshot(res).finally(() => {
            if (!destroyed && typeof state._persistPinnedLevels === "function") {
              void state._persistPinnedLevels({ openChart: false, showToastMsg: false, onlyIfAlreadyPinned: true });
            }
          });
        }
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
  if (typeof ctx.getOptionsChain === "function") {
    loadChain();
  } else {
    render();
  }

  return () => {
    destroyed = true;
    if (gexPollTimer) {
      clearInterval(gexPollTimer);
      gexPollTimer = null;
    }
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
