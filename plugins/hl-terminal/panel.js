/**
 * TradeLocal.ai Universal JS Panel Plugin: HL Terminal (Free Official, MIT).
 *
 * Full multi-panel Bloomberg-style Hyperliquid terminal rebuilt cleanly from scratch
 * inside TradeLocal.ai with all 46 commands, 7 layouts (including Free Windows),
 * 5 built-in + custom saved views, Terminal & Early 2000s looks, link groups (A/B/C),
 * live Hyperliquid + HIP-3 sectors (CRYPTO, EQUITY, INDEX, CMDTY, CURNCY, PRE-IPO, ALL),
 * cross-exchange funding, seasonality, beta regression, historical volatility, treemap
 * heatmap, 12 world macro & crypto intelligence screens, account/vault explorer, local
 * ticker rooms, watchlist, and price alerts.
 *
 * Security: network=false, ai_execution=false. All live data flows strictly through
 * TradeLocal's allowlisted, Airplane-Mode-gated host RPC bridge (`ctx.terminalInfo`,
 * `ctx.terminalWorld`, `ctx.terminalNews`, `ctx.terminalSubscribe`, `ctx.getData`/`setData`).
 */

const STYLE_ID = "tl-hl-terminal-styles-v1";
const HLP_VAULT_ADDR = "0xdfc24b077bc1425ad1dea75bcb6f8158e10df303";
const FONT_MONO = '"Noto Sans Mono", "JetBrains Mono", "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const SECTORS = [
  { id: "CRYPTO", label: "CRYPTO", fkey: "F2" },
  { id: "EQUITY", label: "EQUITY", fkey: "F3" },
  { id: "INDEX", label: "INDEX", fkey: "F4" },
  { id: "CMDTY", label: "CMDTY", fkey: "F6" },
  { id: "CURNCY", label: "CURNCY", fkey: "F7" },
  { id: "PRE-IPO", label: "PRE-IPO", fkey: "F8" },
  { id: "ALL", label: "ALL", fkey: "F9" },
];

const QUICK_FUNCS = [
  "HELP", "CHAT", "MON", "GP", "BOOK", "FUND", "MOST", "DES", "PORT",
  "HP", "COMP", "WEI", "IMAP", "EQS", "TOP", "W", "ALRT", "PDF",
];

const COMMANDS = [
  // SECURITY (12)
  { num: 1, code: "DES", group: "SECURITY", label: "Description", hint: "", security: true },
  { num: 2, code: "GP", group: "SECURITY", label: "Price graph", hint: "BTC GP 4H", security: true },
  { num: 3, code: "BOOK", group: "SECURITY", label: "Order book and trades", hint: "", security: true },
  { num: 4, code: "HP", group: "SECURITY", label: "Historical prices", hint: "", security: true },
  { num: 5, code: "COMP", group: "SECURITY", label: "Compare returns", hint: "COMP ETH SOL 1M", security: true },
  { num: 6, code: "HVT", group: "SECURITY", label: "Historical volatility", hint: "", security: true },
  { num: 7, code: "BETA", group: "SECURITY", label: "Beta against another security", hint: "BETA ETH", security: true },
  { num: 8, code: "SEAG", group: "SECURITY", label: "Moves by calendar month", hint: "", security: true },
  { num: 9, code: "VAP", group: "SECURITY", label: "Volume at price, 7 days", hint: "", security: true },
  { num: 10, code: "FUND", group: "SECURITY", label: "Funding rates", hint: "", security: true },
  { num: 11, code: "SPLC", group: "SECURITY", label: "The same security on each venue", hint: "TSLA SPLC 250K", security: true },
  { num: 12, code: "CALC", group: "SECURITY", label: "Position calculator", hint: "", security: true },
  // MARKETS (8)
  { num: 13, code: "MON", group: "MARKETS", label: "Monitor", hint: "", security: false },
  { num: 14, code: "WEI", group: "MARKETS", label: "World indexes, commodities, currencies", hint: "", security: false },
  { num: 15, code: "IMAP", group: "MARKETS", label: "Market heat map", hint: "", security: false },
  { num: 16, code: "MOST", group: "MARKETS", label: "Largest 24H moves, over $1M traded", hint: "", security: false },
  { num: 17, code: "EQS", group: "MARKETS", label: "Security screener", hint: "EQS CHG>5 VOL>10M", security: false },
  { num: 18, code: "CORR", group: "MARKETS", label: "Correlation matrix, 90 days", hint: "CORR BTC ETH GOLD", security: false },
  { num: 19, code: "CARRY", group: "MARKETS", label: "Funding gaps between exchanges", hint: "", security: false },
  { num: 20, code: "BIG", group: "MARKETS", label: "Large trades, live", hint: "BIG 500K", security: false },
  // WORLD (12)
  { num: 21, code: "CAP", group: "WORLD", label: "Largest coins, whole crypto market", hint: "CAP GAINERS", security: false },
  { num: 22, code: "THEME", group: "WORLD", label: "Crypto themes, best and worst today", hint: "", security: false },
  { num: 23, code: "NEWS", group: "WORLD", label: "Headlines", hint: "NEWS ETF", security: false },
  { num: 24, code: "FEAR", group: "WORLD", label: "Fear and greed index", hint: "", security: false },
  { num: 25, code: "STAB", group: "WORLD", label: "Stablecoin supply", hint: "", security: false },
  { num: 26, code: "DEFI", group: "WORLD", label: "Money in on-chain apps", hint: "DEFI FEES", security: false },
  { num: 27, code: "HELD", group: "WORLD", label: "Companies holding coins", hint: "HELD ETH", security: false },
  { num: 28, code: "OMON", group: "WORLD", label: "Options by expiry and strike", hint: "OMON ETH", security: false },
  { num: 29, code: "IVOL", group: "WORLD", label: "Implied volatility, BTC and ETH", hint: "", security: false },
  { num: 30, code: "GC", group: "WORLD", label: "US Treasury yields", hint: "", security: false },
  { num: 31, code: "FXC", group: "WORLD", label: "Currency rates, day by day", hint: "", security: false },
  { num: 32, code: "CHAIN", group: "WORLD", label: "Bitcoin network", hint: "", security: false },
  // ACCOUNTS (7)
  { num: 33, code: "TOP", group: "ACCOUNTS", label: "Leading traders", hint: "TOP 1W RETURN", security: false },
  { num: 34, code: "PORT", group: "ACCOUNTS", label: "Positions by address", hint: "PORT 0x...", security: false },
  { num: 35, code: "SUBS", group: "ACCOUNTS", label: "Sub-accounts by address", hint: "", security: false },
  { num: 36, code: "ORD", group: "ACCOUNTS", label: "Open orders by address", hint: "", security: false },
  { num: 37, code: "BLOT", group: "ACCOUNTS", label: "Latest fills by address", hint: "", security: false },
  { num: 38, code: "PERF", group: "ACCOUNTS", label: "Profit graph by address", hint: "", security: false },
  { num: 39, code: "VLT", group: "ACCOUNTS", label: "Vault", hint: "HLP, OR VLT 0x...", security: false },
  // SOCIAL (1)
  { num: 40, code: "CHAT", group: "SOCIAL", label: "Chat", hint: "CHAT ETH", security: false },
  // TOOLS (6)
  { num: 41, code: "W", group: "TOOLS", label: "Watchlist", hint: "W ADD BTC GOLD", security: false },
  { num: 42, code: "ALRT", group: "TOOLS", label: "Price alerts", hint: "ALRT BTC > 100K", security: false },
  { num: 43, code: "TIME", group: "TOOLS", label: "World clock and stock exchange hours", hint: "", security: false },
  { num: 44, code: "LAYOUT", group: "TOOLS", label: "Panel layout, 1 to 7", hint: "LAYOUT 3", security: false },
  { num: 45, code: "PDF", group: "TOOLS", label: "Display settings and saved views", hint: "", security: false },
  { num: 46, code: "HELP", group: "TOOLS", label: "Main menu", hint: "", security: false },
];

const CMD_MAP = Object.fromEntries(COMMANDS.map((c) => [c.code, c]));
const CMD_GROUPS = ["SECURITY", "MARKETS", "WORLD", "ACCOUNTS", "SOCIAL", "TOOLS"];

const LAYOUT_SPECS = [
  { id: 1, name: "1 panel", count: 1, hint: "Single full-screen panel" },
  { id: 2, name: "2 side by side", count: 2, hint: "Two equal columns" },
  { id: 3, name: "1 large, 2 small", count: 3, hint: "Main left panel + two stacked right panels" },
  { id: 4, name: "4 panels", count: 4, hint: "Classic 2x2 terminal grid" },
  { id: 5, name: "Chart on top", count: 4, hint: "Wide top panel + three lower panels" },
  { id: 6, name: "6 panels", count: 6, hint: "Dense 3x2 multi-monitor grid" },
  { id: 7, name: "Free windows", count: 6, hint: "Drag title bars to move, drag corners to resize" },
];

const BUILTIN_VIEWS = {
  Default: {
    layout: 6,
    sector: "CRYPTO",
    panels: [
      { func: "MON", sym: "BTC", link: "A" },
      { func: "SEAG", sym: "BTC", link: "A" },
      { func: "BETA", sym: "BTC", link: "A", args: "ETH" },
      { func: "HVT", sym: "BTC", link: "A" },
      { func: "IMAP", sym: "BTC", link: "" },
      { func: "HELP", sym: "BTC", link: "" },
    ],
  },
  Trading: {
    layout: 4,
    sector: "CRYPTO",
    panels: [
      { func: "WEI", sym: "BTC", link: "A" },
      { func: "FUND", sym: "BTC", link: "A" },
      { func: "BOOK", sym: "BTC", link: "A" },
      { func: "GP", sym: "BTC", link: "A", tf: "15M" },
      { func: "MON", sym: "BTC", link: "A" },
      { func: "BIG", sym: "BTC", link: "" },
    ],
  },
  Overview: {
    layout: 6,
    sector: "CRYPTO",
    panels: [
      { func: "MON", sym: "BTC", link: "A" },
      { func: "IMAP", sym: "BTC", link: "A" },
      { func: "WEI", sym: "BTC", link: "A" },
      { func: "MOST", sym: "BTC", link: "A" },
      { func: "TOP", sym: "BTC", link: "" },
      { func: "FUND", sym: "BTC", link: "A" },
    ],
  },
  Chat: {
    layout: 3,
    sector: "CRYPTO",
    panels: [
      { func: "GP", sym: "BTC", link: "A", tf: "15M" },
      { func: "CHAT", sym: "BTC", link: "A" },
      { func: "MON", sym: "BTC", link: "A" },
      { func: "BOOK", sym: "BTC", link: "A" },
      { func: "BIG", sym: "BTC", link: "" },
      { func: "NEWS", sym: "BTC", link: "" },
    ],
  },
  World: {
    layout: 6,
    sector: "ALL",
    panels: [
      { func: "CAP", sym: "BTC", link: "" },
      { func: "FEAR", sym: "BTC", link: "" },
      { func: "GC", sym: "BTC", link: "" },
      { func: "FXC", sym: "BTC", link: "" },
      { func: "STAB", sym: "BTC", link: "" },
      { func: "CHAIN", sym: "BTC", link: "" },
    ],
  },
};

const KNOWN_DEXS = ["xyz", "io", "para", "flx", "vntl", "hyna", "km", "cash", "abcd", "mkts"];

const INDEX_ROOTS = new Set(["SP500", "S&P500", "XYZ100", "JP225", "KR200", "NIFTY", "NDX", "SPX", "DJI", "DAX", "FTSE", "HSI"]);
const CMDTY_ROOTS = new Set(["GOLD", "SILVER", "WTIOIL", "CL", "BRENTOIL", "NATGAS", "PLATINUM", "COPPER", "PALLADIUM", "DIESEL", "OIL", "XAU", "XAG"]);
const CURNCY_ROOTS = new Set(["EUR", "EURUSD", "USDJPY", "JPY", "GBPUSD", "GBP", "AUDUSD", "USDCAD", "USDCHF", "10Y", "2Y", "30Y", "DXY"]);
const PREIPO_ROOTS = new Set(["OPENAI", "ANDURIL", "KALSHI", "KRAKEN", "STRIPE", "POLY", "RAMP", "SPACEX", "SPCX", "ANTHROPIC", "ANT", "XAI", "DATABRICKS", "PERPLEXITY", "CURSOR"]);
const CRYPTO_EXTRA_ROOTS = new Set(["BTC", "ETH", "SOL", "HYPE", "XRP", "DOGE", "ZEC", "BNB", "ADA", "AVAX", "LINK", "SUI", "BTC.D", "TOTAL2", "OTHERS", "TREAD"]);

const SYMBOL_ALIASES = {
  BITCOIN: "BTC",
  ETHEREUM: "ETH",
  ETHER: "ETH",
  SOLANA: "SOL",
  TESLA: "TSLA",
  NVIDIA: "NVDA",
  APPLE: "AAPL",
  MICROSOFT: "MSFT",
  AMAZON: "AMZN",
  GOOGLE: "GOOGL",
  ALPHABET: "GOOGL",
  SPX: "SP500",
  SPY: "SP500",
  "S&P500": "SP500",
  NDX: "XYZ100",
  QQQ: "XYZ100",
  WTI: "CL",
  WTIOIL: "CL",
  OIL: "CL",
  BRENT: "BRENTOIL",
  XAU: "GOLD",
  XAG: "SILVER",
  EUR: "EURUSD",
  JPY: "USDJPY",
  GBP: "GBPUSD",
  ANTHROPIC: "ANT",
  SPACEX: "SPCX",
};

const DISPLAY_LABEL_OVERRIDES = {
  SP500: "S&P500",
  CL: "WTIOIL",
  EUR: "EURUSD",
  JPY: "USDJPY",
  GBP: "GBPUSD",
};

const GP_TIMEFRAMES = {
  "5M": { hl: "5m", sec: 300, bars: 180 },
  "15M": { hl: "15m", sec: 900, bars: 180 },
  "1H": { hl: "1h", sec: 3600, bars: 180 },
  "4H": { hl: "4h", sec: 14400, bars: 180 },
  "1D": { hl: "1d", sec: 86400, bars: 200 },
  "1W": { hl: "1w", sec: 604800, bars: 120 },
};

const WORLD_EXCHANGES = [
  { city: "HYPERLIQUID", tz: "UTC", hours: "24/7 CONTINUOUS", alwaysOpen: true },
  { city: "NEW YORK", tz: "America/New_York", hours: "09:30 - 16:00", openMin: 570, closeMin: 960 },
  { city: "LONDON", tz: "Europe/London", hours: "08:00 - 16:30", openMin: 480, closeMin: 990 },
  { city: "FRANKFURT", tz: "Europe/Berlin", hours: "09:00 - 17:30", openMin: 540, closeMin: 1050 },
  { city: "TOKYO", tz: "Asia/Tokyo", hours: "09:00 - 15:30", openMin: 540, closeMin: 930 },
  { city: "HONG KONG", tz: "Asia/Hong_Kong", hours: "09:30 - 16:00", openMin: 570, closeMin: 960 },
  { city: "SEOUL", tz: "Asia/Seoul", hours: "09:00 - 15:30", openMin: 540, closeMin: 930 },
  { city: "SYDNEY", tz: "Australia/Sydney", hours: "10:00 - 16:00", openMin: 600, closeMin: 960 },
];

const MONTHS_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

const HL_CSS = `
.tl-hlt-root{
  --ht-bg:#000000;--ht-bg2:#0b0d10;--ht-bar:#171a1f;--ht-bar2:#111418;--ht-ln:#2a3038;
  --ht-amber:#ffa028;--ht-yellow:#ffd83b;--ht-redbar:#8f1d14;--ht-redbar-hi:#b8251a;
  --ht-panel-hd:#23272e;--ht-panel-hd-act:#2f3540;--ht-th:#151d2e;--ht-row-alt:#0d1015;
  --ht-text:#e7ecf2;--ht-muted:#8b95a3;--ht-up:#5ce0a8;--ht-dn:#ff564a;--ht-blue:#52a5ff;
  --ht-teal:#44c4a1;--ht-select:#3e2b0d;--ht-fkey-bg:#f2d236;--ht-fkey-ink:#090909;
  --ht-fkey-act-bg:#ffffff;--ht-fkey-act-ink:#000000;--ht-fn-bg:#2a2f37;--ht-fn-ink:#eef2f7;
  --ht-fs:12px;--ht-lh:1.32;--ht-zoom:1;
  background:var(--ht-bg);color:var(--ht-text);font:var(--ht-fs)/var(--ht-lh) ${FONT_MONO};
  font-variant-numeric:tabular-nums;width:100%;height:100%;min-height:100%;
  display:grid;grid-template-rows:auto auto auto minmax(0,1fr) auto auto;
  overflow:hidden;position:relative;color-scheme:dark;user-select:none;
}
.tl-hlt-root[data-look="early2000s"]{
  --ht-bar:#10141c;--ht-panel-hd:#0b2a73;--ht-panel-hd-act:#1440a8;--ht-redbar:#8f1111;
  --ht-th:#081e4f;--ht-fkey-bg:#ffee00;--ht-fkey-ink:#000000;--ht-fn-bg:#1b263b;--ht-fn-ink:#ffd83b;
}
.tl-hlt-root[data-colors="greenred"]{--ht-up:#22e05a;--ht-dn:#ff4438;}
.tl-hlt-root[data-colors="blueorange"]{--ht-up:#4da6ff;--ht-dn:#ff9429;}
.tl-hlt-root[data-text="small"]{--ht-fs:10.5px;}
.tl-hlt-root[data-text="normal"]{--ht-fs:12px;}
.tl-hlt-root[data-text="large"]{--ht-fs:13.5px;}
.tl-hlt-root *,.tl-hlt-root *::before,.tl-hlt-root *::after{box-sizing:border-box;border-radius:0}
.tl-hlt-root [hidden]{display:none!important}
.tl-hlt-root button,.tl-hlt-root input,.tl-hlt-root select{font:inherit;color:inherit}
.tl-hlt-root button{background:none;border:0;padding:0;cursor:pointer}
.tl-hlt-root input,.tl-hlt-root select{user-select:text}

/* Row 1: Action + Sector F-keys + Quick Function Buttons */
.tl-hlt-root .ht-top1{
  display:flex;align-items:center;gap:3px;padding:3px 5px;background:var(--ht-bar);
  border-bottom:1px solid var(--ht-ln);overflow-x:auto;scrollbar-width:none;white-space:nowrap;
}
.tl-hlt-root .ht-btn-cancel{background:#c52822;color:#fff;font-weight:700;padding:3px 8px;letter-spacing:.03em}
.tl-hlt-root .ht-btn-cancel:hover{background:#e0332b}
.tl-hlt-root .ht-btn-back{background:#238b45;color:#fff;font-weight:700;padding:3px 8px;letter-spacing:.03em;margin-right:3px}
.tl-hlt-root .ht-btn-back:hover{background:#2ba654}
.tl-hlt-root .ht-fkey{background:var(--ht-fkey-bg);color:var(--ht-fkey-ink);font-weight:700;padding:3px 7px;letter-spacing:.02em}
.tl-hlt-root .ht-fkey:hover{filter:brightness(1.1)}
.tl-hlt-root .ht-fkey.is-active{background:var(--ht-fkey-act-bg);color:var(--ht-fkey-act-ink)}
.tl-hlt-root .ht-sep{width:1px;height:18px;background:#3a424d;margin:0 3px;flex-shrink:0}
.tl-hlt-root .ht-fn{background:var(--ht-fn-bg);color:var(--ht-fn-ink);font-weight:600;padding:3px 7px}
.tl-hlt-root .ht-fn:hover{background:#3e4754;color:#fff}
.tl-hlt-root .ht-fn.is-active{background:var(--ht-amber);color:#000}
.tl-hlt-root .ht-badge-red{display:inline-block;background:#cf2720;color:#fff;font-weight:700;padding:0 4px;margin-left:4px;font-size:10px}

/* Row 2: Active Panel + 7 Layout Icons + Display Settings + Clock */
.tl-hlt-root .ht-top2{
  display:flex;align-items:center;gap:8px;padding:3px 7px;background:var(--ht-bar2);
  border-bottom:1px solid var(--ht-ln);white-space:nowrap;overflow-x:auto;scrollbar-width:none;
}
.tl-hlt-root .ht-act-label{color:#d5dce5;font-weight:600;padding-right:6px;border-right:1px solid var(--ht-ln)}
.tl-hlt-root .ht-layouts{display:flex;align-items:center;gap:3px}
.tl-hlt-root .ht-lay-btn{width:24px;height:18px;border:1px solid #49525e;display:inline-flex;align-items:center;justify-content:center;color:#98a2b0;background:#0e1116}
.tl-hlt-root .ht-lay-btn:hover{border-color:#d5dce5;color:#fff}
.tl-hlt-root .ht-lay-btn.is-active{border-color:var(--ht-amber);background:rgba(255,160,40,0.22);color:var(--ht-amber)}
.tl-hlt-root .ht-top2-btn{color:#cfd7e2;padding:2px 7px;border:1px solid transparent}
.tl-hlt-root .ht-top2-btn:hover{background:#232830;color:#fff;border-color:#3a424d}
.tl-hlt-root .ht-top2-btn.is-active{color:var(--ht-amber);border-color:var(--ht-amber)}
.tl-hlt-root .ht-clock{margin-left:auto;color:var(--ht-amber);font-weight:600;letter-spacing:.02em}

/* Row 3: Command Line */
.tl-hlt-root .ht-cmdbar{
  display:flex;align-items:center;background:#050608;border-bottom:1px solid #353c45;position:relative;
}
.tl-hlt-root .ht-cmd-cursor{width:7px;height:16px;background:var(--ht-amber);margin-left:6px;flex-shrink:0}
.tl-hlt-root .ht-cmd-input{
  flex:1;min-width:0;background:transparent;border:0;outline:none;color:var(--ht-amber);
  padding:4px 8px;text-transform:uppercase;letter-spacing:.03em;font-weight:600;
}
.tl-hlt-root .ht-cmd-input::placeholder{color:#8c6326;text-transform:none;font-weight:400}
.tl-hlt-root .ht-cmd-go{background:#228b45;color:#fff;font-weight:700;padding:4px 12px;height:100%}
.tl-hlt-root .ht-cmd-go:hover{background:#2ba854}
.tl-hlt-root .ht-ac{
  position:absolute;left:0;right:0;top:100%;z-index:60;background:#0c0f14;
  border:1px solid var(--ht-amber);max-height:240px;overflow-y:auto;box-shadow:0 8px 24px rgba(0,0,0,0.8);
}
.tl-hlt-root .ht-ac-item{display:flex;gap:10px;padding:4px 9px;cursor:pointer;border-bottom:1px solid #1b2028}
.tl-hlt-root .ht-ac-item:hover,.tl-hlt-root .ht-ac-item.is-sel{background:#2a220c}
.tl-hlt-root .ht-ac-code{color:var(--ht-amber);font-weight:700;min-width:96px}
.tl-hlt-root .ht-ac-desc{color:#d0d8e2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tl-hlt-root .ht-ac-tag{margin-left:auto;color:var(--ht-muted);font-size:10.5px}

/* Panel Workspace Grid */
.tl-hlt-root .ht-grid{
  display:grid;gap:2px;background:#252a32;min-height:0;overflow:hidden;position:relative;
}
.tl-hlt-root .ht-grid[data-layout="1"]{grid-template-columns:1fr;grid-template-rows:1fr}
.tl-hlt-root .ht-grid[data-layout="2"]{grid-template-columns:1fr 1fr;grid-template-rows:1fr}
.tl-hlt-root .ht-grid[data-layout="3"]{grid-template-columns:1.25fr 1fr;grid-template-rows:1fr 1fr}
.tl-hlt-root .ht-grid[data-layout="3"] .ht-panel[data-slot="0"]{grid-row:1 / span 2}
.tl-hlt-root .ht-grid[data-layout="4"]{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.tl-hlt-root .ht-grid[data-layout="5"]{grid-template-columns:1fr 1fr 1fr;grid-template-rows:1.25fr 1fr}
.tl-hlt-root .ht-grid[data-layout="5"] .ht-panel[data-slot="0"]{grid-column:1 / span 3}
.tl-hlt-root .ht-grid[data-layout="6"]{grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr}
.tl-hlt-root .ht-grid[data-layout="7"]{display:block;background:#080a0d;overflow:hidden}
.tl-hlt-root .ht-grid.is-max .ht-panel{display:none!important}
.tl-hlt-root .ht-grid.is-max .ht-panel.is-maximized{
  display:flex!important;grid-column:1 / -1!important;grid-row:1 / -1!important;
  position:static!important;width:100%!important;height:100%!important;
}

/* Individual Panel Chrome */
.tl-hlt-root .ht-panel{
  background:var(--ht-bg);display:flex;flex-direction:column;min-width:0;min-height:0;
  overflow:hidden;border:1px solid #20252d;position:relative;
}
.tl-hlt-root .ht-panel.is-active{border-color:var(--ht-amber)}
.tl-hlt-root .ht-grid[data-layout="7"] .ht-panel{
  position:absolute;box-shadow:0 10px 28px rgba(0,0,0,0.75);border:1px solid #48505c;
}
.tl-hlt-root .ht-grid[data-layout="7"] .ht-panel.is-active{border-color:var(--ht-amber);z-index:20}
.tl-hlt-root .ht-phead{
  display:flex;align-items:center;gap:5px;padding:2px 5px;background:var(--ht-panel-hd);
  border-bottom:1px solid #16191f;min-height:22px;flex-shrink:0;
}
.tl-hlt-root .ht-panel.is-active .ht-phead{background:var(--ht-panel-hd-act)}
.tl-hlt-root .ht-grid[data-layout="7"] .ht-phead{cursor:move}
.tl-hlt-root .ht-link{
  width:16px;height:16px;font-size:10.5px;font-weight:700;border:1px solid #596270;
  display:inline-flex;align-items:center;justify-content:center;color:#9da7b5;flex-shrink:0;
}
.tl-hlt-root .ht-link[data-link="A"]{background:#f2d236;color:#000;border-color:#f2d236}
.tl-hlt-root .ht-link[data-link="B"]{background:#52a5ff;color:#000;border-color:#52a5ff}
.tl-hlt-root .ht-link[data-link="C"]{background:#5ce0a8;color:#000;border-color:#5ce0a8}
.tl-hlt-root .ht-ptitle{color:#fff;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:44%}
.tl-hlt-root .ht-fselect{
  background:transparent;border:0;color:var(--ht-amber);font-weight:600;max-width:52%;
  min-width:0;outline:none;cursor:pointer;padding:0 2px;
}
.tl-hlt-root .ht-fselect option,.tl-hlt-root .ht-fselect optgroup{background:#0f1217;color:#eef2f7}
.tl-hlt-root .ht-pmax{margin-left:auto;color:#b8c2cf;font-size:10.5px;font-weight:700;padding:1px 5px;flex-shrink:0}
.tl-hlt-root .ht-pmax:hover{background:#434c59;color:#fff}
.tl-hlt-root .ht-resize-handle{
  position:absolute;right:0;bottom:0;width:12px;height:12px;cursor:nwse-resize;
  background:linear-gradient(135deg,transparent 50%,var(--ht-amber) 50%);opacity:.6;z-index:5;
}

/* Red Subheader + Security Ticker Strip */
.tl-hlt-root .ht-sub{
  display:flex;align-items:center;gap:6px;padding:2px 6px;background:var(--ht-redbar);
  color:#fff;min-height:21px;white-space:nowrap;overflow:hidden;flex-shrink:0;
}
.tl-hlt-root .ht-sub-code{color:#ffdf88;font-weight:700}
.tl-hlt-root .ht-sub-meta{margin-left:auto;color:#f5d5cf;font-size:11px;display:flex;align-items:center;gap:6px}
.tl-hlt-root .ht-sub-btn{background:rgba(0,0,0,0.32);color:#fff;padding:1px 6px;font-size:11px;font-weight:600}
.tl-hlt-root .ht-sub-btn:hover{background:rgba(0,0,0,0.58)}
.tl-hlt-root .ht-sub-btn.is-on{background:var(--ht-amber);color:#000}

.tl-hlt-root .ht-strip{
  display:flex;align-items:center;gap:10px;padding:2px 6px;background:#080a0d;
  border-bottom:1px solid #222730;white-space:nowrap;overflow-x:auto;scrollbar-width:none;flex-shrink:0;font-size:11px;
}
.tl-hlt-root .ht-strip b{color:#fff;font-weight:700}
.tl-hlt-root .ht-strip .ht-k{color:var(--ht-amber)}

/* Panel Body, Tables, KPIs, Charts */
.tl-hlt-root .ht-body{
  flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;position:relative;
  scrollbar-width:thin;scrollbar-color:#353d48 #090b0f;
}
.tl-hlt-root .ht-pad{padding:6px 8px}
.tl-hlt-root .ht-up{color:var(--ht-up)}
.tl-hlt-root .ht-dn{color:var(--ht-dn)}
.tl-hlt-root .ht-amber{color:var(--ht-amber)}
.tl-hlt-root .ht-muted{color:var(--ht-muted)}
.tl-hlt-root .ht-white{color:#fff}
.tl-hlt-root .ht-blue{color:var(--ht-blue)}

.tl-hlt-root .ht-tbl{width:100%;border-collapse:collapse;table-layout:auto}
.tl-hlt-root .ht-tbl th{
  position:sticky;top:0;z-index:2;background:var(--ht-th);color:#d7e0eb;font-weight:600;
  text-align:right;padding:3px 6px;border-bottom:1px solid #2b3547;white-space:nowrap;cursor:pointer;
}
.tl-hlt-root .ht-tbl th.l,.tl-hlt-root .ht-tbl td.l{text-align:left}
.tl-hlt-root .ht-tbl td{padding:2.5px 6px;text-align:right;white-space:nowrap;border-bottom:1px solid #14181f}
.tl-hlt-root .ht-tbl tbody tr:nth-child(even){background:var(--ht-row-alt)}
.tl-hlt-root .ht-tbl tbody tr.ht-click{cursor:pointer}
.tl-hlt-root .ht-tbl tbody tr.ht-click:hover{background:#222933}
.tl-hlt-root .ht-tbl tbody tr.is-sel{background:var(--ht-select)!important}
.tl-hlt-root .ht-venue{color:var(--ht-muted);font-size:10px;margin-left:4px;font-weight:600}
.tl-hlt-root .ht-flash-u{animation:ht-fu .6s}
.tl-hlt-root .ht-flash-d{animation:ht-fd .6s}
@keyframes ht-fu{0%{background:rgba(92,224,168,0.38)}100%{background:transparent}}
@keyframes ht-fd{0%{background:rgba(255,86,74,0.38)}100%{background:transparent}}

.tl-hlt-root .ht-sec-hd{
  background:var(--ht-th);color:var(--ht-amber);font-weight:700;padding:3px 7px;
  border-top:1px solid #263145;border-bottom:1px solid #263145;display:flex;justify-content:space-between;
}
.tl-hlt-root .ht-kv{display:grid;grid-template-columns:minmax(120px,1fr) auto;gap:2px 12px;padding:4px 8px}
.tl-hlt-root .ht-kv-k{color:var(--ht-amber)}
.tl-hlt-root .ht-kv-v{color:#fff;text-align:right;font-weight:600}
.tl-hlt-root .ht-kpi-bar{
  display:flex;flex-wrap:wrap;gap:6px 14px;padding:5px 8px;background:#0a0d12;border-bottom:1px solid #1f252e;flex-shrink:0;
}
.tl-hlt-root .ht-kpi{display:flex;flex-direction:column}
.tl-hlt-root .ht-kpi span{font-size:10px;color:var(--ht-amber);letter-spacing:.03em}
.tl-hlt-root .ht-kpi b{font-size:13px;color:#fff}

.tl-hlt-root .ht-ctrl{
  display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:4px 6px;background:#0b0e13;
  border-bottom:1px solid #1e242d;flex-shrink:0;
}
.tl-hlt-root .ht-pill{background:#1b2029;color:#cdd6e0;padding:2px 7px;font-weight:600;border:1px solid #2d3542}
.tl-hlt-root .ht-pill:hover{background:#2a3240;color:#fff}
.tl-hlt-root .ht-pill.is-on{background:var(--ht-amber);color:#000;border-color:var(--ht-amber)}
.tl-hlt-root .ht-in{
  background:#11161d;border:1px solid #353f4d;color:#fff;padding:2px 6px;outline:none;min-width:90px;
}
.tl-hlt-root .ht-in:focus{border-color:var(--ht-amber)}
.tl-hlt-root .ht-go-sm{background:#228b45;color:#fff;font-weight:700;padding:2px 8px}

.tl-hlt-root .ht-cv-wrap{flex:1;min-height:130px;position:relative;width:100%}
.tl-hlt-root .ht-cv-wrap canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tl-hlt-root .ht-cv-fixed{height:155px;min-height:135px;position:relative;width:100%;flex-shrink:0}
.tl-hlt-root .ht-cv-fixed canvas{position:absolute;inset:0;width:100%;height:100%;display:block}

/* Split layout helpers (BOOK, MOST, THEME, etc.) */
.tl-hlt-root .ht-split2{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#202630;flex:1;min-height:0}
.tl-hlt-root .ht-split2 > div{background:#000;min-width:0;min-height:0;overflow:auto;display:flex;flex-direction:column}

/* Order Book depth bars */
.tl-hlt-root .ht-ob-row{display:grid;grid-template-columns:1fr 66px 66px 1fr;gap:6px;padding:1.5px 6px;font-size:11.5px;border-bottom:1px solid #10141a;position:relative}
.tl-hlt-root .ht-ob-bid{background-repeat:no-repeat;background-position:right center;text-align:right;padding-right:4px}
.tl-hlt-root .ht-ob-ask{background-repeat:no-repeat;background-position:left center;text-align:left;padding-left:4px}
.tl-hlt-root .ht-ob-bpx{text-align:right}
.tl-hlt-root .ht-ob-apx{text-align:left}

/* Treemap (IMAP) */
.tl-hlt-root .ht-imap{flex:1;position:relative;min-height:160px;overflow:hidden;background:#080a0d}
.tl-hlt-root .ht-tile{
  position:absolute;border:1px solid #000;display:flex;flex-direction:column;
  align-items:center;justify-content:center;overflow:hidden;padding:2px;cursor:pointer;text-align:center;
}
.tl-hlt-root .ht-tile:hover{outline:1px solid #fff;z-index:3}
.tl-hlt-root .ht-tile b{color:#fff;font-size:11.5px;line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,0.75)}
.tl-hlt-root .ht-tile span{color:#f0f4f8;font-size:10.5px;line-height:1.15;text-shadow:0 1px 2px rgba(0,0,0,0.75)}

/* Heatmap cells (SEAG, CORR) */
.tl-hlt-root .ht-hm{font-weight:600;text-align:right;padding:3px 5px}

/* Chat Panel */
.tl-hlt-root .ht-chat-log{flex:1;overflow-y:auto;padding:6px 8px;display:flex;flex-direction:column;gap:4px}
.tl-hlt-root .ht-chat-msg{line-height:1.38;word-break:break-word;user-select:text}
.tl-hlt-root .ht-chat-tag{background:#1d2838;color:var(--ht-amber);padding:0 4px;cursor:pointer;font-weight:700}
.tl-hlt-root .ht-chat-tag:hover{background:#2d3d54}

/* PDF Settings Overlay Drawer */
.tl-hlt-root .ht-drawer-bg{
  position:absolute;inset:0;background:rgba(0,0,0,0.72);z-index:80;display:flex;justify-content:flex-end;
}
.tl-hlt-root .ht-drawer{
  width:min(460px,96vw);height:100%;background:#0b0e13;border-left:2px solid var(--ht-amber);
  display:flex;flex-direction:column;overflow:hidden;
}
.tl-hlt-root .ht-drawer-body{flex:1;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:12px}
.tl-hlt-root .ht-drawer h3{margin:0 0 6px;font-size:11.5px;color:var(--ht-amber);letter-spacing:.04em;text-transform:uppercase;border-bottom:1px solid #242b35;padding-bottom:3px}
.tl-hlt-root .ht-lay-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
.tl-hlt-root .ht-lay-card{border:1px solid #2e3642;padding:6px 8px;text-align:left;background:#11151c;display:flex;flex-direction:column;gap:2px}
.tl-hlt-root .ht-lay-card:hover{border-color:#8894a4}
.tl-hlt-root .ht-lay-card.is-on{border-color:var(--ht-amber);background:#241c0a}

/* Bottom Scrolling Ticker Tape + Status Footer */
.tl-hlt-root .ht-tape{
  background:#07090c;border-top:1px solid var(--ht-ln);overflow:hidden;white-space:nowrap;
  padding:2.5px 0;font-size:11.5px;
}
.tl-hlt-root .ht-tape-inner{display:inline-flex;gap:18px;animation:ht-marquee 65s linear infinite}
.tl-hlt-root .ht-tape:hover .ht-tape-inner{animation-play-state:paused}
@keyframes ht-marquee{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
.tl-hlt-root .ht-tape-item{display:inline-flex;gap:5px;cursor:pointer}
.tl-hlt-root .ht-tape-item:hover{background:#1c222c}

.tl-hlt-root .ht-foot{
  display:flex;align-items:center;gap:14px;padding:2.5px 8px;background:#0d1015;
  border-top:1px solid #222730;font-size:11px;color:var(--ht-muted);white-space:nowrap;overflow-x:auto;scrollbar-width:none;
}
.tl-hlt-root .ht-dot{display:inline-block;width:7px;height:7px;background:var(--ht-up);margin-right:5px}
.tl-hlt-root .ht-dot.is-off{background:var(--ht-dn)}
.tl-hlt-root .ht-foot-right{margin-left:auto}

/* Mobile Responsive Polish (<= 820px) */
@media (max-width:820px){
  .tl-hlt-root .ht-grid{grid-template-columns:1fr!important;grid-template-rows:1fr!important}
  .tl-hlt-root .ht-panel{display:none!important}
  .tl-hlt-root .ht-panel.is-active{display:flex!important;grid-column:1!important;grid-row:1!important;position:static!important;width:100%!important;height:100%!important}
  .tl-hlt-root .ht-split2{grid-template-columns:1fr}
  .tl-hlt-root .ht-top1,.tl-hlt-root .ht-top2{padding:4px 5px}
  .tl-hlt-root .ht-foot-right{display:none}
}
`;

/* ----------------- Formatting & Math Helpers ----------------- */

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fmtPx(p) {
  const n = Number(p);
  if (!Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 10000) return n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (a >= 1000) return n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (a >= 100) return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (a >= 1) return n.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 4 });
  if (a >= 0.01) return n.toFixed(5);
  return n.toFixed(6);
}

function fmtCompact(v, prefix = "") {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1e12) return `${sign}${prefix}${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${sign}${prefix}${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}${prefix}${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sign}${prefix}${(a / 1e3).toFixed(a >= 1e5 ? 0 : 1)}K`;
  return `${sign}${prefix}${a.toFixed(a >= 10 ? 1 : 2)}`;
}

function fmtPct(v, digits = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(digits)}%`;
}

function fmtFund(rate1h) {
  const n = Number(rate1h);
  if (!Number.isFinite(n)) return "—";
  const pct = n * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(4)}%`;
}

function fmtTime(ms) {
  const d = new Date(ms || Date.now());
  return d.toTimeString().slice(0, 8);
}

function fmtDateShort(ms) {
  const d = new Date(ms || Date.now());
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = MONTHS_SHORT[d.getUTCMonth()] || "JAN";
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}${mm}${yy}`;
}

function parseShorthandNum(raw) {
  const s = String(raw || "").trim().toUpperCase().replace(/[$,%\s]/g, "");
  const m = s.match(/^(-?\d+(?:\.\d+)?)([KMBT])?$/);
  if (!m) return NaN;
  const base = Number(m[1]);
  const mult = m[2] === "K" ? 1e3 : m[2] === "M" ? 1e6 : m[2] === "B" ? 1e9 : m[2] === "T" ? 1e12 : 1;
  return base * mult;
}

function shortAddr(addr) {
  const s = String(addr || "");
  return s.length > 12 ? `${s.slice(0, 6)}..${s.slice(-4)}` : s;
}

function clsSign(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return "";
  return n > 0 ? "ht-up" : "ht-dn";
}

function dailyReturns(bars) {
  const out = [];
  for (let i = 1; i < bars.length; i++) {
    const p0 = bars[i - 1].close;
    const p1 = bars[i].close;
    if (p0 > 0 && p1 > 0) {
      out.push({ t: bars[i].t, day: new Date(bars[i].t).toISOString().slice(0, 10), r: (p1 - p0) / p0 });
    }
  }
  return out;
}

function rollingVolSeries(bars, window) {
  const rets = dailyReturns(bars);
  const out = [];
  const ann = Math.sqrt(365) * 100;
  for (let i = window - 1; i < rets.length; i++) {
    let mean = 0;
    for (let j = i - window + 1; j <= i; j++) mean += rets[j].r;
    mean /= window;
    let sq = 0;
    for (let j = i - window + 1; j <= i; j++) {
      const d = rets[j].r - mean;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / Math.max(1, window - 1));
    out.push({ t: rets[i].t, v: sd * ann });
  }
  return out;
}

function computeBetaStats(assetBars, benchBars, days = 90) {
  const aR = dailyReturns(assetBars);
  const bMap = new Map(dailyReturns(benchBars).map((x) => [x.day, x.r]));
  const pairs = [];
  for (const x of aR) {
    if (bMap.has(x.day)) pairs.push({ x: bMap.get(x.day), y: x.r, day: x.day });
  }
  const slice = pairs.slice(-days);
  const n = slice.length;
  if (n < 5) return { n, beta: 0, corr: 0, r2: 0, alpha: 0, pairs: slice };
  let mx = 0;
  let my = 0;
  for (const p of slice) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (const p of slice) {
    const dx = p.x - mx;
    const dy = p.y - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  }
  const beta = vx > 0 ? cov / vx : 0;
  const corr = vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : 0;
  const alpha = my - beta * mx;
  return { n, beta, corr, r2: corr * corr, alpha, pairs: slice };
}

function computePearson(barsA, barsB, days = 90) {
  const s = computeBetaStats(barsA, barsB, days);
  return s.n >= 5 ? s.corr : null;
}

/* Squarified Treemap Layout */
function layoutSquarified(items, x, y, w, h) {
  const out = [];
  if (!items.length || w <= 0 || h <= 0) return out;
  const total = items.reduce((acc, it) => acc + Math.max(1e-6, it.weight), 0);
  if (total <= 0) return out;
  const scaled = items.map((it) => ({ ...it, area: (Math.max(1e-6, it.weight) / total) * w * h }));

  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;

  function worstRatio(row, side) {
    if (!row.length || side <= 0) return Infinity;
    const sum = row.reduce((a, b) => a + b.area, 0);
    const maxA = Math.max(...row.map((r) => r.area));
    const minA = Math.min(...row.map((r) => r.area));
    const s2 = side * side;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * Math.max(1e-9, minA)));
  }

  function commitRow(row) {
    const sum = row.reduce((a, b) => a + b.area, 0);
    if (rw >= rh) {
      const colW = sum / Math.max(1e-6, rh);
      let cy = ry;
      for (const item of row) {
        const ih = item.area / Math.max(1e-6, colW);
        out.push({ ...item, x: rx, y: cy, w: colW, h: ih });
        cy += ih;
      }
      rx += colW;
      rw = Math.max(0, rw - colW);
    } else {
      const rowH = sum / Math.max(1e-6, rw);
      let cx = rx;
      for (const item of row) {
        const iw = item.area / Math.max(1e-6, rowH);
        out.push({ ...item, x: cx, y: ry, w: iw, h: rowH });
        cx += iw;
      }
      ry += rowH;
      rh = Math.max(0, rh - rowH);
    }
  }

  let row = [];
  for (const item of scaled) {
    const side = Math.min(rw, rh);
    if (!row.length) {
      row.push(item);
    } else if (worstRatio([...row, item], side) <= worstRatio(row, side)) {
      row.push(item);
    } else {
      commitRow(row);
      row = [item];
    }
  }
  if (row.length) commitRow(row);
  return out;
}

/* ----------------- Canvas2D HiDPI Renderers ----------------- */

function setupCanvas(canvas) {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(60, Math.floor(rect.width));
  const h = Math.max(60, Math.floor(rect.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

function getColorsFromRoot(root) {
  const cs = getComputedStyle(root);
  return {
    up: cs.getPropertyValue("--ht-up").trim() || "#5ce0a8",
    dn: cs.getPropertyValue("--ht-dn").trim() || "#ff564a",
    amber: cs.getPropertyValue("--ht-amber").trim() || "#ffa028",
    blue: cs.getPropertyValue("--ht-blue").trim() || "#52a5ff",
    teal: cs.getPropertyValue("--ht-teal").trim() || "#44c4a1",
    muted: cs.getPropertyValue("--ht-muted").trim() || "#8b95a3",
  };
}

function drawPriceChart(canvas, root, bars, opts = {}) {
  const g = setupCanvas(canvas);
  if (!g || !bars.length) return;
  const { c, w, h } = g;
  const col = getColorsFromRoot(root);
  const studies = opts.studies || {};
  const mode = opts.mode || "BARS";
  const showRsi = Boolean(studies.RSI);
  const padL = 8;
  const padR = 62;
  const padT = 18;
  const padB = 18;
  const rsiH = showRsi ? Math.min(54, Math.floor(h * 0.24)) : 0;
  const volH = Math.min(40, Math.floor((h - rsiH) * 0.2));
  const mainH = Math.max(40, h - padT - padB - volH - rsiH - (showRsi ? 6 : 2));
  const plotW = Math.max(20, w - padL - padR);

  const n = bars.length;
  const closes = bars.map((b) => b.close);
  const ta = opts.ta;
  const ma20 = studies.MA && ta ? ta.sma(closes, 20) : null;
  const ma50 = studies.MA && ta ? ta.sma(closes, 50) : null;
  const bollMid = studies.BOLL && ta ? ta.sma(closes, 20) : null;
  const bollSd = studies.BOLL && ta ? ta.stdev(closes, 20) : null;
  const rsiVals = showRsi && ta ? ta.rsi(closes, 14) : null;

  let lo = Infinity;
  let hi = -Infinity;
  let maxVol = 0;
  for (let i = 0; i < n; i++) {
    lo = Math.min(lo, bars[i].low);
    hi = Math.max(hi, bars[i].high);
    maxVol = Math.max(maxVol, bars[i].vol || 0);
    if (bollMid && bollMid[i] != null && bollSd && bollSd[i] != null) {
      hi = Math.max(hi, bollMid[i] + 2 * bollSd[i]);
      lo = Math.min(lo, bollMid[i] - 2 * bollSd[i]);
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return;
  if (hi <= lo) {
    hi += Math.max(1e-6, Math.abs(hi) * 0.01);
    lo -= Math.max(1e-6, Math.abs(lo) * 0.01);
  }
  const padRng = (hi - lo) * 0.06;
  hi += padRng;
  lo -= padRng;

  const xOf = (i) => padL + ((i + 0.5) / n) * plotW;
  const yOf = (v) => padT + ((hi - v) / (hi - lo)) * mainH;

  // Gridlines
  c.strokeStyle = "#19202a";
  c.lineWidth = 1;
  c.font = `10px ${FONT_MONO}`;
  c.fillStyle = col.amber;
  for (let s = 0; s <= 4; s++) {
    const val = lo + ((hi - lo) * s) / 4;
    const yy = Math.round(yOf(val)) + 0.5;
    c.beginPath();
    c.moveTo(padL, yy);
    c.lineTo(padL + plotW, yy);
    c.stroke();
    c.fillText(fmtPx(val), padL + plotW + 4, yy + 3);
  }

  // Bollinger Bands
  if (bollMid && bollSd) {
    const drawBand = (mult, stroke) => {
      c.strokeStyle = stroke;
      c.lineWidth = 1;
      c.beginPath();
      let started = false;
      for (let i = 0; i < n; i++) {
        if (bollMid[i] == null || bollSd[i] == null) continue;
        const x = xOf(i);
        const y = yOf(bollMid[i] + mult * bollSd[i]);
        if (!started) { c.moveTo(x, y); started = true; } else c.lineTo(x, y);
      }
      c.stroke();
    };
    drawBand(2, "rgba(82,165,255,0.65)");
    drawBand(0, "rgba(255,160,40,0.65)");
    drawBand(-2, "rgba(82,165,255,0.65)");
  }

  // Candles or Line
  const stepW = plotW / Math.max(1, n);
  const bodyW = Math.max(1, Math.min(8, Math.floor(stepW * 0.68)));
  if (mode === "LINE") {
    c.strokeStyle = col.amber;
    c.lineWidth = 1.6;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOf(i);
      const y = yOf(bars[i].close);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  } else {
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const up = b.close >= b.open;
      const fill = up ? col.up : col.dn;
      const x = Math.round(xOf(i));
      const yh = yOf(b.high);
      const yl = yOf(b.low);
      const yo = yOf(b.open);
      const yc = yOf(b.close);
      c.strokeStyle = fill;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x + 0.5, yh);
      c.lineTo(x + 0.5, yl);
      c.stroke();
      c.fillStyle = fill;
      const top = Math.min(yo, yc);
      const bh = Math.max(1, Math.abs(yc - yo));
      c.fillRect(Math.round(x - bodyW / 2), Math.round(top), bodyW, Math.round(bh));
    }
  }

  // MA20 / MA50 overlays
  const drawSeries = (arr, color) => {
    if (!arr) return;
    c.strokeStyle = color;
    c.lineWidth = 1.2;
    c.beginPath();
    let started = false;
    for (let i = 0; i < n; i++) {
      if (arr[i] == null) continue;
      const x = xOf(i);
      const y = yOf(arr[i]);
      if (!started) { c.moveTo(x, y); started = true; } else c.lineTo(x, y);
    }
    c.stroke();
  };
  drawSeries(ma20, col.blue);
  drawSeries(ma50, col.amber);

  // Dashed current price line + amber price badge
  const last = bars[n - 1];
  const yLast = yOf(last.close);
  c.save();
  c.setLineDash([4, 3]);
  c.strokeStyle = col.amber;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(padL, yLast);
  c.lineTo(padL + plotW, yLast);
  c.stroke();
  c.restore();
  c.fillStyle = col.amber;
  c.fillRect(padL + plotW + 1, Math.max(padT, Math.min(padT + mainH - 13, yLast - 7)), padR - 3, 14);
  c.fillStyle = "#000";
  c.font = `700 10px ${FONT_MONO}`;
  c.fillText(fmtPx(last.close), padL + plotW + 4, Math.max(padT + 10, Math.min(padT + mainH - 3, yLast + 3)));

  // Volume histogram
  const volTop = padT + mainH + 3;
  if (maxVol > 0) {
    for (let i = 0; i < n; i++) {
      const b = bars[i];
      const vh = Math.max(1, ((b.vol || 0) / maxVol) * (volH - 4));
      c.fillStyle = b.close >= b.open ? col.up : col.dn;
      c.globalAlpha = 0.72;
      c.fillRect(Math.round(xOf(i) - bodyW / 2), Math.round(volTop + volH - vh), bodyW, Math.round(vh));
    }
    c.globalAlpha = 1;
    c.fillStyle = col.amber;
    c.font = `9.5px ${FONT_MONO}`;
    c.fillText(fmtCompact(last.vol || 0), padL + plotW + 4, volTop + 12);
    c.fillStyle = col.muted;
    c.fillText("VOL", padL + plotW + 4, volTop + 23);
  }

  // RSI sub-pane
  if (showRsi && rsiVals) {
    const rTop = volTop + volH + 4;
    c.strokeStyle = "#26303d";
    c.strokeRect(padL, rTop, plotW, rsiH);
    const yR = (v) => rTop + ((100 - v) / 100) * rsiH;
    c.save();
    c.setLineDash([2, 3]);
    c.strokeStyle = "#3a4554";
    [30, 70].forEach((lvl) => {
      c.beginPath();
      c.moveTo(padL, yR(lvl));
      c.lineTo(padL + plotW, yR(lvl));
      c.stroke();
    });
    c.restore();
    c.strokeStyle = "#c084fc";
    c.lineWidth = 1.2;
    c.beginPath();
    let st = false;
    let lastRsi = null;
    for (let i = 0; i < n; i++) {
      if (rsiVals[i] == null) continue;
      lastRsi = rsiVals[i];
      const x = xOf(i);
      const y = yR(rsiVals[i]);
      if (!st) { c.moveTo(x, y); st = true; } else c.lineTo(x, y);
    }
    c.stroke();
    c.fillStyle = "#c084fc";
    c.font = `9.5px ${FONT_MONO}`;
    c.fillText(`RSI ${lastRsi != null ? lastRsi.toFixed(1) : "—"}`, padL + plotW + 4, rTop + 12);
  }

  // Time labels along bottom
  c.fillStyle = col.amber;
  c.font = `9.5px ${FONT_MONO}`;
  const ticks = 4;
  for (let t = 0; t < ticks; t++) {
    const idx = Math.min(n - 1, Math.floor((t / (ticks - 1)) * (n - 1)));
    const d = new Date(bars[idx].t);
    const lbl = opts.intraday
      ? `${String(d.getUTCDate()).padStart(2, "0")}${MONTHS_SHORT[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`
      : fmtDateShort(bars[idx].t);
    const tx = Math.max(padL, Math.min(padL + plotW - 58, xOf(idx) - 24));
    c.fillText(lbl, tx, h - 4);
  }

  // Hover or latest OHLCV header inside canvas
  const hiIdx = opts.hoverIdx != null && opts.hoverIdx >= 0 && opts.hoverIdx < n ? opts.hoverIdx : n - 1;
  const hb = bars[hiIdx];
  if (opts.hoverIdx != null && opts.hoverIdx >= 0 && opts.hoverIdx < n) {
    const hx = Math.round(xOf(hiIdx)) + 0.5;
    c.strokeStyle = "rgba(255,255,255,0.28)";
    c.beginPath();
    c.moveTo(hx, padT);
    c.lineTo(hx, h - padB);
    c.stroke();
  }
  const chg = hb.open > 0 ? ((hb.close - hb.open) / hb.open) * 100 : 0;
  c.font = `10.5px ${FONT_MONO}`;
  c.fillStyle = col.amber;
  const dtStr = `${fmtDateShort(hb.t)} ${new Date(hb.t).toISOString().slice(11, 16)}`;
  const txt = `${dtStr}  O ${fmtPx(hb.open)}  H ${fmtPx(hb.high)}  L ${fmtPx(hb.low)}  C ${fmtPx(hb.close)}`;
  c.fillText(txt, padL, 12);
  c.fillStyle = chg >= 0 ? col.up : col.dn;
  c.fillText(` ${fmtPct(chg)}`, padL + c.measureText(txt).width + 4, 12);
}

function drawMultiLineChart(canvas, root, seriesList, opts = {}) {
  const g = setupCanvas(canvas);
  if (!g) return;
  const { c, w, h } = g;
  const col = getColorsFromRoot(root);
  const valid = (seriesList || []).filter((s) => Array.isArray(s.points) && s.points.length >= 2);
  if (!valid.length) return;

  const padL = 8;
  const padR = opts.padR || 58;
  const padT = 14;
  const padB = 18;
  const plotW = Math.max(20, w - padL - padR);
  const plotH = Math.max(30, h - padT - padB);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of valid) {
    for (const p of s.points) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (opts.zeroLine) {
    minY = Math.min(minY, 0);
    maxY = Math.max(maxY, 0);
  }
  if (maxX <= minX) maxX = minX + 1;
  if (maxY <= minY) { maxY += 1; minY -= 1; }
  const padY = (maxY - minY) * 0.08;
  maxY += padY;
  minY -= padY;

  const xOf = (x) => padL + ((x - minX) / (maxX - minX)) * plotW;
  const yOf = (y) => padT + ((maxY - y) / (maxY - minY)) * plotH;

  // Grid
  c.strokeStyle = "#19202a";
  c.lineWidth = 1;
  c.font = `9.5px ${FONT_MONO}`;
  for (let i = 0; i <= 3; i++) {
    const val = minY + ((maxY - minY) * i) / 3;
    const yy = Math.round(yOf(val)) + 0.5;
    c.beginPath();
    c.moveTo(padL, yy);
    c.lineTo(padL + plotW, yy);
    c.stroke();
    if (!opts.rightTags) {
      c.fillStyle = col.muted;
      c.fillText(opts.fmtY ? opts.fmtY(val) : val.toFixed(1), padL + plotW + 4, yy + 3);
    }
  }
  if (opts.zeroLine) {
    const y0 = Math.round(yOf(0)) + 0.5;
    c.strokeStyle = "#48525f";
    c.beginPath();
    c.moveTo(padL, y0);
    c.lineTo(padL + plotW, y0);
    c.stroke();
  }

  for (const s of valid) {
    if (s.fill) {
      c.fillStyle = s.fill;
      c.beginPath();
      c.moveTo(xOf(s.points[0].x), padT + plotH);
      for (const p of s.points) c.lineTo(xOf(p.x), yOf(p.y));
      c.lineTo(xOf(s.points[s.points.length - 1].x), padT + plotH);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = s.color || col.amber;
    c.lineWidth = s.width || 1.5;
    c.beginPath();
    s.points.forEach((p, idx) => {
      const xx = xOf(p.x);
      const yy = yOf(p.y);
      if (idx === 0) c.moveTo(xx, yy);
      else c.lineTo(xx, yy);
    });
    c.stroke();
  }

  if (opts.rightTags) {
    const placed = [];
    for (const s of valid) {
      const last = s.points[s.points.length - 1];
      let yy = yOf(last.y);
      for (const py of placed) {
        if (Math.abs(yy - py) < 14) yy = py + 14;
      }
      yy = Math.max(padT + 8, Math.min(padT + plotH - 4, yy));
      placed.push(yy);
      c.fillStyle = s.color || col.amber;
      c.fillRect(padL + plotW + 2, yy - 7, padR - 4, 13);
      c.fillStyle = "#000";
      c.font = `700 9.5px ${FONT_MONO}`;
      c.fillText(String(s.tag || s.label || "").slice(0, 8), padL + plotW + 5, yy + 3);
    }
  }

  // X labels
  if (opts.xLabels) {
    c.fillStyle = col.amber;
    c.font = `9.5px ${FONT_MONO}`;
    for (const xl of opts.xLabels) {
      const xx = Math.max(padL, Math.min(padL + plotW - 32, xOf(xl.x) - 10));
      c.fillText(xl.label, xx, h - 4);
    }
  } else if (opts.isDate !== false) {
    c.fillStyle = col.amber;
    c.font = `9.5px ${FONT_MONO}`;
    const d1 = fmtDateShort(minX);
    const dm = fmtDateShort((minX + maxX) / 2);
    const d2 = fmtDateShort(maxX);
    c.fillText(d1, padL, h - 4);
    c.fillText(dm, padL + plotW / 2 - 20, h - 4);
    c.fillText(d2, padL + plotW - 42, h - 4);
  }
}

function drawScatterBeta(canvas, root, stats, assetLabel, benchLabel) {
  const g = setupCanvas(canvas);
  if (!g || !stats || !stats.pairs.length) return;
  const { c, w, h } = g;
  const col = getColorsFromRoot(root);
  const padL = 14;
  const padR = 46;
  const padT = 16;
  const padB = 20;
  const plotW = Math.max(30, w - padL - padR);
  const plotH = Math.max(30, h - padT - padB);

  let maxAbsX = 0.03;
  let maxAbsY = 0.03;
  for (const p of stats.pairs) {
    maxAbsX = Math.max(maxAbsX, Math.abs(p.x));
    maxAbsY = Math.max(maxAbsY, Math.abs(p.y));
  }
  maxAbsX *= 1.12;
  maxAbsY *= 1.12;

  const xOf = (x) => padL + ((x + maxAbsX) / (2 * maxAbsX)) * plotW;
  const yOf = (y) => padT + ((maxAbsY - y) / (2 * maxAbsY)) * plotH;

  // Crosshair axes at 0,0
  const x0 = Math.round(xOf(0)) + 0.5;
  const y0 = Math.round(yOf(0)) + 0.5;
  c.strokeStyle = "#3a4452";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(padL, y0);
  c.lineTo(padL + plotW, y0);
  c.moveTo(x0, padT);
  c.lineTo(x0, padT + plotH);
  c.stroke();

  // Best-fit line
  c.strokeStyle = "#ffffff";
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(xOf(-maxAbsX), yOf(stats.alpha + stats.beta * -maxAbsX));
  c.lineTo(xOf(maxAbsX), yOf(stats.alpha + stats.beta * maxAbsX));
  c.stroke();

  // Scatter points
  c.fillStyle = col.blue;
  for (const p of stats.pairs) {
    c.fillRect(Math.round(xOf(p.x) - 2), Math.round(yOf(p.y) - 2), 4, 4);
  }

  // Labels
  c.font = `10px ${FONT_MONO}`;
  c.fillStyle = "#d5dce5";
  c.fillText(`UP: ${assetLabel}`, padL, 11);
  c.fillText(`ACROSS: ${benchLabel}`, padL + plotW - 92, padT + plotH - 5);
  c.fillStyle = col.amber;
  c.fillText("0.0%", padL + plotW + 4, y0 + 3);
  c.fillText(`${(-maxAbsX * 100).toFixed(1)}%`, padL, h - 5);
  c.fillText("0.0%", x0 - 12, h - 5);
  c.fillText(`+${(maxAbsX * 100).toFixed(1)}%`, padL + plotW - 36, h - 5);
}

function drawFundingBars(canvas, root, rows) {
  const g = setupCanvas(canvas);
  if (!g || !rows.length) return;
  const { c, w, h } = g;
  const col = getColorsFromRoot(root);
  const slice = rows.slice(-72);
  const padL = 6;
  const padR = 54;
  const padT = 10;
  const padB = 18;
  const plotW = Math.max(20, w - padL - padR);
  const plotH = Math.max(30, h - padT - padB);

  let minV = 0;
  let maxV = 0;
  for (const r of slice) {
    const v = num(r.fundingRate) * 100;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (maxV === minV) { maxV += 0.002; minV -= 0.002; }
  const yOf = (v) => padT + ((maxV - v) / (maxV - minV)) * plotH;
  const y0 = yOf(0);

  c.strokeStyle = "#3a4452";
  c.beginPath();
  c.moveTo(padL, Math.round(y0) + 0.5);
  c.lineTo(padL + plotW, Math.round(y0) + 0.5);
  c.stroke();

  const bw = Math.max(2, plotW / slice.length - 1);
  for (let i = 0; i < slice.length; i++) {
    const v = num(slice[i].fundingRate) * 100;
    const x = padL + (i / slice.length) * plotW;
    const y = yOf(v);
    c.fillStyle = v >= 0 ? col.up : col.dn;
    c.fillRect(Math.round(x), Math.round(Math.min(y, y0)), Math.max(1, Math.floor(bw)), Math.max(1, Math.abs(y - y0)));
  }

  c.font = `9.5px ${FONT_MONO}`;
  c.fillStyle = col.amber;
  c.fillText(`${maxV >= 0 ? "+" : ""}${maxV.toFixed(4)}%`, padL + plotW + 3, padT + 8);
  c.fillText("0", padL + plotW + 3, y0 + 3);
  if (minV < 0) c.fillText(`${minV.toFixed(4)}%`, padL + plotW + 3, padT + plotH);

  const d0 = fmtDateShort(slice[0].time);
  const dm = fmtDateShort(slice[Math.floor(slice.length / 2)].time);
  const d1 = fmtDateShort(slice[slice.length - 1].time);
  c.fillText(d0, padL, h - 4);
  c.fillText(dm, padL + plotW / 2 - 18, h - 4);
  c.fillText(d1, padL + plotW - 38, h - 4);
}

/* ----------------- Visual Helpers & Universe Classification ----------------- */

function heatColor(pct, maxAbs = 8) {
  const n = Number(pct);
  if (!Number.isFinite(n) || Math.abs(n) < 0.05) return "#1b2028";
  const t = Math.min(1, Math.abs(n) / maxAbs);
  if (n > 0) {
    const r = Math.round(22 + (30 - 22) * t);
    const g = Math.round(58 + (132 - 58) * t);
    const b = Math.round(46 + (86 - 46) * t);
    return `rgb(${r},${g},${b})`;
  }
  const r = Math.round(74 + (168 - 74) * t);
  const g = Math.round(26 + (34 - 26) * t);
  const b = Math.round(26 + (34 - 26) * t);
  return `rgb(${r},${g},${b})`;
}

function corrColor(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "#151920";
  if (Math.abs(n - 1) < 0.001) return "#273245";
  const t = Math.min(1, Math.abs(n));
  if (n >= 0) return `rgba(46,160,110,${(0.15 + t * 0.65).toFixed(2)})`;
  return `rgba(215,62,56,${(0.15 + t * 0.65).toFixed(2)})`;
}

function layoutIconSvg(id) {
  const rects = {
    1: '<rect x="1.5" y="1.5" width="13" height="9" fill="none" stroke="currentColor" stroke-width="1.2"/>',
    2: '<rect x="1.5" y="1.5" width="6" height="9" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="8.5" y="1.5" width="6" height="9" fill="none" stroke="currentColor" stroke-width="1.1"/>',
    3: '<rect x="1.5" y="1.5" width="7" height="9" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="9.5" y="1.5" width="5" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="9.5" y="6.5" width="5" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/>',
    4: '<rect x="1.5" y="1.5" width="6" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="8.5" y="1.5" width="6" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="1.5" y="6.5" width="6" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="8.5" y="6.5" width="6" height="4" fill="none" stroke="currentColor" stroke-width="1.1"/>',
    5: '<rect x="1.5" y="1.5" width="13" height="4.5" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="1.5" y="7" width="3.8" height="3.5" fill="none" stroke="currentColor" stroke-width="1"/><rect x="6.1" y="7" width="3.8" height="3.5" fill="none" stroke="currentColor" stroke-width="1"/><rect x="10.7" y="7" width="3.8" height="3.5" fill="none" stroke="currentColor" stroke-width="1"/>',
    6: '<rect x="1.5" y="1.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/><rect x="6.1" y="1.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/><rect x="10.7" y="1.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/><rect x="1.5" y="6.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/><rect x="6.1" y="6.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/><rect x="10.7" y="6.5" width="3.8" height="4" fill="none" stroke="currentColor" stroke-width="1"/>',
    7: '<rect x="1.5" y="1.5" width="8" height="6" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="6.5" y="4.5" width="8" height="6" fill="#0e1116" stroke="currentColor" stroke-width="1.1"/>',
  };
  return `<svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">${rects[id] || rects[4]}</svg>`;
}

function classifySector(coin, dex, catMap) {
  const raw = String(coin || "");
  if (!dex && !raw.includes(":")) return "CRYPTO";
  const root = raw.includes(":") ? raw.split(":")[1].toUpperCase() : raw.toUpperCase();
  const cat = String(catMap.get(raw) || catMap.get(raw.toLowerCase()) || "").toLowerCase();
  if (cat.includes("preipo") || cat.includes("pre-ipo") || PREIPO_ROOTS.has(root)) return "PRE-IPO";
  if (cat.includes("index") || cat.includes("indices") || INDEX_ROOTS.has(root)) return "INDEX";
  if (cat.includes("commod") || CMDTY_ROOTS.has(root)) return "CMDTY";
  if (cat.includes("fx") || cat.includes("forex") || cat.includes("currenc") || cat.includes("rate") || CURNCY_ROOTS.has(root)) return "CURNCY";
  if (cat.includes("stock") || cat.includes("equit")) return "EQUITY";
  if (cat.includes("crypto")) return "CRYPTO";
  if (CRYPTO_EXTRA_ROOTS.has(root)) return "CRYPTO";
  if (dex.toLowerCase() === "io") return "PRE-IPO";
  if (dex.toLowerCase() === "xyz") return "EQUITY";
  return "CRYPTO";
}

function makeDisplayLabel(coin) {
  const raw = String(coin || "");
  const root = raw.includes(":") ? raw.split(":")[1].toUpperCase() : raw.toUpperCase();
  return DISPLAY_LABEL_OVERRIDES[root] || root;
}

function defaultFreeRects() {
  return [
    { x: 6, y: 6, w: 420, h: 270 },
    { x: 434, y: 6, w: 420, h: 270 },
    { x: 862, y: 6, w: 390, h: 270 },
    { x: 6, y: 284, w: 420, h: 270 },
    { x: 434, y: 284, w: 420, h: 270 },
    { x: 862, y: 284, w: 390, h: 270 },
  ];
}

function buildPanelSelectHtml(activeCode) {
  return CMD_GROUPS.map((grp) => {
    const opts = COMMANDS.filter((c) => c.group === grp)
      .map((c) => `<option value="${c.code}"${c.code === activeCode ? " selected" : ""}>${c.code} ${c.label}</option>`)
      .join("");
    return `<optgroup label="${grp}">${opts}</optgroup>`;
  }).join("");
}

/* ----------------- Main Plugin Entrypoint ----------------- */

export async function mount(container, ctx) {
  if (!container) return () => {};
  if (typeof document === "undefined" || typeof window === "undefined" || typeof container.appendChild !== "function") {
    container.innerHTML = '<div data-hl-terminal="1">HL Terminal</div>';
    return () => {};
  }
  const esc = typeof ctx?.esc === "function"
    ? ctx.esc
    : (v) => String(v == null ? "" : v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

  let destroyed = false;
  const intervals = [];
  const timeouts = [];
  const unsubs = [];
  const addInterval = (fn, ms) => { const id = setInterval(fn, ms); intervals.push(id); return id; };
  const addTimeout = (fn, ms) => { const id = setTimeout(fn, ms); timeouts.push(id); return id; };

  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = HL_CSS;
    document.head.appendChild(st);
  }

  // Load persisted state via TradeLocal local vault bridge
  const savedState = (await Promise.resolve(ctx?.getData?.("hl_terminal_state_v1", null)).catch(() => null)) || {};
  const rectsInit = defaultFreeRects();
  const makeDefaultPanels = (preset = BUILTIN_VIEWS.Default.panels) =>
    Array.from({ length: 6 }, (_, i) => {
      const p = preset[i] || { func: "HELP", sym: "BTC", link: "" };
      return {
        id: i,
        func: p.func || "HELP",
        sym: p.sym || "BTC",
        link: p.link != null ? p.link : (i < 4 ? "A" : ""),
        tf: p.tf || "15M",
        chartMode: "BARS",
        studies: { MA: false, BOLL: false, RSI: false },
        args: p.args || "",
        subTab: "",
        history: [],
        rect: { ...rectsInit[i] },
        calc: { side: "LONG", entry: "", exit: "", sizeUsd: "10000", lev: "10", feePct: "0.035" },
      };
    });

  const S = {
    airplaneMode: Boolean(ctx?.isAirplaneMode?.()),
    wsLive: false,
    sector: savedState.sector || "CRYPTO",
    layout: Number(savedState.layout) >= 1 && Number(savedState.layout) <= 7 ? Number(savedState.layout) : 6,
    viewName: savedState.viewName || "Default",
    activePanel: 0,
    maximizedPanel: -1,
    pdfOpen: false,
    fullscreen: false,
    look: savedState.look || "terminal",
    zoom: Number(savedState.zoom) || 100,
    textSize: savedState.textSize || "normal",
    colors: savedState.colors || "mintred",
    savedViews: savedState.savedViews && typeof savedState.savedViews === "object" ? savedState.savedViews : {},
    watchlist: Array.isArray(savedState.watchlist) && savedState.watchlist.length ? savedState.watchlist : ["BTC", "ETH", "SOL", "HYPE", "xyz:NVDA", "xyz:GOLD"],
    alerts: Array.isArray(savedState.alerts) ? savedState.alerts : [],
    activeAddress: savedState.activeAddress || HLP_VAULT_ADDR,
    activeVault: savedState.activeVault || HLP_VAULT_ADDR,
    chatNick: savedState.chatNick || "",
    chatRoom: "MAIN",
    chatUnread: 0,
    chatMessages: Array.isArray(savedState.chatMessages) ? savedState.chatMessages.slice(-80) : [
      { ts: Date.now(), room: "MAIN", nick: "SYSTEM", text: "HL Terminal ready. Type $BTC or $ETH to expand live prices. Switch rooms with CHAT ETH or CHAT MAIN.", sys: true },
    ],
    chatVotes: savedState.chatVotes && typeof savedState.chatVotes === "object" ? savedState.chatVotes : {},
    monSort: { col: "vol", dir: -1 },
    eqsQuery: "CHG>5 VOL>10M",
    bigMinUsd: 100000,
    splcSize: 250000,
    topWin: "1D",
    topSort: "PROFIT",
    capTab: "CAP",
    defiTab: "APPS",
    heldCoin: "BTC",
    omonCoin: "BTC",
    newsSrc: "ALL",
    newsQuery: "",
    portShowSubs: false,
    perfWin: "1M",
    vltWin: "1M",
    cmdHistory: [],
    cmdHistIdx: -1,
    acItems: [],
    acIdx: 0,
    panels: makeDefaultPanels(Array.isArray(savedState.panels) && savedState.panels.length === 6 ? savedState.panels : BUILTIN_VIEWS.Default.panels),
    // Live market data
    universe: [],
    byId: new Map(),
    byLabel: new Map(),
    byRoot: new Map(),
    catMap: new Map(),
    books: new Map(),
    trades: new Map(),
    bigTrades: [],
    candles: new Map(),
    fundingHist: new Map(),
    predFundings: new Map(),
    world: new Map(),
    account: new Map(),
    vault: new Map(),
    inFlight: new Map(),
    lastMonRows: [],
  };

  let saveTimer = null;
  function persistState() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = addTimeout(() => {
      if (destroyed) return;
      const snapshot = {
        sector: S.sector,
        layout: S.layout,
        viewName: S.viewName,
        look: S.look,
        zoom: S.zoom,
        textSize: S.textSize,
        colors: S.colors,
        savedViews: S.savedViews,
        watchlist: S.watchlist,
        alerts: S.alerts,
        activeAddress: S.activeAddress,
        activeVault: S.activeVault,
        chatNick: S.chatNick,
        chatMessages: S.chatMessages.slice(-60),
        chatVotes: S.chatVotes,
        panels: S.panels.map((p) => ({ func: p.func, sym: p.sym, link: p.link, tf: p.tf, args: p.args })),
      };
      Promise.resolve(ctx?.setData?.("hl_terminal_state_v1", snapshot)).catch(() => {});
    }, 350);
  }

  let audioCtx = null;
  function playChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.05, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.19);
    } catch {
      /* ignore audio block */
    }
  }

  /* ----------------- Security Lookup & Host Bridges ----------------- */

  function resolveSec(input) {
    const raw = String(input || "").trim();
    if (!raw) return S.byId.get("BTC") || S.universe[0] || null;
    if (S.byId.has(raw)) return S.byId.get(raw);
    const up = raw.toUpperCase();
    const aliased = SYMBOL_ALIASES[up] || up;
    if (S.byId.has(aliased)) return S.byId.get(aliased);
    if (S.byId.has(raw.toLowerCase())) return S.byId.get(raw.toLowerCase());
    // Exact venue:ticker match (case-insensitive)
    for (const item of S.universe) {
      if (item.coin.toUpperCase() === up || item.coin.toUpperCase() === aliased) return item;
    }
    if (S.byLabel.has(aliased)) return S.byLabel.get(aliased);
    if (S.byRoot.has(aliased)) return S.byRoot.get(aliased);
    if (S.byRoot.has(up)) return S.byRoot.get(up);
    return S.universe.find((u) => u.label === aliased || u.root === aliased) || null;
  }

  function secListForSector(sector) {
    if (sector === "ALL") return S.universe;
    return S.universe.filter((u) => u.sector === sector);
  }

  async function hlInfo(payload) {
    if (S.airplaneMode || typeof ctx?.terminalInfo !== "function") return null;
    try {
      return await ctx.terminalInfo(payload);
    } catch {
      return null;
    }
  }

  async function worldData(topic, params = {}, ttlMs = 120000) {
    const key = `${topic}:${JSON.stringify(params)}`;
    const hit = S.world.get(key);
    if (hit && Date.now() - hit.ts < (hit.failed ? 20000 : ttlMs)) return false;
    if (S.airplaneMode) return false;
    if (S.inFlight.has(key)) return S.inFlight.get(key);
    const prom = (async () => {
      try {
        let data = null;
        if (typeof ctx?.terminalWorld === "function") {
          data = await ctx.terminalWorld(topic, params);
        } else if (topic === "news" && typeof ctx?.terminalNews === "function") {
          data = await ctx.terminalNews({ mode: "all" });
        }
        if (data && data.ok !== false) {
          S.world.set(key, { ts: Date.now(), data, failed: false });
          return true;
        }
        S.world.set(key, { ts: Date.now(), data: hit?.data || null, failed: true });
        return !hit;
      } catch {
        S.world.set(key, { ts: Date.now(), data: hit?.data || null, failed: true });
        return !hit;
      } finally {
        S.inFlight.delete(key);
      }
    })();
    S.inFlight.set(key, prom);
    return prom;
  }

  async function loadUniverse() {
    if (S.airplaneMode) return;
    const [dexRaw, catRaw, mainRaw] = await Promise.all([
      hlInfo({ type: "perpDexs" }),
      hlInfo({ type: "perpCategories" }),
      hlInfo({ type: "metaAndAssetCtxs" }),
    ]);
    if (destroyed) return;

    if (Array.isArray(catRaw)) {
      S.catMap.clear();
      for (const row of catRaw) {
        if (Array.isArray(row) && row.length >= 2) {
          S.catMap.set(String(row[0]), String(row[1]));
          S.catMap.set(String(row[0]).toLowerCase(), String(row[1]));
        }
      }
    }

    const dexNames = [];
    if (Array.isArray(dexRaw)) {
      for (const d of dexRaw) {
        const name = typeof d === "string" ? d : (d && typeof d === "object" ? d.name : "");
        if (name && /^[a-zA-Z0-9_-]{1,16}$/.test(name)) dexNames.push(name);
      }
    }
    const toFetch = dexNames.length ? dexNames : KNOWN_DEXS;
    const dexResults = await Promise.all(
      toFetch.map(async (dex) => ({ dex, res: await hlInfo({ type: "metaAndAssetCtxs", dex }) }))
    );
    if (destroyed) return;

    const all = [];
    const ingest = (res, dexName) => {
      if (!Array.isArray(res) || res.length < 2) return;
      const meta = res[0];
      const ctxs = res[1];
      const univ = Array.isArray(meta?.universe) ? meta.universe : [];
      if (!Array.isArray(ctxs)) return;
      for (let i = 0; i < univ.length; i++) {
        const u = univ[i];
        const c = ctxs[i];
        if (!u || !c || u.isDelisted) continue;
        const coin = String(u.name || "");
        if (!coin) continue;
        const mark = num(c.markPx);
        const mid = num(c.midPx, mark);
        const oracle = num(c.oraclePx, mark);
        const prev = num(c.prevDayPx, mark);
        const last = mid > 0 ? mid : mark;
        if (!(last > 0)) continue;
        const chg = prev > 0 ? last - prev : 0;
        const chgPct = prev > 0 ? ((last - prev) / prev) * 100 : 0;
        const vol = num(c.dayNtlVlm);
        const oiUnits = num(c.openInterest);
        const oiUsd = oiUnits * (mark || last);
        const funding = num(c.funding);
        const root = coin.includes(":") ? coin.split(":")[1].toUpperCase() : coin.toUpperCase();
        const venue = dexName ? dexName.toUpperCase() : (coin.includes(":") ? coin.split(":")[0].toUpperCase() : "MAIN");
        const sector = classifySector(coin, dexName || (coin.includes(":") ? coin.split(":")[0] : ""), S.catMap);
        const label = makeDisplayLabel(coin);
        all.push({
          coin,
          root,
          label,
          venue,
          dex: dexName || "",
          sector,
          last,
          prev,
          mark,
          oracle,
          chg,
          chgPct,
          vol,
          oiUnits,
          oiUsd,
          funding,
          maxLev: num(u.maxLeverage, 20),
          szDecimals: num(u.szDecimals, 2),
          onlyIsolated: Boolean(u.onlyIsolated),
          hi24: last,
          lo24: last,
        });
      }
    };

    ingest(mainRaw, "");
    for (const item of dexResults) ingest(item.res, item.dex);

    if (all.length) {
      all.sort((a, b) => b.vol - a.vol);
      S.universe = all;
      S.byId.clear();
      S.byLabel.clear();
      S.byRoot.clear();
      for (const u of all) {
        S.byId.set(u.coin, u);
        if (!S.byLabel.has(u.label)) S.byLabel.set(u.label, u);
        if (!S.byRoot.has(u.root)) S.byRoot.set(u.root, u);
      }
      renderHeaderAndTape();
      refreshVisiblePanels(false);
      syncSubscriptions();
    }
  }

  async function ensureCandles(coin, interval, barsCount = 200, ttlMs = 30000) {
    const key = `${coin}:${interval}:${barsCount}`;
    const hit = S.candles.get(key);
    if (hit && Date.now() - hit.ts < (hit.failed ? 15000 : ttlMs)) return false;
    if (S.airplaneMode) return false;
    const fk = `c:${key}`;
    if (S.inFlight.has(fk)) return S.inFlight.get(fk);
    const prom = (async () => {
      try {
        const secMap = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400, "1w": 604800 };
        const step = secMap[interval] || 86400;
        const endTime = Date.now();
        const startTime = endTime - step * barsCount * 1000;
        const raw = await hlInfo({ type: "candleSnapshot", req: { coin, interval, startTime, endTime } });
        if (Array.isArray(raw) && raw.length) {
          const bars = raw
            .map((c) => ({
              t: num(c.t),
              open: num(c.o),
              high: num(c.h),
              low: num(c.l),
              close: num(c.c),
              vol: num(c.v),
            }))
            .filter((b) => b.t > 0 && b.close > 0)
            .sort((a, b) => a.t - b.t);
          S.candles.set(key, { ts: Date.now(), bars, failed: false });
          const u = S.byId.get(coin);
          if (u && interval === "1h" && bars.length) {
            const last24 = bars.slice(-24);
            u.hi24 = Math.max(...last24.map((b) => b.high));
            u.lo24 = Math.min(...last24.map((b) => b.low));
          }
          return true;
        }
        S.candles.set(key, { ts: Date.now(), bars: hit?.bars || [], failed: true });
        return !hit;
      } finally {
        S.inFlight.delete(fk);
      }
    })();
    S.inFlight.set(fk, prom);
    return prom;
  }

  async function ensureBookAndTrades(coin) {
    const hit = S.books.get(coin);
    if (hit && Date.now() - hit.ts < 5000) return false;
    if (S.airplaneMode) return false;
    const bkKey = `bk:${coin}`;
    if (S.inFlight.has(bkKey)) return S.inFlight.get(bkKey);
    const prom = (async () => {
      try {
        const [book, tr] = await Promise.all([
          hlInfo({ type: "l2Book", coin }),
          hlInfo({ type: "recentTrades", coin }),
        ]);
        if (book && Array.isArray(book.levels)) {
          S.books.set(coin, { ts: Date.now(), levels: book.levels });
        } else {
          S.books.set(coin, { ts: Date.now(), levels: hit?.levels || [[], []] });
        }
        if (Array.isArray(tr)) {
          S.trades.set(coin, tr.slice(0, 40));
        }
        return true;
      } finally {
        S.inFlight.delete(bkKey);
      }
    })();
    S.inFlight.set(bkKey, prom);
    return prom;
  }

  async function ensurePredictedFundings() {
    if (S._pfTs && Date.now() - S._pfTs < 25000) return false;
    if (S.airplaneMode) return false;
    if (S.inFlight.has("pf")) return S.inFlight.get("pf");
    const prom = (async () => {
      try {
        const raw = await hlInfo({ type: "predictedFundings" });
        S._pfTs = Date.now();
        if (Array.isArray(raw)) {
          S.predFundings.clear();
          for (const item of raw) {
            if (!Array.isArray(item) || item.length < 2) continue;
            const coin = String(item[0]);
            const venues = {};
            for (const v of item[1] || []) {
              if (Array.isArray(v) && v.length >= 2 && v[1]) {
                venues[String(v[0])] = {
                  rate: num(v[1].fundingRate),
                  intervalHours: num(v[1].fundingIntervalHours, 1),
                  nextTime: num(v[1].nextFundingTime),
                };
              }
            }
            S.predFundings.set(coin, venues);
          }
          return true;
        }
        return false;
      } finally {
        S.inFlight.delete("pf");
      }
    })();
    S.inFlight.set("pf", prom);
    return prom;
  }

  async function ensureFundingHistory(coin) {
    const hit = S.fundingHist.get(coin);
    if (hit && Date.now() - hit.ts < (hit.failed ? 20000 : 60000)) return false;
    if (S.airplaneMode) return false;
    const fk = `fh:${coin}`;
    if (S.inFlight.has(fk)) return S.inFlight.get(fk);
    const prom = (async () => {
      try {
        const startTime = Date.now() - 5 * 86400000;
        const raw = await hlInfo({ type: "fundingHistory", coin, startTime });
        if (Array.isArray(raw)) {
          S.fundingHist.set(coin, { ts: Date.now(), rows: raw, failed: false });
          return true;
        }
        S.fundingHist.set(coin, { ts: Date.now(), rows: hit?.rows || [], failed: true });
        return !hit;
      } finally {
        S.inFlight.delete(fk);
      }
    })();
    S.inFlight.set(fk, prom);
    return prom;
  }

  async function ensureAccountData(addr, kind) {
    const clean = String(addr || "").trim().toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(clean)) return false;
    const key = `${kind}:${clean}`;
    const hit = S.account.get(key);
    if (hit && Date.now() - hit.ts < 20000) return false;
    if (S.airplaneMode) return false;
    if (S.inFlight.has(key)) return S.inFlight.get(key);
    const prom = (async () => {
      try {
        let data = null;
        if (kind === "port") {
          const [ch, sp, subs] = await Promise.all([
            hlInfo({ type: "clearinghouseState", user: clean }),
            hlInfo({ type: "spotClearinghouseState", user: clean }),
            hlInfo({ type: "subAccounts", user: clean }),
          ]);
          data = { ch, sp, subs: Array.isArray(subs) ? subs : [] };
        } else if (kind === "subs") {
          data = await hlInfo({ type: "subAccounts", user: clean });
        } else if (kind === "ord") {
          data = await hlInfo({ type: "frontendOpenOrders", user: clean });
        } else if (kind === "blot") {
          data = await hlInfo({ type: "userFills", user: clean, aggregateByTime: true });
        } else if (kind === "perf") {
          data = await hlInfo({ type: "portfolio", user: clean });
        }
        S.account.set(key, { ts: Date.now(), data: data != null ? data : (hit?.data ?? null) });
        return true;
      } finally {
        S.inFlight.delete(key);
      }
    })();
    S.inFlight.set(key, prom);
    return prom;
  }

  async function ensureVaultData(vaultAddr) {
    const clean = String(vaultAddr || HLP_VAULT_ADDR).trim().toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(clean)) return false;
    const hit = S.vault.get(clean);
    if (hit && Date.now() - hit.ts < 30000) return false;
    if (S.airplaneMode) return false;
    const fk = `v:${clean}`;
    if (S.inFlight.has(fk)) return S.inFlight.get(fk);
    const prom = (async () => {
      try {
        const data = await hlInfo({ type: "vaultDetails", vaultAddress: clean });
        S.vault.set(clean, { ts: Date.now(), data: data || hit?.data || null });
        return true;
      } finally {
        S.inFlight.delete(fk);
      }
    })();
    S.inFlight.set(fk, prom);
    return prom;
  }

  function syncSubscriptions() {
    if (S.airplaneMode || typeof ctx?.terminalSubscribe !== "function") return;
    const subs = [];
    const seen = new Set();
    const addSub = (type, coin, extra = {}) => {
      if (!coin) return;
      const obj = { type, coin, ...extra };
      const k = JSON.stringify(obj);
      if (!seen.has(k) && subs.length < 180) {
        seen.add(k);
        subs.push(obj);
      }
    };
    const visible = getVisiblePanelIndices();
    let hasBig = false;
    for (const idx of visible) {
      const p = S.panels[idx];
      const sec = resolveSec(p.sym);
      const coin = sec ? sec.coin : "BTC";
      if (p.func === "BOOK" || p.func === "SPLC") {
        addSub("l2Book", coin);
        addSub("trades", coin);
      }
      if (p.func === "GP") {
        addSub("trades", coin);
        addSub("activeAssetCtx", coin);
      }
      if (CMD_MAP[p.func]?.security) {
        addSub("activeAssetCtx", coin);
      }
      if (p.func === "BIG") hasBig = true;
    }
    // Subscribe activeAssetCtx for top 20 sector coins + watchlist + alerts
    for (const u of secListForSector(S.sector).slice(0, 20)) addSub("activeAssetCtx", u.coin);
    for (const w of S.watchlist) {
      const u = resolveSec(w);
      if (u) addSub("activeAssetCtx", u.coin);
    }
    for (const a of S.alerts) {
      const u = resolveSec(a.sym);
      if (u) addSub("activeAssetCtx", u.coin);
    }
    if (hasBig) {
      for (const u of S.universe.slice(0, 25)) addSub("trades", u.coin);
    }
    ctx.terminalSubscribe(subs).catch(() => {});
  }

  function getVisiblePanelIndices() {
    if (S.maximizedPanel >= 0) return [S.maximizedPanel];
    if (window.innerWidth <= 820) return [S.activePanel];
    const spec = LAYOUT_SPECS.find((l) => l.id === S.layout) || LAYOUT_SPECS[5];
    return Array.from({ length: spec.count }, (_, i) => i);
  }

  /* ----------------- Security Strip Helper ----------------- */

  function renderSecStrip(sec, panelId) {
    if (!sec) return `<div class="ht-strip"><span class="ht-muted">Loading Hyperliquid market data...</span></div>`;
    if (sec.hi24 === sec.lo24 && !S.candles.has(`${sec.coin}:1h:24`)) {
      ensureCandles(sec.coin, "1h", 24, 90000).then((ok) => {
        if (ok && !destroyed && panelId != null) renderSinglePanel(panelId);
      });
    }
    return `
      <div class="ht-strip">
        <b class="${clsSign(sec.chg)}">${fmtPx(sec.last)} ${sec.chg >= 0 ? "+" : ""}${fmtPx(sec.chg)} ${fmtPct(sec.chgPct)}</b>
        <span><span class="ht-k">24H HI</span> <b>${fmtPx(sec.hi24)}</b></span>
        <span><span class="ht-k">24H LO</span> <b>${fmtPx(sec.lo24)}</b></span>
        <span><span class="ht-k">VOL</span> <b>${fmtCompact(sec.vol, "$")}</b></span>
        <span><span class="ht-k">OI</span> <b>${fmtCompact(sec.oiUsd, "$")}</b></span>
        <span><span class="ht-k">FUND</span> <b class="${clsSign(sec.funding)}">${fmtFund(sec.funding)}</b></span>
        <span><span class="ht-k">MARK</span> <b>${fmtPx(sec.mark)}</b></span>
        <span><span class="ht-k">ORACLE</span> <b>${fmtPx(sec.oracle)}</b></span>
      </div>`;
  }

  /* ----------------- SECURITY Screens (1-12) ----------------- */

  function renderDES(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading security...</div>`;
    const coinsCache = S.world.get("coins:{}")?.data;
    const cg = coinsCache?.coins?.find((c) => c.symbol === sec.root || c.symbol === sec.label);
    const bars1y = S.candles.get(`${sec.coin}:1d:365`)?.bars || [];
    const hi1y = bars1y.length ? Math.max(...bars1y.map((b) => b.high)) : sec.hi24;
    const lo1y = bars1y.length ? Math.min(...bars1y.map((b) => b.low)) : sec.lo24;

    if (!bars1y.length) ensureCandles(sec.coin, "1d", 365, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!coinsCache) worldData("coins", {}, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });

    return `
      <div class="ht-ctrl">
        <button class="ht-pill" data-act="open-tl-chart" data-sym="${esc(sec.coin)}">Open in TradeLocal Chart ↗</button>
        <button class="ht-pill" data-act="add-watch" data-sym="${esc(sec.coin)}">+ Watchlist</button>
        <button class="ht-pill" data-act="run-panel" data-panel="${p.id}" data-cmd="${esc(sec.coin)} GP">GP</button>
        <button class="ht-pill" data-act="run-panel" data-panel="${p.id}" data-cmd="${esc(sec.coin)} BOOK">BOOK</button>
        <button class="ht-pill" data-act="run-panel" data-panel="${p.id}" data-cmd="${esc(sec.coin)} FUND">FUND</button>
      </div>
      <div class="ht-kv">
        <span class="ht-kv-k">TICKER</span><span class="ht-kv-v">${esc(sec.coin)} (${esc(sec.label)})</span>
        <span class="ht-kv-k">SECTOR</span><span class="ht-kv-v">${esc(sec.sector)}</span>
        <span class="ht-kv-k">VENUE</span><span class="ht-kv-v">${sec.dex ? `HYPERLIQUID HIP-3 (${esc(sec.venue)})` : "HYPERLIQUID MAIN"}</span>
        <span class="ht-kv-k">TYPE</span><span class="ht-kv-v">PERPETUAL FUTURES</span>
        <span class="ht-kv-k">MAX LEVERAGE</span><span class="ht-kv-v">${sec.maxLev}X</span>
        <span class="ht-kv-k">MARGIN</span><span class="ht-kv-v">${sec.onlyIsolated ? "ISOLATED ONLY" : "CROSS / ISOLATED"}</span>
        <span class="ht-kv-k">SIZE STEP</span><span class="ht-kv-v">${(Math.pow(10, -sec.szDecimals)).toFixed(Math.min(6, sec.szDecimals))} ${esc(sec.label)}</span>
        <span class="ht-kv-k">FUNDING PAID</span><span class="ht-kv-v ${clsSign(sec.funding)}">EVERY 1H (${fmtFund(sec.funding)} · ${fmtPct(sec.funding * 24 * 365 * 100, 1)}/YR)</span>
        <span class="ht-kv-k">1 YEAR HIGH</span><span class="ht-kv-v">${fmtPx(hi1y)}</span>
        <span class="ht-kv-k">1 YEAR LOW</span><span class="ht-kv-v">${fmtPx(lo1y)}</span>
        ${cg ? `
          <span class="ht-kv-k">COIN</span><span class="ht-kv-v">${esc(cg.name)} (#${cg.rank || "—"})</span>
          <span class="ht-kv-k">MARKET VALUE</span><span class="ht-kv-v">${fmtCompact(cg.marketCap, "$")}</span>
          <span class="ht-kv-k">SUPPLY</span><span class="ht-kv-v">${fmtCompact(cg.circulatingSupply)}${cg.maxSupply > 0 ? ` / ${fmtCompact(cg.maxSupply)}` : ""}</span>
          <span class="ht-kv-k">ALL VENUES 24H VOLUME</span><span class="ht-kv-v">${fmtCompact(cg.volume24h, "$")}</span>
          <span class="ht-kv-k">RECORD HIGH</span><span class="ht-kv-v">${fmtPx(cg.ath)} (${esc(cg.athDate)})</span>
          <span class="ht-kv-k">FROM RECORD HIGH</span><span class="ht-kv-v ${clsSign(cg.fromAthPct)}">${fmtPct(cg.fromAthPct)}</span>
        ` : ""}
      </div>
      ${cg ? `<div class="ht-pad ht-muted" style="font-size:10.5px">Coin figures by CoinGecko.</div>` : ""}`;
  }

  function renderGP(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading chart...</div>`;
    const tfSpec = GP_TIMEFRAMES[p.tf] || GP_TIMEFRAMES["15M"];
    const bars = S.candles.get(`${sec.coin}:${tfSpec.hl}:${tfSpec.bars}`)?.bars || [];
    if (!bars.length) ensureCandles(sec.coin, tfSpec.hl, tfSpec.bars, 20000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    return `
      <div class="ht-cv-wrap" data-canvas-kind="gp" data-panel="${p.id}" data-coin="${esc(sec.coin)}" data-hl="${tfSpec.hl}" data-bars="${tfSpec.bars}">
        <canvas></canvas>
        ${!bars.length ? `<div class="ht-pad ht-muted" style="position:relative;z-index:2">${S.airplaneMode ? "Airplane Mode ON — turn off for live Hyperliquid bars." : "Loading candles..."}</div>` : ""}
      </div>`;
  }

  function renderBOOK(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading order book...</div>`;
    const bk = S.books.get(sec.coin);
    const tr = S.trades.get(sec.coin) || [];
    if (!bk) ensureBookAndTrades(sec.coin).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const bids = Array.isArray(bk?.levels?.[0]) ? bk.levels[0].slice(0, 20) : [];
    const asks = Array.isArray(bk?.levels?.[1]) ? bk.levels[1].slice(0, 20) : [];
    const maxSz = Math.max(1e-9, ...bids.map((b) => num(b.sz)), ...asks.map((a) => num(a.sz)));
    const rowsN = Math.max(bids.length, asks.length, 1);

    let bookHtml = "";
    for (let i = 0; i < rowsN; i++) {
      const b = bids[i];
      const a = asks[i];
      const bPct = b ? Math.min(100, Math.round((num(b.sz) / maxSz) * 100)) : 0;
      const aPct = a ? Math.min(100, Math.round((num(a.sz) / maxSz) * 100)) : 0;
      bookHtml += `
        <div class="ht-ob-row">
          <div class="ht-ob-bid" style="background-image:linear-gradient(rgba(92,224,168,0.22),rgba(92,224,168,0.22));background-size:${bPct}% 100%">${b ? num(b.sz).toFixed(Math.min(5, sec.szDecimals + 1)) : ""}</div>
          <div class="ht-up ht-ob-bpx">${b ? fmtPx(num(b.px)) : ""}</div>
          <div class="ht-dn ht-ob-apx">${a ? fmtPx(num(a.px)) : ""}</div>
          <div class="ht-ob-ask" style="background-image:linear-gradient(rgba(255,86,74,0.22),rgba(255,86,74,0.22));background-size:${aPct}% 100%">${a ? num(a.sz).toFixed(Math.min(5, sec.szDecimals + 1)) : ""}</div>
        </div>`;
    }

    const tradesHtml = tr.slice(0, 26).map((t) => {
      const isBuy = String(t.side || "").toUpperCase() === "B";
      return `<tr>
        <td class="l ht-muted">${fmtTime(num(t.time))}</td>
        <td class="${isBuy ? "ht-up" : "ht-dn"}">${fmtPx(num(t.px))}</td>
        <td>${num(t.sz).toFixed(Math.min(5, sec.szDecimals + 1))}</td>
      </tr>`;
    }).join("");

    return `
      <div class="ht-split2">
        <div>
          <div class="ht-ob-row" style="background:var(--ht-th);color:#d7e0eb;font-weight:600">
            <div style="text-align:right">Size</div><div class="ht-ob-bpx">Bid</div><div class="ht-ob-apx">Ask</div><div>Size</div>
          </div>
          ${bids.length || asks.length ? bookHtml : `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading book..."}</div>`}
        </div>
        <div>
          <table class="ht-tbl">
            <thead><tr><th class="l">Time</th><th>Price</th><th>Size</th></tr></thead>
            <tbody>${tradesHtml || `<tr><td colspan="3" class="l ht-muted">Waiting for trades...</td></tr>`}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderHP(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading historical prices...</div>`;
    const bars = S.candles.get(`${sec.coin}:1d:400`)?.bars || [];
    if (!bars.length) ensureCandles(sec.coin, "1d", 400, 120000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!bars.length) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading daily history..."}</div>`;

    const last = bars[bars.length - 1].close;
    const retAgo = (n) => {
      const idx = Math.max(0, bars.length - 1 - n);
      const base = bars[idx]?.close || last;
      return base > 0 ? ((last - base) / base) * 100 : 0;
    };
    const yrStart = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1)).getTime();
    const ytdBar = bars.find((b) => b.t >= yrStart) || bars[0];
    const ytdRet = ytdBar?.open > 0 ? ((last - ytdBar.open) / ytdBar.open) * 100 : 0;

    const rowsHtml = bars.slice().reverse().slice(0, 120).map((b, idx, arr) => {
      const prevC = arr[idx + 1]?.close || b.open;
      const mv = prevC > 0 ? ((b.close - prevC) / prevC) * 100 : 0;
      return `<tr>
        <td class="l ht-amber">${new Date(b.t).toISOString().slice(0, 10)}</td>
        <td>${fmtPx(b.open)}</td>
        <td>${fmtPx(b.high)}</td>
        <td>${fmtPx(b.low)}</td>
        <td class="ht-white">${fmtPx(b.close)}</td>
        <td class="${clsSign(mv)}">${fmtPct(mv)}</td>
        <td>${fmtCompact(b.vol)}</td>
        <td>${fmtCompact(b.vol * b.close, "$")}</td>
      </tr>`;
    }).join("");

    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>1 DAY</span><b class="${clsSign(retAgo(1))}">${fmtPct(retAgo(1))}</b></div>
        <div class="ht-kpi"><span>1 WEEK</span><b class="${clsSign(retAgo(7))}">${fmtPct(retAgo(7))}</b></div>
        <div class="ht-kpi"><span>1 MONTH</span><b class="${clsSign(retAgo(30))}">${fmtPct(retAgo(30))}</b></div>
        <div class="ht-kpi"><span>3 MONTHS</span><b class="${clsSign(retAgo(90))}">${fmtPct(retAgo(90))}</b></div>
        <div class="ht-kpi"><span>THIS YEAR</span><b class="${clsSign(ytdRet)}">${fmtPct(ytdRet)}</b></div>
        <div class="ht-kpi"><span>1 YEAR</span><b class="${clsSign(retAgo(365))}">${fmtPct(retAgo(365))}</b></div>
        <button class="ht-pill" style="margin-left:auto" data-act="hp-csv" data-coin="${esc(sec.coin)}">SAVE AS CSV</button>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Day, UTC</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Move</th><th>Volume ${esc(sec.label)}</th><th>Volume $</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
  }

  function renderCOMP(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading comparison...</div>`;
    const tokens = String(p.args || "").trim().split(/\s+/).filter(Boolean);
    const tfTok = tokens.find((t) => /^(1D|1W|1M|3M|1Y)$/i.test(t)) || p.subTab || "1M";
    const tf = tfTok.toUpperCase();
    const peerToks = tokens.filter((t) => !/^(1D|1W|1M|3M|1Y)$/i.test(t));
    const defaults = sec.coin === "BTC" ? ["ETH", "SOL"] : sec.coin === "ETH" ? ["BTC", "SOL"] : ["BTC", "ETH"];
    const peerCoins = [sec.coin];
    for (const raw of (peerToks.length ? peerToks : defaults)) {
      const r = resolveSec(raw);
      if (r && !peerCoins.includes(r.coin)) peerCoins.push(r.coin);
    }

    const cfg = { "1D": { hl: "15m", n: 96 }, "1W": { hl: "1h", n: 168 }, "1M": { hl: "4h", n: 180 }, "3M": { hl: "1d", n: 90 }, "1Y": { hl: "1d", n: 365 } }[tf] || { hl: "4h", n: 180 };
    const palette = ["#ffa028", "#52a5ff", "#5ce0a8", "#f472b6", "#facc15"];
    let missing = false;
    const rows = [];
    peerCoins.slice(0, 5).forEach((coin, idx) => {
      const bars = S.candles.get(`${coin}:${cfg.hl}:${cfg.n}`)?.bars || [];
      if (!bars.length) {
        missing = true;
        ensureCandles(coin, cfg.hl, cfg.n, 60000).then((ok) => { if (ok) renderSinglePanel(p.id); });
      } else {
        const base = bars[0].close || 1;
        const pcts = bars.map((b) => ((b.close - base) / base) * 100);
        const u = S.byId.get(coin);
        rows.push({
          coin,
          label: u ? u.label : coin,
          last: u ? u.last : bars[bars.length - 1].close,
          ret: pcts[pcts.length - 1],
          hi: Math.max(...pcts),
          lo: Math.min(...pcts),
          since: fmtDateShort(bars[0].t),
          color: palette[idx % palette.length],
        });
      }
    });

    const tbl = rows.map((r) => `
      <tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(r.coin)}">
        <td class="l"><span style="display:inline-block;width:8px;height:8px;background:${r.color};margin-right:5px"></span><b class="ht-amber">${esc(r.label)}</b></td>
        <td>${fmtPx(r.last)}</td>
        <td class="${clsSign(r.ret)}">${fmtPct(r.ret)}</td>
        <td class="ht-up">${fmtPct(r.hi)}</td>
        <td class="ht-dn">${fmtPct(r.lo)}</td>
      </tr>`).join("");

    return `
      <div class="ht-ctrl">
        ${["1D", "1W", "1M", "3M", "1Y"].map((k) => `<button class="ht-pill${tf === k ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${k}">${k}</button>`).join("")}
        <span class="ht-muted" style="margin-left:auto;font-size:10.5px">Try: COMP ETH SOL 1M</span>
      </div>
      <div class="ht-cv-wrap" data-canvas-kind="comp" data-panel="${p.id}" data-peers="${esc(peerCoins.slice(0, 5).join(","))}" data-hl="${cfg.hl}" data-bars="${cfg.n}">
        <canvas></canvas>
        ${missing && !rows.length ? `<div class="ht-pad ht-muted" style="position:relative;z-index:2">Loading comparison series...</div>` : ""}
      </div>
      <table class="ht-tbl" style="flex-shrink:0">
        <thead><tr><th class="l">Security</th><th>Last</th><th>Since ${rows[0]?.since || "—"}</th><th>Highest</th><th>Lowest</th></tr></thead>
        <tbody>${tbl}</tbody>
      </table>`;
  }

  function renderHVT(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading volatility...</div>`;
    const bars = S.candles.get(`${sec.coin}:1d:400`)?.bars || [];
    if (!bars.length) ensureCandles(sec.coin, "1d", 400, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (bars.length < 15) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading 1Y daily history for realized volatility..."}</div>`;

    const calcWin = (win) => {
      const s = rollingVolSeries(bars, win);
      if (!s.length) return { win, now: 0, hi: 0, lo: 0, pctile: 0, series: [] };
      const vals = s.map((x) => x.v);
      const now = vals[vals.length - 1];
      const below = vals.filter((v) => v <= now).length;
      return { win, now, hi: Math.max(...vals), lo: Math.min(...vals), pctile: (below / vals.length) * 100, series: s };
    };
    const w10 = calcWin(10);
    const w30 = calcWin(30);
    const w90 = calcWin(90);

    return `
      <table class="ht-tbl" style="flex-shrink:0">
        <thead><tr><th class="l">Window</th><th>Now</th><th>Highest</th><th>Lowest</th><th>Days below now</th></tr></thead>
        <tbody>
          ${[w10, w30, w90].map((w) => `
            <tr>
              <td class="l ht-amber">${w.win} DAYS</td>
              <td class="ht-white">${w.now.toFixed(1)}%</td>
              <td>${w.hi.toFixed(1)}%</td>
              <td>${w.lo.toFixed(1)}%</td>
              <td>${w.pctile.toFixed(1)}%</td>
            </tr>`).join("")}
        </tbody>
      </table>
      <div class="ht-pad ht-muted" style="font-size:10.5px;flex-shrink:0">
        From daily closes over the last year, times the square root of 365.<br>
        <span class="ht-amber">${fmtDateShort(bars[bars.length - 1].t)}</span>
        <span style="color:#52a5ff"> — 10 DAY ${w10.now.toFixed(1)}%</span>
        <span style="color:#ffa028"> — 30 DAY ${w30.now.toFixed(1)}%</span>
        <span style="color:#44c4a1"> — 90 DAY ${w90.now.toFixed(1)}%</span>
      </div>
      <div class="ht-cv-wrap" data-canvas-kind="hvt" data-panel="${p.id}" data-coin="${esc(sec.coin)}">
        <canvas></canvas>
      </div>`;
  }

  function renderBETA(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading beta...</div>`;
    const benchArg = String(p.args || "").trim().split(/\s+/)[0] || (sec.coin === "BTC" ? "ETH" : "BTC");
    const benchSec = resolveSec(benchArg) || resolveSec("BTC") || sec;
    const aBars = S.candles.get(`${sec.coin}:1d:180`)?.bars || [];
    const bBars = S.candles.get(`${benchSec.coin}:1d:180`)?.bars || [];
    if (!aBars.length) ensureCandles(sec.coin, "1d", 180, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!bBars.length) ensureCandles(benchSec.coin, "1d", 180, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (aBars.length < 10 || bBars.length < 10) {
      return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : `Loading 90d daily returns for ${esc(sec.label)} vs ${esc(benchSec.label)}...`}</div>`;
    }
    const st = computeBetaStats(aBars, bBars, 90);
    return `
      <div class="ht-kv" style="flex-shrink:0">
        <span class="ht-kv-k">BETA</span><span class="ht-kv-v">${st.beta.toFixed(2)}</span>
        <span class="ht-kv-k">CORRELATION</span><span class="ht-kv-v">${st.corr.toFixed(2)}</span>
        <span class="ht-kv-k">R SQUARED</span><span class="ht-kv-v">${st.r2.toFixed(2)}</span>
        <span class="ht-kv-k">DAYS</span><span class="ht-kv-v">${st.n}</span>
      </div>
      <div class="ht-pad ht-muted" style="font-size:11px;flex-shrink:0">
        When ${esc(benchSec.label)} moved 1%, ${esc(sec.label)} moved ${st.beta.toFixed(2)}% on the line that fits these days best.
      </div>
      <div class="ht-cv-wrap" data-canvas-kind="beta" data-panel="${p.id}" data-coin="${esc(sec.coin)}" data-bench="${esc(benchSec.coin)}">
        <canvas></canvas>
      </div>`;
  }

  function renderSEAG(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading seasonality...</div>`;
    const bars = S.candles.get(`${sec.coin}:1d:1500`)?.bars || [];
    if (!bars.length) ensureCandles(sec.coin, "1d", 1500, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!bars.length) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading multi-year calendar returns..."}</div>`;

    const byYm = new Map();
    for (const b of bars) {
      const d = new Date(b.t);
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const k = `${y}-${m}`;
      const cur = byYm.get(k);
      if (!cur) byYm.set(k, { y, m, open: b.open, close: b.close });
      else cur.close = b.close;
    }
    const years = Array.from(new Set(Array.from(byYm.values()).map((x) => x.y))).sort((a, b) => b - a);
    const avgRow = [];
    const upRow = [];
    for (let m = 0; m < 12; m++) {
      const vals = [];
      for (const y of years) {
        const cell = byYm.get(`${y}-${m}`);
        if (cell && cell.open > 0) vals.push(((cell.close - cell.open) / cell.open) * 100);
      }
      avgRow.push(vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
      upRow.push(vals.length ? `${vals.filter((v) => v > 0).length} OF ${vals.length}` : "—");
    }

    const bodyRows = years.map((y) => {
      const cells = [];
      for (let m = 0; m < 12; m++) {
        const cell = byYm.get(`${y}-${m}`);
        if (!cell || !(cell.open > 0)) {
          cells.push(`<td class="ht-hm ht-muted">—</td>`);
        } else {
          const pct = ((cell.close - cell.open) / cell.open) * 100;
          cells.push(`<td class="ht-hm" style="background:${heatColor(pct, 25)};color:#fff">${fmtPct(pct, 1)}</td>`);
        }
      }
      return `<tr><td class="l ht-amber">${y}</td>${cells.join("")}</tr>`;
    }).join("");

    return `
      <table class="ht-tbl">
        <thead><tr><th class="l">Year</th>${MONTHS_SHORT.map((m) => `<th>${m}</th>`).join("")}</tr></thead>
        <tbody>
          ${bodyRows}
          <tr>
            <td class="l ht-white">AVERAGE</td>
            ${avgRow.map((v) => v == null ? `<td class="ht-muted">—</td>` : `<td class="ht-hm" style="background:${heatColor(v, 20)};color:#fff">${fmtPct(v, 1)}</td>`).join("")}
          </tr>
          <tr>
            <td class="l ht-amber">MONTHS UP</td>
            ${upRow.map((u) => `<td class="ht-muted" style="font-size:10px">${u}</td>`).join("")}
          </tr>
        </tbody>
      </table>`;
  }

  function renderVAP(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading volume profile...</div>`;
    const bars = S.candles.get(`${sec.coin}:1h:168`)?.bars || [];
    if (!bars.length) ensureCandles(sec.coin, "1h", 168, 60000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!bars.length) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading 7d hourly bars..."}</div>`;

    const lo = Math.min(...bars.map((b) => b.low));
    const hi = Math.max(...bars.map((b) => b.high));
    const binsN = 20;
    const step = (hi - lo) / binsN || 1;
    const bins = Array.from({ length: binsN }, (_, i) => ({ lo: lo + i * step, hi: lo + (i + 1) * step, volUsd: 0 }));
    let totalVol = 0;
    for (const b of bars) {
      const tp = (b.high + b.low + b.close) / 3;
      const idx = Math.max(0, Math.min(binsN - 1, Math.floor((tp - lo) / step)));
      const ntl = (b.vol || 0) * tp;
      bins[idx].volUsd += ntl;
      totalVol += ntl;
    }
    let pocIdx = 0;
    for (let i = 1; i < binsN; i++) if (bins[i].volUsd > bins[pocIdx].volUsd) pocIdx = i;
    const maxV = Math.max(1, bins[pocIdx].volUsd);

    // 70% Value Area expanding from POC
    const vaSet = new Set([pocIdx]);
    let vaVol = bins[pocIdx].volUsd;
    let l = pocIdx - 1;
    let r = pocIdx + 1;
    while (vaVol < totalVol * 0.7 && (l >= 0 || r < binsN)) {
      const lv = l >= 0 ? bins[l].volUsd : -1;
      const rv = r < binsN ? bins[r].volUsd : -1;
      if (lv >= rv && l >= 0) { vaSet.add(l); vaVol += lv; l--; }
      else if (r < binsN) { vaSet.add(r); vaVol += rv; r++; }
    }

    const rows = bins.slice().reverse().map((b, revIdx) => {
      const origIdx = binsN - 1 - revIdx;
      const isPoc = origIdx === pocIdx;
      const inVa = vaSet.has(origIdx);
      const isLast = sec.last >= b.lo && sec.last <= b.hi;
      const wPct = Math.round((b.volUsd / maxV) * 100);
      const barCol = isPoc ? "#ffffff" : (inVa ? "#3b82f6" : "#4b5563");
      return `<tr${isLast ? ' class="is-sel"' : ""}>
        <td class="l">${fmtPx(b.lo)}</td>
        <td>${fmtPx(b.hi)}</td>
        <td>${fmtCompact(b.volUsd, "$")}</td>
        <td class="l" style="width:45%"><div style="height:10px;width:${wPct}%;background:${barCol}"></div></td>
      </tr>`;
    }).join("");

    return `
      <div class="ht-ctrl" style="font-size:10.5px">
        <span><span style="display:inline-block;width:8px;height:8px;background:#fff;margin-right:4px"></span>White: busiest price (POC ${fmtPx((bins[pocIdx].lo + bins[pocIdx].hi) / 2)})</span>
        <span><span style="display:inline-block;width:8px;height:8px;background:#3b82f6;margin-right:4px"></span>Blue: 70% Value Area</span>
        <span class="ht-amber" style="margin-left:auto">Current: ${fmtPx(sec.last)}</span>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Price from</th><th>To</th><th>Volume $</th><th class="l">7D Volume Distribution</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  function renderFUND(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading funding...</div>`;
    ensurePredictedFundings().then((ok) => { if (ok && !destroyed) renderSinglePanel(p.id); });
    const hist = S.fundingHist.get(sec.coin)?.rows || [];
    if (!hist.length) ensureFundingHistory(sec.coin).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const venues = S.predFundings.get(sec.coin) || S.predFundings.get(sec.root) || {};

    const exchRows = [
      { name: "HYPERLIQUID", rate: venues.HlPerp?.rate ?? sec.funding, intH: venues.HlPerp?.intervalHours || 1 },
      ...(venues.BinPerp ? [{ name: "BINANCE", rate: venues.BinPerp.rate, intH: venues.BinPerp.intervalHours || 8 }] : []),
      ...(venues.BybitPerp ? [{ name: "BYBIT", rate: venues.BybitPerp.rate, intH: venues.BybitPerp.intervalHours || 8 }] : []),
    ];
    const lastPaid = hist.length ? hist[hist.length - 1] : null;
    const paidStr = lastPaid
      ? `PAID ${fmtDateShort(num(lastPaid.time))} ${new Date(num(lastPaid.time)).toISOString().slice(11, 16)} ${fmtFund(num(lastPaid.fundingRate))}`
      : `CURRENT 1H RATE ${fmtFund(sec.funding)}`;

    return `
      <table class="ht-tbl" style="flex-shrink:0">
        <thead><tr><th class="l">Exchange</th><th>Rate</th><th>Paid every</th><th>Per hour</th><th>Per year</th></tr></thead>
        <tbody>
          ${exchRows.map((r) => {
            const perH = r.rate / Math.max(1, r.intH);
            const perYr = perH * 24 * 365 * 100;
            return `<tr>
              <td class="l ht-amber">${r.name}</td>
              <td class="${clsSign(r.rate)}">${fmtFund(r.rate)}</td>
              <td>${r.intH}H</td>
              <td class="${clsSign(perH)}">${fmtFund(perH)}</td>
              <td class="${clsSign(perYr)}">${fmtPct(perYr, 1)}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
      <div class="ht-pad ht-amber" style="font-size:11px;flex-shrink:0">${paidStr}</div>
      <div class="ht-cv-wrap" data-canvas-kind="fund" data-panel="${p.id}" data-coin="${esc(sec.coin)}">
        <canvas></canvas>
        ${!hist.length ? `<div class="ht-pad ht-muted" style="position:relative;z-index:2">${S.airplaneMode ? "Airplane Mode ON." : "Loading hourly funding history..."}</div>` : ""}
      </div>`;
  }

  function renderSPLC(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading cross-venue comparison...</div>`;
    const argSize = parseShorthandNum(String(p.args || "").trim());
    const sizeUsd = Number.isFinite(argSize) && argSize >= 1000 ? argSize : S.splcSize;
    const sameRoot = S.universe.filter((u) => u.root === sec.root || u.label === sec.label);

    const calcSlipBp = (coin, side) => {
      const bk = S.books.get(coin);
      if (!bk?.levels) {
        ensureBookAndTrades(coin).then((ok) => { if (ok) renderSinglePanel(p.id); });
        return null;
      }
      const lvls = side === "buy" ? (bk.levels[1] || []) : (bk.levels[0] || []);
      if (!lvls.length) return null;
      const top = num(lvls[0].px);
      let rem = sizeUsd;
      let cost = 0;
      let qty = 0;
      for (const lv of lvls) {
        const px = num(lv.px);
        const sz = num(lv.sz);
        const ntl = px * sz;
        const take = Math.min(rem, ntl);
        cost += take;
        qty += take / px;
        rem -= take;
        if (rem <= 0) break;
      }
      if (qty <= 0 || top <= 0) return null;
      const avgPx = cost / qty;
      const bp = Math.abs((avgPx - top) / top) * 10000;
      return rem > 0 ? `>${bp.toFixed(1)} BP` : `${bp.toFixed(1)} BP`;
    };

    const refLast = sameRoot[0]?.last || sec.last;
    const venueRows = sameRoot.map((u) => {
      const bk = S.books.get(u.coin);
      const b0 = num(bk?.levels?.[0]?.[0]?.px);
      const a0 = num(bk?.levels?.[1]?.[0]?.px);
      const spBp = b0 > 0 && a0 > 0 ? `${(((a0 - b0) / ((a0 + b0) / 2)) * 10000).toFixed(1)} BP` : "—";
      const gapBp = refLast > 0 ? `${(((u.last - refLast) / refLast) * 10000).toFixed(1)} BP` : "0.0 BP";
      return `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}">
        <td class="l ht-amber">${esc(u.venue)} <span class="ht-muted">${esc(u.coin)}</span></td>
        <td class="ht-white">${fmtPx(u.last)}</td>
        <td>${gapBp}</td>
        <td>${spBp}</td>
        <td>${calcSlipBp(u.coin, "buy") || "…"}</td>
        <td>${calcSlipBp(u.coin, "sell") || "…"}</td>
        <td class="${clsSign(u.funding)}">${fmtFund(u.funding)}</td>
        <td>${fmtCompact(u.vol, "$")}</td>
        <td>${fmtCompact(u.oiUsd, "$")}</td>
        <td>${u.maxLev}X</td>
      </tr>`;
    }).join("");

    // Multi-venue discovery list ("On several venues")
    const grouped = new Map();
    for (const u of S.universe) {
      if (!grouped.has(u.root)) grouped.set(u.root, []);
      grouped.get(u.root).push(u);
    }
    const multi = Array.from(grouped.entries())
      .filter(([, arr]) => arr.length >= 2)
      .map(([root, arr]) => ({
        root,
        label: arr[0].label,
        coin: arr[0].coin,
        venues: arr.map((x) => x.venue).join(", "),
        last: arr[0].last,
        vol: arr.reduce((a, b) => a + b.vol, 0),
      }))
      .sort((a, b) => b.vol - a.vol)
      .slice(0, 20);

    return `
      <div class="ht-ctrl">
        <span class="ht-amber">ORDER SIZE:</span>
        ${[10000, 50000, 250000, 1000000].map((sz) => `<button class="ht-pill${sizeUsd === sz ? " is-on" : ""}" data-act="splc-size" data-val="${sz}">${fmtCompact(sz, "$")}</button>`).join("")}
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Venue</th><th>Last</th><th>Gap</th><th>Spread</th><th>Buy ${fmtCompact(sizeUsd, "$")}</th><th>Sell ${fmtCompact(sizeUsd, "$")}</th><th>Fund 1H</th><th>Volume $</th><th>Open Int $</th><th>Max lev</th></tr></thead>
        <tbody>${venueRows}</tbody>
      </table>
      <div class="ht-sec-hd"><span>ON SEVERAL VENUES (${multi.length})</span><span>CLICK TO COMPARE</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th class="l">Where</th><th>Last</th><th>Volume, all $</th></tr></thead>
        <tbody>
          ${multi.map((m) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(m.coin)}">
            <td class="l ht-amber">${esc(m.label)}</td>
            <td class="l ht-muted">${esc(m.venues)}</td>
            <td>${fmtPx(m.last)}</td>
            <td>${fmtCompact(m.vol, "$")}</td>
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderCALC(p, sec) {
    if (!sec) return `<div class="ht-pad ht-muted">Loading calculator...</div>`;
    const c = p.calc;
    const entry = num(c.entry, sec.last) || sec.last;
    const exit = num(c.exit, c.side === "LONG" ? entry * 1.05 : entry * 0.95);
    const sizeUsd = Math.max(1, num(c.sizeUsd, 10000));
    const lev = Math.max(1, Math.min(sec.maxLev || 50, num(c.lev, 10)));
    const feePct = Math.max(0, num(c.feePct, 0.035));
    const qty = entry > 0 ? sizeUsd / entry : 0;
    const margin = sizeUsd / lev;
    const mmr = 1 / (2 * Math.max(2, sec.maxLev || 20));
    const liq = c.side === "LONG" ? entry * (1 - 1 / lev + mmr) : entry * (1 + 1 / lev - mmr);
    const feeUsd = sizeUsd * (feePct / 100) * 2;
    const be = c.side === "LONG" ? entry * (1 + (feePct / 100) * 2) : entry * (1 - (feePct / 100) * 2);
    const gross = c.side === "LONG" ? (exit - entry) * qty : (entry - exit) * qty;
    const net = gross - feeUsd;
    const roe = margin > 0 ? (net / margin) * 100 : 0;
    const dailyFund = sizeUsd * sec.funding * 24 * (c.side === "LONG" ? -1 : 1);

    return `
      <div class="ht-ctrl">
        <button class="ht-pill${c.side === "LONG" ? " is-on" : ""}" data-act="calc-side" data-panel="${p.id}" data-val="LONG">LONG</button>
        <button class="ht-pill${c.side === "SHORT" ? " is-on" : ""}" data-act="calc-side" data-panel="${p.id}" data-val="SHORT">SHORT</button>
        <button class="ht-pill" style="margin-left:auto" data-act="calc-reset" data-panel="${p.id}">USE LAST PRICE</button>
      </div>
      <div class="ht-kv">
        <label class="ht-kv-k">ENTRY PRICE</label><input class="ht-in" data-calc="entry" data-panel="${p.id}" value="${esc(c.entry || fmtPx(entry).replace(/,/g, ""))}" />
        <label class="ht-kv-k">EXIT PRICE</label><input class="ht-in" data-calc="exit" data-panel="${p.id}" value="${esc(c.exit || fmtPx(exit).replace(/,/g, ""))}" />
        <label class="ht-kv-k">SIZE, $</label><input class="ht-in" data-calc="sizeUsd" data-panel="${p.id}" value="${esc(c.sizeUsd)}" />
        <label class="ht-kv-k">LEVERAGE (MAX ${sec.maxLev}X)</label><input class="ht-in" data-calc="lev" data-panel="${p.id}" value="${esc(c.lev)}" />
        <label class="ht-kv-k">FEE, % EACH WAY</label><input class="ht-in" data-calc="feePct" data-panel="${p.id}" value="${esc(c.feePct)}" />
      </div>
      <div class="ht-sec-hd"><span>ESTIMATED OUTCOME (${c.side} ${esc(sec.label)})</span><span>ISOLATED MARGIN</span></div>
      <div class="ht-kv">
        <span class="ht-kv-k">SIZE, ${esc(sec.label)}</span><span class="ht-kv-v">${qty.toFixed(Math.min(5, sec.szDecimals + 2))}</span>
        <span class="ht-kv-k">MARGIN</span><span class="ht-kv-v">${fmtCompact(margin, "$")}</span>
        <span class="ht-kv-k">LIQUIDATION, ABOUT</span><span class="ht-kv-v ht-dn">${fmtPx(Math.max(0, liq))}</span>
        <span class="ht-kv-k">BREAK EVEN</span><span class="ht-kv-v">${fmtPx(be)}</span>
        <span class="ht-kv-k">FEES, IN AND OUT</span><span class="ht-kv-v">${fmtCompact(feeUsd, "$")}</span>
        <span class="ht-kv-k">PROFIT AT EXIT</span><span class="ht-kv-v ${clsSign(net)}">${net >= 0 ? "+" : ""}${fmtCompact(net, "$")}</span>
        <span class="ht-kv-k">PROFIT ON MARGIN</span><span class="ht-kv-v ${clsSign(roe)}">${fmtPct(roe)}</span>
        <span class="ht-kv-k">FUNDING A DAY, RATE NOW</span><span class="ht-kv-v ${clsSign(dailyFund)}">${dailyFund >= 0 ? "+" : ""}${fmtCompact(dailyFund, "$")}</span>
      </div>`;
  }

  /* ----------------- MARKETS Screens (13-20) ----------------- */

  function renderMON(p) {
    const list = secListForSector(S.sector).slice();
    const { col, dir } = S.monSort;
    list.sort((a, b) => {
      const av = col === "label" ? a.label : col === "last" ? a.last : col === "chgPct" ? a.chgPct : col === "oiUsd" ? a.oiUsd : col === "funding" ? a.funding : a.vol;
      const bv = col === "label" ? b.label : col === "last" ? b.last : col === "chgPct" ? b.chgPct : col === "oiUsd" ? b.oiUsd : col === "funding" ? b.funding : b.vol;
      return typeof av === "string" ? av.localeCompare(bv) * dir : (av - bv) * dir;
    });
    S.lastMonRows = list;
    const arrow = (c) => (col === c ? (dir < 0 ? " ▼" : " ▲") : "");
    const activeSec = resolveSec(p.sym);

    return `
      <table class="ht-tbl">
        <thead>
          <tr>
            <th class="l" data-act="mon-sort" data-col="label">Security${arrow("label")}</th>
            <th data-act="mon-sort" data-col="last">Last${arrow("last")}</th>
            <th data-act="mon-sort" data-col="chgPct">24H %${arrow("chgPct")}</th>
            <th data-act="mon-sort" data-col="vol">Volume $${arrow("vol")}</th>
            <th data-act="mon-sort" data-col="oiUsd">Open Int $${arrow("oiUsd")}</th>
            <th data-act="mon-sort" data-col="funding">Fund 1H${arrow("funding")}</th>
          </tr>
        </thead>
        <tbody>
          ${list.slice(0, 140).map((u, i) => `
            <tr class="ht-click${activeSec?.coin === u.coin ? " is-sel" : ""}" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}" data-row-num="${i + 1}">
              <td class="l"><span class="ht-muted">${i + 1})</span> <span class="ht-amber">${esc(u.label)}</span>${u.dex ? `<span class="ht-venue">${esc(u.venue)}</span>` : ""}</td>
              <td class="ht-white" data-live-px="${esc(u.coin)}">${fmtPx(u.last)}</td>
              <td class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct)}</td>
              <td>${fmtCompact(u.vol)}</td>
              <td>${fmtCompact(u.oiUsd)}</td>
              <td class="${clsSign(u.funding)}">${fmtFund(u.funding)}</td>
            </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading securities..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderWEI(p) {
    const groups = [
      { title: "Indexes", rows: S.universe.filter((u) => u.sector === "INDEX") },
      { title: "Commodities", rows: S.universe.filter((u) => u.sector === "CMDTY") },
      { title: "Currencies, rates", rows: S.universe.filter((u) => u.sector === "CURNCY") },
    ];
    let n = 0;
    return groups.map((g) => `
      <div class="ht-sec-hd"><span>${g.title}</span><span>${g.rows.length}</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th>Last</th><th>24H %</th><th>Volume $</th></tr></thead>
        <tbody>
          ${g.rows.map((u) => {
            n += 1;
            return `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}">
              <td class="l"><span class="ht-muted">${n})</span> <span class="ht-amber">${esc(u.label)}</span>${u.dex ? `<span class="ht-venue">${esc(u.venue)}</span>` : ""}</td>
              <td class="ht-white">${fmtPx(u.last)}</td>
              <td class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct)}</td>
              <td>${fmtCompact(u.vol)}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="4" class="l ht-muted">No active contracts in this group.</td></tr>`}
        </tbody>
      </table>`).join("");
  }

  function renderIMAP(p) {
    return `<div class="ht-imap" data-imap-panel="${p.id}"></div>`;
  }

  function renderMOST(p) {
    const eligible = secListForSector(S.sector).filter((u) => u.vol >= 1e6);
    const up = eligible.filter((u) => u.chgPct > 0).sort((a, b) => b.chgPct - a.chgPct).slice(0, 30);
    const dn = eligible.filter((u) => u.chgPct < 0).sort((a, b) => a.chgPct - b.chgPct).slice(0, 30);
    const mkRows = (arr) => arr.map((u, i) => `
      <tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}">
        <td class="l"><span class="ht-muted">${i + 1})</span> <span class="ht-amber">${esc(u.label)}</span>${u.dex ? `<span class="ht-venue">${esc(u.venue)}</span>` : ""}</td>
        <td>${fmtPx(u.last)}</td>
        <td class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct)}</td>
        <td>${fmtCompact(u.vol)}</td>
      </tr>`).join("") || `<tr><td colspan="4" class="l ht-muted">None over $1M vol.</td></tr>`;

    return `
      <div class="ht-split2">
        <div>
          <div class="ht-sec-hd"><span class="ht-up">UP (24H)</span><span>${up.length}</span></div>
          <table class="ht-tbl"><thead><tr><th class="l">Security</th><th>Last</th><th>24H %</th><th>Volume $</th></tr></thead><tbody>${mkRows(up)}</tbody></table>
        </div>
        <div>
          <div class="ht-sec-hd"><span class="ht-dn">DOWN (24H)</span><span>${dn.length}</span></div>
          <table class="ht-tbl"><thead><tr><th class="l">Security</th><th>Last</th><th>24H %</th><th>Volume $</th></tr></thead><tbody>${mkRows(dn)}</tbody></table>
        </div>
      </div>`;
  }

  function evalEqsExpr(u, expr) {
    const toks = String(expr || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return true;
    const secNames = new Set(SECTORS.map((s) => s.id));
    for (const tok of toks) {
      if (secNames.has(tok)) {
        if (tok !== "ALL" && u.sector !== tok) return false;
        continue;
      }
      const m = tok.match(/^(CHG|VOL|OI|FUND|PX|LEV)(>=|<=|>|<|=)(.+)$/);
      if (!m) {
        if (!u.label.includes(tok) && !u.coin.toUpperCase().includes(tok)) return false;
        continue;
      }
      const field = m[1];
      const op = m[2];
      const rhs = parseShorthandNum(m[3]);
      if (!Number.isFinite(rhs)) continue;
      const lhs = field === "CHG" ? u.chgPct : field === "VOL" ? u.vol : field === "OI" ? u.oiUsd : field === "FUND" ? u.funding * 100 : field === "PX" ? u.last : u.maxLev;
      if (op === ">" && !(lhs > rhs)) return false;
      if (op === ">=" && !(lhs >= rhs)) return false;
      if (op === "<" && !(lhs < rhs)) return false;
      if (op === "<=" && !(lhs <= rhs)) return false;
      if (op === "=" && !(Math.abs(lhs - rhs) < 1e-6)) return false;
    }
    return true;
  }

  function renderEQS(p) {
    const q = (p.args || S.eqsQuery || "").trim();
    const matched = S.universe.filter((u) => evalEqsExpr(u, q));
    const presets = ["CHG>5 VOL>10M", "CHG<-5 VOL>10M", "FUND<0 VOL>5M", "EQUITY VOL>5M", "LEV>=20 OI>50M"];
    return `
      <div class="ht-ctrl">
        <input class="ht-in" style="flex:1;min-width:150px" data-eqs-input="${p.id}" value="${esc(q)}" placeholder="CHG>5 VOL>10M" />
        <button class="ht-go-sm" data-act="eqs-go" data-panel="${p.id}">GO</button>
        <span class="ht-amber" style="margin-left:4px">${matched.length} OF ${S.universe.length} PASS</span>
      </div>
      <div class="ht-ctrl">
        ${presets.map((pr) => `<button class="ht-pill${q.toUpperCase() === pr ? " is-on" : ""}" data-act="eqs-preset" data-panel="${p.id}" data-val="${esc(pr)}">${pr}</button>`).join("")}
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th class="l">Sector</th><th>Last</th><th>24H %</th><th>Volume $</th><th>Open Int $</th><th>Fund 1H</th><th>Max lev</th></tr></thead>
        <tbody>
          ${matched.slice(0, 120).map((u) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}">
            <td class="l ht-amber">${esc(u.label)}${u.dex ? `<span class="ht-venue">${esc(u.venue)}</span>` : ""}</td>
            <td class="l ht-muted">${esc(u.sector)}</td>
            <td class="ht-white">${fmtPx(u.last)}</td>
            <td class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct)}</td>
            <td>${fmtCompact(u.vol)}</td>
            <td>${fmtCompact(u.oiUsd)}</td>
            <td class="${clsSign(u.funding)}">${fmtFund(u.funding)}</td>
            <td>${u.maxLev}X</td>
          </tr>`).join("") || `<tr><td colspan="8" class="l ht-muted">No securities matched "${esc(q)}".</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderCORR(p) {
    const custom = String(p.args || "").trim().split(/\s+/).filter(Boolean).map((t) => resolveSec(t)).filter(Boolean);
    const items = custom.length >= 2 ? custom.slice(0, 10) : secListForSector(S.sector).slice(0, 10);
    let missing = false;
    const barsMap = new Map();
    for (const u of items) {
      const b = S.candles.get(`${u.coin}:1d:100`)?.bars || [];
      if (!b.length) {
        missing = true;
        ensureCandles(u.coin, "1d", 100, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
      } else {
        barsMap.set(u.coin, b);
      }
    }
    if (!items.length) return `<div class="ht-pad ht-muted">Loading correlation matrix...</div>`;
    return `
      <div class="ht-ctrl" style="font-size:10.5px">
        <span class="ht-amber">90-DAY DAILY RETURN CORRELATION (-1.00 TO +1.00)</span>
        <span class="ht-muted" style="margin-left:auto">${missing ? "Fetching daily series..." : "Try: CORR BTC ETH GOLD"}</span>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th>${items.map((u) => `<th>${esc(u.label.slice(0, 6))}</th>`).join("")}</tr></thead>
        <tbody>
          ${items.map((rowU) => `<tr>
            <td class="l ht-amber">${esc(rowU.label)}</td>
            ${items.map((colU) => {
              if (rowU.coin === colU.coin) return `<td class="ht-hm" style="background:${corrColor(1)};color:#fff">1.00</td>`;
              const ba = barsMap.get(rowU.coin);
              const bb = barsMap.get(colU.coin);
              const r = ba && bb ? computePearson(ba, bb, 90) : null;
              return r == null
                ? `<td class="ht-hm ht-muted">…</td>`
                : `<td class="ht-hm" style="background:${corrColor(r)};color:#fff">${r.toFixed(2)}</td>`;
            }).join("")}
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderCARRY(p) {
    ensurePredictedFundings().then((ok) => { if (ok && !destroyed) renderSinglePanel(p.id); });
    const rows = [];
    for (const u of S.universe) {
      if (u.vol < 1e6) continue;
      const v = S.predFundings.get(u.coin) || S.predFundings.get(u.root);
      if (!v || (!v.BinPerp && !v.BybitPerp)) continue;
      const ann = (x) => (x ? (x.rate / Math.max(1, x.intervalHours)) * 24 * 365 * 100 : null);
      const hl = ann(v.HlPerp) ?? (u.funding * 24 * 365 * 100);
      const bin = ann(v.BinPerp);
      const byb = ann(v.BybitPerp);
      const peers = [bin, byb].filter((x) => x != null);
      if (!peers.length) continue;
      let gap = 0;
      for (const peer of peers) {
        if (Math.abs(hl - peer) > Math.abs(gap)) gap = hl - peer;
      }
      rows.push({ u, hl, bin, byb, gap });
    }
    rows.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
    return `
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th>Hyperliquid</th><th>Binance</th><th>Bybit</th><th>Gap (Ann)</th><th>Volume $</th></tr></thead>
        <tbody>
          ${rows.slice(0, 80).map((r) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(r.u.coin)}">
            <td class="l ht-amber">${esc(r.u.label)}</td>
            <td class="${clsSign(r.hl)}">${fmtPct(r.hl, 1)}</td>
            <td class="${r.bin != null ? clsSign(r.bin) : "ht-muted"}">${r.bin != null ? fmtPct(r.bin, 1) : "—"}</td>
            <td class="${r.byb != null ? clsSign(r.byb) : "ht-muted"}">${r.byb != null ? fmtPct(r.byb, 1) : "—"}</td>
            <td class="${clsSign(r.gap)}" style="font-weight:700">${fmtPct(r.gap, 1)}</td>
            <td>${fmtCompact(r.u.vol)}</td>
          </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading cross-exchange funding rates..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderBIG(p) {
    const argMin = parseShorthandNum(String(p.args || "").trim());
    const minUsd = Number.isFinite(argMin) && argMin >= 1000 ? argMin : S.bigMinUsd;
    const rows = S.bigTrades.filter((t) => t.val >= minUsd).slice(0, 100);
    return `
      <div class="ht-ctrl">
        <span class="ht-amber">MIN VALUE:</span>
        ${[25000, 100000, 500000, 1000000].map((v) => `<button class="ht-pill${minUsd === v ? " is-on" : ""}" data-act="big-min" data-val="${v}">${fmtCompact(v, "$")}</button>`).join("")}
        <span class="ht-muted" style="margin-left:auto">Live across top 25 markets</span>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Time</th><th class="l">Security</th><th class="l">Side</th><th>Value $</th><th>Price</th><th class="l">Account</th></tr></thead>
        <tbody>
          ${rows.map((t) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(t.coin)}">
            <td class="l ht-muted">${fmtTime(t.ts)}</td>
            <td class="l ht-amber">${esc(t.label)}</td>
            <td class="l ${t.side === "BUY" ? "ht-up" : "ht-dn"}">${t.side}</td>
            <td class="ht-white" style="font-weight:700">${fmtCompact(t.val, "$")}</td>
            <td>${fmtPx(t.px)}</td>
            <td class="l ht-blue">${t.user ? `<button data-act="inspect-addr" data-addr="${esc(t.user)}">${shortAddr(t.user)}</button>` : "—"}</td>
          </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : `Listening for live trades >= ${fmtCompact(minUsd, "$")}...`}</td></tr>`}
        </tbody>
      </table>`;
  }

  /* ----------------- WORLD Screens (21-32) ----------------- */

  function renderCAP(p) {
    const data = S.world.get("coins:{}")?.data;
    const fear = S.world.get("fear:{}")?.data;
    if (!data) worldData("coins", {}, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!fear) worldData("fear", {}, 600000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const tab = (p.subTab || String(p.args || "").trim().toUpperCase() || S.capTab || "CAP");
    const validTab = ["CAP", "GAINERS", "LOSERS", "TRENDING"].includes(tab) ? tab : "CAP";
    const g = data?.global || {};
    const fNow = fear?.series?.[0];

    let rows = Array.isArray(data?.coins) ? data.coins.slice() : [];
    if (validTab === "GAINERS") rows.sort((a, b) => b.chg24h - a.chg24h);
    else if (validTab === "LOSERS") rows.sort((a, b) => a.chg24h - b.chg24h);
    else rows.sort((a, b) => (a.rank || 9999) - (b.rank || 9999));

    const trendRows = Array.isArray(data?.trending) ? data.trending : [];

    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>ALL COINS</span><b>${fmtCompact(g.totalMarketCapUsd, "$")}</b></div>
        <div class="ht-kpi"><span>24H %</span><b class="${clsSign(g.capChange24hPct)}">${fmtPct(g.capChange24hPct)}</b></div>
        <div class="ht-kpi"><span>24H VOLUME</span><b>${fmtCompact(g.totalVolumeUsd, "$")}</b></div>
        <div class="ht-kpi"><span>BITCOIN SHARE</span><b>${g.btcDomPct ? g.btcDomPct.toFixed(1) + "%" : "—"}</b></div>
        <div class="ht-kpi"><span>ETHER SHARE</span><b>${g.ethDomPct ? g.ethDomPct.toFixed(1) + "%" : "—"}</b></div>
        <div class="ht-kpi"><span>FEAR AND GREED</span><b class="${fNow ? (fNow.value >= 55 ? "ht-up" : fNow.value <= 35 ? "ht-dn" : "ht-amber") : ""}">${fNow ? `${fNow.value} ${esc(fNow.label)}` : "—"}</b></div>
      </div>
      <div class="ht-ctrl">
        ${["CAP", "GAINERS", "LOSERS", "TRENDING"].map((t) => `<button class="ht-pill${validTab === t ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${t}">${t}</button>`).join("")}
      </div>
      ${validTab === "TRENDING" ? `
        <table class="ht-tbl">
          <thead><tr><th class="l">Coin</th><th>Rank</th><th>Price $</th><th>24H %</th><th>Value $</th><th>Volume $</th></tr></thead>
          <tbody>
            ${trendRows.map((c) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(c.symbol)}">
              <td class="l ht-amber">${esc(c.symbol)} <span class="ht-muted">${esc(c.name)}</span></td>
              <td>${c.rank || "—"}</td>
              <td class="ht-white">${fmtPx(c.price)}</td>
              <td class="${clsSign(c.chg24h)}">${fmtPct(c.chg24h)}</td>
              <td>${esc(c.marketCap || "—")}</td>
              <td>${esc(c.volume24h || "—")}</td>
            </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading trending coins..."}</td></tr>`}
          </tbody>
        </table>` : `
        <table class="ht-tbl">
          <thead><tr><th class="l">Coin</th><th>Rank</th><th>Price $</th><th>1H</th><th>24H</th><th>7D</th><th>30D</th><th>Value $</th><th>Volume $</th><th>From high</th></tr></thead>
          <tbody>
            ${rows.slice(0, 80).map((c) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(c.symbol)}" title="${esc(c.name)}">
              <td class="l ht-amber">${esc(c.symbol)}</td>
              <td>${c.rank || "—"}</td>
              <td class="ht-white">${fmtPx(c.price)}</td>
              <td class="${clsSign(c.chg1h)}">${fmtPct(c.chg1h, 1)}</td>
              <td class="${clsSign(c.chg24h)}">${fmtPct(c.chg24h, 1)}</td>
              <td class="${clsSign(c.chg7d)}">${fmtPct(c.chg7d, 1)}</td>
              <td class="${clsSign(c.chg30d)}">${fmtPct(c.chg30d, 1)}</td>
              <td>${fmtCompact(c.marketCap)}</td>
              <td>${fmtCompact(c.volume24h)}</td>
              <td class="ht-dn">${fmtPct(c.fromAthPct, 1)}</td>
            </tr>`).join("") || `<tr><td colspan="10" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading global crypto market data..."}</td></tr>`}
          </tbody>
        </table>`}`;
  }

  function renderTHEME(p) {
    const data = S.world.get("themes:{}")?.data;
    if (!data) worldData("themes", {}, 240000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const list = Array.isArray(data?.themes) ? data.themes.slice() : [];
    const best = list.slice().sort((a, b) => b.chg24h - a.chg24h).slice(0, 25);
    const worst = list.slice().sort((a, b) => a.chg24h - b.chg24h).slice(0, 25);
    const mk = (arr) => arr.map((t) => `<tr>
      <td class="l ht-amber">${esc(t.name)}</td>
      <td class="${clsSign(t.chg24h)}">${fmtPct(t.chg24h, 1)}</td>
      <td>${fmtCompact(t.marketCap)}</td>
      <td>${fmtCompact(t.volume24h)}</td>
      <td class="l ht-muted">${esc(t.largest || "—")}</td>
    </tr>`).join("") || `<tr><td colspan="5" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading crypto themes..."}</td></tr>`;

    return `
      <div class="ht-split2">
        <div>
          <div class="ht-sec-hd"><span class="ht-up">BEST TODAY</span><span>24H</span></div>
          <table class="ht-tbl"><thead><tr><th class="l">Theme</th><th>24H %</th><th>Value $</th><th>Volume $</th><th class="l">Largest</th></tr></thead><tbody>${mk(best)}</tbody></table>
        </div>
        <div>
          <div class="ht-sec-hd"><span class="ht-dn">WORST TODAY</span><span>24H</span></div>
          <table class="ht-tbl"><thead><tr><th class="l">Theme</th><th>24H %</th><th>Value $</th><th>Volume $</th><th class="l">Largest</th></tr></thead><tbody>${mk(worst)}</tbody></table>
        </div>
      </div>`;
  }

  function renderNEWS(p) {
    const src = p.subTab || S.newsSrc || "ALL";
    const q = (p.args || S.newsQuery || "").trim();
    const params = { source: src, q };
    const key = `news:${JSON.stringify(params)}`;
    const data = S.world.get(key)?.data;
    if (!data) worldData("news", params, 180000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const items = Array.isArray(data?.items) ? data.items : [];
    const sources = ["ALL", "COINTELEGRAPH", "COINDESK", "DECRYPT", "FED"];

    return `
      <div class="ht-ctrl">
        ${sources.map((s) => `<button class="ht-pill${src === s ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${s}">${s}</button>`).join("")}
        <input class="ht-in" style="margin-left:auto;width:120px" data-news-q="${p.id}" value="${esc(q)}" placeholder="Filter (e.g. ETF)" />
        <button class="ht-go-sm" data-act="news-go" data-panel="${p.id}">GO</button>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">#</th><th class="l">Time</th><th class="l">Headline</th><th class="l">From</th></tr></thead>
        <tbody>
          ${items.map((it, idx) => `<tr class="ht-click" data-act="open-url" data-url="${esc(it.url || "")}">
            <td class="l ht-muted">${idx + 1}</td>
            <td class="l ht-muted">${it.ts ? `${fmtDateShort(it.ts * 1000).slice(0, 5)} ${new Date(it.ts * 1000).toISOString().slice(11, 16)}` : "—"}</td>
            <td class="l ht-white" style="white-space:normal">${esc(it.title)}</td>
            <td class="l ht-amber">${esc(it.source)}</td>
          </tr>`).join("") || `<tr><td colspan="4" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading market headlines..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderFEAR(p) {
    const data = S.world.get("fear:{}")?.data;
    if (!data) worldData("fear", {}, 600000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const series = Array.isArray(data?.series) ? data.series : [];
    if (!series.length) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading Fear & Greed Index..."}</div>`;
    const vals = series.map((x) => x.value);
    const now = series[0];
    const yest = series[1] || now;
    const wk = series[7] || now;
    const mo = series[30] || now;
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const belowPct = (vals.filter((v) => v <= now.value).length / vals.length) * 100;

    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>NOW</span><b class="${now.value >= 55 ? "ht-up" : now.value <= 35 ? "ht-dn" : "ht-amber"}">${now.value} (${esc(now.label)})</b></div>
        <div class="ht-kpi"><span>YESTERDAY</span><b>${yest.value}</b></div>
        <div class="ht-kpi"><span>A WEEK AGO</span><b>${wk.value}</b></div>
        <div class="ht-kpi"><span>A MONTH AGO</span><b>${mo.value}</b></div>
        <div class="ht-kpi"><span>1 YEAR LOW</span><b class="ht-dn">${lo}</b></div>
        <div class="ht-kpi"><span>1 YEAR HIGH</span><b class="ht-up">${hi}</b></div>
        <div class="ht-kpi"><span>DAYS BELOW NOW</span><b>${belowPct.toFixed(1)}%</b></div>
      </div>
      <div class="ht-cv-wrap" data-canvas-kind="fear" data-panel="${p.id}">
        <canvas></canvas>
      </div>`;
  }

  function renderSTAB(p) {
    const data = S.world.get("stables:{}")?.data;
    if (!data) worldData("stables", {}, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!data) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading stablecoin supply..."}</div>`;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const hist = Array.isArray(data.history) ? data.history : [];
    const total = assets.reduce((a, b) => a + b.supply, 0) || (hist.length ? hist[hist.length - 1].totalUsd : 0);
    const h7 = hist.length > 7 ? hist[hist.length - 8].totalUsd : total;
    const h30 = hist.length > 30 ? hist[hist.length - 31].totalUsd : total;
    const chg7 = h7 > 0 ? ((total - h7) / h7) * 100 : 0;
    const chg30 = h30 > 0 ? ((total - h30) / h30) * 100 : 0;

    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>ALL STABLECOINS</span><b>${fmtCompact(total, "$")}</b></div>
        <div class="ht-kpi"><span>7 DAYS</span><b class="${clsSign(chg7)}">${fmtPct(chg7)}</b></div>
        <div class="ht-kpi"><span>30 DAYS</span><b class="${clsSign(chg30)}">${fmtPct(chg30)}</b></div>
        <div class="ht-kpi"><span>ON HYPERLIQUID</span><b class="ht-amber">${fmtCompact(data.hyperliquidUsd || 0, "$")}</b></div>
      </div>
      <div class="ht-cv-fixed" data-canvas-kind="stab" data-panel="${p.id}"><canvas></canvas></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Coin</th><th>Supply $</th><th>24H</th><th>7D</th><th>30D</th><th>Price $</th><th class="l">Backed by</th></tr></thead>
        <tbody>
          ${assets.slice(0, 40).map((a) => `<tr>
            <td class="l ht-amber">${esc(a.symbol)} <span class="ht-muted">${esc(a.name)}</span></td>
            <td class="ht-white">${fmtCompact(a.supply)}</td>
            <td class="${clsSign(a.chg24h)}">${fmtPct(a.chg24h, 2)}</td>
            <td class="${clsSign(a.chg7d)}">${fmtPct(a.chg7d, 2)}</td>
            <td class="${clsSign(a.chg30d)}">${fmtPct(a.chg30d, 2)}</td>
            <td>$${num(a.price, 1).toFixed(4)}</td>
            <td class="l ht-muted">${esc(a.backed)}</td>
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderDEFI(p) {
    const data = S.world.get("defi:{}")?.data;
    if (!data) worldData("defi", {}, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const tabRaw = (p.subTab || String(p.args || "").trim().toUpperCase() || S.defiTab || "APPS");
    const tab = ["APPS", "CHAINS", "FEES", "VOLUME", "EXCHANGES"].includes(tabRaw) ? tabRaw : "APPS";
    if (!data) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading DeFiLlama data..."}</div>`;

    const hist = Array.isArray(data.history) ? data.history : [];
    const totalTvl = hist.length ? hist[hist.length - 1].tvl : (data.protocols || []).reduce((a, b) => a + b.tvl, 0);
    const t7 = hist.length > 7 ? hist[hist.length - 8].tvl : totalTvl;
    const t30 = hist.length > 30 ? hist[hist.length - 31].tvl : totalTvl;
    const c7 = t7 > 0 ? ((totalTvl - t7) / t7) * 100 : 0;
    const c30 = t30 > 0 ? ((totalTvl - t30) / t30) * 100 : 0;

    let tableHtml = "";
    if (tab === "CHAINS") {
      tableHtml = `<table class="ht-tbl"><thead><tr><th class="l">Chain</th><th class="l">Token</th><th>Held $</th></tr></thead><tbody>
        ${(data.chains || []).map((c) => `<tr><td class="l ht-amber">${esc(c.name)}</td><td class="l ht-muted">${esc(c.symbol || "—")}</td><td class="ht-white">${fmtCompact(c.tvl)}</td></tr>`).join("")}
      </tbody></table>`;
    } else if (tab === "FEES") {
      tableHtml = `<table class="ht-tbl"><thead><tr><th class="l">Name</th><th class="l">Kind</th><th>24H Fees $</th><th>7D Fees $</th><th>24H %</th></tr></thead><tbody>
        ${(data.fees || []).map((f) => `<tr><td class="l ht-amber">${esc(f.name)}</td><td class="l ht-muted">${esc(f.kind)}</td><td class="ht-white">${fmtCompact(f.v24h)}</td><td>${fmtCompact(f.v7d)}</td><td class="${clsSign(f.chg1d)}">${fmtPct(f.chg1d, 1)}</td></tr>`).join("")}
      </tbody></table>`;
    } else if (tab === "VOLUME" || tab === "EXCHANGES") {
      tableHtml = `<table class="ht-tbl"><thead><tr><th class="l">Exchange</th><th class="l">Kind</th><th>24H Vol $</th><th>7D Vol $</th><th>24H %</th></tr></thead><tbody>
        ${(data.dexs || []).map((d) => `<tr><td class="l ht-amber">${esc(d.name)}</td><td class="l ht-muted">${esc(d.kind)}</td><td class="ht-white">${fmtCompact(d.v24h)}</td><td>${fmtCompact(d.v7d)}</td><td class="${clsSign(d.chg1d)}">${fmtPct(d.chg1d, 1)}</td></tr>`).join("")}
      </tbody></table>`;
    } else {
      tableHtml = `<table class="ht-tbl"><thead><tr><th class="l">Name</th><th class="l">Kind</th><th>Held $</th><th>24H</th><th>7D</th></tr></thead><tbody>
        ${(data.protocols || []).map((pr) => `<tr><td class="l ht-amber">${esc(pr.name)}</td><td class="l ht-muted">${esc(pr.kind)}</td><td class="ht-white">${fmtCompact(pr.tvl)}</td><td class="${clsSign(pr.chg1d)}">${fmtPct(pr.chg1d, 1)}</td><td class="${clsSign(pr.chg7d)}">${fmtPct(pr.chg7d, 1)}</td></tr>`).join("")}
      </tbody></table>`;
    }

    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>HELD IN ALL APPS</span><b>${fmtCompact(totalTvl, "$")}</b></div>
        <div class="ht-kpi"><span>7 DAYS</span><b class="${clsSign(c7)}">${fmtPct(c7)}</b></div>
        <div class="ht-kpi"><span>30 DAYS</span><b class="${clsSign(c30)}">${fmtPct(c30)}</b></div>
      </div>
      <div class="ht-ctrl">
        ${["APPS", "CHAINS", "FEES", "VOLUME", "EXCHANGES"].map((t) => `<button class="ht-pill${tab === t ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${t}">${t}</button>`).join("")}
      </div>
      <div class="ht-cv-fixed" data-canvas-kind="defi" data-panel="${p.id}"><canvas></canvas></div>
      ${tableHtml}`;
  }

  function renderHELD(p) {
    const coin = (p.subTab || String(p.args || "").trim().toUpperCase() || S.heldCoin) === "ETH" ? "ETH" : "BTC";
    const params = { coin };
    const key = `holders:${JSON.stringify(params)}`;
    const data = S.world.get(key)?.data;
    if (!data) worldData("holders", params, 1800000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const list = Array.isArray(data?.companies) ? data.companies : [];

    return `
      <div class="ht-ctrl">
        ${["BTC", "ETH"].map((c) => `<button class="ht-pill${coin === c ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${c}">${c}</button>`).join("")}
      </div>
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>${coin} HELD</span><b>${fmtCompact(data?.totalHoldings || 0)}</b></div>
        <div class="ht-kpi"><span>WORTH $</span><b>${fmtCompact(data?.totalValueUsd || 0, "$")}</b></div>
        <div class="ht-kpi"><span>OF ALL COINS</span><b>${data?.dominancePct ? data.dominancePct.toFixed(2) + "%" : "—"}</b></div>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">#</th><th class="l">Company</th><th class="l">Ticker</th><th class="l">Country</th><th>${coin} held</th><th>Worth $</th><th>Paid $</th><th>Profit %</th></tr></thead>
        <tbody>
          ${list.map((co, i) => `<tr>
            <td class="l ht-muted">${i + 1}</td>
            <td class="l ht-amber">${esc(co.name)}</td>
            <td class="l ht-white">${esc(co.ticker)}</td>
            <td class="l ht-muted">${esc(co.country)}</td>
            <td>${fmtCompact(co.holdings)}</td>
            <td class="ht-white">${fmtCompact(co.valueUsd)}</td>
            <td>${co.paidUsd > 0 ? fmtCompact(co.paidUsd) : "—"}</td>
            <td class="${co.paidUsd > 0 ? clsSign(co.profitPct) : "ht-muted"}">${co.paidUsd > 0 ? fmtPct(co.profitPct, 1) : "—"}</td>
          </tr>`).join("") || `<tr><td colspan="8" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading corporate holdings..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderOMON(p) {
    const coin = (p.subTab || String(p.args || "").trim().toUpperCase() || S.omonCoin) === "ETH" ? "ETH" : "BTC";
    const params = { coin };
    const key = `options:${JSON.stringify(params)}`;
    const data = S.world.get(key)?.data;
    if (!data) worldData("options", params, 90000).then((ok) => { if (ok) renderSinglePanel(p.id); });

    return `
      <div class="ht-ctrl">
        ${["BTC", "ETH"].map((c) => `<button class="ht-pill${coin === c ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${c}">${c}</button>`).join("")}
        <span class="ht-muted" style="margin-left:auto">${esc(data?.source || "Deribit")}</span>
      </div>
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>PRICE</span><b>${data?.spot ? fmtPx(data.spot) : "—"}</b></div>
        <div class="ht-kpi"><span>CALLS OPEN</span><b class="ht-up">${fmtCompact(data?.callsOpen || 0)}</b></div>
        <div class="ht-kpi"><span>PUTS OPEN</span><b class="ht-dn">${fmtCompact(data?.putsOpen || 0)}</b></div>
        <div class="ht-kpi"><span>PUTS PER CALL</span><b>${data?.pcr != null ? data.pcr.toFixed(2) : "—"}</b></div>
        <div class="ht-kpi"><span>WORTH OF BOTH</span><b>${fmtCompact(data?.notionalUsd || 0, "$")}</b></div>
      </div>
      <div class="ht-sec-hd"><span>BY EXPIRY</span><span>MAX PAIN</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Expiry</th><th>Calls</th><th>Puts</th><th>Puts/call</th><th>Implied vol</th><th>Max pain $</th><th>From price</th></tr></thead>
        <tbody>
          ${(data?.expiries || []).map((e) => `<tr>
            <td class="l ht-amber">${esc(e.expiry)}</td>
            <td class="ht-up">${fmtCompact(e.calls)}</td>
            <td class="ht-dn">${fmtCompact(e.puts)}</td>
            <td>${e.pcr.toFixed(2)}</td>
            <td>${e.iv.toFixed(1)}%</td>
            <td class="ht-white">${fmtPx(e.maxPain)}</td>
            <td class="${clsSign(e.fromSpotPct)}">${fmtPct(e.fromSpotPct, 1)}</td>
          </tr>`).join("") || `<tr><td colspan="7" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading Deribit options chain..."}</td></tr>`}
        </tbody>
      </table>
      <div class="ht-sec-hd"><span>TOP STRIKES BY OPEN INTEREST</span><span>${coin}</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Strike $</th><th>Calls</th><th>Puts</th><th>From price</th></tr></thead>
        <tbody>
          ${(data?.strikes || []).slice(0, 15).map((s) => `<tr>
            <td class="l ht-amber">${fmtPx(s.strike)}</td>
            <td class="ht-up">${fmtCompact(s.calls)}</td>
            <td class="ht-dn">${fmtCompact(s.puts)}</td>
            <td class="${clsSign(s.fromSpotPct)}">${fmtPct(s.fromSpotPct, 1)}</td>
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderIVOL(p) {
    const data = S.world.get("ivol:{}")?.data;
    if (!data) worldData("ivol", {}, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const statRow = (label, arr) => {
      if (!Array.isArray(arr) || !arr.length) return `<tr><td class="l ht-amber">${label}</td><td colspan="7" class="ht-muted">Loading...</td></tr>`;
      const vals = arr.map((x) => x.close);
      const now = vals[vals.length - 1];
      const d7 = vals[Math.max(0, vals.length - 8)];
      const d30 = vals[Math.max(0, vals.length - 31)];
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const pctBelow = (vals.filter((v) => v <= now).length / vals.length) * 100;
      const dayMove = now / Math.sqrt(365);
      return `<tr>
        <td class="l ht-amber">${label}</td>
        <td class="ht-white">${now.toFixed(1)}%</td>
        <td>${d7.toFixed(1)}%</td>
        <td>${d30.toFixed(1)}%</td>
        <td>${lo.toFixed(1)}%</td>
        <td>${hi.toFixed(1)}%</td>
        <td>${pctBelow.toFixed(1)}%</td>
        <td class="ht-blue">±${dayMove.toFixed(2)}%</td>
      </tr>`;
    };
    return `
      <table class="ht-tbl" style="flex-shrink:0">
        <thead><tr><th class="l">Index</th><th>Now</th><th>7D ago</th><th>30D ago</th><th>1Y low</th><th>1Y high</th><th>Days below</th><th>Day move it means</th></tr></thead>
        <tbody>
          ${statRow("BTC DVOL", data?.btc)}
          ${statRow("ETH DVOL", data?.eth)}
        </tbody>
      </table>
      <div class="ht-cv-wrap" data-canvas-kind="ivol" data-panel="${p.id}">
        <canvas></canvas>
        ${!data ? `<div class="ht-pad ht-muted" style="position:relative;z-index:2">${S.airplaneMode ? "Airplane Mode ON." : "Loading Deribit 30D Implied Volatility..."}</div>` : ""}
      </div>`;
  }

  function renderGC(p) {
    const data = S.world.get("yields:{}")?.data;
    if (!data) worldData("yields", {}, 900000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const tenors = Array.isArray(data?.tenors) ? data.tenors : [];
    const sp = data?.spreads || {};
    return `
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>10Y LESS 2Y</span><b class="${clsSign(sp.s10y2yBp)}">${sp.s10y2yBp != null ? `${sp.s10y2yBp >= 0 ? "+" : ""}${sp.s10y2yBp} BP` : "—"}</b></div>
        <div class="ht-kpi"><span>10Y LESS 3M</span><b class="${clsSign(sp.s10y3mBp)}">${sp.s10y3mBp != null ? `${sp.s10y3mBp >= 0 ? "+" : ""}${sp.s10y3mBp} BP` : "—"}</b></div>
        <div class="ht-kpi"><span>A MONTH AGO, 10Y LESS 2Y</span><b>${sp.s10y2y1mAgoBp != null ? `${sp.s10y2y1mAgoBp >= 0 ? "+" : ""}${sp.s10y2y1mAgoBp} BP` : "—"}</b></div>
        <div class="ht-kpi"><span>AS OF</span><b class="ht-amber">${esc(data?.asOf || "—")}</b></div>
      </div>
      <div class="ht-cv-fixed" data-canvas-kind="gc" data-panel="${p.id}"><canvas></canvas></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Metric</th>${tenors.map((t) => `<th>${esc(t.tenor)}</th>`).join("")}</tr></thead>
        <tbody>
          ${tenors.length ? `
            <tr><td class="l ht-white">Yield, %</td>${tenors.map((t) => `<td class="ht-white">${t.yield.toFixed(2)}</td>`).join("")}</tr>
            <tr><td class="l ht-amber">1 day, BP</td>${tenors.map((t) => `<td class="${clsSign(t.bp1d)}">${t.bp1d >= 0 ? "+" : ""}${t.bp1d.toFixed(1)}</td>`).join("")}</tr>
            <tr><td class="l ht-amber">1 week, BP</td>${tenors.map((t) => `<td class="${clsSign(t.bp1w)}">${t.bp1w >= 0 ? "+" : ""}${t.bp1w.toFixed(1)}</td>`).join("")}</tr>
            <tr><td class="l ht-amber">1 month, BP</td>${tenors.map((t) => `<td class="${clsSign(t.bp1m)}">${t.bp1m >= 0 ? "+" : ""}${t.bp1m.toFixed(1)}</td>`).join("")}</tr>
            <tr><td class="l ht-amber">1 year, BP</td>${tenors.map((t) => `<td class="${clsSign(t.bp1y)}">${t.bp1y >= 0 ? "+" : ""}${t.bp1y.toFixed(1)}</td>`).join("")}</tr>
          ` : `<tr><td class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading US Treasury yield curve..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderFXC(p) {
    const data = S.world.get("fx:{}")?.data;
    if (!data) worldData("fx", {}, 900000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const majors = Array.isArray(data?.majors) ? data.majors : [];
    const rates = data?.rates || {};
    const table = Array.isArray(data?.table) ? data.table : [];

    return `
      <div class="ht-sec-hd"><span>1 OF THESE IS (CROSS RATES)</span><span>AS OF ${esc(data?.asOf || "—")}</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">CCY</th>${majors.map((m) => `<th>${m}</th>`).join("")}</tr></thead>
        <tbody>
          ${majors.map((rCcy) => `<tr>
            <td class="l ht-amber">${rCcy}</td>
            ${majors.map((cCcy) => {
              if (rCcy === cCcy) return `<td class="ht-muted">1.000</td>`;
              const rUsd = num(rates[rCcy], 1);
              const cUsd = num(rates[cCcy], 1);
              const cross = rUsd > 0 ? cUsd / rUsd : 0;
              return `<td>${cross >= 50 ? cross.toFixed(2) : cross.toFixed(4)}</td>`;
            }).join("")}
          </tr>`).join("") || `<tr><td class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading ECB currency rates..."}</td></tr>`}
        </tbody>
      </table>
      <div class="ht-sec-hd"><span>AGAINST THE DOLLAR</span><span>ECB REFERENCE</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Currency</th><th>Per $1</th><th>1 day</th><th>1 week</th><th>1 month</th><th>1 year</th></tr></thead>
        <tbody>
          ${table.map((r) => `<tr>
            <td class="l ht-amber">${esc(r.ccy)}</td>
            <td class="ht-white">${r.perUsd >= 50 ? r.perUsd.toFixed(2) : r.perUsd.toFixed(4)}</td>
            <td class="${clsSign(r.chg1d)}">${fmtPct(r.chg1d, 2)}</td>
            <td class="${clsSign(r.chg1w)}">${fmtPct(r.chg1w, 2)}</td>
            <td class="${clsSign(r.chg1m)}">${fmtPct(r.chg1m, 2)}</td>
            <td class="${clsSign(r.chg1y)}">${fmtPct(r.chg1y, 2)}</td>
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  function renderCHAIN(p) {
    const data = S.world.get("bitcoin:{}")?.data;
    if (!data) worldData("bitcoin", {}, 60000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    if (!data) return `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading Bitcoin network metrics (mempool.space)..."}</div>`;
    const estHalvingMs = Date.now() + (data.halvingBlocksLeft || 0) * 600 * 1000;
    return `
      <div class="ht-kv" style="flex-shrink:0">
        <span class="ht-kv-k">BLOCK</span><span class="ht-kv-v">${(data.height || 0).toLocaleString()}</span>
        <span class="ht-kv-k">COMPUTING POWER</span><span class="ht-kv-v">${data.currentHashrateEhs || 0} EH/S</span>
        <span class="ht-kv-k">DIFFICULTY</span><span class="ht-kv-v">${data.currentDifficultyT || 0} T</span>
        <span class="ht-kv-k">NEXT CHANGE, EXPECTED</span><span class="ht-kv-v ${clsSign(data.difficultyChangePct)}">${fmtPct(data.difficultyChangePct)} (${data.remainingBlocks} blocks)</span>
        <span class="ht-kv-k">CHANGE BEFORE</span><span class="ht-kv-v ${clsSign(data.previousRetargetPct)}">${fmtPct(data.previousRetargetPct)}</span>
        <span class="ht-kv-k">TIME PER BLOCK</span><span class="ht-kv-v">${(data.timeAvgSec / 60).toFixed(2)} MIN</span>
        <span class="ht-kv-k">FEE, NEXT BLOCK / 1 HOUR</span><span class="ht-kv-v">${data.fastestFee} / ${data.hourFee} SAT/VB</span>
        <span class="ht-kv-k">WAITING PAYMENTS</span><span class="ht-kv-v">${(data.mempoolCount || 0).toLocaleString()}</span>
        <span class="ht-kv-k">NEXT HALVING</span><span class="ht-kv-v">${(data.halvingBlocksLeft || 0).toLocaleString()} blocks (~${new Date(estHalvingMs).toISOString().slice(0, 10)})</span>
      </div>
      <div class="ht-cv-fixed" data-canvas-kind="chain" data-panel="${p.id}"><canvas></canvas></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Block</th><th class="l">Made</th><th>Payments</th><th>Size MB</th></tr></thead>
        <tbody>
          ${(data.blocks || []).map((b) => `<tr>
            <td class="l ht-amber">${b.height}</td>
            <td class="l ht-muted">${fmtTime(b.ts * 1000)}</td>
            <td>${b.txCount.toLocaleString()}</td>
            <td>${b.sizeMb.toFixed(2)}</td>
          </tr>`).join("")}
        </tbody>
      </table>`;
  }

  /* ----------------- ACCOUNTS Screens (33-39) ----------------- */

  function renderAddrBar(p, addr, kindLabel) {
    return `
      <div class="ht-ctrl">
        <span class="ht-amber">${kindLabel}:</span>
        <input class="ht-in" style="flex:1;min-width:160px" data-addr-input="${p.id}" value="${esc(addr)}" placeholder="0x..." />
        <button class="ht-go-sm" data-act="addr-go" data-panel="${p.id}">GO</button>
        <button class="ht-pill" data-act="addr-hlp" data-panel="${p.id}">HLP</button>
      </div>`;
  }

  function renderTOP(p) {
    const tokens = String(p.args || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    const win = tokens.find((t) => /^(1D|1W|1M|ALL)$/.test(t)) || S.topWin || "1D";
    const sort = tokens.find((t) => /^(PROFIT|LOSS|RETURN|VOLUME)$/.test(t)) || S.topSort || "PROFIT";
    const params = { window: win.toLowerCase(), sort: sort.toLowerCase(), limit: "60" };
    const key = `leaderboard:${JSON.stringify(params)}`;
    const data = S.world.get(key)?.data;
    if (!data) worldData("leaderboard", params, 300000).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const rows = Array.isArray(data?.rows) ? data.rows : [];

    return `
      <div class="ht-ctrl">
        ${["1D", "1W", "1M", "ALL"].map((w) => `<button class="ht-pill${win === w ? " is-on" : ""}" data-act="top-opt" data-panel="${p.id}" data-win="${w}" data-sort="${sort}">${w}</button>`).join("")}
        <span class="ht-sep"></span>
        ${["PROFIT", "LOSS", "RETURN", "VOLUME"].map((s) => `<button class="ht-pill${sort === s ? " is-on" : ""}" data-act="top-opt" data-panel="${p.id}" data-win="${win}" data-sort="${s}">${s}</button>`).join("")}
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">#</th><th class="l">Trader</th><th>Account $</th><th>Profit $</th><th>Return %</th><th>Volume $</th></tr></thead>
        <tbody>
          ${rows.map((r, i) => `<tr class="ht-click" data-act="inspect-addr" data-addr="${esc(r.address)}">
            <td class="l ht-muted">${i + 1}</td>
            <td class="l ht-amber">${esc(r.name || shortAddr(r.address))}</td>
            <td class="ht-white">${fmtCompact(r.accountValue)}</td>
            <td class="${clsSign(r.pnl)}">${r.pnl >= 0 ? "+" : ""}${fmtCompact(r.pnl)}</td>
            <td class="${clsSign(r.roi)}">${fmtPct(r.roi, 1)}</td>
            <td>${fmtCompact(r.volume)}</td>
          </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading Hyperliquid leaderboard..."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderPORT(p) {
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(String(p.args || "").trim()) ? String(p.args).trim() : S.activeAddress).toLowerCase();
    const data = S.account.get(`port:${addr}`)?.data;
    if (!data) ensureAccountData(addr, "port").then((ok) => { if (ok) renderSinglePanel(p.id); });
    const ms = data?.ch?.marginSummary || {};
    const positions = Array.isArray(data?.ch?.assetPositions) ? data.ch.assetPositions.map((x) => x.position).filter((x) => x && Math.abs(num(x.szi)) > 0) : [];
    const openPnl = positions.reduce((a, b) => a + num(b.unrealizedPnl), 0);
    const spotBals = Array.isArray(data?.sp?.balances) ? data.sp.balances.filter((b) => num(b.total) > 0) : [];
    const subs = Array.isArray(data?.subs) ? data.subs : [];

    return `
      ${renderAddrBar(p, addr, "ADDRESS")}
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>PERP EQUITY</span><b>${fmtCompact(num(ms.accountValue), "$")}</b></div>
        <div class="ht-kpi"><span>POSITION VALUE</span><b>${fmtCompact(num(ms.totalNtlPos), "$")}</b></div>
        <div class="ht-kpi"><span>OPEN P&L</span><b class="${clsSign(openPnl)}">${openPnl >= 0 ? "+" : ""}${fmtCompact(openPnl, "$")}</b></div>
        <div class="ht-kpi"><span>SUB-ACCOUNTS</span><button class="ht-pill" data-act="toggle-port-subs" data-panel="${p.id}">${subs.length} ${S.portShowSubs ? "HIDE" : "SHOW"}</button></div>
      </div>
      ${S.portShowSubs && subs.length ? `
        <div class="ht-sec-hd"><span>SUB-ACCOUNTS (${subs.length})</span><span>CLICK TO INSPECT</span></div>
        <table class="ht-tbl"><tbody>
          ${subs.map((s) => `<tr class="ht-click" data-act="inspect-addr" data-addr="${esc(s.subAccountUser)}">
            <td class="l ht-amber">${esc(s.name || shortAddr(s.subAccountUser))}</td>
            <td class="l ht-muted">${shortAddr(s.subAccountUser)}</td>
            <td class="ht-white">${fmtCompact(num(s?.clearinghouseState?.marginSummary?.accountValue), "$")}</td>
          </tr>`).join("")}
        </tbody></table>` : ""}
      <div class="ht-sec-hd"><span>PERP POSITIONS (${positions.length})</span><span>LIVE</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Position</th><th>Size</th><th>Entry</th><th>Value $</th><th>Liq</th><th>P&L $</th></tr></thead>
        <tbody>
          ${positions.map((pos) => {
            const sz = num(pos.szi);
            return `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(pos.coin)}">
              <td class="l"><span class="${sz >= 0 ? "ht-up" : "ht-dn"}">${sz >= 0 ? "LONG" : "SHORT"}</span> <b class="ht-amber">${esc(pos.coin)}</b></td>
              <td>${Math.abs(sz).toLocaleString("en-US", { maximumFractionDigits: 4 })}</td>
              <td>${fmtPx(num(pos.entryPx))}</td>
              <td class="ht-white">${fmtCompact(Math.abs(num(pos.positionValue)))}</td>
              <td class="ht-dn">${num(pos.liquidationPx) > 0 ? fmtPx(num(pos.liquidationPx)) : "—"}</td>
              <td class="${clsSign(num(pos.unrealizedPnl))}">${num(pos.unrealizedPnl) >= 0 ? "+" : ""}${fmtCompact(num(pos.unrealizedPnl))}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="6" class="l ht-muted">${data ? "No open perp positions." : (S.airplaneMode ? "Airplane Mode ON." : "Loading account positions...")}</td></tr>`}
        </tbody>
      </table>
      <div class="ht-sec-hd"><span>SPOT BALANCES (${spotBals.length})</span><span>TOTAL / HOLD</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Spot balance</th><th>Total</th><th>On hold</th></tr></thead>
        <tbody>
          ${spotBals.slice(0, 25).map((b) => `<tr><td class="l ht-amber">${esc(b.coin)}</td><td class="ht-white">${num(b.total).toLocaleString("en-US", { maximumFractionDigits: 4 })}</td><td class="ht-muted">${num(b.hold).toFixed(4)}</td></tr>`).join("") || `<tr><td colspan="3" class="l ht-muted">No spot balances.</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderSUBS(p) {
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(String(p.args || "").trim()) ? String(p.args).trim() : S.activeAddress).toLowerCase();
    const data = S.account.get(`subs:${addr}`)?.data;
    if (data == null) ensureAccountData(addr, "subs").then((ok) => { if (ok) renderSinglePanel(p.id); });
    const list = Array.isArray(data) ? data : [];
    return `
      ${renderAddrBar(p, addr, "MASTER")}
      <div class="ht-sec-hd"><span>SUB-ACCOUNTS</span><span>${list.length} FOUND</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">#</th><th class="l">Sub-account</th><th class="l">Address</th><th>Held $</th><th>Positions $</th><th>Count</th><th>Open P&L</th></tr></thead>
        <tbody>
          ${list.map((s, i) => {
            const ms = s?.clearinghouseState?.marginSummary || {};
            const aps = Array.isArray(s?.clearinghouseState?.assetPositions) ? s.clearinghouseState.assetPositions : [];
            const pnl = aps.reduce((a, b) => a + num(b?.position?.unrealizedPnl), 0);
            return `<tr class="ht-click" data-act="inspect-addr" data-addr="${esc(s.subAccountUser)}">
              <td class="l ht-muted">${i + 1}</td>
              <td class="l ht-amber">${esc(s.name || `Sub ${i + 1}`)}</td>
              <td class="l ht-blue">${shortAddr(s.subAccountUser)}</td>
              <td class="ht-white">${fmtCompact(num(ms.accountValue))}</td>
              <td>${fmtCompact(num(ms.totalNtlPos))}</td>
              <td>${aps.length}</td>
              <td class="${clsSign(pnl)}">${pnl >= 0 ? "+" : ""}${fmtCompact(pnl)}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="7" class="l ht-muted">${data == null ? (S.airplaneMode ? "Airplane Mode ON." : "Loading sub-accounts...") : "No sub-accounts found."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderORD(p) {
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(String(p.args || "").trim()) ? String(p.args).trim() : S.activeAddress).toLowerCase();
    const data = S.account.get(`ord:${addr}`)?.data;
    if (data == null) ensureAccountData(addr, "ord").then((ok) => { if (ok) renderSinglePanel(p.id); });
    const list = Array.isArray(data) ? data : [];
    return `
      ${renderAddrBar(p, addr, "ADDRESS")}
      <div class="ht-sec-hd"><span>OPEN ORDERS</span><span>${list.length} OPEN</span></div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Placed</th><th class="l">Security</th><th class="l">Side</th><th class="l">Type</th><th>Price</th><th>Trigger</th><th>Left</th><th>Of</th><th>From last</th></tr></thead>
        <tbody>
          ${list.slice(0, 100).map((o) => {
            const u = resolveSec(o.coin);
            const px = num(o.limitPx);
            const diff = u && u.last > 0 ? ((px - u.last) / u.last) * 100 : 0;
            const isBuy = String(o.side || "").toUpperCase() === "B";
            return `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(o.coin)}">
              <td class="l ht-muted">${fmtTime(num(o.timestamp))}</td>
              <td class="l ht-amber">${esc(o.coin)}</td>
              <td class="l ${isBuy ? "ht-up" : "ht-dn"}">${isBuy ? "BUY" : "SELL"}</td>
              <td class="l ht-muted">${esc(o.orderType || "Limit")}</td>
              <td class="ht-white">${fmtPx(px)}</td>
              <td>${o.isTrigger ? fmtPx(num(o.triggerPx)) : "—"}</td>
              <td>${o.sz}</td>
              <td class="ht-muted">${o.origSz || o.sz}</td>
              <td class="${clsSign(diff)}">${u ? fmtPct(diff, 2) : "—"}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="9" class="l ht-muted">${data == null ? (S.airplaneMode ? "Airplane Mode ON." : "Loading open orders...") : "No open orders."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderBLOT(p) {
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(String(p.args || "").trim()) ? String(p.args).trim() : S.activeAddress).toLowerCase();
    const data = S.account.get(`blot:${addr}`)?.data;
    if (data == null) ensureAccountData(addr, "blot").then((ok) => { if (ok) renderSinglePanel(p.id); });
    const list = Array.isArray(data) ? data.slice(0, 120) : [];
    const traded = list.reduce((a, f) => a + num(f.px) * num(f.sz), 0);
    const closedPnl = list.reduce((a, f) => a + num(f.closedPnl), 0);
    const since = list.length ? fmtDateShort(num(list[list.length - 1].time)) : "—";

    return `
      ${renderAddrBar(p, addr, "ADDRESS")}
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>LATEST FILLS</span><b>${list.length}</b></div>
        <div class="ht-kpi"><span>TRADED $</span><b>${fmtCompact(traded, "$")}</b></div>
        <div class="ht-kpi"><span>CLOSED P&L</span><b class="${clsSign(closedPnl)}">${closedPnl >= 0 ? "+" : ""}${fmtCompact(closedPnl, "$")}</b></div>
        <div class="ht-kpi"><span>SINCE</span><b class="ht-amber">${since}</b></div>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Time</th><th class="l">Security</th><th class="l">What</th><th>Price</th><th>Size</th><th>Value $</th><th>Fee</th><th>Closed P&L</th></tr></thead>
        <tbody>
          ${list.map((f) => {
            const val = num(f.px) * num(f.sz);
            const cp = num(f.closedPnl);
            return `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(f.coin)}">
              <td class="l ht-muted">${fmtTime(num(f.time))}</td>
              <td class="l ht-amber">${esc(f.coin)}</td>
              <td class="l">${esc(f.dir || f.side || "FILL")}</td>
              <td>${fmtPx(num(f.px))}</td>
              <td>${f.sz}</td>
              <td class="ht-white">${fmtCompact(val)}</td>
              <td class="ht-muted">${fmtCompact(num(f.fee), "$")}</td>
              <td class="${cp === 0 ? "ht-muted" : clsSign(cp)}">${cp === 0 ? "—" : `${cp >= 0 ? "+" : ""}${fmtCompact(cp)}`}</td>
            </tr>`;
          }).join("") || `<tr><td colspan="8" class="l ht-muted">${data == null ? (S.airplaneMode ? "Airplane Mode ON." : "Loading latest fills...") : "No recent fills."}</td></tr>`}
        </tbody>
      </table>`;
  }

  function extractPortfolioWindow(portArr, winCode) {
    if (!Array.isArray(portArr)) return null;
    const map = { "1D": "day", "1W": "week", "1M": "month", ALL: "allTime" };
    const k = map[winCode] || "month";
    const found = portArr.find((x) => Array.isArray(x) && x[0] === k);
    return found && typeof found[1] === "object" ? found[1] : null;
  }

  function renderPERF(p) {
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(String(p.args || "").trim()) ? String(p.args).trim() : S.activeAddress).toLowerCase();
    const win = p.subTab || S.perfWin || "1M";
    const data = S.account.get(`perf:${addr}`)?.data;
    if (data == null) ensureAccountData(addr, "perf").then((ok) => { if (ok) renderSinglePanel(p.id); });
    const wObj = extractPortfolioWindow(data, win);
    const pnlH = Array.isArray(wObj?.pnlHistory) ? wObj.pnlHistory : [];
    const eqH = Array.isArray(wObj?.accountValueHistory) ? wObj.accountValueHistory : [];
    const lastPnl = pnlH.length ? num(pnlH[pnlH.length - 1][1]) : 0;
    const lastEq = eqH.length ? num(eqH[eqH.length - 1][1]) : 0;

    return `
      ${renderAddrBar(p, addr, "ADDRESS")}
      <div class="ht-ctrl">
        ${["1D", "1W", "1M", "ALL"].map((w) => `<button class="ht-pill${win === w ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${w}">${w}</button>`).join("")}
      </div>
      <div class="ht-kpi-bar">
        <div class="ht-kpi"><span>PROFIT IN THIS TIME</span><b class="${clsSign(lastPnl)}">${lastPnl >= 0 ? "+" : ""}${fmtCompact(lastPnl, "$")}</b></div>
        <div class="ht-kpi"><span>ACCOUNT VALUE</span><b>${fmtCompact(lastEq, "$")}</b></div>
        <div class="ht-kpi"><span>TRADED</span><b>${fmtCompact(num(wObj?.vlm), "$")}</b></div>
      </div>
      <div class="ht-cv-wrap" data-canvas-kind="perf" data-panel="${p.id}" data-addr="${esc(addr)}" data-win="${win}">
        <canvas></canvas>
        ${!pnlH.length ? `<div class="ht-pad ht-muted" style="position:relative;z-index:2">${data == null ? (S.airplaneMode ? "Airplane Mode ON." : "Loading performance history...") : "No performance series for this window."}</div>` : ""}
      </div>`;
  }

  function renderVLT(p) {
    const arg = String(p.args || "").trim();
    const addr = (/^0x[0-9a-fA-F]{40}$/.test(arg) ? arg : S.activeVault || HLP_VAULT_ADDR).toLowerCase();
    const win = p.subTab || S.vltWin || "1M";
    const data = S.vault.get(addr)?.data;
    if (!data) ensureVaultData(addr).then((ok) => { if (ok) renderSinglePanel(p.id); });
    const wObj = extractPortfolioWindow(data?.portfolio, win);
    const eqH = Array.isArray(wObj?.accountValueHistory) ? wObj.accountValueHistory : [];
    const tvl = eqH.length ? num(eqH[eqH.length - 1][1]) : 0;

    return `
      <div class="ht-ctrl">
        <span class="ht-amber">VAULT:</span>
        <input class="ht-in" style="flex:1;min-width:150px" data-vlt-input="${p.id}" value="${esc(addr)}" placeholder="0x... or HLP" />
        <button class="ht-go-sm" data-act="vlt-go" data-panel="${p.id}">GO</button>
        <button class="ht-pill" data-act="vlt-hlp" data-panel="${p.id}">HLP</button>
        ${["1D", "1W", "1M", "ALL"].map((w) => `<button class="ht-pill${win === w ? " is-on" : ""}" data-act="panel-subtab" data-panel="${p.id}" data-val="${w}">${w}</button>`).join("")}
      </div>
      ${data ? `
        <div class="ht-kv" style="flex-shrink:0">
          <span class="ht-kv-k">NAME</span><span class="ht-kv-v">${esc(data.name || shortAddr(addr))}</span>
          <span class="ht-kv-k">VALUE</span><span class="ht-kv-v">${fmtCompact(tvl, "$")}</span>
          <span class="ht-kv-k">YEARLY RETURN, AS GIVEN</span><span class="ht-kv-v ${clsSign(num(data.apr))}">${fmtPct(num(data.apr) * 100, 1)}</span>
          <span class="ht-kv-k">LEADER TAKES</span><span class="ht-kv-v">${(num(data.leaderCommission) * 100).toFixed(1)}%</span>
          <span class="ht-kv-k">DEPOSITS</span><span class="ht-kv-v">${data.allowDeposits ? "OPEN" : "CLOSED"}</span>
          <span class="ht-kv-k">POSITIONS</span><span class="ht-kv-v"><button class="ht-pill" data-act="inspect-addr" data-addr="${esc(addr)}">OPEN IN PORT →</button></span>
        </div>
        ${data.description ? `<div class="ht-pad ht-muted" style="font-size:10.5px;flex-shrink:0">${esc(String(data.description).slice(0, 260))}</div>` : ""}
      ` : `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading Hyperliquid vault details..."}</div>`}
      <div class="ht-cv-wrap" data-canvas-kind="vlt" data-panel="${p.id}" data-addr="${esc(addr)}" data-win="${win}">
        <canvas></canvas>
      </div>`;
  }

  /* ----------------- SOCIAL Screen (40: CHAT) ----------------- */

  function formatChatText(raw) {
    const safe = esc(raw);
    return safe.replace(/\$([A-Za-z0-9:._-]{2,14})/g, (m, sym) => {
      const sec = resolveSec(sym);
      if (!sec) return m;
      return `<button class="ht-chat-tag" data-act="pick-sec" data-panel="${S.activePanel}" data-sym="${esc(sec.coin)}">$${esc(sec.label)} ${fmtPx(sec.last)} ${fmtPct(sec.chgPct, 1)}</button>`;
    });
  }

  function renderCHAT(p, sec) {
    const argRoom = String(p.args || "").trim().toUpperCase();
    const room = argRoom || S.chatRoom || "MAIN";
    const msgs = S.chatMessages.filter((m) => m.room === room || (room === "MAIN" && m.room === "ALL")).slice(-60);
    const vote = S.chatVotes[room] || { bull: 0, bear: 0, mine: "" };
    const roomSec = room !== "MAIN" ? resolveSec(room) : sec;
    // Blend user votes with live market breadth / momentum baseline
    const baseBull = roomSec ? (roomSec.chgPct >= 0 ? 58 : 42) : 50;
    const totalV = vote.bull + vote.bear;
    const bullPct = totalV > 0 ? Math.round((vote.bull / totalV) * 100) : baseBull;
    const bearPct = 100 - bullPct;

    return `
      <div class="ht-ctrl">
        <button class="ht-pill${room === "MAIN" ? " is-on" : ""}" data-act="chat-room" data-panel="${p.id}" data-room="MAIN">MAIN</button>
        ${sec ? `<button class="ht-pill${room === sec.label ? " is-on" : ""}" data-act="chat-room" data-panel="${p.id}" data-room="${esc(sec.label)}">${esc(sec.label)}</button>` : ""}
        <button class="ht-pill${vote.mine === "bull" ? " is-on" : ""}" data-act="chat-vote" data-room="${esc(room)}" data-side="bull">BULL ${bullPct}%</button>
        <button class="ht-pill${vote.mine === "bear" ? " is-on" : ""}" data-act="chat-vote" data-room="${esc(room)}" data-side="bear">BEAR ${bearPct}%</button>
        <span class="ht-muted" style="margin-left:auto;font-size:10.5px">Local room · $TICKER tags live</span>
      </div>
      <div class="ht-chat-log" data-chat-log="${p.id}">
        ${msgs.map((m) => `
          <div class="ht-chat-msg">
            <span class="ht-muted">${fmtTime(m.ts)}</span>
            <b class="${m.sys ? "ht-blue" : "ht-amber"}">${esc(m.nick)}:</b>
            <span>${formatChatText(m.text)}</span>
          </div>`).join("") || `<div class="ht-muted">No notes in ${esc(room)} yet. Type below with $BTC or $ETH tags.</div>`}
      </div>
      <div class="ht-ctrl" style="border-top:1px solid #222832;border-bottom:0">
        ${!S.chatNick ? `
          <input class="ht-in" style="flex:1" data-chat-nick="${p.id}" placeholder="Pick a name" />
          <button class="ht-go-sm" data-act="chat-join" data-panel="${p.id}">JOIN</button>
        ` : `
          <span class="ht-amber" style="font-weight:700">${esc(S.chatNick)}</span>
          <input class="ht-in" style="flex:1" data-chat-msg="${p.id}" data-room="${esc(room)}" placeholder="Message ${esc(room)} (use $BTC for live price)" />
          <button class="ht-go-sm" data-act="chat-send" data-panel="${p.id}" data-room="${esc(room)}">SEND</button>
        `}
      </div>`;
  }

  /* ----------------- TOOLS Screens (41-46) ----------------- */

  function renderW(p, sec) {
    const items = S.watchlist.map((id) => resolveSec(id)).filter(Boolean);
    return `
      <div class="ht-ctrl">
        ${sec ? `<button class="ht-pill" data-act="add-watch" data-sym="${esc(sec.coin)}">+ ADD ${esc(sec.label)}</button>` : ""}
        <span class="ht-muted" style="margin-left:auto;font-size:10.5px">Try: W ADD BTC GOLD</span>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th>Last</th><th>24H %</th><th>Volume $</th><th>Fund 1H</th><th></th></tr></thead>
        <tbody>
          ${items.map((u, i) => `<tr class="ht-click" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(u.coin)}">
            <td class="l"><span class="ht-muted">${i + 1})</span> <span class="ht-amber">${esc(u.label)}</span>${u.dex ? `<span class="ht-venue">${esc(u.venue)}</span>` : ""}</td>
            <td class="ht-white">${fmtPx(u.last)}</td>
            <td class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct)}</td>
            <td>${fmtCompact(u.vol)}</td>
            <td class="${clsSign(u.funding)}">${fmtFund(u.funding)}</td>
            <td><button class="ht-muted" data-act="rm-watch" data-sym="${esc(u.coin)}" title="Remove">×</button></td>
          </tr>`).join("") || `<tr><td colspan="6" class="l ht-muted">Watchlist is empty. Run W ADD BTC ETH.</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderALRT(p, sec) {
    return `
      <div class="ht-ctrl">
        <input class="ht-in" style="width:76px" data-alrt-sym="${p.id}" value="${esc(sec?.label || "BTC")}" placeholder="BTC" />
        <select class="ht-in" style="width:52px" data-alrt-op="${p.id}"><option value=">">&gt;</option><option value="<">&lt;</option></select>
        <input class="ht-in" style="width:96px" data-alrt-px="${p.id}" placeholder="100K" />
        <button class="ht-go-sm" data-act="alrt-add" data-panel="${p.id}">ADD</button>
        <span class="ht-muted" style="margin-left:auto;font-size:10.5px">ALRT BTC &gt; 100K</span>
      </div>
      <table class="ht-tbl">
        <thead><tr><th class="l">Security</th><th class="l">When</th><th>Last</th><th>To go</th><th class="l">State</th><th></th></tr></thead>
        <tbody>
          ${S.alerts.map((a, idx) => {
            const u = resolveSec(a.sym);
            const last = u ? u.last : 0;
            const toGo = last > 0 ? ((a.target - last) / last) * 100 : 0;
            return `<tr>
              <td class="l ht-amber">${esc(u ? u.label : a.sym)}</td>
              <td class="l">${a.op} ${fmtPx(a.target)}</td>
              <td class="ht-white">${last > 0 ? fmtPx(last) : "—"}</td>
              <td class="${clsSign(toGo)}">${last > 0 ? fmtPct(toGo, 2) : "—"}</td>
              <td class="l ${a.triggered ? "ht-up" : "ht-muted"}">${a.triggered ? "TRIGGERED" : "WATCHING"}</td>
              <td><button class="ht-muted" data-act="alrt-rm" data-idx="${idx}">×</button></td>
            </tr>`;
          }).join("") || `<tr><td colspan="6" class="l ht-muted">No active price alerts. Add one above or type ALRT BTC &gt; 100K.</td></tr>`}
        </tbody>
      </table>`;
  }

  function renderTIME() {
    const now = new Date();
    return `
      <table class="ht-tbl">
        <thead><tr><th class="l">City</th><th class="l">Day</th><th class="l">Time</th><th class="l">Stock exchange hours</th><th class="l">Now</th></tr></thead>
        <tbody>
          ${WORLD_EXCHANGES.map((ex) => {
            let dayStr = "—";
            let timeStr = "—";
            let isOpen = Boolean(ex.alwaysOpen);
            try {
              const parts = new Intl.DateTimeFormat("en-US", {
                timeZone: ex.tz,
                weekday: "short",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              }).formatToParts(now);
              const getP = (t) => parts.find((x) => x.type === t)?.value || "";
              dayStr = getP("weekday").toUpperCase();
              const hh = Number(getP("hour")) % 24;
              const mm = Number(getP("minute"));
              const ss = getP("second");
              timeStr = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${ss}`;
              if (!ex.alwaysOpen) {
                const isWknd = dayStr === "SAT" || dayStr === "SUN";
                const mins = hh * 60 + mm;
                isOpen = !isWknd && mins >= ex.openMin && mins < ex.closeMin;
              }
            } catch {
              timeStr = now.toISOString().slice(11, 19);
            }
            return `<tr>
              <td class="l ht-amber">${ex.city}</td>
              <td class="l ht-muted">${dayStr}</td>
              <td class="l ht-white">${timeStr}</td>
              <td class="l ht-muted">${ex.hours}</td>
              <td class="l ${isOpen ? "ht-up" : "ht-dn"}" style="font-weight:700">${ex.alwaysOpen ? "ALWAYS OPEN" : (isOpen ? "OPEN" : "CLOSED")}</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>`;
  }

  function renderLAYOUT() {
    return `
      <div class="ht-pad">
        <div class="ht-lay-grid">
          ${LAYOUT_SPECS.map((l) => `
            <button class="ht-lay-card${S.layout === l.id ? " is-on" : ""}" data-act="set-layout" data-val="${l.id}">
              <div style="display:flex;align-items:center;gap:6px">${layoutIconSvg(l.id)} <b class="ht-amber">${l.id}) ${l.name}</b></div>
              <span class="ht-muted" style="font-size:10.5px">${l.hint}</span>
            </button>`).join("")}
        </div>
      </div>`;
  }

  function renderPdfContent() {
    const customNames = Object.keys(S.savedViews || {});
    return `
      <div>
        <h3>Layout</h3>
        <div class="ht-lay-grid">
          ${LAYOUT_SPECS.map((l) => `
            <button class="ht-lay-card${S.layout === l.id ? " is-on" : ""}" data-act="set-layout" data-val="${l.id}">
              <div style="display:flex;align-items:center;gap:6px">${layoutIconSvg(l.id)} <b class="ht-white">${l.id}) ${l.name}</b></div>
              <span class="ht-muted" style="font-size:10px">${l.hint}</span>
            </button>`).join("")}
        </div>
      </div>
      <div>
        <h3>Saved views</h3>
        <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px">
          ${Object.keys(BUILTIN_VIEWS).map((name) => `<button class="ht-pill${S.viewName === name ? " is-on" : ""}" data-act="load-view" data-view="${esc(name)}">${esc(name)}</button>`).join("")}
          ${customNames.map((name) => `<span style="display:inline-flex;gap:1px">
            <button class="ht-pill${S.viewName === name ? " is-on" : ""}" data-act="load-view" data-view="${esc(name)}">${esc(name)}</button>
            <button class="ht-pill ht-dn" data-act="del-view" data-view="${esc(name)}" title="Delete view">×</button>
          </span>`).join("")}
        </div>
        <div style="display:flex;gap:5px">
          <input class="ht-in" style="flex:1" data-pdf-view-name placeholder="Name this arrangement" />
          <button class="ht-go-sm" data-act="save-view">SAVE VIEW</button>
        </div>
      </div>
      <div>
        <h3>Look</h3>
        <div style="display:flex;gap:6px">
          <button class="ht-pill${S.look === "terminal" ? " is-on" : ""}" data-act="set-look" data-val="terminal">Terminal</button>
          <button class="ht-pill${S.look === "early2000s" ? " is-on" : ""}" data-act="set-look" data-val="early2000s">Early 2000s</button>
        </div>
      </div>
      <div>
        <h3>Zoom</h3>
        <div style="display:flex;gap:6px">
          ${[100, 125, 150].map((z) => `<button class="ht-pill${S.zoom === z ? " is-on" : ""}" data-act="set-zoom" data-val="${z}">${z}%</button>`).join("")}
        </div>
      </div>
      <div>
        <h3>Text size</h3>
        <div style="display:flex;gap:6px">
          ${[["small", "Small"], ["normal", "Normal"], ["large", "Large"]].map(([k, lbl]) => `<button class="ht-pill${S.textSize === k ? " is-on" : ""}" data-act="set-text" data-val="${k}">${lbl}</button>`).join("")}
        </div>
      </div>
      <div>
        <h3>Up and down colors</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${[["mintred", "Mint and red"], ["greenred", "Green and red"], ["blueorange", "Blue and orange"]].map(([k, lbl]) => `<button class="ht-pill${S.colors === k ? " is-on" : ""}" data-act="set-colors" data-val="${k}">${lbl}</button>`).join("")}
        </div>
      </div>
      <div>
        <h3>Start again</h3>
        <button class="ht-pill" data-act="reset-defaults">Back to default</button>
        <div class="ht-muted" style="font-size:10.5px;margin-top:4px">Your saved views stay. Stored locally in your TradeLocal vault.</div>
      </div>`;
  }

  function renderHELP(p) {
    return `
      ${CMD_GROUPS.map((grp) => `
        <div class="ht-sec-hd"><span>${grp}</span><span>${COMMANDS.filter((c) => c.group === grp).length}</span></div>
        <table class="ht-tbl"><tbody>
          ${COMMANDS.filter((c) => c.group === grp).map((c) => `
            <tr class="ht-click" data-act="run-panel" data-panel="${p.id}" data-cmd="${c.code}">
              <td class="l ht-muted" style="width:28px">${c.num})</td>
              <td class="l ht-white" style="width:66px;font-weight:700">${c.code}</td>
              <td class="l ht-amber">${c.label}${c.hint ? `<div class="ht-muted" style="font-size:10px">${esc(c.hint)}</div>` : ""}</td>
            </tr>`).join("")}
        </tbody></table>`).join("")}
      <div class="ht-sec-hd"><span>KEYS AND TYPING</span><span>SHORTCUTS</span></div>
      <div class="ht-kv" style="font-size:11px">
        <span class="ht-kv-k">F1</span><span class="ht-kv-v">Main menu (HELP)</span>
        <span class="ht-kv-k">F2 / F3 / F4 / F6 / F7 / F8 / F9</span><span class="ht-kv-v">Sectors: CRYPTO · EQUITY · INDEX · CMDTY · CURNCY · PRE-IPO · ALL</span>
        <span class="ht-kv-k">ALT 1 .. ALT 6</span><span class="ht-kv-v">Select panel; press again to maximize/restore</span>
        <span class="ht-kv-k">ALT UP / ALT DOWN</span><span class="ht-kv-v">Previous or next security in Monitor</span>
        <span class="ht-kv-k">ALT B / BACK</span><span class="ht-kv-v">Go back to previous panel screen</span>
        <span class="ht-kv-k">UP / DOWN</span><span class="ht-kv-v">Recall previous commands</span>
        <span class="ht-kv-k">TAB / ESC</span><span class="ht-kv-v">Autocomplete / clear line, close settings, restore max</span>
        <span class="ht-kv-k">1 .. N</span><span class="ht-kv-v">Select row number from Monitor</span>
        <span class="ht-kv-k">ETH GP 4H / MA / BOLL / RSI</span><span class="ht-kv-v">Run security + function + timeframe or toggle chart study</span>
        <span class="ht-kv-k">W CRYPTO</span><span class="ht-kv-v">Load coin colliding with command name (e.g. MON)</span>
      </div>`;
  }

  /* ----------------- Panel Frame & Canvas Hydration ----------------- */

  function renderPanelSubHeader(p, sec) {
    const cmd = CMD_MAP[p.func] || CMD_MAP.HELP;
    if (p.func === "MON") {
      const cnt = secListForSector(S.sector).length;
      return `<div class="ht-sub"><span class="ht-sub-code">MON</span><span>Monitor ${esc(S.sector)} PERPETUALS</span><span class="ht-sub-meta">${cnt} SECURITIES</span></div>`;
    }
    if (p.func === "IMAP") {
      return `<div class="ht-sub"><span class="ht-sub-code">IMAP</span><span>Market heat map ${esc(S.sector)} · Area: √24H vol · Color: 24H move (±8%)</span></div>`;
    }
    if (p.func === "BOOK" && sec) {
      const bk = S.books.get(sec.coin);
      const b0 = num(bk?.levels?.[0]?.[0]?.px);
      const a0 = num(bk?.levels?.[1]?.[0]?.px);
      const sp = b0 > 0 && a0 > 0 ? a0 - b0 : 0;
      const bp = b0 > 0 && a0 > 0 ? ((sp / ((a0 + b0) / 2)) * 10000).toFixed(2) : "—";
      return `<div class="ht-sub"><span class="ht-sub-code">BOOK</span><span>Order book and trades</span><span class="ht-sub-meta">SPREAD ${fmtPx(sp)} ${bp} BP</span></div>`;
    }
    if (p.func === "GP") {
      return `<div class="ht-sub">
        <span class="ht-sub-code">GP</span><span>${p.tf} ${p.chartMode}</span>
        <span class="ht-sub-meta">
          ${Object.keys(GP_TIMEFRAMES).map((tf) => `<button class="ht-sub-btn${p.tf === tf ? " is-on" : ""}" data-act="gp-tf" data-panel="${p.id}" data-val="${tf}">${tf}</button>`).join("")}
          ${["MA", "BOLL", "RSI"].map((st) => `<button class="ht-sub-btn${p.studies[st] ? " is-on" : ""}" data-act="gp-study" data-panel="${p.id}" data-val="${st}">${st}</button>`).join("")}
          ${["BARS", "LINE"].map((m) => `<button class="ht-sub-btn${p.chartMode === m ? " is-on" : ""}" data-act="gp-mode" data-panel="${p.id}" data-val="${m}">${m}</button>`).join("")}
        </span>
      </div>`;
    }
    return `<div class="ht-sub"><span class="ht-sub-code">${cmd.code}</span><span>${cmd.label}</span></div>`;
  }

  function renderPanelBodyHtml(p, sec) {
    switch (p.func) {
      case "DES": return renderDES(p, sec);
      case "GP": return renderGP(p, sec);
      case "BOOK": return renderBOOK(p, sec);
      case "HP": return renderHP(p, sec);
      case "COMP": return renderCOMP(p, sec);
      case "HVT": return renderHVT(p, sec);
      case "BETA": return renderBETA(p, sec);
      case "SEAG": return renderSEAG(p, sec);
      case "VAP": return renderVAP(p, sec);
      case "FUND": return renderFUND(p, sec);
      case "SPLC": return renderSPLC(p, sec);
      case "CALC": return renderCALC(p, sec);
      case "MON": return renderMON(p);
      case "WEI": return renderWEI(p);
      case "IMAP": return renderIMAP(p);
      case "MOST": return renderMOST(p);
      case "EQS": return renderEQS(p);
      case "CORR": return renderCORR(p);
      case "CARRY": return renderCARRY(p);
      case "BIG": return renderBIG(p);
      case "CAP": return renderCAP(p);
      case "THEME": return renderTHEME(p);
      case "NEWS": return renderNEWS(p);
      case "FEAR": return renderFEAR(p);
      case "STAB": return renderSTAB(p);
      case "DEFI": return renderDEFI(p);
      case "HELD": return renderHELD(p);
      case "OMON": return renderOMON(p);
      case "IVOL": return renderIVOL(p);
      case "GC": return renderGC(p);
      case "FXC": return renderFXC(p);
      case "CHAIN": return renderCHAIN(p);
      case "TOP": return renderTOP(p);
      case "PORT": return renderPORT(p);
      case "SUBS": return renderSUBS(p);
      case "ORD": return renderORD(p);
      case "BLOT": return renderBLOT(p);
      case "PERF": return renderPERF(p);
      case "VLT": return renderVLT(p);
      case "CHAT": return renderCHAT(p, sec);
      case "W": return renderW(p, sec);
      case "ALRT": return renderALRT(p, sec);
      case "TIME": return renderTIME();
      case "LAYOUT": return renderLAYOUT();
      case "PDF": return `<div class="ht-pad">${renderPdfContent()}</div>`;
      default: return renderHELP(p);
    }
  }

  function hydratePanelVisuals(panelEl, p) {
    if (!panelEl) return;
    // Treemap IMAP
    const imapEl = panelEl.querySelector(`[data-imap-panel="${p.id}"]`);
    if (imapEl) {
      const rect = imapEl.getBoundingClientRect();
      const w = Math.max(120, Math.floor(rect.width));
      const h = Math.max(120, Math.floor(rect.height));
      const list = secListForSector(S.sector)
        .filter((u) => u.vol > 0)
        .slice(0, 56)
        .map((u) => ({ u, weight: Math.sqrt(Math.max(1, u.vol)) }));
      const tiles = layoutSquarified(list, 0, 0, w, h);
      imapEl.innerHTML = tiles
        .map((t) => {
          const small = t.w < 44 || t.h < 28;
          return `<div class="ht-tile" data-act="pick-sec" data-panel="${p.id}" data-sym="${esc(t.u.coin)}" style="left:${t.x.toFixed(1)}px;top:${t.y.toFixed(1)}px;width:${t.w.toFixed(1)}px;height:${t.h.toFixed(1)}px;background:${heatColor(t.u.chgPct, 8)}" title="${esc(t.u.label)} ${fmtPx(t.u.last)} (${fmtPct(t.u.chgPct)}) · Vol ${fmtCompact(t.u.vol, "$")}">
            <b>${esc(t.u.label)}</b>
            ${!small ? `<span>${fmtPct(t.u.chgPct, 1)}</span>` : ""}
          </div>`;
        })
        .join("") || `<div class="ht-pad ht-muted">${S.airplaneMode ? "Airplane Mode ON." : "Loading heatmap..."}</div>`;
    }

    // Canvas charts
    const wraps = panelEl.querySelectorAll("[data-canvas-kind]");
    wraps.forEach((wrap) => {
      const cv = wrap.querySelector("canvas");
      if (!cv) return;
      const kind = wrap.dataset.canvasKind;
      if (kind === "gp") {
        const coin = wrap.dataset.coin;
        const hl = wrap.dataset.hl;
        const nBars = Number(wrap.dataset.bars || 180);
        const bars = S.candles.get(`${coin}:${hl}:${nBars}`)?.bars || [];
        if (bars.length) {
          drawPriceChart(cv, root, bars, {
            studies: p.studies,
            mode: p.chartMode,
            ta: ctx?.ta,
            intraday: hl !== "1d" && hl !== "1w",
            hoverIdx: p._hoverIdx,
          });
        }
      } else if (kind === "comp") {
        const peers = String(wrap.dataset.peers || "").split(",").filter(Boolean);
        const hl = wrap.dataset.hl;
        const nBars = Number(wrap.dataset.bars || 180);
        const palette = ["#ffa028", "#52a5ff", "#5ce0a8", "#f472b6", "#facc15"];
        const list = peers.map((coin, idx) => {
          const bars = S.candles.get(`${coin}:${hl}:${nBars}`)?.bars || [];
          if (bars.length < 2) return null;
          const base = bars[0].close || 1;
          const u = S.byId.get(coin);
          return {
            tag: u ? u.label : coin,
            color: palette[idx % palette.length],
            points: bars.map((b) => ({ x: b.t, y: ((b.close - base) / base) * 100 })),
          };
        }).filter(Boolean);
        drawMultiLineChart(cv, root, list, { zeroLine: true, rightTags: true, fmtY: (v) => `${v.toFixed(1)}%` });
      } else if (kind === "hvt") {
        const coin = wrap.dataset.coin;
        const bars = S.candles.get(`${coin}:1d:400`)?.bars || [];
        if (bars.length >= 15) {
          const s10 = rollingVolSeries(bars, 10);
          const s30 = rollingVolSeries(bars, 30);
          const s90 = rollingVolSeries(bars, 90);
          drawMultiLineChart(cv, root, [
            { tag: "10 DAY", color: "#52a5ff", points: s10.map((x) => ({ x: x.t, y: x.v })) },
            { tag: "30 DAY", color: "#ffa028", points: s30.map((x) => ({ x: x.t, y: x.v })) },
            { tag: "90 DAY", color: "#44c4a1", points: s90.map((x) => ({ x: x.t, y: x.v })) },
          ], { rightTags: true, padR: 56 });
        }
      } else if (kind === "beta") {
        const coin = wrap.dataset.coin;
        const bench = wrap.dataset.bench;
        const aBars = S.candles.get(`${coin}:1d:180`)?.bars || [];
        const bBars = S.candles.get(`${bench}:1d:180`)?.bars || [];
        if (aBars.length >= 10 && bBars.length >= 10) {
          const st = computeBetaStats(aBars, bBars, 90);
          drawScatterBeta(cv, root, st, S.byId.get(coin)?.label || coin, S.byId.get(bench)?.label || bench);
        }
      } else if (kind === "fund") {
        const coin = wrap.dataset.coin;
        const rows = S.fundingHist.get(coin)?.rows || [];
        if (rows.length) drawFundingBars(cv, root, rows);
      } else if (kind === "fear") {
        const series = (S.world.get("fear:{}")?.data?.series || []).slice().reverse();
        drawMultiLineChart(cv, root, [
          { tag: "F&G", color: "#ffa028", fill: "rgba(255,160,40,0.14)", points: series.map((x) => ({ x: x.ts * 1000, y: x.value })) },
        ], { fmtY: (v) => String(Math.round(v)) });
      } else if (kind === "stab") {
        const hist = S.world.get("stables:{}")?.data?.history || [];
        drawMultiLineChart(cv, root, [
          { tag: "USD", color: "#5ce0a8", fill: "rgba(92,224,168,0.14)", points: hist.map((x) => ({ x: x.ts * 1000, y: x.totalUsd / 1e9 })) },
        ], { fmtY: (v) => `$${v.toFixed(0)}B` });
      } else if (kind === "defi") {
        const hist = S.world.get("defi:{}")?.data?.history || [];
        drawMultiLineChart(cv, root, [
          { tag: "TVL", color: "#52a5ff", fill: "rgba(82,165,255,0.14)", points: hist.map((x) => ({ x: x.ts * 1000, y: x.tvl / 1e9 })) },
        ], { fmtY: (v) => `$${v.toFixed(0)}B` });
      } else if (kind === "ivol") {
        const d = S.world.get("ivol:{}")?.data;
        if (d) {
          drawMultiLineChart(cv, root, [
            { tag: "BTC", color: "#ffa028", points: (d.btc || []).map((x) => ({ x: x.ts, y: x.close })) },
            { tag: "ETH", color: "#52a5ff", points: (d.eth || []).map((x) => ({ x: x.ts, y: x.close })) },
          ], { rightTags: true });
        }
      } else if (kind === "gc") {
        const tenors = S.world.get("yields:{}")?.data?.tenors || [];
        if (tenors.length >= 2) {
          drawMultiLineChart(cv, root, [
            { tag: "NOW", color: "#ffa028", points: tenors.map((t, i) => ({ x: i, y: t.yield })) },
            { tag: "1M AGO", color: "#52a5ff", points: tenors.map((t, i) => ({ x: i, y: t.yield1mAgo })) },
          ], {
            isDate: false,
            rightTags: true,
            xLabels: tenors.filter((_, i) => i % 2 === 0 || i === tenors.length - 1).map((t) => ({ x: tenors.indexOf(t), label: t.tenor })),
          });
        }
      } else if (kind === "chain") {
        const hrs = S.world.get("bitcoin:{}")?.data?.hashrates || [];
        if (hrs.length >= 2) {
          drawMultiLineChart(cv, root, [
            { tag: "EH/S", color: "#ffa028", fill: "rgba(255,160,40,0.14)", points: hrs.map((x) => ({ x: x.ts * 1000, y: x.ehs })) },
          ], { fmtY: (v) => `${v.toFixed(0)}` });
        }
      } else if (kind === "perf" || kind === "vlt") {
        const addr = wrap.dataset.addr;
        const win = wrap.dataset.win || "1M";
        const raw = kind === "perf" ? S.account.get(`perf:${addr}`)?.data : S.vault.get(addr)?.data?.portfolio;
        const wObj = extractPortfolioWindow(raw, win);
        const pts = (Array.isArray(wObj?.pnlHistory) ? wObj.pnlHistory : []).map((x) => ({ x: num(x[0]), y: num(x[1]) }));
        if (pts.length >= 2) {
          const pos = pts[pts.length - 1].y >= 0;
          drawMultiLineChart(cv, root, [
            { tag: "PNL", color: pos ? "#5ce0a8" : "#ff564a", fill: pos ? "rgba(92,224,168,0.14)" : "rgba(255,86,74,0.14)", points: pts },
          ], { zeroLine: true, fmtY: (v) => fmtCompact(v, "$") });
        }
      }
    });
  }

  /* ----------------- Root Shell Mount ----------------- */

  container.innerHTML = "";
  const root = document.createElement("div");
  root.className = "tl-hlt-root";
  root.dataset.hlTerminal = "1";
  root.innerHTML = `
    <div class="ht-top1" data-top1></div>
    <div class="ht-top2" data-top2></div>
    <div class="ht-cmdbar">
      <span class="ht-cmd-cursor" aria-hidden="true"></span>
      <input class="ht-cmd-input" data-cmd-input autocomplete="off" spellcheck="false" role="combobox" aria-label="Command" placeholder="BTC <GO>  TSLA GP 1D <GO>  LAYOUT 3 <GO>  HELP <GO>" />
      <button class="ht-cmd-go" data-act="cmd-go">GO</button>
      <div class="ht-ac" data-ac hidden></div>
    </div>
    <div class="ht-grid" data-grid></div>
    <div class="ht-tape" data-tape></div>
    <div class="ht-foot" data-foot></div>
    <div class="ht-drawer-bg" data-pdf-drawer hidden>
      <div class="ht-drawer">
        <div class="ht-sub">
          <span class="ht-sub-code">PDF</span>
          <span>Display settings and saved views</span>
          <span class="ht-sub-meta"><button class="ht-sub-btn" data-act="close-pdf">ESC / CLOSE</button></span>
        </div>
        <div class="ht-drawer-body" data-pdf-body></div>
      </div>
    </div>`;
  container.appendChild(root);

  const elTop1 = root.querySelector("[data-top1]");
  const elTop2 = root.querySelector("[data-top2]");
  const elCmd = root.querySelector("[data-cmd-input]");
  const elAc = root.querySelector("[data-ac]");
  const elGrid = root.querySelector("[data-grid]");
  const elTape = root.querySelector("[data-tape]");
  const elFoot = root.querySelector("[data-foot]");
  const elPdfBg = root.querySelector("[data-pdf-drawer]");
  const elPdfBody = root.querySelector("[data-pdf-body]");

  function applyAppearance() {
    root.dataset.look = S.look;
    root.dataset.text = S.textSize;
    root.dataset.colors = S.colors;
    const zScale = S.zoom === 150 ? 1.24 : S.zoom === 125 ? 1.12 : 1;
    const basePx = S.textSize === "large" ? 13.5 : S.textSize === "small" ? 10.5 : 12;
    root.style.setProperty("--ht-fs", `${(basePx * zScale).toFixed(1)}px`);
  }

  function renderHeaderAndTape() {
    const actP = S.panels[S.activePanel] || S.panels[0];
    const actCmd = CMD_MAP[actP.func] || CMD_MAP.HELP;

    elTop1.innerHTML = `
      <button class="ht-btn-cancel" data-act="cancel" title="ESC: Clear / close / restore">CANCEL</button>
      <button class="ht-btn-back" data-act="back" title="ALT+B: Back">BACK</button>
      ${SECTORS.map((s) => `<button class="ht-fkey${S.sector === s.id ? " is-active" : ""}" data-act="set-sector" data-val="${s.id}" title="${s.fkey}">${s.label}</button>`).join("")}
      <span class="ht-sep"></span>
      ${QUICK_FUNCS.map((code) => {
        const badge = code === "CHAT" && S.chatUnread > 0 ? `<span class="ht-badge-red">${S.chatUnread}</span>` : "";
        return `<button class="ht-fn${actP.func === code ? " is-active" : ""}" data-act="quick-func" data-val="${code}">${code}${badge}</button>`;
      }).join("")}`;

    const now = new Date();
    const clk = `${fmtDateShort(now.getTime()).slice(0, 5)} ${now.toTimeString().slice(0, 8)} ${Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(now).find((x) => x.type === "timeZoneName")?.value || "UTC"}`;

    elTop2.innerHTML = `
      <span class="ht-act-label">${S.activePanel + 1} ${actCmd.code} ${actCmd.label}</span>
      <div class="ht-layouts">
        ${LAYOUT_SPECS.map((l) => `<button class="ht-lay-btn${S.layout === l.id ? " is-active" : ""}" data-act="set-layout" data-val="${l.id}" title="Layout ${l.id}: ${l.name}">${layoutIconSvg(l.id)}</button>`).join("")}
      </div>
      <button class="ht-top2-btn${S.pdfOpen ? " is-active" : ""}" data-act="open-pdf">Display settings</button>
      <button class="ht-top2-btn" data-act="open-tl-chart" data-sym="${esc(actP.sym)}">TradeLocal Chart ↗</button>
      <button class="ht-top2-btn${S.fullscreen ? " is-active" : ""}" data-act="toggle-zen">${S.fullscreen ? "Exit Zen" : "Zen"}</button>
      <span class="ht-clock" data-clock>${clk}</span>`;

    // Ticker tape
    const tapeItems = S.universe.slice(0, 26);
    if (tapeItems.length) {
      const strip = tapeItems.map((u) => `
        <span class="ht-tape-item" data-act="pick-sec" data-panel="${S.activePanel}" data-sym="${esc(u.coin)}">
          <b class="ht-amber">${esc(u.label)}</b>
          <span class="ht-white">${fmtPx(u.last)}</span>
          <span class="${clsSign(u.chgPct)}">${fmtPct(u.chgPct, 2)}</span>
        </span>`).join("");
      elTape.innerHTML = `<div class="ht-tape-inner">${strip}${strip}</div>`;
    } else {
      elTape.innerHTML = `<div class="ht-pad ht-muted" style="padding:1px 8px">${S.airplaneMode ? "Airplane Mode ON — live ticker paused." : "Connecting to Hyperliquid market feed..."}</div>`;
    }

    elFoot.innerHTML = `
      <span><span class="ht-dot${S.airplaneMode || !S.wsLive ? " is-off" : ""}"></span>${S.airplaneMode ? "Airplane Mode" : (S.wsLive ? "Live" : (S.universe.length ? "Connected" : "Connecting"))}</span>
      <span>View <b class="ht-white">${esc(S.viewName)}</b></span>
      <span>${S.universe.length} securities</span>
      <span class="ht-foot-right">Public data of Hyperliquid and others. Free TradeLocal.ai plugin — independent app, not made by Hyperliquid.</span>`;
  }

  function renderSinglePanel(panelIdx) {
    if (destroyed) return;
    const panelEl = elGrid.querySelector(`.ht-panel[data-slot="${panelIdx}"]`);
    if (!panelEl) return;
    const p = S.panels[panelIdx];
    const cmd = CMD_MAP[p.func] || CMD_MAP.HELP;
    const sec = resolveSec(p.sym);
    const titleTxt = cmd.security && sec ? `${p.id + 1} ${sec.label} PERP` : `${p.id + 1} ${cmd.label}`;
    const bodyEl = panelEl.querySelector("[data-pbody]");
    const prevScroll = bodyEl ? bodyEl.scrollTop : 0;

    panelEl.classList.toggle("is-active", S.activePanel === panelIdx);
    panelEl.classList.toggle("is-maximized", S.maximizedPanel === panelIdx);

    panelEl.innerHTML = `
      <div class="ht-phead" data-drag-panel="${p.id}">
        <button class="ht-link" data-act="cycle-link" data-panel="${p.id}" data-link="${esc(p.link)}" title="Link group (${p.link || "Not linked"})">${esc(p.link || "·")}</button>
        <span class="ht-ptitle">${esc(titleTxt)}</span>
        <select class="ht-fselect" data-act="panel-func" data-panel="${p.id}" aria-label="Panel ${p.id + 1} function">${buildPanelSelectHtml(p.func)}</select>
        <button class="ht-pmax" data-act="toggle-max" data-panel="${p.id}">${S.maximizedPanel === p.id ? "RESTORE" : "MAX"}</button>
      </div>
      ${renderPanelSubHeader(p, sec)}
      ${cmd.security ? renderSecStrip(sec, p.id) : ""}
      <div class="ht-body" data-pbody>${renderPanelBodyHtml(p, sec)}</div>
      ${S.layout === 7 && S.maximizedPanel < 0 ? `<div class="ht-resize-handle" data-resize-panel="${p.id}"></div>` : ""}`;

    const nextBody = panelEl.querySelector("[data-pbody]");
    if (nextBody && prevScroll > 0) nextBody.scrollTop = prevScroll;
    if (p.func === "CHAT" && nextBody) {
      const log = nextBody.querySelector(`[data-chat-log="${p.id}"]`);
      if (log) log.scrollTop = log.scrollHeight;
      S.chatUnread = 0;
    }

    // Bind GP hover crosshair
    const gpWrap = panelEl.querySelector('[data-canvas-kind="gp"]');
    if (gpWrap) {
      gpWrap.addEventListener("mousemove", (ev) => {
        const rect = gpWrap.getBoundingClientRect();
        const relX = ev.clientX - rect.left - 8;
        const plotW = Math.max(20, rect.width - 70);
        const bars = S.candles.get(`${gpWrap.dataset.coin}:${gpWrap.dataset.hl}:${gpWrap.dataset.bars}`)?.bars || [];
        if (!bars.length) return;
        const idx = Math.max(0, Math.min(bars.length - 1, Math.floor((relX / plotW) * bars.length)));
        if (p._hoverIdx !== idx) {
          p._hoverIdx = idx;
          hydratePanelVisuals(panelEl, p);
        }
      });
      gpWrap.addEventListener("mouseleave", () => {
        if (p._hoverIdx != null) {
          p._hoverIdx = null;
          hydratePanelVisuals(panelEl, p);
        }
      });
    }

    requestAnimationFrame(() => {
      if (!destroyed) hydratePanelVisuals(panelEl, p);
    });
  }

  function renderGridStructure() {
    elGrid.dataset.layout = String(S.layout);
    elGrid.classList.toggle("is-max", S.maximizedPanel >= 0);
    const spec = LAYOUT_SPECS.find((l) => l.id === S.layout) || LAYOUT_SPECS[5];
    const isMobile = window.innerWidth <= 820;
    const count = S.maximizedPanel >= 0 ? 6 : spec.count;
    if (S.activePanel >= count && S.maximizedPanel < 0 && !isMobile) S.activePanel = 0;

    elGrid.innerHTML = "";
    for (let i = 0; i < (isMobile || S.maximizedPanel >= 0 ? 6 : spec.count); i++) {
      const p = S.panels[i];
      const div = document.createElement("section");
      div.className = "ht-panel";
      div.dataset.slot = String(i);
      if (S.layout === 7 && S.maximizedPanel < 0 && !isMobile) {
        div.style.left = `${p.rect.x}px`;
        div.style.top = `${p.rect.y}px`;
        div.style.width = `${p.rect.w}px`;
        div.style.height = `${p.rect.h}px`;
      }
      elGrid.appendChild(div);
      renderSinglePanel(i);
    }
  }

  function refreshVisiblePanels(onlyFast = false) {
    const vis = getVisiblePanelIndices();
    for (const idx of vis) {
      const fn = S.panels[idx].func;
      if (onlyFast && !["MON", "BOOK", "WEI", "MOST", "IMAP", "BIG", "W", "ALRT", "TIME"].includes(fn)) continue;
      renderSinglePanel(idx);
    }
  }

  /* ----------------- Navigation, Link Groups & Command Parser ----------------- */

  function pushPanelHistory(p) {
    p.history.push({ func: p.func, sym: p.sym, args: p.args, subTab: p.subTab });
    if (p.history.length > 20) p.history.shift();
  }

  function setPanelFunction(panelIdx, code, opts = {}) {
    const c = String(code || "").toUpperCase();
    if (!CMD_MAP[c]) return;
    if (c === "PDF" && opts.openDrawer !== false) {
      S.pdfOpen = true;
      elPdfBody.innerHTML = renderPdfContent();
      elPdfBg.hidden = false;
      renderHeaderAndTape();
      return;
    }
    const p = S.panels[panelIdx];
    if (!p) return;
    if (!opts.skipHistory) pushPanelHistory(p);
    p.func = c;
    if (opts.sym) p.sym = opts.sym;
    p.args = opts.args !== undefined ? opts.args : "";
    p.subTab = opts.subTab !== undefined ? opts.subTab : "";
    if (opts.tf && GP_TIMEFRAMES[opts.tf]) p.tf = opts.tf;
    if (c === "CHAT") S.chatUnread = 0;
    S.activePanel = panelIdx;
    S.viewName = "Not saved";
    renderHeaderAndTape();
    renderSinglePanel(panelIdx);
    syncSubscriptions();
    persistState();
  }

  function selectSecurity(panelIdx, symInput, opts = {}) {
    const sec = resolveSec(symInput);
    if (!sec) return false;
    const srcPanel = S.panels[panelIdx] || S.panels[S.activePanel];
    const link = srcPanel?.link || "";
    const targets = link ? S.panels.filter((p) => p.link === link) : [srcPanel];
    for (const tp of targets) {
      tp.sym = sec.coin;
      tp.calc.entry = "";
      tp.calc.exit = "";
    }
    if (opts.func && CMD_MAP[opts.func]) {
      setPanelFunction(panelIdx, opts.func, { sym: sec.coin, args: opts.args, tf: opts.tf });
    } else {
      for (const tp of targets) renderSinglePanel(tp.id);
      renderHeaderAndTape();
      syncSubscriptions();
      persistState();
    }
    return true;
  }

  function applyLayout(layoutId) {
    const n = Math.max(1, Math.min(7, Math.floor(Number(layoutId) || 4)));
    S.layout = n;
    S.maximizedPanel = -1;
    S.viewName = "Not saved";
    renderHeaderAndTape();
    renderGridStructure();
    if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
    syncSubscriptions();
    persistState();
  }

  function loadView(name) {
    const v = BUILTIN_VIEWS[name] || S.savedViews[name];
    if (!v) return;
    S.layout = v.layout || 6;
    S.sector = v.sector || "CRYPTO";
    S.maximizedPanel = -1;
    S.viewName = name;
    S.panels = makeDefaultPanels(v.panels);
    S.activePanel = 0;
    S.pdfOpen = false;
    elPdfBg.hidden = true;
    renderHeaderAndTape();
    renderGridStructure();
    syncSubscriptions();
    persistState();
  }

  function executeCommand(rawLine) {
    const line = String(rawLine || "").trim();
    elAc.hidden = true;
    if (!line) {
      // Empty GO refreshes active panel
      S.candles.clear();
      S.world.clear();
      loadUniverse();
      renderSinglePanel(S.activePanel);
      return;
    }
    S.cmdHistory.unshift(line);
    if (S.cmdHistory.length > 40) S.cmdHistory.pop();
    S.cmdHistIdx = -1;

    const up = line.toUpperCase();
    const toks = up.split(/\s+/).filter(Boolean);
    const pIdx = S.activePanel;
    const p = S.panels[pIdx];

    // Numeric row selection from MON
    if (toks.length === 1 && /^\d+$/.test(toks[0])) {
      const idx = Number(toks[0]) - 1;
      const row = S.lastMonRows[idx] || secListForSector(S.sector)[idx];
      if (row) {
        selectSecurity(pIdx, row.coin);
        return;
      }
    }

    // Study toggles on GP
    if (toks.length === 1 && ["MA", "BOLL", "RSI"].includes(toks[0])) {
      p.studies[toks[0]] = !p.studies[toks[0]];
      if (p.func !== "GP") p.func = "GP";
      renderSinglePanel(pIdx);
      return;
    }

    // HLP shortcut
    if (toks.length === 1 && toks[0] === "HLP") {
      S.activeVault = HLP_VAULT_ADDR;
      setPanelFunction(pIdx, "VLT", { args: HLP_VAULT_ADDR });
      return;
    }

    // Sector switch
    if (toks.length === 1 && SECTORS.some((s) => s.id === toks[0])) {
      S.sector = toks[0];
      renderHeaderAndTape();
      refreshVisiblePanels(false);
      syncSubscriptions();
      persistState();
      return;
    }

    // Disambiguated crypto token: "<TICKER> CRYPTO"
    if (toks.length === 2 && toks[1] === "CRYPTO") {
      if (selectSecurity(pIdx, toks[0])) return;
    }

    // LAYOUT N
    if (toks[0] === "LAYOUT" && toks[1]) {
      applyLayout(Number(toks[1]));
      return;
    }

    // W ADD / RM
    if (toks[0] === "W" && (toks[1] === "ADD" || toks[1] === "RM")) {
      const isAdd = toks[1] === "ADD";
      for (const symTok of toks.slice(2)) {
        const sec = resolveSec(symTok);
        if (!sec) continue;
        if (isAdd && !S.watchlist.includes(sec.coin)) S.watchlist.push(sec.coin);
        if (!isAdd) S.watchlist = S.watchlist.filter((x) => x !== sec.coin);
      }
      setPanelFunction(pIdx, "W");
      return;
    }

    // ALRT BTC > 100K
    if (toks[0] === "ALRT" && toks.length >= 3) {
      const mAlrt = up.match(/^ALRT\s+([A-Z0-9:._-]+)\s*([<>])\s*([0-9.,KMBT$]+)$/);
      if (mAlrt) {
        const sec = resolveSec(mAlrt[1]);
        const target = parseShorthandNum(mAlrt[3]);
        if (sec && Number.isFinite(target) && target > 0) {
          S.alerts.unshift({ sym: sec.coin, op: mAlrt[2], target, triggered: false });
          setPanelFunction(pIdx, "ALRT");
          return;
        }
      }
    }

    // CHAT <ROOM>
    if (toks[0] === "CHAT") {
      S.chatRoom = toks[1] || "MAIN";
      setPanelFunction(pIdx, "CHAT", { args: S.chatRoom });
      return;
    }

    // Account commands with 0x...
    if (["PORT", "SUBS", "ORD", "BLOT", "PERF", "VLT"].includes(toks[0])) {
      const addrTok = line.split(/\s+/)[1] || "";
      if (/^0x[0-9a-fA-F]{40}$/.test(addrTok)) {
        if (toks[0] === "VLT") S.activeVault = addrTok.toLowerCase();
        else S.activeAddress = addrTok.toLowerCase();
      }
      setPanelFunction(pIdx, toks[0], { args: addrTok });
      return;
    }

    // Direct 0x address loads PORT
    if (toks.length === 1 && /^0x[0-9a-fA-F]{40}$/.test(line)) {
      S.activeAddress = line.toLowerCase();
      setPanelFunction(pIdx, "PORT", { args: line.toLowerCase() });
      return;
    }

    // Command first (e.g. COMP ETH SOL 1M, EQS CHG>5 VOL>10M, BETA ETH, BIG 500K, TOP 1W RETURN, NEWS ETF)
    if (CMD_MAP[toks[0]]) {
      const rest = line.slice(toks[0].length).trim();
      if (toks[0] === "EQS" && rest) S.eqsQuery = rest;
      if (toks[0] === "NEWS" && rest) S.newsQuery = rest;
      setPanelFunction(pIdx, toks[0], { args: rest });
      return;
    }

    // Security first: e.g. "BTC", "TSLA GP 1D", "TSLA SPLC 250K", "ETH BETA BTC"
    const secFirst = resolveSec(toks[0]);
    if (secFirst) {
      if (toks.length === 1) {
        selectSecurity(pIdx, secFirst.coin);
        return;
      }
      const fnTok = toks[1];
      if (CMD_MAP[fnTok]) {
        const restToks = toks.slice(2);
        const tf = restToks.find((t) => GP_TIMEFRAMES[t]);
        const args = restToks.filter((t) => t !== tf).join(" ");
        selectSecurity(pIdx, secFirst.coin, { func: fnTok, tf, args });
        return;
      }
      if (GP_TIMEFRAMES[fnTok]) {
        selectSecurity(pIdx, secFirst.coin, { func: "GP", tf: fnTok });
        return;
      }
    }

    ctx?.showToast?.(`Unknown command: ${line}. Type HELP <GO> for all 46 commands.`, "info");
  }

  function updateAutocomplete() {
    const q = String(elCmd.value || "").trim().toUpperCase();
    if (!q) {
      elAc.hidden = true;
      S.acItems = [];
      return;
    }
    const hits = [];
    for (const c of COMMANDS) {
      if (c.code.startsWith(q) || c.label.toUpperCase().includes(q)) {
        hits.push({ value: c.code, code: c.code, desc: c.label, tag: c.group });
      }
    }
    for (const u of S.universe) {
      if (u.label.startsWith(q) || u.coin.toUpperCase().includes(q)) {
        hits.push({ value: u.coin, code: u.label, desc: `${fmtPx(u.last)} (${fmtPct(u.chgPct, 1)})`, tag: `${u.sector} · ${u.venue}` });
      }
      if (hits.length >= 16) break;
    }
    S.acItems = hits.slice(0, 12);
    S.acIdx = 0;
    if (!S.acItems.length) {
      elAc.hidden = true;
      return;
    }
    elAc.innerHTML = S.acItems.map((it, i) => `
      <div class="ht-ac-item${i === S.acIdx ? " is-sel" : ""}" data-act="ac-pick" data-val="${esc(it.value)}">
        <span class="ht-ac-code">${esc(it.code)}</span>
        <span class="ht-ac-desc">${esc(it.desc)}</span>
        <span class="ht-ac-tag">${esc(it.tag)}</span>
      </div>`).join("");
    elAc.hidden = false;
  }

  /* ----------------- Event Delegation & Interactions ----------------- */

  root.addEventListener("click", (ev) => {
    const panelWrap = ev.target.closest(".ht-panel[data-slot]");
    if (panelWrap) {
      const idx = Number(panelWrap.dataset.slot);
      if (Number.isInteger(idx) && idx !== S.activePanel) {
        S.activePanel = idx;
        elGrid.querySelectorAll(".ht-panel").forEach((el) => el.classList.toggle("is-active", Number(el.dataset.slot) === S.activePanel));
        renderHeaderAndTape();
      }
    }

    const btn = ev.target.closest("[data-act]");
    if (!btn) return;
    const act = btn.dataset.act;
    const pIdx = btn.dataset.panel != null ? Number(btn.dataset.panel) : S.activePanel;
    const p = S.panels[pIdx] || S.panels[S.activePanel];

    if (act === "cmd-go") {
      const v = elCmd.value;
      elCmd.value = "";
      executeCommand(v);
    } else if (act === "ac-pick") {
      elCmd.value = btn.dataset.val || "";
      executeCommand(elCmd.value);
      elCmd.value = "";
    } else if (act === "cancel") {
      if (elCmd.value) { elCmd.value = ""; elAc.hidden = true; }
      else if (S.pdfOpen) { S.pdfOpen = false; elPdfBg.hidden = true; renderHeaderAndTape(); }
      else if (S.maximizedPanel >= 0) { S.maximizedPanel = -1; renderGridStructure(); }
    } else if (act === "back") {
      const prev = p.history.pop();
      if (prev) {
        p.func = prev.func;
        p.sym = prev.sym;
        p.args = prev.args;
        p.subTab = prev.subTab;
        renderHeaderAndTape();
        renderSinglePanel(p.id);
        syncSubscriptions();
      }
    } else if (act === "set-sector") {
      S.sector = btn.dataset.val || "CRYPTO";
      renderHeaderAndTape();
      refreshVisiblePanels(false);
      syncSubscriptions();
      persistState();
    } else if (act === "quick-func") {
      setPanelFunction(S.activePanel, btn.dataset.val);
    } else if (act === "set-layout") {
      applyLayout(Number(btn.dataset.val));
    } else if (act === "open-pdf") {
      S.pdfOpen = !S.pdfOpen;
      if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
      elPdfBg.hidden = !S.pdfOpen;
      renderHeaderAndTape();
    } else if (act === "close-pdf") {
      S.pdfOpen = false;
      elPdfBg.hidden = true;
      renderHeaderAndTape();
    } else if (act === "toggle-zen") {
      S.fullscreen = !S.fullscreen;
      if (typeof ctx?.toggleFullscreen === "function") ctx.toggleFullscreen(S.fullscreen).catch(() => {});
      renderHeaderAndTape();
    } else if (act === "open-tl-chart") {
      const sec = resolveSec(btn.dataset.sym || p.sym);
      if (sec && typeof ctx?.openChart === "function") {
        const tlSym = sec.sector === "CRYPTO" && !sec.dex ? `${sec.root}-USD` : sec.coin;
        ctx.openChart({ symbol: tlSym, timeframe: p.tf === "15M" ? "15m" : p.tf === "5M" ? "5m" : p.tf });
      }
    } else if (act === "cycle-link") {
      const seq = ["", "A", "B", "C"];
      p.link = seq[(seq.indexOf(p.link || "") + 1) % seq.length];
      renderSinglePanel(p.id);
      persistState();
    } else if (act === "toggle-max") {
      S.maximizedPanel = S.maximizedPanel === p.id ? -1 : p.id;
      renderGridStructure();
    } else if (act === "pick-sec") {
      selectSecurity(p.id, btn.dataset.sym);
    } else if (act === "run-panel") {
      S.activePanel = p.id;
      executeCommand(btn.dataset.cmd || "");
    } else if (act === "mon-sort") {
      const col = btn.dataset.col;
      if (S.monSort.col === col) S.monSort.dir *= -1;
      else S.monSort = { col, dir: col === "label" ? 1 : -1 };
      refreshVisiblePanels(true);
    } else if (act === "gp-tf") {
      p.tf = btn.dataset.val;
      renderSinglePanel(p.id);
      persistState();
    } else if (act === "gp-study") {
      const st = btn.dataset.val;
      p.studies[st] = !p.studies[st];
      renderSinglePanel(p.id);
    } else if (act === "gp-mode") {
      p.chartMode = btn.dataset.val;
      renderSinglePanel(p.id);
    } else if (act === "panel-subtab") {
      p.subTab = btn.dataset.val || "";
      renderSinglePanel(p.id);
    } else if (act === "hp-csv") {
      const coin = btn.dataset.coin;
      const bars = S.candles.get(`${coin}:1d:400`)?.bars || [];
      if (bars.length) {
        const csv = ["date_utc,open,high,low,close,volume", ...bars.map((b) => `${new Date(b.t).toISOString().slice(0, 10)},${b.open},${b.high},${b.low},${b.close},${b.vol}`)].join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${coin.replace(/[:/]/g, "_")}_history.csv`;
        a.click();
        addTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } else if (act === "splc-size") {
      S.splcSize = Number(btn.dataset.val) || 250000;
      p.args = "";
      renderSinglePanel(p.id);
    } else if (act === "calc-side") {
      p.calc.side = btn.dataset.val === "SHORT" ? "SHORT" : "LONG";
      renderSinglePanel(p.id);
    } else if (act === "calc-reset") {
      p.calc.entry = "";
      p.calc.exit = "";
      renderSinglePanel(p.id);
    } else if (act === "eqs-go") {
      const inp = root.querySelector(`[data-eqs-input="${p.id}"]`);
      p.args = inp ? inp.value.trim() : "";
      S.eqsQuery = p.args;
      renderSinglePanel(p.id);
    } else if (act === "eqs-preset") {
      p.args = btn.dataset.val || "";
      S.eqsQuery = p.args;
      renderSinglePanel(p.id);
    } else if (act === "big-min") {
      S.bigMinUsd = Number(btn.dataset.val) || 100000;
      p.args = "";
      renderSinglePanel(p.id);
    } else if (act === "news-go") {
      const inp = root.querySelector(`[data-news-q="${p.id}"]`);
      p.args = inp ? inp.value.trim() : "";
      S.newsQuery = p.args;
      renderSinglePanel(p.id);
    } else if (act === "open-url") {
      const u = btn.dataset.url;
      if (u && typeof ctx?.openExternalUrl === "function") ctx.openExternalUrl(u);
    } else if (act === "top-opt") {
      S.topWin = btn.dataset.win || "1D";
      S.topSort = btn.dataset.sort || "PROFIT";
      p.args = `${S.topWin} ${S.topSort}`;
      renderSinglePanel(p.id);
    } else if (act === "inspect-addr") {
      ev.stopPropagation();
      const addr = String(btn.dataset.addr || "").trim().toLowerCase();
      if (/^0x[0-9a-f]{40}$/.test(addr)) {
        S.activeAddress = addr;
        // Refresh any open account panels or switch active panel to PORT
        const acctPanels = S.panels.filter((x) => ["PORT", "SUBS", "ORD", "BLOT", "PERF"].includes(x.func));
        if (acctPanels.length) {
          acctPanels.forEach((ap) => { ap.args = addr; renderSinglePanel(ap.id); });
        } else {
          setPanelFunction(S.activePanel, "PORT", { args: addr });
        }
        persistState();
      }
    } else if (act === "addr-go") {
      const inp = root.querySelector(`[data-addr-input="${p.id}"]`);
      const addr = String(inp?.value || "").trim().toLowerCase();
      if (/^0x[0-9a-f]{40}$/.test(addr)) {
        S.activeAddress = addr;
        p.args = addr;
        renderSinglePanel(p.id);
        persistState();
      } else {
        ctx?.showToast?.("Enter a valid 42-character 0x... Hyperliquid address.", "info");
      }
    } else if (act === "addr-hlp") {
      S.activeAddress = HLP_VAULT_ADDR;
      p.args = HLP_VAULT_ADDR;
      renderSinglePanel(p.id);
    } else if (act === "toggle-port-subs") {
      S.portShowSubs = !S.portShowSubs;
      renderSinglePanel(p.id);
    } else if (act === "vlt-go") {
      const inp = root.querySelector(`[data-vlt-input="${p.id}"]`);
      const raw = String(inp?.value || "").trim();
      const addr = raw.toUpperCase() === "HLP" ? HLP_VAULT_ADDR : raw.toLowerCase();
      if (/^0x[0-9a-f]{40}$/.test(addr)) {
        S.activeVault = addr;
        p.args = addr;
        renderSinglePanel(p.id);
      }
    } else if (act === "vlt-hlp") {
      S.activeVault = HLP_VAULT_ADDR;
      p.args = HLP_VAULT_ADDR;
      renderSinglePanel(p.id);
    } else if (act === "chat-room") {
      S.chatRoom = btn.dataset.room || "MAIN";
      p.args = S.chatRoom;
      renderSinglePanel(p.id);
    } else if (act === "chat-vote") {
      const room = btn.dataset.room || "MAIN";
      const side = btn.dataset.side === "bear" ? "bear" : "bull";
      const v = S.chatVotes[room] || { bull: 0, bear: 0, mine: "" };
      if (v.mine !== side) {
        if (v.mine === "bull") v.bull = Math.max(0, v.bull - 1);
        if (v.mine === "bear") v.bear = Math.max(0, v.bear - 1);
        v[side] += 1;
        v.mine = side;
        S.chatVotes[room] = v;
        renderSinglePanel(p.id);
        persistState();
      }
    } else if (act === "chat-join") {
      const inp = root.querySelector(`[data-chat-nick="${p.id}"]`);
      const nick = String(inp?.value || "").trim().slice(0, 20);
      if (nick) {
        S.chatNick = nick;
        renderSinglePanel(p.id);
        persistState();
      }
    } else if (act === "chat-send") {
      const inp = root.querySelector(`[data-chat-msg="${p.id}"]`);
      const txt = String(inp?.value || "").trim().slice(0, 240);
      const room = btn.dataset.room || S.chatRoom || "MAIN";
      if (txt && S.chatNick) {
        S.chatMessages.push({ ts: Date.now(), room, nick: S.chatNick, text: txt });
        if (S.chatMessages.length > 100) S.chatMessages.shift();
        renderSinglePanel(p.id);
        persistState();
      }
    } else if (act === "add-watch") {
      const sym = btn.dataset.sym;
      if (sym && !S.watchlist.includes(sym)) {
        S.watchlist.push(sym);
        ctx?.showToast?.(`Added ${sym} to HL Terminal watchlist.`, "success");
        refreshVisiblePanels(true);
        syncSubscriptions();
        persistState();
      }
    } else if (act === "rm-watch") {
      ev.stopPropagation();
      const sym = btn.dataset.sym;
      S.watchlist = S.watchlist.filter((x) => x !== sym);
      renderSinglePanel(p.id);
      persistState();
    } else if (act === "alrt-add") {
      const sym = root.querySelector(`[data-alrt-sym="${p.id}"]`)?.value || "BTC";
      const op = root.querySelector(`[data-alrt-op="${p.id}"]`)?.value === "<" ? "<" : ">";
      const target = parseShorthandNum(root.querySelector(`[data-alrt-px="${p.id}"]`)?.value || "");
      const sec = resolveSec(sym);
      if (sec && Number.isFinite(target) && target > 0) {
        S.alerts.unshift({ sym: sec.coin, op, target, triggered: false });
        renderSinglePanel(p.id);
        syncSubscriptions();
        persistState();
      }
    } else if (act === "alrt-rm") {
      const idx = Number(btn.dataset.idx);
      if (idx >= 0) S.alerts.splice(idx, 1);
      renderSinglePanel(p.id);
      persistState();
    } else if (act === "load-view") {
      loadView(btn.dataset.view);
    } else if (act === "save-view") {
      const inp = root.querySelector("[data-pdf-view-name]");
      const name = String(inp?.value || "").trim().slice(0, 24);
      if (name && !BUILTIN_VIEWS[name]) {
        S.savedViews[name] = {
          layout: S.layout,
          sector: S.sector,
          panels: S.panels.map((x) => ({ func: x.func, sym: x.sym, link: x.link, tf: x.tf, args: x.args })),
        };
        S.viewName = name;
        if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
        renderHeaderAndTape();
        persistState();
      }
    } else if (act === "del-view") {
      const name = btn.dataset.view;
      if (name && S.savedViews[name]) {
        delete S.savedViews[name];
        if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
        persistState();
      }
    } else if (act === "set-look") {
      S.look = btn.dataset.val === "early2000s" ? "early2000s" : "terminal";
      applyAppearance();
      if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
      persistState();
    } else if (act === "set-zoom") {
      S.zoom = Number(btn.dataset.val) || 100;
      applyAppearance();
      if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
      persistState();
    } else if (act === "set-text") {
      S.textSize = btn.dataset.val || "normal";
      applyAppearance();
      if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
      persistState();
    } else if (act === "set-colors") {
      S.colors = btn.dataset.val || "mintred";
      applyAppearance();
      refreshVisiblePanels(false);
      if (S.pdfOpen) elPdfBody.innerHTML = renderPdfContent();
      persistState();
    } else if (act === "reset-defaults") {
      S.look = "terminal";
      S.zoom = 100;
      S.textSize = "normal";
      S.colors = "mintred";
      applyAppearance();
      loadView("Default");
    }
  });

  root.addEventListener("change", (ev) => {
    const sel = ev.target.closest('select[data-act="panel-func"]');
    if (sel) {
      setPanelFunction(Number(sel.dataset.panel), sel.value);
    }
  });

  root.addEventListener("input", (ev) => {
    const calcIn = ev.target.closest("input[data-calc]");
    if (calcIn) {
      const p = S.panels[Number(calcIn.dataset.panel)];
      if (p) {
        p.calc[calcIn.dataset.calc] = calcIn.value;
        // Recompute outputs cleanly on next blur or live without losing focus
        const focusField = calcIn.dataset.calc;
        const pos = calcIn.selectionStart;
        renderSinglePanel(p.id);
        const nextIn = root.querySelector(`input[data-calc="${focusField}"][data-panel="${p.id}"]`);
        if (nextIn) {
          nextIn.focus();
          try { nextIn.setSelectionRange(pos, pos); } catch { /* ignore */ }
        }
      }
    }
  });

  root.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      const eqsIn = ev.target.closest("input[data-eqs-input]");
      if (eqsIn) {
        const p = S.panels[Number(eqsIn.dataset.eqsInput)];
        if (p) { p.args = eqsIn.value.trim(); S.eqsQuery = p.args; renderSinglePanel(p.id); }
      }
      const newsIn = ev.target.closest("input[data-news-q]");
      if (newsIn) {
        const p = S.panels[Number(newsIn.dataset.newsQ)];
        if (p) { p.args = newsIn.value.trim(); S.newsQuery = p.args; renderSinglePanel(p.id); }
      }
      const addrIn = ev.target.closest("input[data-addr-input]");
      if (addrIn) {
        const p = S.panels[Number(addrIn.dataset.addrInput)];
        const addr = addrIn.value.trim().toLowerCase();
        if (p && /^0x[0-9a-f]{40}$/.test(addr)) { S.activeAddress = addr; p.args = addr; renderSinglePanel(p.id); persistState(); }
      }
      const chatIn = ev.target.closest("input[data-chat-msg]");
      if (chatIn && S.chatNick) {
        const p = S.panels[Number(chatIn.dataset.chatMsg)];
        const txt = chatIn.value.trim().slice(0, 240);
        if (p && txt) {
          S.chatMessages.push({ ts: Date.now(), room: chatIn.dataset.room || "MAIN", nick: S.chatNick, text: txt });
          renderSinglePanel(p.id);
          persistState();
        }
      }
      const nickIn = ev.target.closest("input[data-chat-nick]");
      if (nickIn) {
        const p = S.panels[Number(nickIn.dataset.chatNick)];
        const nick = nickIn.value.trim().slice(0, 20);
        if (p && nick) { S.chatNick = nick; renderSinglePanel(p.id); persistState(); }
      }
    }
  });

  // Command bar keyboard handling
  elCmd.addEventListener("input", updateAutocomplete);
  elCmd.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      const v = elCmd.value;
      elCmd.value = "";
      executeCommand(v);
    } else if (ev.key === "Tab" && S.acItems.length) {
      ev.preventDefault();
      elCmd.value = S.acItems[S.acIdx]?.value || S.acItems[0].value;
      elAc.hidden = true;
    } else if (ev.key === "ArrowUp") {
      if (!elAc.hidden && S.acItems.length) {
        ev.preventDefault();
        S.acIdx = (S.acIdx - 1 + S.acItems.length) % S.acItems.length;
        updateAutocomplete();
      } else if (S.cmdHistory.length) {
        ev.preventDefault();
        S.cmdHistIdx = Math.min(S.cmdHistory.length - 1, S.cmdHistIdx + 1);
        elCmd.value = S.cmdHistory[S.cmdHistIdx] || "";
      }
    } else if (ev.key === "ArrowDown") {
      if (!elAc.hidden && S.acItems.length) {
        ev.preventDefault();
        S.acIdx = (S.acIdx + 1) % S.acItems.length;
        updateAutocomplete();
      } else if (S.cmdHistIdx > 0) {
        ev.preventDefault();
        S.cmdHistIdx -= 1;
        elCmd.value = S.cmdHistory[S.cmdHistIdx] || "";
      } else {
        S.cmdHistIdx = -1;
        elCmd.value = "";
      }
    } else if (ev.key === "Escape") {
      elCmd.value = "";
      elAc.hidden = true;
      elCmd.blur();
    }
  });

  // Free Windows (Layout 7) Drag & Resize
  let dragOp = null;
  root.addEventListener("mousedown", (ev) => {
    if (S.layout !== 7 || S.maximizedPanel >= 0) return;
    const resHandle = ev.target.closest("[data-resize-panel]");
    if (resHandle) {
      const id = Number(resHandle.dataset.resizePanel);
      const p = S.panels[id];
      if (!p) return;
      ev.preventDefault();
      dragOp = { type: "resize", id, sx: ev.clientX, sy: ev.clientY, rect: { ...p.rect } };
      return;
    }
    const head = ev.target.closest("[data-drag-panel]");
    if (head && !ev.target.closest("button,select")) {
      const id = Number(head.dataset.dragPanel);
      const p = S.panels[id];
      if (!p) return;
      ev.preventDefault();
      dragOp = { type: "move", id, sx: ev.clientX, sy: ev.clientY, rect: { ...p.rect } };
    }
  });
  const onWinMouseMove = (ev) => {
    if (!dragOp) return;
    const p = S.panels[dragOp.id];
    const el = elGrid.querySelector(`.ht-panel[data-slot="${dragOp.id}"]`);
    if (!p || !el) return;
    const dx = ev.clientX - dragOp.sx;
    const dy = ev.clientY - dragOp.sy;
    if (dragOp.type === "move") {
      p.rect.x = Math.max(0, dragOp.rect.x + dx);
      p.rect.y = Math.max(0, dragOp.rect.y + dy);
      el.style.left = `${p.rect.x}px`;
      el.style.top = `${p.rect.y}px`;
    } else {
      p.rect.w = Math.max(240, dragOp.rect.w + dx);
      p.rect.h = Math.max(160, dragOp.rect.h + dy);
      el.style.width = `${p.rect.w}px`;
      el.style.height = `${p.rect.h}px`;
    }
  };
  const onWinMouseUp = () => {
    if (!dragOp) return;
    const id = dragOp.id;
    dragOp = null;
    const el = elGrid.querySelector(`.ht-panel[data-slot="${id}"]`);
    if (el) hydratePanelVisuals(el, S.panels[id]);
  };
  window.addEventListener("mousemove", onWinMouseMove);
  window.addEventListener("mouseup", onWinMouseUp);

  // Global Bloomberg-style keyboard shortcuts
  const onKeydown = (ev) => {
    if (destroyed) return;
    const inField = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "SELECT" || ev.target.tagName === "TEXTAREA");
    if (ev.key === "F1") { ev.preventDefault(); setPanelFunction(S.activePanel, "HELP"); return; }
    const fMap = { F2: "CRYPTO", F3: "EQUITY", F4: "INDEX", F6: "CMDTY", F7: "CURNCY", F8: "PRE-IPO", F9: "ALL" };
    if (fMap[ev.key]) {
      ev.preventDefault();
      S.sector = fMap[ev.key];
      renderHeaderAndTape();
      refreshVisiblePanels(false);
      syncSubscriptions();
      return;
    }
    if (ev.altKey && /^[1-6]$/.test(ev.key)) {
      ev.preventDefault();
      const idx = Number(ev.key) - 1;
      if (S.activePanel === idx) {
        S.maximizedPanel = S.maximizedPanel === idx ? -1 : idx;
        renderGridStructure();
      } else {
        S.activePanel = idx;
        renderHeaderAndTape();
        elGrid.querySelectorAll(".ht-panel").forEach((el) => el.classList.toggle("is-active", Number(el.dataset.slot) === idx));
      }
      return;
    }
    if (ev.altKey && (ev.key === "b" || ev.key === "B")) {
      ev.preventDefault();
      root.querySelector('[data-act="back"]')?.click();
      return;
    }
    if (ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
      ev.preventDefault();
      const list = S.lastMonRows.length ? S.lastMonRows : secListForSector(S.sector);
      if (!list.length) return;
      const cur = resolveSec(S.panels[S.activePanel].sym);
      const curIdx = list.findIndex((x) => x.coin === cur?.coin);
      const nextIdx = (curIdx + (ev.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      selectSecurity(S.activePanel, list[nextIdx].coin);
      return;
    }
    if (ev.key === "Escape") {
      root.querySelector('[data-act="cancel"]')?.click();
      return;
    }
    if (!inField && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.length === 1 && /[a-zA-Z0-9$]/.test(ev.key)) {
      elCmd.focus();
    }
  };
  window.addEventListener("keydown", onKeydown);

  /* ----------------- Live WebSocket Stream & Alert Evaluator ----------------- */

  function evaluateAlerts(sec) {
    if (!sec) return;
    let changed = false;
    for (const a of S.alerts) {
      if (a.triggered || a.sym !== sec.coin) continue;
      const hit = (a.op === ">" && sec.last >= a.target) || (a.op === "<" && sec.last <= a.target);
      if (hit) {
        a.triggered = true;
        changed = true;
        playChime();
        const msg = `ALERT: $${sec.label} ${a.op} ${fmtPx(a.target)} hit at ${fmtPx(sec.last)}`;
        ctx?.showToast?.(msg, "success");
        S.chatMessages.push({ ts: Date.now(), room: "MAIN", nick: "ALRT", text: msg, sys: true });
        if (!getVisiblePanelIndices().some((i) => S.panels[i].func === "CHAT")) S.chatUnread += 1;
      }
    }
    if (changed) {
      renderHeaderAndTape();
      refreshVisiblePanels(true);
      persistState();
    }
  }

  if (typeof ctx?.onEvent === "function") {
    unsubs.push(
      ctx.onEvent("terminal:status", (st) => {
        S.wsLive = Boolean(st?.connected);
        if (st?.airplane_mode !== undefined) S.airplaneMode = Boolean(st.airplane_mode);
        renderHeaderAndTape();
      })
    );
    unsubs.push(
      ctx.onEvent("airplane:changed", (ev) => {
        S.airplaneMode = Boolean(ev?.airplane_mode);
        if (S.airplaneMode) S.wsLive = false;
        renderHeaderAndTape();
        if (!S.airplaneMode) loadUniverse();
      })
    );
    unsubs.push(
      ctx.onEvent("terminal:stream", (payload) => {
        const frames = Array.isArray(payload?.frames) ? payload.frames : [];
        let dirtyBook = false;
        let dirtyBig = false;
        for (const f of frames) {
          if (f.channel === "activeAssetCtx" && f.data?.coin && f.data?.ctx) {
            const u = S.byId.get(f.data.coin);
            if (u) {
              const c = f.data.ctx;
              const prevLast = u.last;
              const nextLast = num(c.midPx, num(c.markPx, u.last));
              if (nextLast > 0) {
                u.last = nextLast;
                u.mark = num(c.markPx, u.mark);
                u.oracle = num(c.oraclePx, u.oracle);
                u.vol = num(c.dayNtlVlm, u.vol);
                u.oiUsd = num(c.openInterest, u.oiUnits) * u.mark;
                u.funding = num(c.funding, u.funding);
                if (u.prev > 0) {
                  u.chg = u.last - u.prev;
                  u.chgPct = ((u.last - u.prev) / u.prev) * 100;
                }
                u.hi24 = Math.max(u.hi24, u.last);
                u.lo24 = Math.min(u.lo24, u.last);
                if (nextLast !== prevLast) {
                  const cells = root.querySelectorAll(`[data-live-px="${u.coin}"]`);
                  cells.forEach((cell) => {
                    cell.textContent = fmtPx(u.last);
                    cell.classList.remove("ht-flash-u", "ht-flash-d");
                    cell.classList.add(nextLast > prevLast ? "ht-flash-u" : "ht-flash-d");
                  });
                  evaluateAlerts(u);
                }
              }
            }
          } else if (f.channel === "l2Book" && f.data?.coin && Array.isArray(f.data.levels)) {
            S.books.set(f.data.coin, { ts: Date.now(), levels: f.data.levels });
            dirtyBook = true;
          } else if (f.channel === "trades" && Array.isArray(f.data)) {
            for (const t of f.data) {
              if (!t?.coin) continue;
              const arr = S.trades.get(t.coin) || [];
              arr.unshift(t);
              if (arr.length > 40) arr.length = 40;
              S.trades.set(t.coin, arr);
              const px = num(t.px);
              const sz = num(t.sz);
              const val = px * sz;
              if (val >= 25000) {
                const u = S.byId.get(t.coin);
                S.bigTrades.unshift({
                  ts: num(t.time, Date.now()),
                  coin: t.coin,
                  label: u ? u.label : t.coin,
                  side: String(t.side || "").toUpperCase() === "B" ? "BUY" : "SELL",
                  px,
                  sz,
                  val,
                  user: Array.isArray(t.users) ? String(t.users[0] || "") : "",
                });
                if (S.bigTrades.length > 150) S.bigTrades.length = 150;
                dirtyBig = true;
              }
            }
            dirtyBook = true;
          }
        }
        if (dirtyBook || dirtyBig) {
          for (const idx of getVisiblePanelIndices()) {
            const fn = S.panels[idx].func;
            if ((dirtyBook && fn === "BOOK") || (dirtyBig && fn === "BIG")) {
              renderSinglePanel(idx);
            }
          }
        }
      })
    );
  }

  // Periodic timers & resize handler
  addInterval(() => {
    if (document.hidden) return;
    const clkEl = root.querySelector("[data-clock]");
    if (clkEl) {
      const now = new Date();
      const tz = Intl.DateTimeFormat("en-US", { timeZoneName: "short" }).formatToParts(now).find((x) => x.type === "timeZoneName")?.value || "UTC";
      clkEl.textContent = `${fmtDateShort(now.getTime()).slice(0, 5)} ${now.toTimeString().slice(0, 8)} ${tz}`;
    }
    for (const idx of getVisiblePanelIndices()) {
      if (S.panels[idx].func === "TIME") renderSinglePanel(idx);
    }
  }, 1000);

  addInterval(() => {
    if (!document.hidden && !S.airplaneMode) loadUniverse();
  }, 20000);

  let resizeTimer = null;
  const onResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = addTimeout(() => {
      if (destroyed) return;
      renderGridStructure();
    }, 90);
  };
  window.addEventListener("resize", onResize);
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(onResize);
    ro.observe(root);
  }

  /* ----------------- Boot Sequence ----------------- */

  applyAppearance();
  renderHeaderAndTape();
  renderGridStructure();
  loadUniverse();

  return () => {
    destroyed = true;
    intervals.forEach((id) => clearInterval(id));
    timeouts.forEach((id) => clearTimeout(id));
    unsubs.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    window.removeEventListener("keydown", onKeydown);
    window.removeEventListener("mousemove", onWinMouseMove);
    window.removeEventListener("mouseup", onWinMouseUp);
    window.removeEventListener("resize", onResize);
    if (ro) { try { ro.disconnect(); } catch { /* ignore */ } }
    if (audioCtx && typeof audioCtx.close === "function") {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (S.fullscreen && typeof ctx?.toggleFullscreen === "function") {
      ctx.toggleFullscreen(false).catch(() => {});
    }
  };
}
