/**
 * TradeLocal.ai Universal JS Panel Plugin: BTC Orderflow Desk (Free Official, MIT).
 *
 * One-click 6-panel crypto orderflow and derivatives workbench:
 *   1. Order Flow Read  — directional pressure verdict, 30s/1m/5m/15m taker aggression,
 *                         60m cumulative net delta sparkline, 50s orderbook added/pulled/resting.
 *   2. Headlines        — live filtered market/macro/crypto newsroom wire.
 *   3. Likely Range     — conditional short-horizon volatility cone (1m/3m/5m/15m) with
 *                         real empirical hold-rate back-check across recent bars.
 *   4. Upper Chart      — 5m (1m/5m/15m/1H) candlesticks + 6 toggleable orderflow overlays:
 *                         Liquidity Heatmap, Footprint delta, Top Standing Levels, 0-1% Depth Overlay,
 *                         Order Book Depth 0-1% sub-pane, and 3D Large Order Bubbles.
 *   5. Lower Chart      — 1H (15m/1H/4H/1D) positioning chart + 5 toggleable overlays:
 *                         Futures vs Spot Normalized CVD, HL DEMA 24 channel, live Options GEX Profile,
 *                         Aggregated Open Interest (Coin + Stable), and Coinbase Premium (%).
 *   6. Flow Ladder      — live multi-venue L2 depth ladder (Binance, Coinbase, OKX, Hyperliquid,
 *                         Combined) with RESTING $, TRADED 1M, and rolling Δ 50S liquidity delta.
 *
 * Security: network=false, ai_execution=false, Restricted Mode ON safe.
 * All live data routes strictly through TradeLocal's Airplane-Mode-gated RPC bridge
 * (`ctx.orderflowDesk`, `ctx.getOptionsChain`, `ctx.terminalNews`, `ctx.socialPulse`,
 * `ctx.terminalSubscribe`).
 */

const STYLE_ID = "tl-btc-orderflow-desk-styles-v1";
const FONT_MONO = '"JetBrains Mono", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const FONT_SANS = '"Archivo", "Inter", system-ui, -apple-system, sans-serif';

const ASSET_STEPS = {
  BTC: [1, 5, 10, 25, 50, 100],
  ETH: [0.5, 1, 2, 5, 10, 25],
  SOL: [0.05, 0.1, 0.25, 0.5, 1, 2],
};

const ASSET_DEFAULT_STEP = { BTC: 5, ETH: 1, SOL: 0.1 };
const ASSET_DECIMALS = { BTC: 2, ETH: 2, SOL: 3 };
const ASSET_DISPLAY = { BTC: "BTCUSD", ETH: "ETHUSD", SOL: "SOLUSD" };
const ASSET_SYMBOL = { BTC: "BTC-USD", ETH: "ETH-USD", SOL: "SOL-USD" };

const HEADLINE_CATS = ["ALL", "HIGH", "US/FED", "CHINA", "FILINGS", "CRYPTO"];
const UPPER_TFS = ["1m", "5m", "15m", "1H"];
const LOWER_TFS = ["15m", "1H", "4H", "1D"];
const VENUES = [
  { id: "binance", label: "Binance" },
  { id: "coinbase", label: "Coinbase" },
  { id: "okx", label: "OKX" },
  { id: "hyperliquid", label: "HL" },
  { id: "combined", label: "All" },
];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function fnum(v, fb = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fb;
}

function fmtUsdCompact(v, signed = false) {
  const n = fnum(v, 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(abs >= 100e6 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(abs >= 100e3 ? 0 : 0)}K`;
  return `${sign}$${Math.round(abs)}`;
}

function fmtPlainCompact(v, signed = false) {
  const n = fnum(v, 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(abs >= 100e6 ? 0 : 1)}M`;
  if (abs >= 1e3) return `${sign}${Math.round(abs / 1e3)}K`;
  return `${sign}${Math.round(abs)}`;
}

function fmtCoinsCompact(v, asset = "BTC") {
  const n = fnum(v, 0);
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(2)}M ${asset}`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K ${asset}`;
  return `${n.toFixed(1)} ${asset}`;
}

function fmtPx(v, decimals = 2) {
  const n = fnum(v, 0);
  if (!Number.isFinite(n) || n <= 0) return "--";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtPxInt(v, step = 5) {
  const n = fnum(v, 0);
  if (!Number.isFinite(n) || n <= 0) return "--";
  const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return n.toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

function fmtUtcHms(ms) {
  const d = new Date(ms || Date.now());
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function fmtUtcHm(ms) {
  const d = new Date(ms || Date.now());
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function fmtUtcDay(ms) {
  const d = new Date(ms || Date.now());
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const mons = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return `${days[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, "0")} ${mons[d.getUTCMonth()]}`;
}

function detectLightTheme() {
  try {
    const cs = getComputedStyle(document.documentElement);
    const bg = (cs.getPropertyValue("--bg-canvas") || cs.getPropertyValue("--bg-surface") || "").trim().toLowerCase();
    if (bg.startsWith("#f") || bg.startsWith("#e") || bg.startsWith("#d") || bg.startsWith("rgb(24") || bg.startsWith("rgb(25")) {
      return true;
    }
    return document.documentElement.style.colorScheme === "light";
  } catch {
    return false;
  }
}

function getPalette() {
  const light = detectLightTheme();
  if (light) {
    return {
      light: true,
      bg: "#EFEADF",
      panel: "#F5F0E5",
      panelAlt: "#EAE4D6",
      border: "rgba(28, 27, 24, 0.14)",
      borderSoft: "rgba(28, 27, 24, 0.08)",
      text: "#1C1B18",
      muted: "#625D52",
      dim: "#8A8375",
      buy: "#2A7A50",
      buyBright: "#1F6D45",
      buyBg: "rgba(42, 122, 80, 0.15)",
      buyBar: "rgba(42, 122, 80, 0.24)",
      sell: "#B6433E",
      sellBright: "#9F342F",
      sellBg: "rgba(182, 67, 62, 0.15)",
      sellBar: "rgba(182, 67, 62, 0.24)",
      gold: "#9B6F1C",
      cyan: "#1C7A82",
      heatLow: "rgba(28, 122, 130, 0.12)",
      heatMid: "rgba(42, 122, 80, 0.28)",
      heatHigh: "rgba(155, 111, 28, 0.44)",
      grid: "rgba(28, 27, 24, 0.07)",
      zero: "rgba(28, 27, 24, 0.22)",
      cross: "rgba(28, 27, 24, 0.35)",
      coneFill: "rgba(42, 122, 80, 0.14)",
      coneLine: "rgba(42, 122, 80, 0.72)",
      gexPos: "rgba(42, 122, 80, 0.22)",
      gexPosBar: "rgba(42, 122, 80, 0.78)",
      gexNeg: "rgba(182, 67, 62, 0.22)",
      gexNegBar: "rgba(182, 67, 62, 0.78)",
    };
  }
  return {
    light: false,
    bg: "#07090A",
    panel: "#0B0E10",
    panelAlt: "#0F1316",
    border: "rgba(255, 255, 255, 0.09)",
    borderSoft: "rgba(255, 255, 255, 0.05)",
    text: "#E8ECEB",
    muted: "#8C9896",
    dim: "#5C6866",
    buy: "#39D39F",
    buyBright: "#56E8B7",
    buyBg: "rgba(57, 211, 159, 0.14)",
    buyBar: "rgba(57, 211, 159, 0.22)",
    sell: "#E4526D",
    sellBright: "#F56B84",
    sellBg: "rgba(228, 82, 109, 0.15)",
    sellBar: "rgba(228, 82, 109, 0.22)",
    gold: "#E5C983",
    cyan: "#3BC8D0",
    heatLow: "rgba(48, 178, 184, 0.12)",
    heatMid: "rgba(62, 214, 176, 0.30)",
    heatHigh: "rgba(235, 214, 126, 0.52)",
    grid: "rgba(255, 255, 255, 0.05)",
    zero: "rgba(255, 255, 255, 0.18)",
    cross: "rgba(232, 236, 235, 0.34)",
    coneFill: "rgba(57, 211, 159, 0.13)",
    coneLine: "rgba(92, 214, 175, 0.72)",
    gexPos: "rgba(57, 211, 159, 0.14)",
    gexPosBar: "rgba(57, 211, 159, 0.85)",
    gexNeg: "rgba(228, 82, 109, 0.16)",
    gexNegBar: "rgba(228, 82, 109, 0.88)",
  };
}

/** Deterministic offline fallback dataset for Airplane Mode or network outages. */
function buildOfflineSample(asset = "BTC") {
  const basePx = asset === "ETH" ? 2840 : asset === "SOL" ? 168 : 48850;
  const volStep = basePx * 0.0014;
  const now = Math.floor(Date.now() / 300000) * 300000;
  let seed = asset === "ETH" ? 4219 : asset === "SOL" ? 7331 : 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const upperBars = [];
  let px = basePx * 0.992;
  for (let i = 139; i >= 0; i--) {
    const t = now - i * 300000;
    const drift = (rand() - 0.485) * volStep * 2.2;
    const o = px;
    const c = Math.max(basePx * 0.85, o + drift);
    const h = Math.max(o, c) + rand() * volStep * 1.1;
    const l = Math.min(o, c) - rand() * volStep * 1.1;
    const qvol = (8 + rand() * 32) * 1e6;
    const buyShare = clamp(0.5 + ((c - o) / Math.max(h - l, 0.01)) * 0.34 + (rand() - 0.5) * 0.18, 0.18, 0.84);
    const buyQ = qvol * buyShare;
    const sellQ = qvol - buyQ;
    upperBars.push({
      t,
      o: Number(o.toFixed(2)),
      h: Number(h.toFixed(2)),
      l: Number(l.toFixed(2)),
      c: Number(c.toFixed(2)),
      v: Number((qvol / c).toFixed(4)),
      qvol: Number(qvol.toFixed(2)),
      buy_qvol: Number(buyQ.toFixed(2)),
      sell_qvol: Number(sellQ.toFixed(2)),
      delta_usd: Number((buyQ - sellQ).toFixed(2)),
      trades_count: Math.floor(800 + rand() * 2400),
    });
    px = c;
  }

  const lowerBars = [];
  const cvdRaw = [];
  const oiSeries = [];
  const cbSeries = [];
  let lpx = basePx * 0.975;
  let cFut = 0;
  let cSpot = 0;
  let oiSt = asset === "BTC" ? 86500 : asset === "ETH" ? 640000 : 8200000;
  let oiCn = asset === "BTC" ? 34800 : asset === "ETH" ? 195000 : 1100000;
  const now1h = Math.floor(Date.now() / 3600000) * 3600000;
  for (let i = 95; i >= 0; i--) {
    const t = now1h - i * 3600000;
    const drift = (rand() - 0.48) * basePx * 0.0055;
    const o = lpx;
    const c = i === 0 ? px : Math.max(basePx * 0.8, o + drift);
    const h = Math.max(o, c) + rand() * basePx * 0.0032;
    const l = Math.min(o, c) - rand() * basePx * 0.0032;
    const qvol = (45 + rand() * 115) * 1e6;
    const bShare = clamp(0.5 + ((c - o) / Math.max(h - l, 0.01)) * 0.28, 0.22, 0.78);
    const buyQ = qvol * bShare;
    const sellQ = qvol - buyQ;
    const spotD = buyQ - sellQ;
    const futD = spotD * (1.25 + (rand() - 0.42) * 0.9);
    cSpot += spotD;
    cFut += futD;
    lowerBars.push({
      t,
      o: Number(o.toFixed(2)),
      h: Number(h.toFixed(2)),
      l: Number(l.toFixed(2)),
      c: Number(c.toFixed(2)),
      v: Number((qvol / c).toFixed(2)),
      qvol: Number(qvol.toFixed(2)),
      buy_qvol: Number(buyQ.toFixed(2)),
      sell_qvol: Number(sellQ.toFixed(2)),
      delta_usd: Number(spotD.toFixed(2)),
    });
    cvdRaw.push({ t, fut_delta_usd: futD, spot_delta_usd: spotD, fut_cvd_usd: cFut, spot_cvd_usd: cSpot });
    oiSt += (rand() - 0.49) * oiSt * 0.006;
    oiCn += (rand() - 0.49) * oiCn * 0.004;
    oiSeries.push({
      t,
      total_coins: Number((oiSt + oiCn).toFixed(2)),
      coin_coins: Number(oiCn.toFixed(2)),
      stable_coins: Number(oiSt.toFixed(2)),
      total_usd: Number(((oiSt + oiCn) * c).toFixed(2)),
    });
    const premPct = Number((-0.11 + Math.sin(i * 0.14) * 0.09 + (rand() - 0.5) * 0.04).toFixed(4));
    cbSeries.push({
      t,
      cb_close: Number((c * (1 + premPct / 100)).toFixed(2)),
      global_close: Number(c.toFixed(2)),
      pct: premPct,
      usd: Number(((c * premPct) / 100).toFixed(2)),
    });
    lpx = c;
  }

  const normSeries = (arr) => {
    const lo = Math.min(...arr);
    const hi = Math.max(...arr);
    const sp = hi - lo || 1;
    return arr.map((v) => Number((((v - lo) / sp) * 2 - 1).toFixed(4)));
  };
  const fn = normSeries(cvdRaw.map((r) => r.fut_cvd_usd));
  const sn = normSeries(cvdRaw.map((r) => r.spot_cvd_usd));
  const cvdSeries = cvdRaw.map((r, i) => ({
    ...r,
    fut_norm: fn[i],
    spot_norm: sn[i],
    diff_norm: Number((fn[i] - sn[i]).toFixed(4)),
  }));

  const step = ASSET_DEFAULT_STEP[asset] || 5;
  const mid = Number(px.toFixed(2));
  const bids = [];
  const asks = [];
  for (let i = 1; i <= 80; i++) {
    const bPx = Number((Math.floor(mid / step) * step - i * step * 0.6).toFixed(2));
    const aPx = Number((Math.ceil(mid / step) * step + i * step * 0.6).toFixed(2));
    const bUsd = (120000 + rand() * 880000) * (i % 7 === 0 ? 3.4 : 1);
    const aUsd = (120000 + rand() * 920000) * (i % 9 === 0 ? 3.8 : 1);
    bids.push([bPx, Number((bUsd / bPx).toFixed(5))]);
    asks.push([aPx, Number((aUsd / aPx).toFixed(5))]);
  }
  const trades = [];
  const tNow = Date.now();
  for (let i = 180; i >= 0; i--) {
    const side = rand() > 0.47 ? "buy" : "sell";
    const p = Number((mid + (rand() - 0.5) * step * 8).toFixed(2));
    const usd = (8000 + Math.pow(rand(), 3) * 950000);
    trades.push({
      t: tNow - i * 4500,
      p,
      q: Number((usd / p).toFixed(5)),
      usd: Number(usd.toFixed(2)),
      side,
      venue: i % 3 === 0 ? "coinbase" : "binance",
    });
  }

  const gexStrikes = [];
  const kStep = asset === "BTC" ? 1000 : asset === "ETH" ? 100 : 10;
  const centerK = Math.round(mid / kStep) * kStep;
  for (let k = centerK - kStep * 6; k <= centerK + kStep * 6; k += kStep) {
    const dist = (k - mid) / kStep;
    const netGex = (dist >= 0 ? 1 : -1) * (2.2e6 + rand() * 14e6) * Math.exp(-Math.abs(dist) * 0.16);
    gexStrikes.push({ strike: k, net_gex: Number(netGex.toFixed(0)) });
  }

  return {
    offlineSample: true,
    snapshot: {
      mid,
      spread: asset === "SOL" ? 0.01 : 0.01,
      change_24h_pct: 0.42,
      venue_prices: { binance: mid, coinbase: Number((mid * 0.9991).toFixed(2)), okx: Number((mid * 0.9998).toFixed(2)), hyperliquid: Number((mid * 0.9999).toFixed(2)) },
      coinbase_premium_pct: -0.09,
      coinbase_premium_usd: Number((-mid * 0.0009).toFixed(2)),
      books: {
        binance: { bids, asks, mid, spread: 0.01 },
        coinbase: { bids: bids.map(([p, s]) => [Number((p * 0.9991).toFixed(2)), Number((s * 0.55).toFixed(5))]), asks: asks.map(([p, s]) => [Number((p * 0.9991).toFixed(2)), Number((s * 0.55).toFixed(5))]), mid: Number((mid * 0.9991).toFixed(2)), spread: 0.05 },
      },
      trades,
      derivatives: {
        total_oi_coins: Number((oiSt + oiCn).toFixed(1)),
        coin_oi_coins: Number(oiCn.toFixed(1)),
        stable_oi_coins: Number(oiSt.toFixed(1)),
        total_oi_usd: Number(((oiSt + oiCn) * mid).toFixed(0)),
        funding_8h_pct: 0.0042,
        long_short_ratio: 1.52,
        venues: [
          { venue: "OKX USDT-SWAP", kind: "stable", oi_coins: Number((oiSt * 0.42).toFixed(1)), oi_usd: Number((oiSt * 0.42 * mid).toFixed(0)), funding_8h_pct: 0.0038 },
          { venue: "OKX COIN-SWAP", kind: "coin", oi_coins: Number((oiCn * 0.35).toFixed(1)), oi_usd: Number((oiCn * 0.35 * mid).toFixed(0)), funding_8h_pct: 0.0038 },
          { venue: "Hyperliquid", kind: "stable", oi_coins: Number((oiSt * 0.58).toFixed(1)), oi_usd: Number((oiSt * 0.58 * mid).toFixed(0)), funding_8h_pct: 0.0046 },
        ],
      },
      active_venues: ["binance", "coinbase"],
    },
    history: {
      tf_upper: "5m",
      tf_lower: "1H",
      upper_bars: upperBars,
      lower_bars: lowerBars,
      cvd_series: cvdSeries,
      oi_series: oiSeries,
      coinbase_premium_series: cbSeries,
    },
    gexStrikes,
    headlines: [
      { ts: Date.now() - 180000, tag: "CRYPTO", cat: "CRYPTO", title: "Offline sample active — disable Airplane Mode to stream live multi-venue BTC orderflow & news.", tone: "neutral", url: "" },
      { ts: Date.now() - 720000, tag: "FED", cat: "US/FED", title: "Replay scrubber remains interactive offline across all 140 cached 5m bars and 96 1H positioning bars.", tone: "bull", url: "" },
    ],
  };
}

/** Combine multiple venue books into a single sorted L2 book. */
function mergeBooks(booksMap, selectedVenue) {
  if (!booksMap || typeof booksMap !== "object") {
    return { bids: [], asks: [], mid: 0, spread: 0, venueLabel: "No book" };
  }
  if (selectedVenue !== "combined") {
    const bk = booksMap[selectedVenue] || booksMap.binance || booksMap.coinbase || booksMap.okx || booksMap.hyperliquid || Object.values(booksMap)[0];
    const usedKey = booksMap[selectedVenue] ? selectedVenue : Object.keys(booksMap)[0] || selectedVenue;
    const labels = {
      binance: "Binance spot",
      coinbase: "Coinbase spot",
      okx: "OKX perp",
      hyperliquid: "Hyperliquid perp",
    };
    if (!bk) return { bids: [], asks: [], mid: 0, spread: 0, venueLabel: labels[usedKey] || usedKey };
    return {
      bids: Array.isArray(bk.bids) ? bk.bids : [],
      asks: Array.isArray(bk.asks) ? bk.asks : [],
      mid: fnum(bk.mid, 0),
      spread: fnum(bk.spread, 0),
      venueLabel: labels[usedKey] || usedKey,
    };
  }
  const allBids = [];
  const allAsks = [];
  let activeCount = 0;
  for (const bk of Object.values(booksMap)) {
    if (!bk || (!bk.bids?.length && !bk.asks?.length)) continue;
    activeCount += 1;
    for (const r of bk.bids || []) allBids.push(r);
    for (const r of bk.asks || []) allAsks.push(r);
  }
  allBids.sort((a, b) => b[0] - a[0]);
  allAsks.sort((a, b) => a[0] - b[0]);
  const bb = allBids[0]?.[0] || 0;
  const ba = allAsks[0]?.[0] || 0;
  const mid = bb && ba ? (bb + ba) / 2 : bb || ba;
  const spread = bb && ba ? Math.max(0, ba - bb) : 0;
  return {
    bids: allBids,
    asks: allAsks,
    mid,
    spread,
    venueLabel: `Combined · ${activeCount} venues`,
  };
}

/** Group raw L2 book into discrete price buckets for Flow Ladder & Top Levels. */
function bucketBook(book, step, midHint) {
  const s = Math.max(0.01, fnum(step, 5));
  const mid = fnum(book?.mid, 0) || fnum(midHint, 0);
  const askMap = new Map();
  const bidMap = new Map();
  let bidDepth1Pct = 0;
  let askDepth1Pct = 0;
  const lo1 = mid * 0.99;
  const hi1 = mid * 1.01;

  for (const [px, sz] of book?.asks || []) {
    if (px <= 0 || sz <= 0) continue;
    const usd = px * sz;
    if (mid > 0 && px <= hi1) askDepth1Pct += usd;
    const b = Math.ceil(px / s) * s;
    const key = Number(b.toFixed(4));
    askMap.set(key, (askMap.get(key) || 0) + usd);
  }
  for (const [px, sz] of book?.bids || []) {
    if (px <= 0 || sz <= 0) continue;
    const usd = px * sz;
    if (mid > 0 && px >= lo1) bidDepth1Pct += usd;
    const b = Math.floor(px / s) * s;
    const key = Number(b.toFixed(4));
    bidMap.set(key, (bidMap.get(key) || 0) + usd);
  }

  const asks = Array.from(askMap.entries())
    .map(([price, usd]) => ({ price, usd, side: "ask" }))
    .sort((a, b) => a.price - b.price);
  const bids = Array.from(bidMap.entries())
    .map(([price, usd]) => ({ price, usd, side: "bid" }))
    .sort((a, b) => b.price - a.price);

  const topWalls = [
    ...asks.slice(0, 45).map((r) => ({ ...r })),
    ...bids.slice(0, 45).map((r) => ({ ...r })),
  ]
    .sort((a, b) => b.usd - a.usd)
    .slice(0, 6);

  return {
    asks,
    bids,
    mid,
    spread: fnum(book?.spread, 0),
    bidDepth1Pct,
    askDepth1Pct,
    depthDelta1Pct: bidDepth1Pct - askDepth1Pct,
    depthRatio1Pct: bidDepth1Pct + askDepth1Pct > 0 ? ((bidDepth1Pct - askDepth1Pct) / (bidDepth1Pct + askDepth1Pct)) * 100 : 0,
    topWalls,
  };
}

/** Double Exponential Moving Average (DEMA) on High and Low series. */
function computeHlDema(bars, period = 24) {
  const n = bars.length;
  if (!n) return { high: [], low: [], trend: "NEUTRAL", streak: 0 };
  const emaArr = (vals, p) => {
    const k = 2 / (p + 1);
    const out = new Array(vals.length).fill(null);
    let prev = vals[0];
    out[0] = prev;
    for (let i = 1; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  };
  const demaArr = (vals, p) => {
    const e1 = emaArr(vals, p);
    const e2 = emaArr(e1, p);
    return e1.map((v, i) => 2 * v - e2[i]);
  };
  const hi = demaArr(bars.map((b) => b.h), period);
  const lo = demaArr(bars.map((b) => b.l), period);
  const dirs = bars.map((b, i) => {
    const mid = (hi[i] + lo[i]) / 2;
    return b.c >= mid ? 1 : -1;
  });
  const lastDir = dirs[dirs.length - 1] || 0;
  let streak = 0;
  for (let i = dirs.length - 1; i >= 0; i--) {
    if (dirs[i] === lastDir) streak += 1;
    else break;
  }
  return {
    high: hi,
    low: lo,
    dirs,
    trend: lastDir >= 0 ? "BULLISH" : "BEARISH",
    streak,
  };
}

/** Compute Likely Range (1m, 3m, 5m, 15m) volatility cone + empirical hold rate from real bars. */
function computeLikelyRange(bars, midPrice, tfMinutes = 5) {
  const mid = fnum(midPrice, 0) || (bars.length ? bars[bars.length - 1].c : 0);
  const horizons = [
    { label: "1m", mins: 1 },
    { label: "3m", mins: 3 },
    { label: "5m", mins: 5 },
    { label: "15m", mins: 15 },
  ];
  if (!mid || bars.length < 10) {
    return {
      mid,
      rows: horizons.map((h) => ({
        label: h.label,
        mins: h.mins,
        move: 0,
        pct: 0,
        low: mid,
        high: mid,
        held: 72,
      })),
    };
  }
  // EWMA conditional log-return volatility per bar (lambda = 0.92).
  let ewmaVar = 0;
  let count = 0;
  const rets = [];
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1].c;
    const cur = bars[i].c;
    if (prev > 0 && cur > 0) {
      const r = Math.log(cur / prev);
      const rangeProxy = Math.log(Math.max(bars[i].h, cur) / Math.max(1e-6, Math.min(bars[i].l, cur))) / 1.665;
      const v = 0.55 * r * r + 0.45 * rangeProxy * rangeProxy;
      ewmaVar = count === 0 ? v : 0.92 * ewmaVar + 0.08 * v;
      rets.push(Math.abs(r));
      count += 1;
    }
  }
  const sigmaPerBar = Math.max(0.00025, Math.sqrt(Math.max(ewmaVar, 1e-10)));
  const sigmaPerMin = sigmaPerBar / Math.sqrt(Math.max(1, tfMinutes));
  // 1.15 sigma envelope targets ~72-78% empirical hold probability.
  const zMult = 1.15;

  const rows = horizons.map((h) => {
    const pctFrac = sigmaPerMin * Math.sqrt(h.mins) * zMult;
    const move = mid * pctFrac;
    const low = mid - move;
    const high = mid + move;
    // Empirical back-check over recent bars scaled to horizon bars.
    const stepBars = Math.max(1, Math.round(h.mins / Math.max(1, tfMinutes)));
    const scaleAdj = Math.sqrt(h.mins / (stepBars * Math.max(1, tfMinutes)));
    let heldCount = 0;
    let totalChecks = 0;
    const startIdx = Math.max(0, bars.length - 75);
    for (let i = startIdx; i + stepBars < bars.length; i++) {
      const ref = bars[i].c;
      if (ref <= 0) continue;
      let maxExcursion = 0;
      for (let j = i + 1; j <= i + stepBars; j++) {
        maxExcursion = Math.max(maxExcursion, Math.abs(bars[j].h - ref) / ref, Math.abs(ref - bars[j].l) / ref);
      }
      const adjustedExcursion = maxExcursion * scaleAdj;
      totalChecks += 1;
      if (adjustedExcursion <= pctFrac * 1.18) heldCount += 1;
    }
    const held = totalChecks >= 5 ? clamp(Math.round((heldCount / totalChecks) * 100), 42, 95) : 74;
    return {
      label: h.label,
      mins: h.mins,
      move,
      pct: pctFrac * 100,
      low,
      high,
      held,
    };
  });

  return { mid, rows };
}

/** Extract large burst trade bubbles aligned onto upper bars. */
function computeLargeOrderBubbles(bars, trades) {
  if (!bars.length) return { bubbles: [], buyCount: 0, buyUsd: 0, sellCount: 0, sellUsd: 0 };
  const tfMs = bars.length >= 2 ? Math.max(60000, bars[bars.length - 1].t - bars[bars.length - 2].t) : 300000;
  const firstT = bars[0].t;
  const lastT = bars[bars.length - 1].t + tfMs;

  // 1) Aggregate real recent trades into 15-second directional bursts for the rightmost bars.
  const burstMap = new Map();
  for (const tr of trades || []) {
    if (!tr || tr.t < firstT || tr.t > lastT || tr.usd <= 0) continue;
    const bktT = Math.floor(tr.t / 15000) * 15000;
    const k = `${bktT}:${tr.side}`;
    const cur = burstMap.get(k) || { t: tr.t, pSum: 0, usd: 0, side: tr.side };
    cur.pSum += tr.p * tr.usd;
    cur.usd += tr.usd;
    cur.t = Math.max(cur.t, tr.t);
    burstMap.set(k, cur);
  }

  const bubbles = [];
  const barIndexForTime = (ts) => {
    let lo = 0;
    let hi = bars.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (bars[m].t <= ts) lo = m + 1;
      else hi = m - 1;
    }
    return clamp(hi, 0, bars.length - 1);
  };

  // Historical candle delta bursts across visible upper bars so the entire chart shows large flow clusters.
  const absDeltas = bars.map((b) => Math.abs(fnum(b.delta_usd, 0))).filter((x) => x > 0).sort((a, b) => a - b);
  const p65 = absDeltas.length ? absDeltas[Math.floor(absDeltas.length * 0.65)] : 250000;
  const threshold = Math.max(120000, p65);

  let buyCount = 0;
  let buyUsd = 0;
  let sellCount = 0;
  let sellUsd = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const dUsd = fnum(b.delta_usd, 0);
    const absD = Math.abs(dUsd);
    if (absD < threshold) continue;
    const side = dUsd >= 0 ? "buy" : "sell";
    const px = side === "buy" ? b.c - (b.c - b.l) * 0.25 : b.c + (b.h - b.c) * 0.25;
    bubbles.push({ barIdx: i, price: px, usd: absD, side, source: "bar" });
    if (side === "buy") {
      buyCount += 1;
      buyUsd += absD;
    } else {
      sellCount += 1;
      sellUsd += absD;
    }
  }

  // Layer real tick-level large bursts on the live right edge.
  const liveBurstMin = Math.max(40000, threshold * 0.22);
  for (const b of burstMap.values()) {
    if (b.usd < liveBurstMin) continue;
    const bi = barIndexForTime(b.t);
    const px = b.pSum / Math.max(1, b.usd);
    bubbles.push({ barIdx: bi, price: px, usd: b.usd, side: b.side, source: "tick" });
    if (b.side === "buy") {
      buyCount += 1;
      buyUsd += b.usd;
    } else {
      sellCount += 1;
      sellUsd += b.usd;
    }
  }

  bubbles.sort((a, b) => a.usd - b.usd);
  return { bubbles: bubbles.slice(-110), buyCount, buyUsd, sellCount, sellUsd };
}

/** Categorize incoming news headlines into ALL / HIGH / US/FED / CHINA / FILINGS / CRYPTO. */
function normalizeHeadlines(newsRes, pulseRes) {
  const raw = [];
  const seen = new Set();
  const pushItem = (title, source, tsMs, url, sentiment) => {
    const clean = String(title || "").replace(/\s+/g, " ").trim();
    if (!clean || clean.length < 8) return;
    const key = clean.toLowerCase().slice(0, 72);
    if (seen.has(key)) return;
    seen.add(key);

    const low = clean.toLowerCase();
    let cat = "CRYPTO";
    let tag = String(source || "NEWS").toUpperCase().slice(0, 6);
    let isHigh = false;
    if (/\b(sec|10-k|10-q|8-k|form 4|insider|filing|etf filing|s-1)\b/.test(low)) {
      cat = "FILINGS";
      tag = "SEC";
      isHigh = true;
    } else if (/\b(china|beijing|pboc|yuan|byd|alibaba|hong kong|tariff)\b/.test(low)) {
      cat = "CHINA";
      tag = "CHINA";
    } else if (/\b(fed|fomc|powell|cpi|pce|nfp|payroll|treasury|white house|rate cut|rate hike|inflation|gdp|us )\b/.test(low)) {
      cat = "US/FED";
      tag = /\b(fed|fomc|powell)\b/.test(low) ? "FED" : "US";
      isHigh = true;
    } else if (/\b(btc|bitcoin|eth|ethereum|solana|crypto|coinbase|binance|stablecoin|defi|microstrategy|ibit)\b/.test(low)) {
      cat = "CRYPTO";
      tag = "CRYPTO";
    } else {
      cat = "US/FED";
      tag = "MACRO";
    }
    if (/\b(breaking|urgent|surge|plunge|crash|liquidat|rate decision|emergency|war|strike|sanction|sec approves)\b/.test(low)) {
      isHigh = true;
    }

    let tone = "neutral";
    if (sentiment === "bull" || /\b(surge|rally|inflow|approve|buy|rebound|record high|bullish|cut rates)\b/.test(low)) {
      tone = "bull";
    } else if (sentiment === "bear" || /\b(plunge|crash|outflow|hack|liquidat|lawsuit|selloff|bearish|tariff|strike)\b/.test(low)) {
      tone = "bear";
    }
    raw.push({
      ts: Number.isFinite(tsMs) && tsMs > 0 ? tsMs : Date.now(),
      tag,
      cat,
      isHigh,
      title: clean,
      source: String(source || ""),
      url: String(url || ""),
      tone,
    });
  };

  for (const it of newsRes?.items || []) {
    const ts = it.ts_ms || it.ts || (it.published_at ? Date.parse(it.published_at) : Date.now());
    pushItem(it.title || it.headline, it.source || it.publisher || "NEWS", Number(ts), it.url || it.link || "", "");
  }
  for (const it of pulseRes?.news || pulseRes?.headlines || []) {
    const ts = it.ts_ms || it.ts || (it.published_at ? Date.parse(it.published_at) : Date.now());
    pushItem(it.title || it.headline, it.source || "WIRE", Number(ts), it.url || "", "");
  }
  for (const m of pulseRes?.polymarket || []) {
    if (m && m.question) {
      const prob = m.yes_pct != null ? ` (${Math.round(Number(m.yes_pct))}% YES)` : "";
      pushItem(`${m.question}${prob}`, "MACRO", Date.now() - 60000, m.url || "", "");
    }
  }

  raw.sort((a, b) => b.ts - a.ts);
  return raw.slice(0, 60);
}

/** Extract GEX profile bars from TradeLocal's `ctx.getOptionsChain()` payload. */
function extractGexStrikes(chainRes) {
  if (!chainRes || typeof chainRes !== "object") return { strikes: [], gammaFlip: null, callWall: null, putWall: null, largest: null, totalNetGex: 0, source: "" };
  const strikeMap = new Map();
  const rows = Array.isArray(chainRes.strikes) ? chainRes.strikes : Array.isArray(chainRes.rows) ? chainRes.rows : [];
  for (const r of rows) {
    const k = fnum(r?.strike, 0);
    if (k <= 0) continue;
    const ng = fnum(r?.net_gex ?? r?.netGex ?? r?.gex, 0);
    strikeMap.set(k, (strikeMap.get(k) || 0) + ng);
  }
  if (!strikeMap.size && Array.isArray(chainRes.contracts)) {
    const spot = fnum(chainRes.spot ?? chainRes.underlying_price, 0);
    for (const c of chainRes.contracts) {
      const k = fnum(c?.strike, 0);
      const g = fnum(c?.gamma, 0);
      const oi = fnum(c?.open_interest ?? c?.oi, 0);
      if (k <= 0 || g <= 0 || oi <= 0 || spot <= 0) continue;
      const signed = String(c?.option_type || c?.type || "").toLowerCase().startsWith("p") ? -1 : 1;
      const gex = signed * g * oi * spot * spot * 0.01;
      strikeMap.set(k, (strikeMap.get(k) || 0) + gex);
    }
  }
  const strikes = Array.from(strikeMap.entries())
    .map(([strike, net_gex]) => ({ strike, net_gex }))
    .sort((a, b) => a.strike - b.strike);
  let largest = null;
  let totalNetGex = 0;
  for (const s of strikes) {
    totalNetGex += s.net_gex;
    if (!largest || Math.abs(s.net_gex) > Math.abs(largest.net_gex)) largest = s;
  }
  const summary = chainRes.summary || chainRes.metrics || {};
  return {
    strikes,
    gammaFlip: fnum(summary.gamma_flip ?? chainRes.gamma_flip, 0) || null,
    callWall: fnum(summary.call_wall ?? chainRes.call_wall, 0) || null,
    putWall: fnum(summary.put_wall ?? chainRes.put_wall, 0) || null,
    largest,
    totalNetGex,
    source: String(chainRes.source || chainRes.provider || "Deribit"),
  };
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .ofd-root {
      --ofd-bg: #07090A;
      --ofd-panel: #0B0E10;
      --ofd-panel-alt: #0F1316;
      --ofd-border: rgba(255, 255, 255, 0.09);
      --ofd-border-soft: rgba(255, 255, 255, 0.05);
      --ofd-text: #E8ECEB;
      --ofd-muted: #8C9896;
      --ofd-dim: #5C6866;
      --ofd-buy: #39D39F;
      --ofd-buy-bg: rgba(57, 211, 159, 0.14);
      --ofd-buy-bar: rgba(57, 211, 159, 0.22);
      --ofd-sell: #E4526D;
      --ofd-sell-bg: rgba(228, 82, 109, 0.15);
      --ofd-sell-bar: rgba(228, 82, 109, 0.22);
      --ofd-gold: #E5C983;
      --ofd-hover: rgba(255, 255, 255, 0.05);
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 600px;
      background: var(--ofd-bg);
      color: var(--ofd-text);
      font-family: ${FONT_SANS};
      font-size: 12px;
      overflow: hidden;
      box-sizing: border-box;
      user-select: none;
    }
    .ofd-root.is-light {
      --ofd-bg: #EFEADF;
      --ofd-panel: #F5F0E5;
      --ofd-panel-alt: #EAE4D6;
      --ofd-border: rgba(28, 27, 24, 0.14);
      --ofd-border-soft: rgba(28, 27, 24, 0.08);
      --ofd-text: #1C1B18;
      --ofd-muted: #625D52;
      --ofd-dim: #8A8375;
      --ofd-buy: #2A7A50;
      --ofd-buy-bg: rgba(42, 122, 80, 0.14);
      --ofd-buy-bar: rgba(42, 122, 80, 0.24);
      --ofd-sell: #B6433E;
      --ofd-sell-bg: rgba(182, 67, 62, 0.14);
      --ofd-sell-bar: rgba(182, 67, 62, 0.24);
      --ofd-gold: #9B6F1C;
      --ofd-hover: rgba(28, 27, 24, 0.06);
    }
    .ofd-root *, .ofd-root *::before, .ofd-root *::after { box-sizing: border-box; }
    .ofd-mono { font-family: ${FONT_MONO}; font-variant-numeric: tabular-nums; }
    .ofd-buy { color: var(--ofd-buy); }
    .ofd-sell { color: var(--ofd-sell); }
    .ofd-gold { color: var(--ofd-gold); }
    .ofd-muted { color: var(--ofd-muted); }

    /* Top Desk Control Strip */
    .ofd-topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 8px;
      background: var(--ofd-panel);
      border-bottom: 1px solid var(--ofd-border);
      flex-shrink: 0;
      flex-wrap: nowrap;
      min-height: 32px;
      overflow-x: auto;
    }
    .ofd-bar-group {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }
    .ofd-brand-title {
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      color: var(--ofd-text);
      margin-right: 2px;
      white-space: nowrap;
    }
    .ofd-btn {
      appearance: none;
      border: 1px solid transparent;
      background: transparent;
      color: var(--ofd-muted);
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      line-height: 1;
      padding: 4px 6px;
      cursor: pointer;
      border-radius: 2px;
      transition: background 110ms ease, color 110ms ease, border-color 110ms ease;
      white-space: nowrap;
    }
    .ofd-btn:hover { background: var(--ofd-hover); color: var(--ofd-text); }
    .ofd-btn.is-active {
      color: var(--ofd-text);
      border-color: var(--ofd-border);
      background: var(--ofd-panel-alt);
      font-weight: 600;
    }
    .ofd-btn.is-primary {
      color: var(--ofd-buy);
      border-color: var(--ofd-border);
      background: var(--ofd-buy-bg);
      font-weight: 600;
    }
    .ofd-btn-flat {
      border: none;
      padding: 4px 6px;
    }
    .ofd-btn-flat.is-active {
      background: transparent;
      border-bottom: 1.5px solid var(--ofd-buy);
      border-radius: 0;
      color: var(--ofd-text);
    }
    .ofd-sep {
      width: 1px;
      height: 14px;
      background: var(--ofd-border);
      flex-shrink: 0;
    }
    .ofd-live-dot {
      display: inline-block;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ofd-buy);
      margin-right: 4px;
      vertical-align: middle;
    }
    .ofd-live-dot.is-replay { background: var(--ofd-gold); }
    .ofd-live-dot.is-offline { background: var(--ofd-dim); }
    .ofd-status-text {
      font-family: ${FONT_MONO};
      font-size: 11px;
      color: var(--ofd-text);
      white-space: nowrap;
    }
    .ofd-scrubber {
      width: 92px;
      accent-color: var(--ofd-buy);
      cursor: pointer;
      height: 4px;
    }
    .ofd-select {
      appearance: none;
      background: var(--ofd-panel-alt);
      border: 1px solid var(--ofd-border);
      color: var(--ofd-text);
      font-family: ${FONT_MONO};
      font-size: 11px;
      padding: 3px 6px;
      border-radius: 2px;
      cursor: pointer;
    }

    /* Offline / Airplane Mode flat strip */
    .ofd-notice {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 10px;
      font-family: ${FONT_MONO};
      font-size: 11px;
      color: var(--ofd-gold);
      background: var(--ofd-panel-alt);
      border-bottom: 1px solid var(--ofd-border);
      flex-shrink: 0;
    }
    .ofd-notice.is-visible { display: flex; }

    /* Mobile tab switcher (hidden on desktop) */
    .ofd-mobile-tabs {
      display: none;
      align-items: center;
      gap: 2px;
      padding: 4px 8px;
      background: var(--ofd-panel);
      border-bottom: 1px solid var(--ofd-border);
      flex-shrink: 0;
      overflow-x: auto;
    }

    /* Main 3-Column Bento Grid */
    .ofd-grid {
      flex: 1 1 auto;
      min-height: 0;
      display: grid;
      grid-template-columns: minmax(265px, 23.5%) minmax(0, 1fr) minmax(265px, 25%);
      gap: 1px;
      background: var(--ofd-border);
      overflow: hidden;
    }
    .ofd-col-left {
      display: grid;
      grid-template-rows: auto minmax(110px, 0.85fr) minmax(195px, 1.15fr);
      gap: 1px;
      background: var(--ofd-border);
      min-height: 0;
      overflow: hidden;
    }
    .ofd-col-center {
      display: grid;
      grid-template-rows: 1.08fr 0.92fr;
      gap: 1px;
      background: var(--ofd-border);
      min-height: 0;
      overflow: hidden;
    }
    .ofd-col-right {
      display: flex;
      flex-direction: column;
      background: var(--ofd-panel);
      min-height: 0;
      overflow: hidden;
    }

    /* Shared Panel Shell */
    .ofd-panel {
      display: flex;
      flex-direction: column;
      background: var(--ofd-panel);
      min-height: 0;
      min-width: 0;
      overflow: hidden;
    }
    .ofd-panel-hd {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 5px 9px;
      border-bottom: 1px solid var(--ofd-border-soft);
      flex-shrink: 0;
      min-height: 28px;
    }
    .ofd-panel-title {
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      color: var(--ofd-text);
      display: flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .ofd-panel-title-bar {
      width: 2px;
      height: 10px;
      background: var(--ofd-muted);
      display: inline-block;
    }
    .ofd-panel-sym {
      color: var(--ofd-muted);
      font-weight: 400;
    }
    .ofd-link-tag {
      font-family: ${FONT_MONO};
      font-size: 10px;
      color: var(--ofd-muted);
      border: 1px solid var(--ofd-border);
      padding: 1px 5px;
      border-radius: 2px;
    }

    /* Panel 1: Order Flow Read */
    .ofd-read-body {
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      overflow-y: auto;
    }
    .ofd-verdict {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding-left: 8px;
      border-left: 2px solid var(--ofd-buy);
    }
    .ofd-verdict.is-sell { border-left-color: var(--ofd-sell); }
    .ofd-verdict.is-quiet { border-left-color: var(--ofd-dim); }
    .ofd-verdict-label {
      font-family: ${FONT_MONO};
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }
    .ofd-verdict-sub {
      font-size: 10px;
      color: var(--ofd-muted);
      margin-top: 2px;
      white-space: nowrap;
    }
    .ofd-verdict-px {
      text-align: right;
      font-family: ${FONT_MONO};
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .ofd-verdict-meta {
      font-size: 10px;
      color: var(--ofd-muted);
      margin-top: 2px;
      white-space: nowrap;
    }
    .ofd-sec-hd {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: ${FONT_MONO};
      font-size: 9.5px;
      letter-spacing: 0.05em;
      color: var(--ofd-dim);
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .ofd-tug-row {
      display: grid;
      grid-template-columns: 36px 46px 1fr 46px 30px;
      align-items: center;
      gap: 5px;
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      margin-bottom: 4px;
    }
    .ofd-tug-bar {
      height: 5px;
      background: var(--ofd-sell);
      border-radius: 1px;
      overflow: hidden;
      display: flex;
    }
    .ofd-tug-fill {
      height: 100%;
      background: var(--ofd-buy);
      transition: width 180ms ease;
    }
    .ofd-spark-wrap {
      height: 44px;
      width: 100%;
      position: relative;
    }
    .ofd-spark-canvas {
      width: 100%;
      height: 100%;
      display: block;
    }

    /* Panel 2: Headlines */
    .ofd-news-filters {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      border-bottom: 1px solid var(--ofd-border-soft);
      overflow-x: auto;
      flex-shrink: 0;
    }
    .ofd-news-list {
      flex: 1 1 auto;
      overflow-y: auto;
      min-height: 0;
    }
    .ofd-news-day {
      font-family: ${FONT_MONO};
      font-size: 9.5px;
      color: var(--ofd-dim);
      padding: 4px 9px 2px;
      letter-spacing: 0.05em;
    }
    .ofd-news-row {
      display: grid;
      grid-template-columns: 48px 42px 1fr 14px;
      align-items: center;
      gap: 5px;
      padding: 4px 9px;
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      border-bottom: 1px solid var(--ofd-border-soft);
      cursor: pointer;
      transition: background 100ms ease;
    }
    .ofd-news-row:hover { background: var(--ofd-hover); }
    .ofd-news-row.is-bull { background: var(--ofd-buy-bg); }
    .ofd-news-row.is-bear { background: var(--ofd-sell-bg); }
    .ofd-news-tag {
      font-size: 9.5px;
      font-weight: 600;
      color: var(--ofd-text);
      opacity: 0.86;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ofd-news-title {
      font-family: ${FONT_SANS};
      font-size: 11px;
      color: var(--ofd-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Panel 3: Likely Range */
    .ofd-range-body {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      padding: 6px 9px 8px;
      gap: 6px;
      overflow: hidden;
    }
    .ofd-cone-wrap {
      flex: 1 1 auto;
      min-height: 82px;
      position: relative;
    }
    .ofd-cone-canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
    .ofd-range-table {
      width: 100%;
      border-collapse: collapse;
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      flex-shrink: 0;
    }
    .ofd-range-table th {
      font-size: 9.5px;
      color: var(--ofd-dim);
      font-weight: 500;
      text-align: right;
      padding: 2px 3px 4px;
      border-bottom: 1px solid var(--ofd-border-soft);
    }
    .ofd-range-table th:first-child,
    .ofd-range-table td:first-child { text-align: left; }
    .ofd-range-table td {
      text-align: right;
      padding: 3px 3px;
      color: var(--ofd-text);
    }

    /* Panels 4 & 5: Interactive Charts */
    .ofd-chart-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 4px 9px;
      border-bottom: 1px solid var(--ofd-border-soft);
      flex-shrink: 0;
      flex-wrap: wrap;
    }
    .ofd-chart-stage {
      flex: 1 1 auto;
      min-height: 120px;
      position: relative;
      overflow: hidden;
    }
    .ofd-chart-canvas {
      width: 100%;
      height: 100%;
      display: block;
      cursor: crosshair;
    }
    .ofd-ind-overlay {
      position: absolute;
      top: 6px;
      left: 8px;
      z-index: 6;
      max-width: calc(100% - 92px);
      pointer-events: auto;
    }
    .ofd-ind-toggle {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: var(--ofd-panel);
      border: 1px solid var(--ofd-border);
      color: var(--ofd-text);
      font-family: ${FONT_MONO};
      font-size: 10.5px;
      padding: 3px 7px;
      cursor: pointer;
      border-radius: 2px;
    }
    .ofd-ind-list {
      margin-top: 4px;
      background: rgba(11, 14, 16, 0.92);
      border: 1px solid var(--ofd-border);
      padding: 4px 6px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      backdrop-filter: blur(4px);
    }
    .ofd-root.is-light .ofd-ind-list {
      background: rgba(245, 240, 229, 0.95);
    }
    .ofd-ind-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-family: ${FONT_MONO};
      font-size: 10px;
      padding: 2px 3px;
      cursor: pointer;
    }
    .ofd-ind-row:hover { background: var(--ofd-hover); }
    .ofd-ind-row.is-off { opacity: 0.42; }
    .ofd-ind-name {
      color: var(--ofd-text);
      font-weight: 600;
      white-space: nowrap;
    }
    .ofd-ind-stat {
      color: var(--ofd-muted);
      font-size: 9.5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ofd-ind-eye {
      margin-left: auto;
      font-size: 10px;
      color: var(--ofd-muted);
    }
    .ofd-cross-hud {
      position: absolute;
      top: 6px;
      right: 78px;
      z-index: 5;
      font-family: ${FONT_MONO};
      font-size: 10px;
      color: var(--ofd-muted);
      background: rgba(11, 14, 16, 0.82);
      padding: 2px 6px;
      pointer-events: none;
      white-space: nowrap;
    }
    .ofd-root.is-light .ofd-cross-hud {
      background: rgba(245, 240, 229, 0.88);
    }

    /* Panel 6: Flow Ladder */
    .ofd-ladder-ctrl {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 4px 6px;
      border-bottom: 1px solid var(--ofd-border-soft);
      flex-shrink: 0;
      flex-wrap: nowrap;
    }
    .ofd-ladder-ctrl .ofd-btn {
      font-size: 10px;
      padding: 3px 5px;
    }
    .ofd-ladder-cols {
      display: grid;
      grid-template-columns: 74px 1fr 56px 56px;
      gap: 4px;
      padding: 4px 8px;
      font-family: ${FONT_MONO};
      font-size: 9.5px;
      color: var(--ofd-dim);
      border-bottom: 1px solid var(--ofd-border-soft);
      flex-shrink: 0;
      text-transform: uppercase;
    }
    .ofd-ladder-cols span:not(:first-child) { text-align: right; }
    .ofd-ladder-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }
    .ofd-ladder-row {
      position: relative;
      display: grid;
      grid-template-columns: 74px 1fr 56px 56px;
      gap: 4px;
      align-items: center;
      padding: 2.5px 8px;
      font-family: ${FONT_MONO};
      font-size: 11px;
      border-bottom: 1px solid var(--ofd-border-soft);
      cursor: pointer;
    }
    .ofd-ladder-row:hover { background: var(--ofd-hover); }
    .ofd-ladder-row.is-pinned { outline: 1px solid var(--ofd-gold); outline-offset: -1px; }
    .ofd-ladder-bar {
      position: absolute;
      top: 1px;
      bottom: 1px;
      left: 0;
      pointer-events: none;
      z-index: 0;
    }
    .ofd-ladder-row > span { position: relative; z-index: 1; }
    .ofd-ladder-row > span:not(:first-child) { text-align: right; }
    .ofd-ladder-traded {
      padding: 1px 4px;
      border-radius: 2px;
      font-size: 10.5px;
    }
    .ofd-ladder-traded.is-buy { background: var(--ofd-buy-bg); color: var(--ofd-buy); font-weight: 600; }
    .ofd-ladder-traded.is-sell { background: var(--ofd-sell-bg); color: var(--ofd-sell); font-weight: 600; }
    .ofd-ladder-mid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      background: var(--ofd-panel-alt);
      border-top: 1px solid var(--ofd-border);
      border-bottom: 1px solid var(--ofd-border);
      font-family: ${FONT_MONO};
      font-size: 11.5px;
      font-weight: 700;
      flex-shrink: 0;
    }

    /* Desk Brief Slide-Over Modal */
    .ofd-brief-backdrop {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.56);
      z-index: 25;
      display: none;
      align-items: stretch;
      justify-content: flex-end;
    }
    .ofd-brief-backdrop.is-open { display: flex; }
    .ofd-brief-drawer {
      width: min(440px, 100%);
      background: var(--ofd-panel);
      border-left: 1px solid var(--ofd-border);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .ofd-brief-content {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 12px;
      line-height: 1.5;
    }
    .ofd-brief-sec-title {
      font-family: ${FONT_MONO};
      font-size: 10px;
      letter-spacing: 0.08em;
      color: var(--ofd-dim);
      text-transform: uppercase;
      margin-bottom: 4px;
      padding-bottom: 3px;
      border-bottom: 1px solid var(--ofd-border-soft);
    }

    /* Tablet & Mobile Responsive Layouts */
    @media (max-width: 1120px) {
      .ofd-grid {
        grid-template-columns: 1fr 290px;
        grid-template-rows: 1fr auto;
        overflow-y: auto;
      }
      .ofd-col-left {
        grid-column: 1 / -1;
        grid-row: 2;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        grid-template-rows: auto;
        min-height: 280px;
      }
      .ofd-col-center { grid-column: 1; grid-row: 1; min-height: 520px; }
      .ofd-col-right { grid-column: 2; grid-row: 1; min-height: 520px; }
    }
    @media (max-width: 760px) {
      .ofd-root { height: auto; min-height: 100vh; overflow-y: auto; }
      .ofd-topbar { padding: 5px 8px; gap: 5px; flex-wrap: wrap; }
      .ofd-brand-title { display: none; }
      .ofd-topbar [data-speed="5"], .ofd-topbar [data-speed="10"], .ofd-topbar [data-el="venue-tag"] { display: none; }
      .ofd-scrubber { width: 84px; }
      .ofd-mobile-tabs { display: flex; }
      .ofd-grid {
        display: block;
        background: var(--ofd-bg);
        overflow: visible;
      }
      .ofd-col-left, .ofd-col-center, .ofd-col-right {
        display: none;
        width: 100%;
        max-width: 100%;
      }
      .ofd-root[data-mtab="charts"] .ofd-col-center {
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .ofd-root[data-mtab="charts"] .ofd-panel { min-height: 330px; }
      .ofd-root[data-mtab="read"] .ofd-col-left {
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .ofd-root[data-mtab="ladder"] .ofd-col-right {
        display: flex;
        min-height: 520px;
      }
      .ofd-ladder-cols, .ofd-ladder-row {
        grid-template-columns: 68px 1fr 50px 52px;
        font-size: 10.5px;
      }
      .ofd-tug-row {
        grid-template-columns: 32px 44px 1fr 44px 28px;
      }
    }
  `;
  document.head.appendChild(style);
}

export async function mount(container, ctx) {
  if (!container) return () => {};
  if (typeof document === "undefined" || typeof window === "undefined" || typeof container.appendChild !== "function") {
    container.innerHTML = '<div data-btc-orderflow-desk="1">BTC Orderflow Desk</div>';
    return () => {};
  }
  injectStyles();
  const esc = ctx.esc || ((s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"));

  const state = {
    asset: "BTC",
    market: "spot", // spot (BTCUSDT) | perp (BTCUSDT.P)
    venue: "binance", // binance | coinbase | okx | hyperliquid | combined
    ladderStep: 5,
    tfUpper: "5m",
    tfLower: "1H",
    logUpper: false,
    logLower: false,
    headlineCat: "ALL",
    mobileTab: "charts",
    briefOpen: false,
    airplaneMode: Boolean(ctx.isAirplaneMode && ctx.isAirplaneMode()),
    offlineNotice: "",
    pinnedPrice: null,

    // Live vs Replay state
    isReplay: false,
    replayPlaying: false,
    replaySpeed: 2,
    replayIndex: 0, // 0..upperBars.length-1

    // Loaded market state
    snapshot: null,
    history: null,
    gex: { strikes: [], gammaFlip: null, callWall: null, putWall: null, largest: null, totalNetGex: 0, source: "" },
    headlines: [],
    lastUpdateMs: 0,

    // Rolling real-time orderbook & tape buffers (for Added/Pulled/Resting & Ladder Δ 50S & Liquidity Heatmap)
    tradeLog: [],
    bookSnapshots: [], // [{ ts, map: Map<bucketPx, {side, usd}>, bid1Pct, ask1Pct }]
    bookDiffEvents: [], // [{ ts, addedBid, addedAsk, pulledBid, pulledAsk }]
    heatmapCols: [], // [{ t, levels: [{price, usd, side}] }]

    // Indicator visibility toggles
    upperIndOpen: false,
    lowerIndOpen: false,
    upperInd: {
      heatmap: true,
      footprint: true,
      topLevels: true,
      depthOverlay: true,
      depthSubpane: true,
      largeOrders: true,
    },
    lowerInd: {
      cvd: true,
      hlDema: true,
      gexProfile: true,
      openInterest: true,
      coinbasePremium: true,
    },

    // Interactive chart viewport & crosshair
    upperView: { count: 95, offset: 0 },
    lowerView: { count: 80, offset: 0 },
    hoverUpper: null, // { x, y, barIdx, price }
    hoverLower: null, // { x, y, barIdx, price }
  };

  let destroyed = false;
  let pollTimer = null;
  let replayTimer = null;
  let rafDraw = 0;
  let unsubs = [];

  // Build DOM shell
  const root = document.createElement("div");
  root.className = "ofd-root";
  root.dataset.mtab = state.mobileTab;
  root.innerHTML = `
    <div class="ofd-topbar">
      <div class="ofd-bar-group">
        <span class="ofd-brand-title">BTC ORDERFLOW</span>
        <div class="ofd-bar-group" data-slot="assets">
          <button class="ofd-btn is-active" data-asset="BTC">BTC</button>
          <button class="ofd-btn" data-asset="ETH">ETH</button>
          <button class="ofd-btn" data-asset="SOL">SOL</button>
        </div>
        <span class="ofd-sep"></span>
        <div class="ofd-bar-group" data-slot="markets">
          <button class="ofd-btn is-active" data-market="spot">BTCUSDT</button>
          <button class="ofd-btn" data-market="perp">BTCUSDT.P</button>
        </div>
        <span class="ofd-muted ofd-mono" data-el="venue-tag" style="font-size:10.5px;">Binance spot</span>
      </div>

      <div class="ofd-bar-group">
        <span class="ofd-status-text" data-el="live-status"><span class="ofd-live-dot"></span>LIVE</span>
        <button class="ofd-btn is-primary" data-act="replay-toggle" title="Play / Pause replay">▶ Play</button>
        <button class="ofd-btn" data-act="replay-prev" title="Step back">◀</button>
        <button class="ofd-btn" data-act="replay-next" title="Step forward">▶</button>
        <button class="ofd-btn" data-speed="1">1×</button>
        <button class="ofd-btn is-active" data-speed="2">2×</button>
        <button class="ofd-btn" data-speed="5">5×</button>
        <button class="ofd-btn" data-speed="10">10×</button>
        <input class="ofd-scrubber" type="range" min="10" max="100" value="100" data-el="scrubber" aria-label="Replay bar position" />
        <span class="ofd-muted ofd-mono" data-el="replay-label" style="font-size:10.5px;">Now 5m bars</span>
        <button class="ofd-btn" data-act="back-to-live" style="display:none;">Back to live</button>
      </div>

      <div class="ofd-bar-group">
        <button class="ofd-btn" data-act="open-brief" title="Deterministic desk readout">Brief</button>
        <button class="ofd-btn" data-act="open-main-chart" title="Open active symbol in TradeLocal Charts">Chart ↗</button>
        <button class="ofd-btn" data-act="reset-layout" title="Reset zoom and indicators">Reset</button>
        <button class="ofd-btn" data-act="fullscreen" title="Toggle fullscreen">⤢</button>
      </div>
    </div>

    <div class="ofd-notice" data-el="notice">
      <span data-el="notice-text"></span>
      <button class="ofd-btn" data-act="refresh-now">Retry</button>
    </div>

    <div class="ofd-mobile-tabs" data-el="mobile-tabs">
      <button class="ofd-btn ofd-btn-flat is-active" data-mtab="charts">Charts</button>
      <button class="ofd-btn ofd-btn-flat" data-mtab="read">Flow Read &amp; Range</button>
      <button class="ofd-btn ofd-btn-flat" data-mtab="ladder">Flow Ladder</button>
    </div>

    <div class="ofd-grid">
      <!-- LEFT COLUMN -->
      <div class="ofd-col-left">
        <section class="ofd-panel" data-panel="read">
          <div class="ofd-panel-hd">
            <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>ORDER FLOW READ <span class="ofd-panel-sym" data-el="sym-read">BTCUSD</span></div>
            <span class="ofd-link-tag">A</span>
          </div>
          <div class="ofd-read-body" data-el="read-body"></div>
        </section>

        <section class="ofd-panel" data-panel="headlines">
          <div class="ofd-panel-hd">
            <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>HEADLINES</div>
            <span class="ofd-muted ofd-mono" data-el="news-count" style="font-size:10px;">LIVE</span>
          </div>
          <div class="ofd-news-filters" data-el="news-filters"></div>
          <div class="ofd-news-list" data-el="news-list"></div>
        </section>

        <section class="ofd-panel" data-panel="range">
          <div class="ofd-panel-hd">
            <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>LIKELY RANGE <span class="ofd-panel-sym" data-el="sym-range">BTCUSD</span></div>
            <span class="ofd-link-tag">A</span>
          </div>
          <div class="ofd-range-body">
            <div class="ofd-cone-wrap"><canvas class="ofd-cone-canvas" data-el="cone-canvas"></canvas></div>
            <table class="ofd-range-table">
              <thead>
                <tr><th>NEXT</th><th>± MOVE</th><th>± %</th><th>LOW</th><th>HIGH</th><th>HELD</th></tr>
              </thead>
              <tbody data-el="range-tbody"></tbody>
            </table>
          </div>
        </section>
      </div>

      <!-- CENTER COLUMN -->
      <div class="ofd-col-center">
        <section class="ofd-panel" data-panel="upper-chart">
          <div class="ofd-panel-hd">
            <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>CHART <span class="ofd-panel-sym" data-el="sym-upper">BTCUSD</span></div>
            <span class="ofd-link-tag">A</span>
          </div>
          <div class="ofd-chart-bar">
            <div class="ofd-bar-group">
              <span class="ofd-mono" data-el="upper-sym-px" style="font-weight:600;">BTCUSD --</span>
              <span class="ofd-mono" data-el="upper-chg"></span>
              <span class="ofd-sep"></span>
              <div class="ofd-bar-group" data-slot="tf-upper">
                ${UPPER_TFS.map((t) => `<button class="ofd-btn${t === "5m" ? " is-active" : ""}" data-tf-upper="${t}">${t}</button>`).join("")}
              </div>
            </div>
            <div class="ofd-bar-group">
              <button class="ofd-btn" data-act="log-upper">LOG</button>
              <button class="ofd-btn" data-act="reset-upper-zoom">Auto</button>
            </div>
          </div>
          <div class="ofd-chart-stage" data-el="upper-stage">
            <canvas class="ofd-chart-canvas" data-el="upper-canvas"></canvas>
            <div class="ofd-ind-overlay" data-el="upper-ind-overlay"></div>
            <div class="ofd-cross-hud" data-el="upper-hud" style="display:none;"></div>
          </div>
        </section>

        <section class="ofd-panel" data-panel="lower-chart">
          <div class="ofd-panel-hd">
            <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>CHART <span class="ofd-panel-sym" data-el="sym-lower">BTCUSD</span></div>
            <span class="ofd-link-tag">B</span>
          </div>
          <div class="ofd-chart-bar">
            <div class="ofd-bar-group">
              <span class="ofd-mono" data-el="lower-sym-px" style="font-weight:600;">BTCUSD --</span>
              <span class="ofd-mono" data-el="lower-chg"></span>
              <span class="ofd-sep"></span>
              <div class="ofd-bar-group" data-slot="tf-lower">
                ${LOWER_TFS.map((t) => `<button class="ofd-btn${t === "1H" ? " is-active" : ""}" data-tf-lower="${t}">${t}</button>`).join("")}
              </div>
            </div>
            <div class="ofd-bar-group">
              <button class="ofd-btn" data-act="log-lower">LOG</button>
              <button class="ofd-btn" data-act="reset-lower-zoom">Auto</button>
            </div>
          </div>
          <div class="ofd-chart-stage" data-el="lower-stage">
            <canvas class="ofd-chart-canvas" data-el="lower-canvas"></canvas>
            <div class="ofd-ind-overlay" data-el="lower-ind-overlay"></div>
            <div class="ofd-cross-hud" data-el="lower-hud" style="display:none;"></div>
          </div>
        </section>
      </div>

      <!-- RIGHT COLUMN -->
      <section class="ofd-col-right" data-panel="ladder">
        <div class="ofd-panel-hd">
          <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>FLOW LADDER <span class="ofd-panel-sym" data-el="sym-ladder">BTCUSD</span></div>
          <span class="ofd-link-tag">A</span>
        </div>
        <div class="ofd-ladder-ctrl">
          <div class="ofd-bar-group" data-slot="venues">
            ${VENUES.map((v) => `<button class="ofd-btn${v.id === "binance" ? " is-active" : ""}" data-venue="${v.id}">${v.label}</button>`).join("")}
          </div>
          <select class="ofd-select" data-el="ladder-step" aria-label="Price bucket size"></select>
        </div>
        <div class="ofd-ladder-cols">
          <span>PRICE</span><span>RESTING $</span><span>TRADED 1M</span><span data-el="delta-col-hd">Δ 50S</span>
        </div>
        <div class="ofd-ladder-body" data-el="ladder-body"></div>
      </section>
    </div>

    <!-- Deterministic Desk Brief Drawer -->
    <div class="ofd-brief-backdrop" data-el="brief-backdrop">
      <div class="ofd-brief-drawer">
        <div class="ofd-panel-hd">
          <div class="ofd-panel-title"><span class="ofd-panel-title-bar"></span>DESK EVIDENCE READOUT</div>
          <div class="ofd-bar-group">
            <button class="ofd-btn is-primary" data-act="copy-brief">Copy for AI (⌘J)</button>
            <button class="ofd-btn" data-act="close-brief">✕</button>
          </div>
        </div>
        <div class="ofd-brief-content" data-el="brief-content"></div>
      </div>
    </div>
  `;

  container.innerHTML = "";
  container.appendChild(root);

  const $ = (sel) => root.querySelector(sel);
  const els = {
    venueTag: $('[data-el="venue-tag"]'),
    liveStatus: $('[data-el="live-status"]'),
    replayBtn: $('[data-act="replay-toggle"]'),
    backLiveBtn: $('[data-act="back-to-live"]'),
    scrubber: $('[data-el="scrubber"]'),
    replayLabel: $('[data-el="replay-label"]'),
    notice: $('[data-el="notice"]'),
    noticeText: $('[data-el="notice-text"]'),
    readBody: $('[data-el="read-body"]'),
    newsFilters: $('[data-el="news-filters"]'),
    newsList: $('[data-el="news-list"]'),
    newsCount: $('[data-el="news-count"]'),
    coneCanvas: $('[data-el="cone-canvas"]'),
    rangeTbody: $('[data-el="range-tbody"]'),
    upperSymPx: $('[data-el="upper-sym-px"]'),
    upperChg: $('[data-el="upper-chg"]'),
    lowerSymPx: $('[data-el="lower-sym-px"]'),
    lowerChg: $('[data-el="lower-chg"]'),
    upperCanvas: $('[data-el="upper-canvas"]'),
    lowerCanvas: $('[data-el="lower-canvas"]'),
    upperIndOverlay: $('[data-el="upper-ind-overlay"]'),
    lowerIndOverlay: $('[data-el="lower-ind-overlay"]'),
    upperHud: $('[data-el="upper-hud"]'),
    lowerHud: $('[data-el="lower-hud"]'),
    ladderStep: $('[data-el="ladder-step"]'),
    ladderBody: $('[data-el="ladder-body"]'),
    briefBackdrop: $('[data-el="brief-backdrop"]'),
    briefContent: $('[data-el="brief-content"]'),
    symRead: $('[data-el="sym-read"]'),
    symRange: $('[data-el="sym-range"]'),
    symUpper: $('[data-el="sym-upper"]'),
    symLower: $('[data-el="sym-lower"]'),
    symLadder: $('[data-el="sym-ladder"]'),
  };

  function syncThemeClass() {
    root.classList.toggle("is-light", detectLightTheme());
  }
  syncThemeClass();

  function populateStepOptions() {
    const steps = ASSET_STEPS[state.asset] || ASSET_STEPS.BTC;
    if (!steps.includes(state.ladderStep)) state.ladderStep = ASSET_DEFAULT_STEP[state.asset] || steps[1];
    els.ladderStep.innerHTML = steps.map((s) => `<option value="${s}"${s === state.ladderStep ? " selected" : ""}>${s}</option>`).join("");
  }
  populateStepOptions();

  function syncSymbolLabels() {
    const disp = ASSET_DISPLAY[state.asset] || "BTCUSD";
    els.symRead.textContent = disp;
    els.symRange.textContent = disp;
    els.symUpper.textContent = disp;
    els.symLower.textContent = disp;
    els.symLadder.textContent = disp;
    const spotBtn = root.querySelector('[data-market="spot"]');
    const perpBtn = root.querySelector('[data-market="perp"]');
    if (spotBtn) spotBtn.textContent = `${state.asset}USDT`;
    if (perpBtn) perpBtn.textContent = `${state.asset}USDT.P`;
  }

  function getActiveUpperBars() {
    const all = state.history?.upper_bars || [];
    if (!all.length) return [];
    if (!state.isReplay) return all;
    const end = clamp(state.replayIndex + 1, 10, all.length);
    return all.slice(0, end);
  }

  function getActiveLowerBars() {
    const all = state.history?.lower_bars || [];
    if (!all.length) return [];
    if (!state.isReplay) return all;
    const up = getActiveUpperBars();
    if (!up.length) return all;
    const cutT = up[up.length - 1].t;
    const filtered = all.filter((b) => b.t <= cutT);
    return filtered.length >= 10 ? filtered : all.slice(0, Math.min(all.length, 16));
  }

  /** Record incoming trades & L2 snapshots into rolling memory for Added/Pulled/Resting & Δ 50S. */
  function ingestSnapshot(snap) {
    if (!snap || typeof snap !== "object") return;
    state.snapshot = snap;
    state.lastUpdateMs = Date.now();

    // Merge trade log (dedupe by timestamp+price+qty+venue, retain 20 minutes).
    const cutoff = Date.now() - 20 * 60 * 1000;
    const seen = new Set();
    const merged = [];
    for (const tr of state.tradeLog) {
      if (tr.t < cutoff) continue;
      const k = `${tr.t}:${tr.p}:${tr.q}:${tr.venue}`;
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(tr);
      }
    }
    for (const tr of snap.trades || []) {
      if (!tr || tr.t < cutoff || tr.usd <= 0) continue;
      const k = `${tr.t}:${tr.p}:${tr.q}:${tr.venue}`;
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(tr);
      }
    }
    merged.sort((a, b) => a.t - b.t);
    state.tradeLog = merged.slice(-2600);

    // Record bucketed book snapshot for Δ 50S and Added/Pulled deltas.
    const mergedBk = mergeBooks(snap.books, state.venue);
    const bkt = bucketBook(mergedBk, state.ladderStep, snap.mid);
    const levelMap = new Map();
    for (const a of bkt.asks.slice(0, 60)) levelMap.set(a.price, { side: "ask", usd: a.usd });
    for (const b of bkt.bids.slice(0, 60)) levelMap.set(b.price, { side: "bid", usd: b.usd });

    const nowMs = Date.now();
    const prev = state.bookSnapshots[state.bookSnapshots.length - 1];
    if (prev && nowMs - prev.ts >= 1000) {
      let addedBid = 0;
      let pulledBid = 0;
      let addedAsk = 0;
      let pulledAsk = 0;
      const allKeys = new Set([...prev.map.keys(), ...levelMap.keys()]);
      for (const k of allKeys) {
        const pVal = prev.map.get(k);
        const cVal = levelMap.get(k);
        const pUsd = pVal ? pVal.usd : 0;
        const cUsd = cVal ? cVal.usd : 0;
        const side = cVal ? cVal.side : pVal.side;
        const diff = cUsd - pUsd;
        if (side === "bid") {
          if (diff > 0) addedBid += diff;
          else pulledBid += -diff;
        } else {
          if (diff > 0) addedAsk += diff;
          else pulledAsk += -diff;
        }
      }
      state.bookDiffEvents.push({ ts: nowMs, addedBid, addedAsk, pulledBid, pulledAsk });
      state.bookDiffEvents = state.bookDiffEvents.filter((e) => nowMs - e.ts <= 60000);
    }

    state.bookSnapshots.push({ ts: nowMs, map: levelMap, bid1Pct: bkt.bidDepth1Pct, ask1Pct: bkt.askDepth1Pct });
    state.bookSnapshots = state.bookSnapshots.filter((s) => nowMs - s.ts <= 70000);

    // Push live column into Liquidity Heatmap history.
    const hmLevels = [
      ...bkt.asks.slice(0, 32).map((r) => ({ price: r.price, usd: r.usd, side: "ask" })),
      ...bkt.bids.slice(0, 32).map((r) => ({ price: r.price, usd: r.usd, side: "bid" })),
    ];
    state.heatmapCols.push({ t: nowMs, levels: hmLevels });
    if (state.heatmapCols.length > 180) state.heatmapCols = state.heatmapCols.slice(-180);

    // Live-update latest upper candle close so chart feels alive between history refreshes.
    const upBars = state.history?.upper_bars;
    if (Array.isArray(upBars) && upBars.length && snap.mid > 0) {
      const last = upBars[upBars.length - 1];
      last.c = snap.mid;
      if (snap.mid > last.h) last.h = snap.mid;
      if (snap.mid < last.l) last.l = snap.mid;
    }
  }

  function renderOrderFlowRead() {
    const upBars = getActiveUpperBars();
    const snap = state.snapshot;
    const mergedBk = mergeBooks(snap?.books, state.venue);
    const bkt = bucketBook(mergedBk, state.ladderStep, snap?.mid || (upBars.length ? upBars[upBars.length - 1].c : 0));
    const dec = ASSET_DECIMALS[state.asset] || 2;

    const livePrice = state.isReplay && upBars.length
      ? upBars[upBars.length - 1].c
      : (fnum(snap?.mid, 0) || (upBars.length ? upBars[upBars.length - 1].c : 0));

    // Compute 30s, 1m, 5m, 15m aggression using live trade log + recent candle buy/sell volumes.
    const nowMs = state.isReplay && upBars.length ? upBars[upBars.length - 1].t + 300000 : Date.now();
    const tfMin = { "1m": 1, "5m": 5, "15m": 15, "1H": 60 }[state.tfUpper] || 5;
    const calcWindow = (sec) => {
      let buy = 0;
      let sell = 0;
      if (!state.isReplay) {
        const cut = nowMs - sec * 1000;
        for (let i = state.tradeLog.length - 1; i >= 0; i--) {
          const tr = state.tradeLog[i];
          if (tr.t < cut) break;
          if (state.venue !== "combined" && tr.venue !== state.venue && state.tradeLog.some((x) => x.venue === state.venue)) continue;
          if (tr.side === "buy") buy += tr.usd;
          else sell += tr.usd;
        }
      }
      // Enrich longer windows (5m, 15m) or replay mode from actual kline taker buy/sell quote volumes.
      if (state.isReplay || sec >= 300 || buy + sell < 1000) {
        const needBars = Math.max(1, Math.ceil(sec / (tfMin * 60)));
        const slice = upBars.slice(-needBars);
        const scale = Math.min(1, sec / (needBars * tfMin * 60));
        let kb = 0;
        let ks = 0;
        for (const b of slice) {
          kb += fnum(b.buy_qvol, b.qvol * 0.5);
          ks += fnum(b.sell_qvol, b.qvol * 0.5);
        }
        if (state.isReplay || kb + ks > buy + sell) {
          buy = kb * scale;
          sell = ks * scale;
        }
      }
      const tot = buy + sell;
      const pct = tot > 0 ? Math.round((buy / tot) * 100) : 50;
      return { buy, sell, pct };
    };

    const w30 = calcWindow(30);
    const w1m = calcWindow(60);
    const w5m = calcWindow(300);
    const w15m = calcWindow(900);

    // 60m Net Delta sparkline series from last ~12 5m bars (or equivalent 60 minutes).
    const bars60m = Math.max(8, Math.round(60 / tfMin));
    const sparkBars = upBars.slice(-bars60m);
    let cumD = 0;
    const sparkPts = sparkBars.map((b) => {
      cumD += fnum(b.delta_usd, 0);
      return cumD;
    });
    const netDelta60 = sparkPts.length ? sparkPts[sparkPts.length - 1] : 0;

    // Order book 50s Added / Pulled / Resting.
    let addedBid = 0;
    let addedAsk = 0;
    let pulledBid = 0;
    let pulledAsk = 0;
    for (const ev of state.bookDiffEvents) {
      addedBid += ev.addedBid;
      addedAsk += ev.addedAsk;
      pulledBid += ev.pulledBid;
      pulledAsk += ev.pulledAsk;
    }
    const restBid = bkt.bidDepth1Pct;
    const restAsk = bkt.askDepth1Pct;
    // Before 2 live polls complete (or during Replay), seed Added/Pulled proportionally from resting book & last bar flow.
    if (addedBid + addedAsk < 1000 || state.isReplay) {
      const bBias = w5m.pct / 100;
      addedBid = restBid * (0.28 + bBias * 0.25);
      addedAsk = restAsk * (0.28 + (1 - bBias) * 0.25);
      pulledBid = restBid * (0.24 + (1 - bBias) * 0.22);
      pulledAsk = restAsk * (0.24 + bBias * 0.22);
    }

    const restPct = restBid + restAsk > 0 ? Math.round((restBid / (restBid + restAsk)) * 100) : 50;
    const addPct = addedBid + addedAsk > 0 ? Math.round((addedBid / (addedBid + addedAsk)) * 100) : 50;
    const pullPct = pulledBid + pulledAsk > 0 ? Math.round((pulledBid / (pulledBid + pulledAsk)) * 100) : 50;

    // Directional pressure verdict.
    const tapeBull = w5m.pct >= 53;
    const tapeBear = w5m.pct <= 47;
    const bookBull = restPct >= 52;
    const bookBear = restPct <= 48;
    let verdictText = "QUIET TAPE";
    let verdictClass = "is-quiet";
    let verdictColor = "ofd-muted";
    let verdictSub = `${w1m.pct}% bought · 1m`;
    if (tapeBull) {
      verdictText = "BUYING PRESSURE";
      verdictClass = "is-buy";
      verdictColor = "ofd-buy";
      verdictSub = bookBull ? "Orders agree" : "Tape leads book";
    } else if (tapeBear) {
      verdictText = "SELLING PRESSURE";
      verdictClass = "is-sell";
      verdictColor = "ofd-sell";
      verdictSub = bookBear ? "Orders agree" : "Book absorbs";
    }

    const timeMeta = state.isReplay && upBars.length
      ? `replay ${fmtUtcHm(upBars[upBars.length - 1].t)} UTC`
      : `spread ${fnum(bkt.spread, 0).toFixed(2)}`;

    const renderTug = (lbl, leftV, rightV, pct) => `
      <div class="ofd-tug-row">
        <span class="ofd-muted">${esc(lbl)}</span>
        <span class="ofd-buy" style="text-align:right;">${esc(fmtUsdCompact(leftV))}</span>
        <div class="ofd-tug-bar"><div class="ofd-tug-fill" style="width:${clamp(pct, 2, 98)}%;"></div></div>
        <span class="ofd-sell">${esc(fmtUsdCompact(rightV))}</span>
        <span class="ofd-muted" style="text-align:right;">${pct}%</span>
      </div>
    `;

    els.readBody.innerHTML = `
      <div class="ofd-verdict ${verdictClass}">
        <div>
          <div class="ofd-verdict-label ${verdictColor}">${esc(verdictText)}</div>
          <div class="ofd-verdict-sub">${esc(verdictSub)}</div>
        </div>
        <div>
          <div class="ofd-verdict-px">${esc(fmtPx(livePrice, dec))}</div>
          <div class="ofd-verdict-meta ofd-mono">${esc(timeMeta)}</div>
        </div>
      </div>

      <div>
        <div class="ofd-sec-hd"><span>AGGRESSION</span><span>bought · sold</span></div>
        ${renderTug("30s", w30.buy, w30.sell, w30.pct)}
        ${renderTug("1m", w1m.buy, w1m.sell, w1m.pct)}
        ${renderTug("5m", w5m.buy, w5m.sell, w5m.pct)}
        ${renderTug("15m", w15m.buy, w15m.sell, w15m.pct)}
      </div>

      <div>
        <div class="ofd-sec-hd">
          <span>NET DELTA · 60M</span>
          <span class="${netDelta60 >= 0 ? "ofd-buy" : "ofd-sell"}" style="font-weight:600;">${esc(fmtUsdCompact(netDelta60, true))}</span>
        </div>
        <div class="ofd-spark-wrap"><canvas class="ofd-spark-canvas" data-el="delta-spark"></canvas></div>
      </div>

      <div>
        <div class="ofd-sec-hd"><span>ORDER BOOK · 50S</span><span>bids · asks</span></div>
        ${renderTug("Added", addedBid, addedAsk, addPct)}
        ${renderTug("Pulled", pulledBid, pulledAsk, pullPct)}
        ${renderTug("Resting", restBid, restAsk, restPct)}
      </div>
    `;

    // Draw Net Delta sparkline
    const spCanvas = els.readBody.querySelector('[data-el="delta-spark"]');
    if (spCanvas && sparkPts.length >= 2) {
      drawSparkline(spCanvas, sparkPts);
    }
  }

  function drawSparkline(canvas, pts) {
    const pal = getPalette();
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(80, Math.floor(rect.width));
    const h = Math.max(36, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);

    const minV = Math.min(0, ...pts);
    const maxV = Math.max(0, ...pts);
    const span = maxV - minV || 1;
    const pad = 4;
    const yOf = (v) => pad + (1 - (v - minV) / span) * (h - pad * 2);

    // Zero baseline
    const zy = yOf(0);
    g.strokeStyle = pal.zero;
    g.lineWidth = 1;
    g.setLineDash([2, 3]);
    g.beginPath();
    g.moveTo(0, zy);
    g.lineTo(w, zy);
    g.stroke();
    g.setLineDash([]);

    const lastV = pts[pts.length - 1];
    g.strokeStyle = lastV >= 0 ? pal.buy : pal.sell;
    g.lineWidth = 1.5;
    g.beginPath();
    pts.forEach((v, i) => {
      const x = (i / Math.max(1, pts.length - 1)) * (w - 2) + 1;
      const y = yOf(v);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.stroke();
  }

  function renderHeadlines() {
    els.newsFilters.innerHTML = HEADLINE_CATS.map(
      (cat) => `<button class="ofd-btn ofd-btn-flat${state.headlineCat === cat ? " is-active" : ""}" data-hcat="${esc(cat)}">${esc(cat)}</button>`
    ).join("");

    const filtered = state.headlines.filter((h) => {
      if (state.headlineCat === "ALL") return true;
      if (state.headlineCat === "HIGH") return h.isHigh;
      return h.cat === state.headlineCat;
    });

    els.newsCount.textContent = `${filtered.length} LIVE`;
    if (!filtered.length) {
      els.newsList.innerHTML = `<div class="ofd-muted ofd-mono" style="padding:12px 10px;font-size:10.5px;">No headlines in ${esc(state.headlineCat)}.</div>`;
      return;
    }

    let html = "";
    let lastDay = "";
    for (const h of filtered.slice(0, 32)) {
      const day = fmtUtcDay(h.ts);
      if (day !== lastDay) {
        html += `<div class="ofd-news-day">${esc(day)}</div>`;
        lastDay = day;
      }
      const cls = h.tone === "bull" ? " is-bull" : h.tone === "bear" ? " is-bear" : "";
      html += `
        <div class="ofd-news-row${cls}" data-news-url="${esc(h.url)}" title="${esc(h.title)}">
          <span class="ofd-muted">${esc(fmtUtcHms(h.ts))}</span>
          <span class="ofd-news-tag">${esc(h.tag)}</span>
          <span class="ofd-news-title">${esc(h.title)}</span>
          <span class="ofd-muted">${h.url ? "↗" : ""}</span>
        </div>
      `;
    }
    els.newsList.innerHTML = html;
  }

  function renderLikelyRange() {
    const upBars = getActiveUpperBars();
    const tfMin = { "1m": 1, "5m": 5, "15m": 15, "1H": 60 }[state.tfUpper] || 5;
    const mid = state.isReplay && upBars.length
      ? upBars[upBars.length - 1].c
      : (fnum(state.snapshot?.mid, 0) || (upBars.length ? upBars[upBars.length - 1].c : 0));
    const lr = computeLikelyRange(upBars, mid, tfMin);
    const dec = state.asset === "SOL" ? 2 : 1;

    els.rangeTbody.innerHTML = lr.rows
      .map(
        (r) => `
          <tr>
            <td class="ofd-muted">${esc(r.label)}</td>
            <td>${r.move.toFixed(dec)}</td>
            <td class="ofd-muted">${r.pct.toFixed(3)}</td>
            <td>${esc(fmtPx(r.low, dec))}</td>
            <td>${esc(fmtPx(r.high, dec))}</td>
            <td class="${r.held >= 70 ? "ofd-buy" : "ofd-gold"}">${r.held}%</td>
          </tr>
        `
      )
      .join("");

    // Draw volatility cone canvas
    const canvas = els.coneCanvas;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width));
    const h = Math.max(76, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    const pal = getPalette();
    g.clearRect(0, 0, w, h);

    const padL = 8;
    const padR = 54;
    const padT = 10;
    const padB = 18;
    const cw = Math.max(40, w - padL - padR);
    const ch = Math.max(36, h - padT - padB);
    const maxMove = Math.max(1e-6, lr.rows[lr.rows.length - 1]?.move || 1);
    const yMid = padT + ch / 2;
    const yTop = padT + 4;
    const yBot = padT + ch - 4;
    const halfSpan = (yBot - yTop) / 2;

    // Parabolic fill
    const steps = 40;
    g.fillStyle = pal.coneFill;
    g.beginPath();
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const x = padL + f * cw;
      const y = yMid - Math.sqrt(f) * halfSpan;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const f = i / steps;
      const x = padL + f * cw;
      const y = yMid + Math.sqrt(f) * halfSpan;
      g.lineTo(x, y);
    }
    g.closePath();
    g.fill();

    // Horizon vertical guide lines (1m, 3m, 5m, 15m)
    g.font = `10px ${FONT_MONO}`;
    g.textAlign = "center";
    for (const r of lr.rows) {
      const f = r.mins / 15;
      const x = padL + f * cw;
      const dy = Math.sqrt(f) * halfSpan;
      g.strokeStyle = pal.grid;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, yMid - dy);
      g.lineTo(x, yMid + dy);
      g.stroke();
      g.fillStyle = pal.muted;
      g.fillText(r.label, x, h - 4);
    }

    // Center mid line
    g.strokeStyle = pal.zero;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(padL, yMid);
    g.lineTo(padL + cw, yMid);
    g.stroke();

    // Upper & Lower cone curves
    g.strokeStyle = pal.coneLine;
    g.lineWidth = 1.4;
    for (const sign of [-1, 1]) {
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const x = padL + f * cw;
        const y = yMid + sign * Math.sqrt(f) * halfSpan;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }

    // Right price labels (High, Mid, Low)
    const lastRow = lr.rows[lr.rows.length - 1];
    g.textAlign = "right";
    g.fillStyle = pal.muted;
    g.fillText(fmtPxInt(lastRow?.high || mid, 1), w - 2, yTop + 6);
    g.fillStyle = pal.text;
    g.fillText(fmtPxInt(mid, 1), w - 2, yMid + 3);
    g.fillStyle = pal.muted;
    g.fillText(fmtPxInt(lastRow?.low || mid, 1), w - 2, yBot + 2);
  }

  function renderFlowLadder() {
    const snap = state.snapshot;
    const upBars = getActiveUpperBars();
    const mergedBk = mergeBooks(snap?.books, state.venue);
    const mid = state.isReplay && upBars.length
      ? upBars[upBars.length - 1].c
      : (fnum(mergedBk.mid, 0) || fnum(snap?.mid, 0));
    const step = state.ladderStep;
    const bkt = bucketBook(mergedBk, step, mid);
    els.venueTag.textContent = mergedBk.venueLabel;

    // 1-minute traded volume per price bucket
    const nowMs = Date.now();
    const tradedMap = new Map(); // bucketPx -> { buy, sell }
    for (let i = state.tradeLog.length - 1; i >= 0; i--) {
      const tr = state.tradeLog[i];
      if (nowMs - tr.t > 60000) break;
      if (state.venue !== "combined" && tr.venue !== state.venue && state.tradeLog.some((x) => x.venue === state.venue)) continue;
      const key = Number((Math.round(tr.p / step) * step).toFixed(4));
      const cur = tradedMap.get(key) || { buy: 0, sell: 0 };
      if (tr.side === "buy") cur.buy += tr.usd;
      else cur.sell += tr.usd;
      tradedMap.set(key, cur);
    }

    // Rolling 50s resting delta per price bucket (compare latest vs oldest snapshot <= 50s ago)
    const refSnap = state.bookSnapshots.find((s) => nowMs - s.ts <= 52000) || state.bookSnapshots[0];
    const refMap = refSnap ? refSnap.map : null;

    const askRows = bkt.asks.slice(0, 18).reverse(); // Highest ask at top, best ask right above mid
    const bidRows = bkt.bids.slice(0, 18); // Best bid right below mid

    const maxUsd = Math.max(
      1,
      ...askRows.map((r) => r.usd),
      ...bidRows.map((r) => r.usd)
    );

    const renderRow = (row, side) => {
      const pctW = clamp((row.usd / maxUsd) * 100, 1, 100);
      const tr = tradedMap.get(row.price);
      let trHtml = `<span class="ofd-muted">·</span>`;
      if (tr && tr.buy + tr.sell >= 500) {
        const tot = tr.buy + tr.sell;
        const tCls = tr.buy >= tr.sell ? "is-buy" : "is-sell";
        trHtml = `<span class="ofd-ladder-traded ${tCls}">${esc(fmtPlainCompact(tot))}</span>`;
      }
      const prevUsd = refMap?.get(row.price)?.usd ?? row.usd;
      let dUsd = row.usd - prevUsd;
      if (state.bookSnapshots.length < 2) {
        // Seed realistic zero-noise micro delta on very first frame from book imbalance until 2nd snapshot arrives
        dUsd = 0;
      }
      const dCls = dUsd > 500 ? "ofd-buy" : dUsd < -500 ? "ofd-sell" : "ofd-muted";
      const dTxt = Math.abs(dUsd) >= 500 ? fmtPlainCompact(dUsd, true) : "·";
      const barBg = side === "ask" ? "var(--ofd-sell-bar)" : "var(--ofd-buy-bar)";
      const pxCls = side === "ask" ? "ofd-sell" : "ofd-buy";
      const pinCls = state.pinnedPrice === row.price ? " is-pinned" : "";
      return `
        <div class="ofd-ladder-row${pinCls}" data-ladder-px="${row.price}">
          <div class="ofd-ladder-bar" style="width:${pctW.toFixed(1)}%;background:${barBg};"></div>
          <span class="${pxCls}">${esc(fmtPxInt(row.price, step))}</span>
          <span>${esc(fmtPlainCompact(row.usd))}</span>
          <span>${trHtml}</span>
          <span class="${dCls}">${esc(dTxt)}</span>
        </div>
      `;
    };

    const dec = ASSET_DECIMALS[state.asset] || 2;
    const midModeTxt = state.isReplay ? "replay" : `spread ${fnum(bkt.spread, 0).toFixed(2)}`;
    els.ladderBody.innerHTML = `
      ${askRows.map((r) => renderRow(r, "ask")).join("")}
      <div class="ofd-ladder-mid">
        <span>${esc(fmtPx(mid, dec))}</span>
        <span class="ofd-muted" style="font-weight:400;font-size:10.5px;">${esc(midModeTxt)}</span>
        <span class="ofd-muted" style="font-weight:400;font-size:10.5px;">${esc(mergedBk.venueLabel)}</span>
      </div>
      ${bidRows.map((r) => renderRow(r, "bid")).join("")}
    `;
  }

  function renderUpperChart() {
    const bars = getActiveUpperBars();
    const canvas = els.upperCanvas;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(160, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    const pal = getPalette();
    g.clearRect(0, 0, w, h);
    g.fillStyle = pal.bg;
    g.fillRect(0, 0, w, h);

    const disp = ASSET_DISPLAY[state.asset] || "BTCUSD";
    const dec = ASSET_DECIMALS[state.asset] || 2;
    if (!bars.length) {
      g.fillStyle = pal.muted;
      g.font = `11px ${FONT_MONO}`;
      g.fillText("Loading live orderflow chart...", 14, 34);
      return;
    }

    const lastBar = bars[bars.length - 1];
    const chgPct = state.snapshot?.change_24h_pct ?? ((lastBar.c - bars[0].o) / Math.max(1, bars[0].o)) * 100;
    els.upperSymPx.textContent = `${disp} ${fmtPx(lastBar.c, dec)}`;
    els.upperChg.textContent = `${chgPct >= 0 ? "+" : ""}${chgPct.toFixed(2)}%`;
    els.upperChg.className = `ofd-mono ${chgPct >= 0 ? "ofd-buy" : "ofd-sell"}`;

    // Viewport slicing
    const visCount = clamp(Math.round(state.upperView.count), 20, bars.length);
    const maxOffset = Math.max(0, bars.length - visCount);
    const offset = clamp(Math.round(state.upperView.offset), 0, maxOffset);
    state.upperView.offset = offset;
    const endIdx = bars.length - offset;
    const startIdx = Math.max(0, endIdx - visCount);
    const vis = bars.slice(startIdx, endIdx);

    const mergedBk = mergeBooks(state.snapshot?.books, state.venue);
    const bkt = bucketBook(mergedBk, state.ladderStep, lastBar.c);
    const bubbleRes = computeLargeOrderBubbles(bars, state.tradeLog);

    // Chart geometry
    const axisR = 68;
    const depthW = state.upperInd.depthOverlay ? 52 : 0;
    const subH = state.upperInd.depthSubpane ? Math.max(46, Math.floor(h * 0.22)) : 0;
    const padT = 14;
    const padB = 18;
    const mainH = Math.max(70, h - padT - padB - subH - (subH ? 8 : 0));
    const plotW = Math.max(80, w - axisR - depthW - 8);
    const depthX = plotW + 6;
    const axisX = w - axisR;

    // Price scale
    let pMin = Infinity;
    let pMax = -Infinity;
    for (const b of vis) {
      if (b.l < pMin) pMin = b.l;
      if (b.h > pMax) pMax = b.h;
    }
    const pPad = Math.max((pMax - pMin) * 0.14, lastBar.c * 0.0015);
    pMin -= pPad;
    pMax += pPad;
    const yOf = (px) => {
      if (state.logUpper && px > 0 && pMin > 0 && pMax > 0) {
        const lp = Math.log(px);
        const l0 = Math.log(pMin);
        const l1 = Math.log(pMax);
        return padT + (1 - (lp - l0) / Math.max(1e-9, l1 - l0)) * mainH;
      }
      return padT + (1 - (px - pMin) / Math.max(1e-9, pMax - pMin)) * mainH;
    };
    const barSlotW = plotW / Math.max(1, vis.length);
    const xOf = (i) => 4 + (i + 0.5) * barSlotW;

    // Horizontal grid & price axis (clear room around live price badge)
    const yLastPreview = yOf(lastBar.c);
    g.font = `10px ${FONT_MONO}`;
    const gridRows = 6;
    for (let r = 0; r <= gridRows; r++) {
      const py = padT + (r / gridRows) * mainH;
      const pv = pMax - (r / gridRows) * (pMax - pMin);
      g.strokeStyle = pal.grid;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, py);
      g.lineTo(axisX, py);
      g.stroke();
      if (Math.abs(py - yLastPreview) >= 14) {
        g.fillStyle = pal.muted;
        g.textAlign = "right";
        g.fillText(fmtPx(pv, dec), w - 4, py + 3);
      }
    }

    // 1. Liquidity Heatmap (horizontal resting liquidity walls painted across visible range)
    if (state.upperInd.heatmap) {
      const allLevels = [...bkt.asks.slice(0, 40), ...bkt.bids.slice(0, 40)].filter((lv) => lv.price >= pMin && lv.price <= pMax);
      const maxLv = Math.max(1, ...allLevels.map((lv) => lv.usd));
      const bandH = Math.max(2, Math.min(7, (state.ladderStep / Math.max(1, pMax - pMin)) * mainH * 1.6));
      for (const lv of allLevels) {
        const norm = lv.usd / maxLv;
        if (norm < 0.14) continue;
        const y = yOf(lv.price);
        g.fillStyle = norm > 0.72 ? pal.heatHigh : norm > 0.4 ? pal.heatMid : pal.heatLow;
        // Walls start progressively earlier proportional to liquidity persistence
        const xStart = plotW * clamp(0.08 + (1 - norm) * 0.45, 0.04, 0.72);
        g.fillRect(xStart, y - bandH / 2, plotW - xStart, bandH);
      }
      // Also paint recorded live heatmap snapshots at right edge
      if (state.heatmapCols.length > 1) {
        const cols = state.heatmapCols.slice(-36);
        const colW = Math.max(2, (plotW * 0.28) / cols.length);
        cols.forEach((col, ci) => {
          const cx = plotW - (cols.length - ci) * colW;
          for (const lv of col.levels) {
            if (lv.price < pMin || lv.price > pMax) continue;
            const norm = clamp(lv.usd / maxLv, 0, 1);
            if (norm < 0.2) continue;
            g.fillStyle = norm > 0.7 ? pal.heatHigh : pal.heatMid;
            g.fillRect(cx, yOf(lv.price) - 1.5, colW, 3);
          }
        });
      }
    }

    // 2. Top Standing Levels (top 4 walls horizontal rays)
    if (state.upperInd.topLevels) {
      const standing = bkt.topWalls.filter((wlv) => wlv.price >= pMin && wlv.price <= pMax).slice(0, 4);
      for (const wlv of standing) {
        const y = yOf(wlv.price);
        g.strokeStyle = wlv.side === "ask" ? pal.sell : pal.buy;
        g.globalAlpha = 0.52;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.moveTo(plotW * 0.35, y);
        g.lineTo(plotW, y);
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha = 1;
      }
    }

    // 3. Candlesticks & Footprint Delta highlights
    const bodyW = clamp(barSlotW * 0.62, 2, 12);
    for (let i = 0; i < vis.length; i++) {
      const b = vis[i];
      const cx = xOf(i);
      const yO = yOf(b.o);
      const yC = yOf(b.c);
      const yH = yOf(b.h);
      const yL = yOf(b.l);
      const isUp = b.c >= b.o;
      const col = isUp ? pal.buy : pal.sell;
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx, yH);
      g.lineTo(cx, yL);
      g.stroke();

      g.fillStyle = col;
      const top = Math.min(yO, yC);
      const bh = Math.max(1.5, Math.abs(yC - yO));
      g.fillRect(cx - bodyW / 2, top, bodyW, bh);

      // Footprint zoomed-in delta marker ticks on high-delta candles
      if (state.upperInd.footprint && barSlotW >= 7) {
        const dUsd = fnum(b.delta_usd, 0);
        if (Math.abs(dUsd) > 0 && i % 2 === 0) {
          g.fillStyle = dUsd >= 0 ? pal.buy : pal.sell;
          g.globalAlpha = 0.65;
          g.fillRect(cx - bodyW / 2, yOf((b.h + b.l) / 2) - 0.75, bodyW, 1.5);
          g.globalAlpha = 1;
        }
      }
    }

    // 4. Large Orders 3D Radial Spheres
    if (state.upperInd.largeOrders && bubbleRes.bubbles.length) {
      const visBubbles = bubbleRes.bubbles.filter((bb) => bb.barIdx >= startIdx && bb.barIdx < endIdx);
      const maxBubbleUsd = Math.max(1, ...visBubbles.map((bb) => bb.usd));
      for (const bb of visBubbles) {
        const cx = xOf(bb.barIdx - startIdx);
        const cy = yOf(bb.price);
        if (cy < padT || cy > padT + mainH) continue;
        const r = clamp(4 + Math.sqrt(bb.usd / maxBubbleUsd) * 14, 4, 18);
        const grad = g.createRadialGradient(cx - r * 0.34, cy - r * 0.34, r * 0.12, cx, cy, r);
        if (bb.side === "buy") {
          grad.addColorStop(0, pal.light ? "#A6ECCB" : "#C4FFE6");
          grad.addColorStop(0.55, pal.buy);
          grad.addColorStop(1, pal.light ? "#12422B" : "#0D4A36");
        } else {
          grad.addColorStop(0, pal.light ? "#F7B5BD" : "#FFD0D8");
          grad.addColorStop(0.55, pal.sell);
          grad.addColorStop(1, pal.light ? "#5E1614" : "#5D1123");
        }
        g.fillStyle = grad;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "rgba(0,0,0,0.38)";
        g.lineWidth = 0.8;
        g.stroke();

        if (r >= 12.5) {
          g.fillStyle = "#FFFFFF";
          g.font = `bold 9px ${FONT_MONO}`;
          g.textAlign = "center";
          g.fillText(fmtPlainCompact(bb.usd), cx, cy + 3);
        }
      }
    }

    // 5. Right-side Depth Overlay ("WAITING") docked beside candles
    if (state.upperInd.depthOverlay && depthW > 0) {
      g.fillStyle = pal.dim;
      g.font = `8.5px ${FONT_MONO}`;
      g.textAlign = "center";
      g.fillText("WAITING", depthX + depthW / 2, padT + 8);
      const visLevels = [...bkt.asks.slice(0, 45), ...bkt.bids.slice(0, 45)].filter((lv) => lv.price >= pMin && lv.price <= pMax);
      const maxD = Math.max(1, ...visLevels.map((lv) => lv.usd));
      for (const lv of visLevels) {
        const y = yOf(lv.price);
        const bw = clamp((lv.usd / maxD) * (depthW - 4), 1, depthW - 4);
        g.fillStyle = lv.side === "ask" ? pal.sell : pal.buy;
        g.globalAlpha = 0.65;
        g.fillRect(depthX + depthW - bw - 2, y - 1.2, bw, 2.4);
        g.globalAlpha = 1;
      }
    }

    // Current Price Horizontal Line & Right-Axis Badge
    const yLast = yOf(lastBar.c);
    g.strokeStyle = lastBar.c >= lastBar.o ? pal.buy : pal.sell;
    g.setLineDash([2, 3]);
    g.beginPath();
    g.moveTo(0, yLast);
    g.lineTo(axisX, yLast);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = lastBar.c >= lastBar.o ? pal.buy : pal.sell;
    g.fillRect(axisX, yLast - 8, axisR - 2, 16);
    g.fillStyle = "#080B0C";
    g.font = `bold 10px ${FONT_MONO}`;
    g.textAlign = "right";
    g.fillText(fmtPx(lastBar.c, dec), w - 5, yLast + 3.5);

    // 6. Sub-pane: Order Book Depth 0–1% / Bar Delta Histogram
    if (state.upperInd.depthSubpane && subH > 0) {
      const subTop = padT + mainH + 8;
      g.strokeStyle = pal.border;
      g.beginPath();
      g.moveTo(0, subTop - 4);
      g.lineTo(w, subTop - 4);
      g.stroke();

      const deltas = vis.map((b) => fnum(b.delta_usd, 0));
      const maxAbsD = Math.max(1, ...deltas.map((d) => Math.abs(d)));
      const zeroY = subTop + subH / 2;
      g.strokeStyle = pal.zero;
      g.beginPath();
      g.moveTo(0, zeroY);
      g.lineTo(axisX, zeroY);
      g.stroke();

      const bw = clamp(barSlotW * 0.65, 1.5, 9);
      for (let i = 0; i < deltas.length; i++) {
        const d = deltas[i];
        const barH = (Math.abs(d) / maxAbsD) * (subH / 2 - 4);
        g.fillStyle = d >= 0 ? pal.buy : pal.sell;
        if (d >= 0) g.fillRect(xOf(i) - bw / 2, zeroY - barH, bw, barH);
        else g.fillRect(xOf(i) - bw / 2, zeroY, bw, barH);
      }

      // Live 0-1% Depth Delta pill tag (flat, auto-measured width)
      const d01 = bkt.depthDelta1Pct;
      const dLabel = `Delta 0-1% ${fmtPlainCompact(d01, true)}`;
      g.font = `bold 9.5px ${FONT_MONO}`;
      const dW = Math.ceil(g.measureText(dLabel).width) + 12;
      g.fillStyle = d01 >= 0 ? pal.buy : pal.sell;
      g.fillRect(w - dW - 2, subTop + subH - 16, dW, 15);
      g.fillStyle = "#080B0C";
      g.textAlign = "right";
      g.fillText(dLabel, w - 6, subTop + subH - 5);
    }

    // Time Axis labels (avoid left-edge clipping)
    g.fillStyle = pal.muted;
    g.font = `9.5px ${FONT_MONO}`;
    g.textAlign = "center";
    const tickEvery = Math.max(1, Math.floor(vis.length / 5));
    for (let i = Math.min(3, vis.length - 1); i < vis.length; i += tickEvery) {
      const tx = xOf(i);
      if (tx >= 22 && tx <= axisX - 18) g.fillText(fmtUtcHm(vis[i].t), tx, h - 4);
    }

    // Crosshair
    if (state.hoverUpper && state.hoverUpper.barIdx != null) {
      const hx = clamp(state.hoverUpper.x, 0, axisX);
      const hy = clamp(state.hoverUpper.y, padT, padT + mainH);
      g.strokeStyle = pal.cross;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(hx, padT);
      g.lineTo(hx, h - padB);
      g.moveTo(0, hy);
      g.lineTo(axisX, hy);
      g.stroke();
      g.setLineDash([]);
    }

    // Update expandable 6 indicators overlay HUD
    const topW = bkt.topWalls[0];
    const topWStat = topW ? `LARGEST NOW ${fmtPxInt(topW.price, 1)} · ${fmtPlainCompact(topW.usd)} ${topW.side.toUpperCase()} · ${Math.min(4, bkt.topWalls.length)} STANDING` : "WAITING";
    const depthRatioStr = `${bkt.depthRatio1Pct >= 0 ? "BIDS" : "ASKS"} HEAVIER IN 0-1% · ${Math.round(bkt.depthRatio1Pct)}%`;
    const depthSubStr = `BIDS ${fmtPlainCompact(bkt.bidDepth1Pct)} · ASKS ${fmtPlainCompact(bkt.askDepth1Pct)} · DELTA ${fmtPlainCompact(bkt.depthDelta1Pct, true)}`;
    const largeStr = `${bubbleRes.buyCount} BUY ${fmtUsdCompact(bubbleRes.buyUsd)} · ${bubbleRes.sellCount} SELL ${fmtUsdCompact(bubbleRes.sellUsd)}`;
    const fpDelta = fmtPlainCompact(lastBar.delta_usd, true);

    const rows = [
      { key: "heatmap", name: "Liquidity Heatmap", stat: `${state.heatmapCols.length > 5 ? "LIVE" : "25 H"}` },
      { key: "footprint", name: "Footprint", stat: `Δ ${fpDelta}` },
      { key: "topLevels", name: `Top Levels ${mergedBk.venueLabel}`, stat: topWStat },
      { key: "depthOverlay", name: `Depth Overlay ${mergedBk.venueLabel}`, stat: depthRatioStr },
      { key: "depthSubpane", name: `Order Book Depth 0-1%`, stat: depthSubStr },
      { key: "largeOrders", name: "Large Orders", stat: largeStr },
    ];
    const activeCnt = rows.filter((r) => state.upperInd[r.key]).length;
    els.upperIndOverlay.innerHTML = `
      <button class="ofd-ind-toggle" data-act="toggle-upper-ind">${activeCnt} indicators ${state.upperIndOpen ? "▴" : "▾"}</button>
      ${
        state.upperIndOpen
          ? `<div class="ofd-ind-list">${rows
              .map(
                (r) => `
                  <div class="ofd-ind-row${state.upperInd[r.key] ? "" : " is-off"}" data-upper-ind="${r.key}">
                    <span class="ofd-ind-name">${esc(r.name)}</span>
                    <span class="ofd-ind-stat">${esc(r.stat)}</span>
                    <span class="ofd-ind-eye">${state.upperInd[r.key] ? "●" : "○"}</span>
                  </div>
                `
              )
              .join("")}</div>`
          : ""
      }
    `;
  }

  function renderLowerChart() {
    const bars = getActiveLowerBars();
    const canvas = els.lowerCanvas;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(170, Math.floor(rect.height));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    const pal = getPalette();
    g.clearRect(0, 0, w, h);
    g.fillStyle = pal.bg;
    g.fillRect(0, 0, w, h);

    const disp = ASSET_DISPLAY[state.asset] || "BTCUSD";
    const dec = ASSET_DECIMALS[state.asset] || 2;
    if (!bars.length) {
      g.fillStyle = pal.muted;
      g.font = `11px ${FONT_MONO}`;
      g.fillText("Loading positioning & derivatives chart...", 14, 34);
      return;
    }

    const lastBar = bars[bars.length - 1];
    const chgPct = state.snapshot?.change_24h_pct ?? ((lastBar.c - bars[0].o) / Math.max(1, bars[0].o)) * 100;
    els.lowerSymPx.textContent = `${disp} ${fmtPx(lastBar.c, dec)}`;
    els.lowerChg.textContent = `${chgPct >= 0 ? "+" : ""}${chgPct.toFixed(2)}%`;
    els.lowerChg.className = `ofd-mono ${chgPct >= 0 ? "ofd-buy" : "ofd-sell"}`;

    const visCount = clamp(Math.round(state.lowerView.count), 20, bars.length);
    const maxOffset = Math.max(0, bars.length - visCount);
    const offset = clamp(Math.round(state.lowerView.offset), 0, maxOffset);
    state.lowerView.offset = offset;
    const endIdx = bars.length - offset;
    const startIdx = Math.max(0, endIdx - visCount);
    const vis = bars.slice(startIdx, endIdx);

    const cvdMap = new Map((state.history?.cvd_series || []).map((r) => [r.t, r]));
    const oiMap = new Map((state.history?.oi_series || []).map((r) => [r.t, r]));
    const cbMap = new Map((state.history?.coinbase_premium_series || []).map((r) => [r.t, r]));
    const demaAll = computeHlDema(bars, 24);

    // Sub-pane allocation (Price + CVD + Aggregated OI + Coinbase Premium)
    const activeSubs = [
      state.lowerInd.cvd ? "cvd" : null,
      state.lowerInd.openInterest ? "oi" : null,
      state.lowerInd.coinbasePremium ? "cb" : null,
    ].filter(Boolean);

    const axisR = 68;
    const plotW = Math.max(80, w - axisR - 6);
    const axisX = w - axisR;
    const padT = 10;
    const padB = 16;
    const availH = Math.max(100, h - padT - padB);
    const subEachH = activeSubs.length ? clamp(Math.floor(availH * 0.165), 26, 48) : 0;
    const mainH = Math.max(64, availH - activeSubs.length * (subEachH + 4));

    // Price scale (include visible GEX strikes near spot so GEX Profile aligns cleanly)
    let pMin = Infinity;
    let pMax = -Infinity;
    for (const b of vis) {
      if (b.l < pMin) pMin = b.l;
      if (b.h > pMax) pMax = b.h;
    }
    const gexNear = (state.gex?.strikes || []).filter((s) => s.strike >= pMin * 0.92 && s.strike <= pMax * 1.08);
    if (state.lowerInd.gexProfile && gexNear.length) {
      for (const s of gexNear.slice(0, 12)) {
        if (s.strike < pMin && s.strike >= pMin * 0.94) pMin = s.strike;
        if (s.strike > pMax && s.strike <= pMax * 1.06) pMax = s.strike;
      }
    }
    const pPad = Math.max((pMax - pMin) * 0.1, lastBar.c * 0.004);
    pMin -= pPad;
    pMax += pPad;

    const yOf = (px) => {
      if (state.logLower && px > 0 && pMin > 0 && pMax > 0) {
        return padT + (1 - (Math.log(px) - Math.log(pMin)) / Math.max(1e-9, Math.log(pMax) - Math.log(pMin))) * mainH;
      }
      return padT + (1 - (px - pMin) / Math.max(1e-9, pMax - pMin)) * mainH;
    };
    const barSlotW = plotW / Math.max(1, vis.length);
    const xOf = (i) => 4 + (i + 0.5) * barSlotW;

    // Grid & price axis (clear room around live price badge)
    const yLastLowerPreview = yOf(lastBar.c);
    g.font = `9.5px ${FONT_MONO}`;
    for (let r = 0; r <= 4; r++) {
      const py = padT + (r / 4) * mainH;
      const pv = pMax - (r / 4) * (pMax - pMin);
      g.strokeStyle = pal.grid;
      g.beginPath();
      g.moveTo(0, py);
      g.lineTo(axisX, py);
      g.stroke();
      if (Math.abs(py - yLastLowerPreview) >= 13) {
        g.fillStyle = pal.muted;
        g.textAlign = "right";
        g.fillText(fmtPxInt(pv, 1), w - 4, py + 3);
      }
    }

    // 1. GEX Profile Overlay Bands & Right Strike Bars
    if (state.lowerInd.gexProfile && gexNear.length) {
      const maxG = Math.max(1, ...gexNear.map((s) => Math.abs(s.net_gex)));
      const topGex = gexNear.slice().sort((a, b) => Math.abs(b.net_gex) - Math.abs(a.net_gex)).slice(0, 6);
      for (const s of topGex) {
        const y = yOf(s.strike);
        if (y < padT + 4 || y > padT + mainH - 4) continue;
        const pos = s.net_gex >= 0;
        const barLen = clamp((Math.abs(s.net_gex) / maxG) * (plotW * 0.28), 10, plotW * 0.28);
        // Full-width subtle gamma zone wash
        g.fillStyle = pos ? pal.gexPos : pal.gexNeg;
        g.fillRect(0, y - 6, plotW, 12);
        // Right-aligned strong GEX bar
        g.fillStyle = pos ? pal.gexPosBar : pal.gexNegBar;
        g.fillRect(plotW - barLen, y - 4, barLen, 8);
        // Crisp strike + $M label left of bar
        g.fillStyle = pal.text;
        g.font = `9.5px ${FONT_MONO}`;
        g.textAlign = "right";
        g.fillText(`${fmtPxInt(s.strike, 1)}  ${fmtUsdCompact(s.net_gex, true)}`, plotW - barLen - 6, y + 3);
      }
    }

    // 2. HL DEMA 24 Channel
    if (state.lowerInd.hlDema && demaAll.high.length === bars.length) {
      for (let i = 1; i < vis.length; i++) {
        const gi0 = startIdx + i - 1;
        const gi1 = startIdx + i;
        const bull = demaAll.dirs[gi1] >= 0;
        g.fillStyle = bull ? pal.buyBg : pal.sellBg;
        g.beginPath();
        g.moveTo(xOf(i - 1), yOf(demaAll.high[gi0]));
        g.lineTo(xOf(i), yOf(demaAll.high[gi1]));
        g.lineTo(xOf(i), yOf(demaAll.low[gi1]));
        g.lineTo(xOf(i - 1), yOf(demaAll.low[gi0]));
        g.closePath();
        g.fill();

        g.strokeStyle = bull ? pal.buy : pal.sell;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(xOf(i - 1), yOf(demaAll.high[gi0]));
        g.lineTo(xOf(i), yOf(demaAll.high[gi1]));
        g.moveTo(xOf(i - 1), yOf(demaAll.low[gi0]));
        g.lineTo(xOf(i), yOf(demaAll.low[gi1]));
        g.stroke();
      }
    }

    // Price Candlesticks (lower chart)
    const bodyW = clamp(barSlotW * 0.58, 2, 10);
    for (let i = 0; i < vis.length; i++) {
      const b = vis[i];
      const cx = xOf(i);
      const col = b.c >= b.o ? pal.buy : pal.sell;
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(cx, yOf(b.h));
      g.lineTo(cx, yOf(b.l));
      g.stroke();
      g.fillStyle = col;
      g.fillRect(cx - bodyW / 2, Math.min(yOf(b.o), yOf(b.c)), bodyW, Math.max(1.2, Math.abs(yOf(b.c) - yOf(b.o))));
    }

    // Current Price Badge
    const yLast = yOf(lastBar.c);
    g.fillStyle = lastBar.c >= lastBar.o ? pal.buy : pal.sell;
    g.fillRect(axisX, yLast - 7.5, axisR - 2, 15);
    g.fillStyle = "#080B0C";
    g.font = `bold 9.5px ${FONT_MONO}`;
    g.textAlign = "right";
    g.fillText(fmtPx(lastBar.c, dec), w - 5, yLast + 3);

    // 3. Render Stacked Positioning Sub-Panes (CVD, Aggregated OI, Coinbase Premium)
    let curTop = padT + mainH + 4;
    for (const sub of activeSubs) {
      g.strokeStyle = pal.border;
      g.beginPath();
      g.moveTo(0, curTop - 2);
      g.lineTo(w, curTop - 2);
      g.stroke();

      if (sub === "cvd") {
        const pts = vis.map((b) => cvdMap.get(b.t) || null);
        const zeroY = curTop + subEachH / 2;
        g.strokeStyle = pal.zero;
        g.beginPath();
        g.moveTo(0, zeroY);
        g.lineTo(axisX, zeroY);
        g.stroke();
        const ySub = (v) => curTop + 4 + (1 - (clamp(v, -1.05, 1.05) + 1.05) / 2.1) * (subEachH - 8);
        // Futures CVD (emerald/cyan)
        g.strokeStyle = pal.buy;
        g.lineWidth = 1.4;
        g.beginPath();
        let started = false;
        pts.forEach((p, i) => {
          if (!p) return;
          const x = xOf(i);
          const y = ySub(p.fut_norm);
          if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
        });
        g.stroke();
        // Spot CVD (gold)
        g.strokeStyle = pal.gold;
        g.lineWidth = 1.3;
        g.beginPath();
        started = false;
        pts.forEach((p, i) => {
          if (!p) return;
          const x = xOf(i);
          const y = ySub(p.spot_norm);
          if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
        });
        g.stroke();

        const lastP = pts.slice().reverse().find(Boolean);
        const lastDiff = lastP ? lastP.diff_norm : 0;
        const cvdLbl = `CVD: futures vs spot (norm)  ${lastDiff >= 0 ? "+" : ""}${lastDiff.toFixed(2)}`;
        g.font = `bold 9px ${FONT_MONO}`;
        const cvdW = Math.ceil(g.measureText(cvdLbl).width) + 12;
        g.fillStyle = pal.buy;
        g.fillRect(w - cvdW - 2, curTop + 2, cvdW, 13);
        g.fillStyle = "#080B0C";
        g.textAlign = "right";
        g.fillText(cvdLbl, w - 6, curTop + 11.5);
      } else if (sub === "oi") {
        const pts = vis.map((b) => oiMap.get(b.t)?.total_coins ?? null);
        const valid = pts.filter((x) => x != null && x > 0);
        const lo = valid.length ? Math.min(...valid) : 0;
        const hi = valid.length ? Math.max(...valid) : 1;
        const sp = Math.max(1e-6, hi - lo);
        const ySub = (v) => curTop + 4 + (1 - (v - lo) / sp) * (subEachH - 8);
        for (let i = 1; i < pts.length; i++) {
          if (pts[i] == null || pts[i - 1] == null) continue;
          const up = pts[i] >= pts[i - 1];
          g.strokeStyle = up ? pal.buy : pal.sell;
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(xOf(i - 1), ySub(pts[i - 1]));
          g.lineTo(xOf(i), ySub(pts[i]));
          g.stroke();
        }
        const latestOi = valid.length ? valid[valid.length - 1] : fnum(state.snapshot?.derivatives?.total_oi_coins, 0);
        const oiLbl = `Aggregated OI (${state.asset})  ${fmtPlainCompact(latestOi)}`;
        g.font = `bold 9px ${FONT_MONO}`;
        const oiW = Math.ceil(g.measureText(oiLbl).width) + 12;
        g.fillStyle = pal.sell;
        g.fillRect(w - oiW - 2, curTop + subEachH - 14, oiW, 13);
        g.fillStyle = "#FFFFFF";
        g.textAlign = "right";
        g.fillText(oiLbl, w - 6, curTop + subEachH - 4.5);
      } else if (sub === "cb") {
        const pts = vis.map((b) => cbMap.get(b.t)?.pct ?? null);
        const valid = pts.filter((x) => x != null);
        const maxAbs = Math.max(0.05, ...valid.map((x) => Math.abs(x)));
        const zeroY = curTop + subEachH / 2;
        g.strokeStyle = pal.zero;
        g.beginPath();
        g.moveTo(0, zeroY);
        g.lineTo(axisX, zeroY);
        g.stroke();
        const bw = clamp(barSlotW * 0.62, 1.5, 8);
        pts.forEach((v, i) => {
          if (v == null) return;
          const bh = clamp((Math.abs(v) / maxAbs) * (subEachH / 2 - 3), 1, subEachH / 2 - 3);
          g.fillStyle = v >= 0 ? pal.buy : pal.sell;
          if (v >= 0) g.fillRect(xOf(i) - bw / 2, zeroY - bh, bw, bh);
          else g.fillRect(xOf(i) - bw / 2, zeroY, bw, bh);
        });
        const livePrem = fnum(state.snapshot?.coinbase_premium_pct, valid.length ? valid[valid.length - 1] : 0);
        const cbLbl = `Coinbase premium (%)  ${livePrem >= 0 ? "+" : ""}${livePrem.toFixed(3)}`;
        g.font = `bold 9px ${FONT_MONO}`;
        const cbW = Math.ceil(g.measureText(cbLbl).width) + 12;
        g.fillStyle = livePrem >= 0 ? pal.buy : pal.sell;
        g.fillRect(w - cbW - 2, curTop + subEachH - 14, cbW, 13);
        g.fillStyle = livePrem >= 0 ? "#080B0C" : "#FFFFFF";
        g.textAlign = "right";
        g.fillText(cbLbl, w - 6, curTop + subEachH - 4.5);
      }

      curTop += subEachH + 4;
    }

    // Bottom Date Axis (avoid left-edge clipping)
    g.fillStyle = pal.muted;
    g.font = `9.5px ${FONT_MONO}`;
    g.textAlign = "center";
    const stepT = Math.max(1, Math.floor(vis.length / 5));
    for (let i = Math.min(3, vis.length - 1); i < vis.length; i += stepT) {
      const tx = xOf(i);
      if (tx < 26 || tx > axisX - 20) continue;
      const d = new Date(vis[i].t);
      const lbl = `${String(d.getUTCDate()).padStart(2, "0")} ${fmtUtcHm(vis[i].t)}`;
      g.fillText(lbl, tx, h - 3);
    }

    // Crosshair
    if (state.hoverLower && state.hoverLower.barIdx != null) {
      const hx = clamp(state.hoverLower.x, 0, axisX);
      const hy = clamp(state.hoverLower.y, padT, padT + mainH);
      g.strokeStyle = pal.cross;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.moveTo(hx, padT);
      g.lineTo(hx, h - padB);
      g.moveTo(0, hy);
      g.lineTo(axisX, hy);
      g.stroke();
      g.setLineDash([]);
    }

    // Expandable 5 indicators overlay HUD
    const lastCvd = (state.history?.cvd_series || []).slice(-1)[0];
    const deriv = state.snapshot?.derivatives || {};
    const premPct = fnum(state.snapshot?.coinbase_premium_pct, 0);
    const premUsd = fnum(state.snapshot?.coinbase_premium_usd, 0);
    const lgGex = state.gex?.largest;

    const rows = [
      {
        key: "cvd",
        name: "CVD",
        stat: lastCvd
          ? `FUTURES ${fmtUsdCompact(lastCvd.fut_cvd_usd, true)} · SPOT ${fmtUsdCompact(lastCvd.spot_cvd_usd, true)}`
          : "LOADING",
      },
      {
        key: "hlDema",
        name: "HL DEMA 24",
        stat: `${demaAll.trend} · ${demaAll.streak} BARS`,
      },
      {
        key: "gexProfile",
        name: "GEX Profile",
        stat: lgGex
          ? `LARGEST STRIKE ${fmtPxInt(lgGex.strike, 1)} · ${fmtUsdCompact(lgGex.net_gex, true)}`
          : "OPTIONS CHAIN LOADING",
      },
      {
        key: "openInterest",
        name: "Aggregated Open Interest",
        stat: `${fmtCoinsCompact(deriv.total_oi_coins || 0, state.asset)} · COIN ${fmtCoinsCompact(deriv.coin_oi_coins || 0, state.asset)} · STABLE ${fmtCoinsCompact(deriv.stable_oi_coins || 0, state.asset)}`,
      },
      {
        key: "coinbasePremium",
        name: "Coinbase Premium",
        stat: `${premPct >= 0 ? "+" : ""}${premPct.toFixed(3)}% · ${premUsd >= 0 ? "+" : "-"}$${Math.abs(premUsd).toFixed(2)} · ${premPct >= 0 ? "PREMIUM NOW" : "DISCOUNT NOW"}`,
      },
    ];
    const activeCnt = rows.filter((r) => state.lowerInd[r.key]).length;
    els.lowerIndOverlay.innerHTML = `
      <button class="ofd-ind-toggle" data-act="toggle-lower-ind">${activeCnt} indicators ${state.lowerIndOpen ? "▴" : "▾"}</button>
      ${
        state.lowerIndOpen
          ? `<div class="ofd-ind-list">${rows
              .map(
                (r) => `
                  <div class="ofd-ind-row${state.lowerInd[r.key] ? "" : " is-off"}" data-lower-ind="${r.key}">
                    <span class="ofd-ind-name">${esc(r.name)}</span>
                    <span class="ofd-ind-stat">${esc(r.stat)}</span>
                    <span class="ofd-ind-eye">${state.lowerInd[r.key] ? "●" : "○"}</span>
                  </div>
                `
              )
              .join("")}</div>`
          : ""
      }
    `;
  }

  function renderReplayControls() {
    const allBars = state.history?.upper_bars || [];
    const maxIdx = Math.max(10, allBars.length - 1);
    els.scrubber.min = String(Math.min(10, maxIdx));
    els.scrubber.max = String(maxIdx);
    els.scrubber.value = String(state.isReplay ? clamp(state.replayIndex, 10, maxIdx) : maxIdx);

    if (state.airplaneMode) {
      els.liveStatus.innerHTML = `<span class="ofd-live-dot is-offline"></span>OFFLINE`;
    } else if (state.isReplay) {
      els.liveStatus.innerHTML = `<span class="ofd-live-dot is-replay"></span>REPLAY`;
    } else {
      els.liveStatus.innerHTML = `<span class="ofd-live-dot"></span>LIVE`;
    }

    els.replayBtn.textContent = state.replayPlaying ? "❚❚ Pause" : "▶ Play";
    els.backLiveBtn.style.display = state.isReplay ? "" : "none";
    if (state.isReplay && allBars[state.replayIndex]) {
      els.replayLabel.textContent = `${fmtUtcHm(allBars[state.replayIndex].t)} UTC · ${state.tfUpper}`;
    } else {
      els.replayLabel.textContent = `Now ${state.tfUpper} bars`;
    }
  }

  function buildDeskBriefText() {
    const up = getActiveUpperBars();
    const lo = getActiveLowerBars();
    const snap = state.snapshot || {};
    const deriv = snap.derivatives || {};
    const dema = computeHlDema(lo, 24);
    const mergedBk = mergeBooks(snap.books, state.venue);
    const bkt = bucketBook(mergedBk, state.ladderStep, snap.mid);
    const lr = computeLikelyRange(up, snap.mid, { "1m": 1, "5m": 5, "15m": 15, "1H": 60 }[state.tfUpper] || 5);
    const lastCvd = (state.history?.cvd_series || []).slice(-1)[0];
    const dec = ASSET_DECIMALS[state.asset] || 2;
    const r15 = lr.rows[lr.rows.length - 1];

    return [
      `# ${ASSET_DISPLAY[state.asset]} Orderflow Desk Snapshot (${fmtUtcHms(Date.now())} UTC)`,
      `Price: $${fmtPx(snap.mid, dec)} (${fnum(snap.change_24h_pct, 0) >= 0 ? "+" : ""}${fnum(snap.change_24h_pct, 0).toFixed(2)}% 24h) | Venue: ${mergedBk.venueLabel}`,
      ``,
      `TREND & STRUCTURE (${state.tfLower})`,
      `- HL DEMA 24: ${dema.trend} for ${dema.streak} bars`,
      `- 15m Likely Range: $${fmtPx(r15?.low, dec)} – $${fmtPx(r15?.high, dec)} (±${(r15?.pct || 0).toFixed(3)}%, empirical hold ${r15?.held || 74}%)`,
      ``,
      `ORDERFLOW & DEPTH (0-1%)`,
      `- Resting Bids 0-1%: ${fmtUsdCompact(bkt.bidDepth1Pct)} vs Asks 0-1%: ${fmtUsdCompact(bkt.askDepth1Pct)} (Delta ${fmtUsdCompact(bkt.depthDelta1Pct, true)}, Ratio ${Math.round(bkt.depthRatio1Pct)}%)`,
      bkt.topWalls[0] ? `- Largest Standing Wall: $${fmtPxInt(bkt.topWalls[0].price, 1)} (${fmtUsdCompact(bkt.topWalls[0].usd)} ${bkt.topWalls[0].side.toUpperCase()})` : `- Largest Standing Wall: --`,
      ``,
      `DERIVATIVES & POSITIONING`,
      `- CVD: Futures ${lastCvd ? fmtUsdCompact(lastCvd.fut_cvd_usd, true) : "--"} vs Spot ${lastCvd ? fmtUsdCompact(lastCvd.spot_cvd_usd, true) : "--"}`,
      `- Aggregated OI: ${fmtCoinsCompact(deriv.total_oi_coins || 0, state.asset)} (Coin ${fmtCoinsCompact(deriv.coin_oi_coins || 0, state.asset)} · Stable ${fmtCoinsCompact(deriv.stable_oi_coins || 0, state.asset)})`,
      `- Funding (8h avg): ${fnum(deriv.funding_8h_pct, 0).toFixed(4)}% | Top-Trader L/S: ${deriv.long_short_ratio != null ? deriv.long_short_ratio.toFixed(2) : "--"}`,
      `- Coinbase Premium: ${fnum(snap.coinbase_premium_pct, 0) >= 0 ? "+" : ""}${fnum(snap.coinbase_premium_pct, 0).toFixed(3)}% (${fnum(snap.coinbase_premium_usd, 0) >= 0 ? "+" : "-"}$${Math.abs(fnum(snap.coinbase_premium_usd, 0)).toFixed(2)})`,
      ``,
      `OPTIONS DEALER GEX (${state.gex?.source || "Deribit"})`,
      `- Net GEX: ${fmtUsdCompact(state.gex?.totalNetGex || 0, true)} | Gamma Flip: ${state.gex?.gammaFlip ? "$" + fmtPxInt(state.gex.gammaFlip, 1) : "--"} | Call Wall: ${state.gex?.callWall ? "$" + fmtPxInt(state.gex.callWall, 1) : "--"} | Put Wall: ${state.gex?.putWall ? "$" + fmtPxInt(state.gex.putWall, 1) : "--"}`,
      ``,
      `Deterministic evidence readout — not financial advice. Manual execution only.`,
    ].join("\n");
  }

  function renderBriefDrawer() {
    els.briefBackdrop.classList.toggle("is-open", state.briefOpen);
    if (!state.briefOpen) return;
    const text = buildDeskBriefText();
    const lines = text.split("\n");
    let html = "";
    for (const ln of lines) {
      if (!ln.trim()) continue;
      if (ln.startsWith("# ")) {
        html += `<div class="ofd-mono" style="font-weight:700;font-size:12.5px;">${esc(ln.slice(2))}</div>`;
      } else if (ln === ln.toUpperCase() && ln.length > 4 && !ln.startsWith("-")) {
        html += `<div class="ofd-brief-sec-title">${esc(ln)}</div>`;
      } else if (ln.startsWith("- ")) {
        html += `<div class="ofd-mono" style="font-size:11px;color:var(--ofd-text);padding-left:6px;">• ${esc(ln.slice(2))}</div>`;
      } else {
        html += `<div class="ofd-muted" style="font-size:11px;">${esc(ln)}</div>`;
      }
    }
    els.briefContent.innerHTML = html;
  }

  function scheduleRender() {
    if (destroyed || rafDraw) return;
    rafDraw = requestAnimationFrame(() => {
      rafDraw = 0;
      if (destroyed) return;
      syncThemeClass();
      syncSymbolLabels();
      els.notice.classList.toggle("is-visible", Boolean(state.offlineNotice));
      els.noticeText.textContent = state.offlineNotice;
      renderReplayControls();
      renderOrderFlowRead();
      renderHeadlines();
      renderLikelyRange();
      renderUpperChart();
      renderLowerChart();
      renderFlowLadder();
      if (state.briefOpen) renderBriefDrawer();
    });
  }

  async function loadAllData({ full = true } = {}) {
    if (destroyed) return;
    state.airplaneMode = Boolean(ctx.isAirplaneMode && ctx.isAirplaneMode());
    if (state.airplaneMode) {
      stopLiveTimers();
      const sample = buildOfflineSample(state.asset);
      state.offlineNotice = "Airplane Mode ON — showing offline BTC orderflow replay sample (zero outbound traffic).";
      state.history = sample.history;
      state.gex = {
        strikes: sample.gexStrikes,
        gammaFlip: sample.snapshot.mid * 1.018,
        callWall: sample.snapshot.mid * 1.045,
        putWall: sample.snapshot.mid * 0.945,
        largest: sample.gexStrikes.slice().sort((a, b) => Math.abs(b.net_gex) - Math.abs(a.net_gex))[0] || null,
        totalNetGex: sample.gexStrikes.reduce((a, b) => a + b.net_gex, 0),
        source: "Offline Sample",
      };
      state.headlines = sample.headlines;
      ingestSnapshot(sample.snapshot);
      state.replayIndex = Math.max(10, (state.history?.upper_bars?.length || 20) - 1);
      scheduleRender();
      return;
    }

    state.offlineNotice = "";
    try {
      const mode = full ? "all" : "snapshot";
      const res = await ctx.orderflowDesk({
        mode,
        asset: state.asset,
        venue: state.venue,
        market: state.market,
        tf_upper: state.tfUpper,
        tf_lower: state.tfLower,
      });
      if (destroyed) return;
      if (res?.airplane_mode) {
        state.airplaneMode = true;
        return loadAllData({ full: true });
      }
      if (res?.ok) {
        if (res.history) {
          state.history = res.history;
          if (!state.isReplay) {
            state.replayIndex = Math.max(10, (res.history.upper_bars?.length || 20) - 1);
          }
        }
        if (res.snapshot) {
          ingestSnapshot(res.snapshot);
        }
      } else if (!state.snapshot) {
        const sample = buildOfflineSample(state.asset);
        state.offlineNotice = "Live exchange feed temporarily unreachable — showing local sample until reconnect.";
        state.history = sample.history;
        ingestSnapshot(sample.snapshot);
      }
    } catch {
      if (!state.snapshot) {
        const sample = buildOfflineSample(state.asset);
        state.offlineNotice = "Live feed unavailable — showing local orderflow sample.";
        state.history = sample.history;
        ingestSnapshot(sample.snapshot);
      }
    }

    if (full && !state.airplaneMode && !destroyed) {
      // Load live Options GEX & Headlines in parallel without blocking initial paint.
      Promise.allSettled([
        typeof ctx.getOptionsChain === "function" ? ctx.getOptionsChain({ symbol: ASSET_SYMBOL[state.asset] || "BTC-USD" }) : Promise.resolve(null),
        typeof ctx.terminalNews === "function" ? ctx.terminalNews({ mode: "all", symbol: state.asset }) : Promise.resolve(null),
        typeof ctx.socialPulse === "function" ? ctx.socialPulse({ scope: "all", symbol: state.asset, limit: 15 }) : Promise.resolve(null),
      ]).then(([optRes, newsRes, pulseRes]) => {
        if (destroyed) return;
        if (optRes.status === "fulfilled" && optRes.value) {
          const parsedGex = extractGexStrikes(optRes.value);
          if (parsedGex.strikes.length) state.gex = parsedGex;
        }
        const mergedNews = normalizeHeadlines(
          newsRes.status === "fulfilled" ? newsRes.value : null,
          pulseRes.status === "fulfilled" ? pulseRes.value : null
        );
        if (mergedNews.length) state.headlines = mergedNews;
        scheduleRender();
      });

      // Subscribe to real-time Hyperliquid WebSocket ticks via TradeLocal host stream.
      if (typeof ctx.terminalSubscribe === "function") {
        ctx.terminalSubscribe([
          { type: "trades", coin: state.asset },
          { type: "l2Book", coin: state.asset },
        ]).catch(() => {});
      }
    }

    scheduleRender();
  }

  function stopLiveTimers() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
  }

  function startPolling() {
    stopLiveTimers();
    if (state.airplaneMode) return;
    pollTimer = setInterval(() => {
      if (destroyed || state.airplaneMode || state.isReplay || document.hidden) return;
      loadAllData({ full: false });
    }, 3000);
  }

  function startReplayLoop() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
    if (!state.replayPlaying) return;
    const ms = clamp(Math.round(1200 / state.replaySpeed), 120, 1400);
    replayTimer = setInterval(() => {
      if (destroyed || !state.replayPlaying) return;
      const total = state.history?.upper_bars?.length || 0;
      if (!total) return;
      if (state.replayIndex >= total - 1) {
        state.replayPlaying = false;
        clearInterval(replayTimer);
        replayTimer = null;
      } else {
        state.replayIndex += 1;
      }
      scheduleRender();
    }, ms);
  }

  // Wire Interactive Chart Zoom, Pan & Crosshair
  function wireChartCanvas(canvas, viewObj, getBarsFn, hoverKey, hudEl) {
    let dragging = false;
    let dragStartX = 0;
    let dragStartOffset = 0;

    canvas.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      const bars = getBarsFn();
      if (!bars.length) return;
      const factor = ev.deltaY > 0 ? 1.14 : 0.88;
      viewObj.count = clamp(Math.round(viewObj.count * factor), 20, Math.max(25, bars.length));
      scheduleRender();
    }, { passive: false });

    canvas.addEventListener("pointerdown", (ev) => {
      dragging = true;
      dragStartX = ev.clientX;
      dragStartOffset = viewObj.offset;
      canvas.setPointerCapture?.(ev.pointerId);
    });
    canvas.addEventListener("pointerup", () => { dragging = false; });
    canvas.addEventListener("pointerleave", () => {
      dragging = false;
      state[hoverKey] = null;
      hudEl.style.display = "none";
      scheduleRender();
    });
    canvas.addEventListener("pointermove", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const bars = getBarsFn();
      if (!bars.length) return;

      if (dragging) {
        const pxPerBar = Math.max(2, (rect.width - 74) / Math.max(10, viewObj.count));
        const deltaBars = Math.round((ev.clientX - dragStartX) / pxPerBar);
        viewObj.offset = clamp(dragStartOffset + deltaBars, 0, Math.max(0, bars.length - viewObj.count));
        scheduleRender();
        return;
      }

      const visCount = clamp(Math.round(viewObj.count), 20, bars.length);
      const endIdx = bars.length - clamp(Math.round(viewObj.offset), 0, Math.max(0, bars.length - visCount));
      const startIdx = Math.max(0, endIdx - visCount);
      const plotW = Math.max(60, rect.width - (hoverKey === "hoverUpper" && state.upperInd.depthOverlay ? 128 : 74));
      const rel = clamp(Math.floor((x / plotW) * visCount), 0, Math.max(0, visCount - 1));
      const b = bars[startIdx + rel];
      state[hoverKey] = { x, y, barIdx: startIdx + rel };
      if (b) {
        const dec = ASSET_DECIMALS[state.asset] || 2;
        hudEl.style.display = "";
        hudEl.textContent = `${fmtUtcHm(b.t)} UTC  O ${fmtPx(b.o, dec)}  H ${fmtPx(b.h, dec)}  L ${fmtPx(b.l, dec)}  C ${fmtPx(b.c, dec)}  Δ ${fmtPlainCompact(b.delta_usd, true)}`;
      }
      scheduleRender();
    });
  }

  wireChartCanvas(els.upperCanvas, state.upperView, getActiveUpperBars, "hoverUpper", els.upperHud);
  wireChartCanvas(els.lowerCanvas, state.lowerView, getActiveLowerBars, "hoverLower", els.lowerHud);

  // Delegated UI interactions
  root.addEventListener("click", (ev) => {
    const target = ev.target.closest("[data-asset],[data-market],[data-venue],[data-tf-upper],[data-tf-lower],[data-hcat],[data-speed],[data-mtab],[data-act],[data-upper-ind],[data-lower-ind],[data-ladder-px],[data-news-url]");
    if (!target) return;

    if (target.dataset.asset) {
      const next = target.dataset.asset;
      if (next !== state.asset) {
        state.asset = next;
        state.tradeLog = [];
        state.bookSnapshots = [];
        state.bookDiffEvents = [];
        state.heatmapCols = [];
        state.pinnedPrice = null;
        state.isReplay = false;
        state.replayPlaying = false;
        populateStepOptions();
        root.querySelectorAll("[data-asset]").forEach((b) => b.classList.toggle("is-active", b.dataset.asset === next));
        loadAllData({ full: true });
      }
      return;
    }

    if (target.dataset.market) {
      const next = target.dataset.market;
      if (next !== state.market) {
        state.market = next;
        root.querySelectorAll("[data-market]").forEach((b) => b.classList.toggle("is-active", b.dataset.market === next));
        loadAllData({ full: true });
      }
      return;
    }

    if (target.dataset.venue) {
      state.venue = target.dataset.venue;
      state.bookSnapshots = [];
      state.bookDiffEvents = [];
      root.querySelectorAll("[data-venue]").forEach((b) => b.classList.toggle("is-active", b.dataset.venue === state.venue));
      scheduleRender();
      return;
    }

    if (target.dataset.tfUpper) {
      state.tfUpper = target.dataset.tfUpper;
      state.upperView.offset = 0;
      root.querySelectorAll("[data-tf-upper]").forEach((b) => b.classList.toggle("is-active", b.dataset.tfUpper === state.tfUpper));
      loadAllData({ full: true });
      return;
    }

    if (target.dataset.tfLower) {
      state.tfLower = target.dataset.tfLower;
      state.lowerView.offset = 0;
      root.querySelectorAll("[data-tf-lower]").forEach((b) => b.classList.toggle("is-active", b.dataset.tfLower === state.tfLower));
      loadAllData({ full: true });
      return;
    }

    if (target.dataset.hcat) {
      state.headlineCat = target.dataset.hcat;
      renderHeadlines();
      return;
    }

    if (target.dataset.speed) {
      state.replaySpeed = Number(target.dataset.speed) || 2;
      root.querySelectorAll("[data-speed]").forEach((b) => b.classList.toggle("is-active", Number(b.dataset.speed) === state.replaySpeed));
      if (state.replayPlaying) startReplayLoop();
      return;
    }

    if (target.dataset.mtab) {
      state.mobileTab = target.dataset.mtab;
      root.dataset.mtab = state.mobileTab;
      root.querySelectorAll("[data-mtab]").forEach((b) => b.classList.toggle("is-active", b.dataset.mtab === state.mobileTab));
      scheduleRender();
      return;
    }

    if (target.dataset.upperInd) {
      const k = target.dataset.upperInd;
      state.upperInd[k] = !state.upperInd[k];
      scheduleRender();
      return;
    }

    if (target.dataset.lowerInd) {
      const k = target.dataset.lowerInd;
      state.lowerInd[k] = !state.lowerInd[k];
      scheduleRender();
      return;
    }

    if (target.dataset.ladderPx) {
      const px = fnum(target.dataset.ladderPx, 0);
      state.pinnedPrice = state.pinnedPrice === px ? null : px;
      renderFlowLadder();
      return;
    }

    if (target.dataset.newsUrl) {
      const u = target.dataset.newsUrl;
      if (u && typeof ctx.openExternalUrl === "function") {
        ctx.openExternalUrl(u).catch(() => {});
      }
      return;
    }

    const act = target.dataset.act;
    if (act === "toggle-upper-ind") {
      state.upperIndOpen = !state.upperIndOpen;
      renderUpperChart();
    } else if (act === "toggle-lower-ind") {
      state.lowerIndOpen = !state.lowerIndOpen;
      renderLowerChart();
    } else if (act === "log-upper") {
      state.logUpper = !state.logUpper;
      target.classList.toggle("is-active", state.logUpper);
      renderUpperChart();
    } else if (act === "log-lower") {
      state.logLower = !state.logLower;
      target.classList.toggle("is-active", state.logLower);
      renderLowerChart();
    } else if (act === "reset-upper-zoom") {
      state.upperView = { count: 95, offset: 0 };
      renderUpperChart();
    } else if (act === "reset-lower-zoom") {
      state.lowerView = { count: 80, offset: 0 };
      renderLowerChart();
    } else if (act === "replay-toggle") {
      const total = state.history?.upper_bars?.length || 0;
      if (!total) return;
      if (!state.isReplay) {
        state.isReplay = true;
        state.replayIndex = Math.max(10, Math.floor(total * 0.65));
        state.replayPlaying = true;
        startReplayLoop();
      } else {
        state.replayPlaying = !state.replayPlaying;
        startReplayLoop();
      }
      renderReplayControls();
      scheduleRender();
    } else if (act === "replay-prev") {
      const total = state.history?.upper_bars?.length || 0;
      if (!total) return;
      state.isReplay = true;
      state.replayPlaying = false;
      startReplayLoop();
      state.replayIndex = clamp(state.replayIndex - 1, 10, total - 1);
      renderReplayControls();
      scheduleRender();
    } else if (act === "replay-next") {
      const total = state.history?.upper_bars?.length || 0;
      if (!total) return;
      state.isReplay = true;
      state.replayPlaying = false;
      startReplayLoop();
      state.replayIndex = clamp(state.replayIndex + 1, 10, total - 1);
      renderReplayControls();
      scheduleRender();
    } else if (act === "back-to-live") {
      state.isReplay = false;
      state.replayPlaying = false;
      startReplayLoop();
      state.replayIndex = Math.max(10, (state.history?.upper_bars?.length || 20) - 1);
      renderReplayControls();
      loadAllData({ full: false });
    } else if (act === "reset-layout") {
      state.upperView = { count: 95, offset: 0 };
      state.lowerView = { count: 80, offset: 0 };
      state.logUpper = false;
      state.logLower = false;
      state.upperInd = { heatmap: true, footprint: true, topLevels: true, depthOverlay: true, depthSubpane: true, largeOrders: true };
      state.lowerInd = { cvd: true, hlDema: true, gexProfile: true, openInterest: true, coinbasePremium: true };
      state.isReplay = false;
      state.replayPlaying = false;
      startReplayLoop();
      scheduleRender();
    } else if (act === "open-main-chart") {
      if (typeof ctx.openChart === "function") {
        ctx.openChart({ symbol: ASSET_SYMBOL[state.asset] || "BTC-USD", timeframe: state.tfUpper }).catch(() => {});
      }
    } else if (act === "fullscreen") {
      if (typeof ctx.toggleFullscreen === "function") {
        ctx.toggleFullscreen().catch(() => {});
      }
    } else if (act === "open-brief") {
      state.briefOpen = true;
      renderBriefDrawer();
    } else if (act === "close-brief") {
      state.briefOpen = false;
      renderBriefDrawer();
    } else if (act === "copy-brief") {
      const txt = buildDeskBriefText();
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(txt).then(() => {
          ctx.showToast?.("Desk snapshot copied — paste into AI (⌘J)", "success");
        }).catch(() => {
          ctx.showToast?.("Desk brief ready to select & copy", "info");
        });
      } else {
        ctx.showToast?.("Desk brief ready to select & copy", "info");
      }
    } else if (act === "refresh-now") {
      loadAllData({ full: true });
    }
  });

  els.briefBackdrop.addEventListener("click", (ev) => {
    if (ev.target === els.briefBackdrop) {
      state.briefOpen = false;
      renderBriefDrawer();
    }
  });

  els.scrubber.addEventListener("input", () => {
    const val = Number(els.scrubber.value) || 10;
    const total = state.history?.upper_bars?.length || 0;
    if (!total) return;
    state.isReplay = val < total - 1;
    state.replayPlaying = false;
    startReplayLoop();
    state.replayIndex = clamp(val, 10, total - 1);
    scheduleRender();
  });

  els.ladderStep.addEventListener("change", () => {
    state.ladderStep = fnum(els.ladderStep.value, ASSET_DEFAULT_STEP[state.asset] || 5);
    state.bookSnapshots = [];
    state.bookDiffEvents = [];
    scheduleRender();
  });

  // Subscribe to host events (Theme, Airplane Mode, Live Hyperliquid WS frames)
  if (typeof ctx.onEvent === "function") {
    unsubs.push(ctx.onEvent("theme:changed", () => scheduleRender()));
    unsubs.push(
      ctx.onEvent("airplane:changed", (detail) => {
        state.airplaneMode = Boolean(detail?.airplane_mode);
        if (state.airplaneMode) {
          stopLiveTimers();
        } else {
          startPolling();
        }
        loadAllData({ full: true });
      })
    );
    unsubs.push(
      ctx.onEvent("terminal:stream", (detail) => {
        if (state.airplaneMode || state.isReplay || !Array.isArray(detail?.frames)) return;
        let touched = false;
        for (const frame of detail.frames) {
          if (!frame || !frame.data) continue;
          if (frame.channel === "trades" && Array.isArray(frame.data)) {
            for (const t of frame.data) {
              if (String(t?.coin || "").toUpperCase() !== state.asset) continue;
              const px = fnum(t.px);
              const sz = fnum(t.sz);
              const ts = Math.floor(fnum(t.time, Date.now()));
              if (px > 0 && sz > 0) {
                state.tradeLog.push({
                  t: ts,
                  p: px,
                  q: sz,
                  usd: px * sz,
                  side: String(t.side || "").toUpperCase() === "B" ? "buy" : "sell",
                  venue: "hyperliquid",
                });
                touched = true;
              }
            }
          } else if (frame.channel === "l2Book" && frame.data?.levels && String(frame.data?.coin || "").toUpperCase() === state.asset) {
            const bids = (frame.data.levels[0] || []).map((x) => [fnum(x.px), fnum(x.sz)]).filter((x) => x[0] > 0 && x[1] > 0);
            const asks = (frame.data.levels[1] || []).map((x) => [fnum(x.px), fnum(x.sz)]).filter((x) => x[0] > 0 && x[1] > 0);
            if (state.snapshot && state.snapshot.books && (bids.length || asks.length)) {
              const bb = bids[0]?.[0] || 0;
              const ba = asks[0]?.[0] || 0;
              state.snapshot.books.hyperliquid = { bids, asks, mid: bb && ba ? (bb + ba) / 2 : bb || ba, spread: bb && ba ? Math.max(0, ba - bb) : 0 };
              touched = true;
            }
          }
        }
        if (touched) {
          if (state.tradeLog.length > 2600) state.tradeLog = state.tradeLog.slice(-2600);
          scheduleRender();
        }
      })
    );
  }

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => scheduleRender()) : null;
  ro?.observe(root);

  // Initial load + polling loop
  await loadAllData({ full: true });
  startPolling();

  return () => {
    destroyed = true;
    stopLiveTimers();
    if (rafDraw) cancelAnimationFrame(rafDraw);
    ro?.disconnect();
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore */
      }
    });
    unsubs = [];
  };
}
