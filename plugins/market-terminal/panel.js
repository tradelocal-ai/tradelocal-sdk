/**
 * TradeLocal.ai Universal JS Panel Plugin: Market Terminal.
 *
 * Full-screen retro Wall Street-style 1-page terminal rebuilt cleanly inside
 * TradeLocal.ai with zero login gates, zero vendor chart embeds, and 100%
 * Airplane-Mode-gated host data streaming (`ctx.terminalInfo`, `ctx.terminalNews`,
 * `ctx.terminalSubscribe`, and `ctx.getBars`).
 *
 * Security: network=false, ai_execution=false; all live data flows strictly through
 * TradeLocal's allowlisted read-only host RPC bridge.
 */

const G = "#22e05a";
const R = "#ff4a3d";
const A = "#ffa028";
const YE = "#ffe93b";
const BL = "#3f8cff";
const GR = "#8f9aa6";
const FONT = 'Verdana, "DejaVu Sans", "Lucida Sans Unicode", "Lucida Grande", Geneva, sans-serif';

const GROUPS = {
  Stocks: [
    ["NVDA", "Nvidia"],
    ["AAPL", "Apple"],
    ["MSFT", "Microsoft"],
    ["GOOGL", "Alphabet"],
    ["AMZN", "Amazon"],
    ["META", "Meta"],
    ["TSLA", "Tesla"],
    ["ANT", "Anthropic"],
    ["SPCX", "SpaceX"],
    ["AMD", "AMD"],
    ["PLTR", "Palantir"],
    ["COIN", "Coinbase"],
  ],
  "Indices and Oil": [
    ["SP500", "S&P 500"],
    ["XYZ100", "US Tech 100"],
    ["JP225", "Japan 225"],
    ["KR200", "Korea 200"],
    ["PLATINUM", "Platinum"],
    ["GOLD", "Gold"],
    ["SILVER", "Silver"],
    ["COPPER", "Copper"],
    ["CL", "WTI Crude"],
    ["BRENTOIL", "Brent Crude"],
    ["NATGAS", "Natural Gas"],
    ["EUR", "Euro"],
  ],
  Crypto: [
    ["BTC", "Bitcoin"],
    ["ETH", "Ethereum"],
    ["SOL", "Solana"],
    ["XRP", "XRP"],
    ["HYPE", "Hyperliquid"],
    ["DOGE", "Dogecoin"],
    ["BNB", "BNB"],
    ["ADA", "Cardano"],
    ["LINK", "Chainlink"],
    ["AVAX", "Avalanche"],
    ["SUI", "Sui"],
    ["LTC", "Litecoin"],
  ],
};

const MORE_STOCKS = [
  "MU",
  "MSTR",
  "INTC",
  "HOOD",
  "ORCL",
  "NFLX",
  "AVGO",
  "TSM",
  "SNDK",
  "MRVL",
  "CRWV",
  "RKLB",
];

const NAMES = Object.fromEntries(Object.values(GROUPS).flat());
const CRYPTO_SET = new Set(GROUPS.Crypto.map((a) => a[0]));
const STOCK_LIST = GROUPS.Stocks.map((a) => a[0]);
const COMMODITY_SET = new Set(["GOLD", "SILVER", "COPPER", "PLATINUM", "CL", "BRENTOIL", "NATGAS"]);
const EXCLUDED_HEAT_ETFS = new Set([
  "EWJ",
  "EWT",
  "EWY",
  "EWZ",
  "KORU",
  "KRE",
  "KSTR",
  "MAGS",
  "MUU",
  "SMH",
  "SOXL",
  "SOXS",
  "TLT",
  "TQQQ",
  "URNM",
  "VXX",
  "XBI",
  "XLE",
  "DRAM",
  "NCLD",
  "SNXX",
  "STRC",
]);

const TIMEFRAMES = {
  "1H": ["1m", 60, 60, "1m"],
  "1D": ["15m", 900, 96, "15m"],
  "1W": ["1h", 3600, 168, "1H"],
  "1M": ["4h", 14400, 180, "4H"],
  "300D": ["1d", 86400, 300, "1D"],
};

const PAGES = {
  VAP: ["1) Summary", "Price and Volume Dashboard"],
  HEAT: ["2) Heatmap", "Stock Heatmap"],
  MOV: ["3) Movers", "Biggest Moves"],
  BT: ["4) Backtest", "Strategy Backtest"],
  NEWS: ["5) News", "Top News"],
  PANIC: ["6) Should I Panic?", "Panic Check"],
};

const ALIAS = {
  SPX: "SP500",
  SPY: "SP500",
  ES: "SP500",
  QQQ: "XYZ100",
  NDX: "XYZ100",
  NQ: "XYZ100",
  OIL: "CL",
  WTI: "CL",
  BRENT: "BRENTOIL",
  GOOG: "GOOGL",
  XAU: "GOLD",
  XAG: "SILVER",
  SPACEX: "SPCX",
  ANTHROPIC: "ANT",
  NVIDIA: "NVDA",
  TESLA: "TSLA",
  APPLE: "AAPL",
  BITCOIN: "BTC",
  ETHEREUM: "ETH",
  SOLANA: "SOL",
};

const EXCHANGES = [
  ["New York", "America/New_York", [[570, 960]], [240, 1200], ["12-25", "01-01", "01-18", "02-15", "03-26", "05-31", "06-18", "07-05", "09-06", "11-25"], { "12-24": 780 }],
  ["London", "Europe/London", [[480, 990]], 0, ["12-25", "12-28", "01-01", "03-26", "03-29"], { "12-24": 750, "12-31": 750 }],
  ["Hong Kong", "Asia/Hong_Kong", [[570, 720], [780, 960]], 0, ["12-25", "01-01"], { "12-24": 720, "12-31": 720 }],
  ["Tokyo", "Asia/Tokyo", [[540, 690], [750, 930]], 0, ["12-31", "01-01"], {}],
];

const NEWS_SOURCE_MAP = {
  Reuters: "REUTERS",
  CNBC: "CNBC",
  MarketWatch: "MARKETWATCH",
  WSJ: "WSJ",
  "AP News": "AP",
  TechCrunch: "TECHCRUNCH",
  "Business Insider": "INSIDER",
  Axios: "AXIOS",
};

const MARKET_NEWS_RE =
  /\b(stocks?|shares?|markets?|wall street|fed|rates?|inflation|econom\w*|tariffs?|chips?|ai|nvidia|apple|tesla|openai|anthropic|google|microsoft|amazon|meta|spacex|starship|bitcoin|crypto|oil|gold|bonds?|treasur\w*|yields?|bank\w*|earnings|ipo|billion|trillion|deal|china|trade|dollar|investors?|s&p|nasdaq|dow|agents?|robots?|startups?|jobs|prices?)\b/i;

const AD_ROTATION = ["THIS ONE IS $0", "MARKET TERMINAL", "NO LOGIN", "NO CARD", "STOCKS & CRYPTO 24/7"];

const STYLE_ID = "tl-market-terminal-styles-v1";

const TERMINAL_CSS = `
.tl-mt-root{
  --mt-a:#ffa028;--mt-w:#ffffff;--mt-g:#22e05a;--mt-r:#ff4a3d;--mt-cy:#49c8f5;
  --mt-red:#a3101f;--mt-gray:#8f9aa6;--mt-row:#15181b;--mt-ln:#2c3238;--mt-blue:#0a1a6b;
  --mt-f:${FONT};
  background:#000;color:var(--mt-a);font:12.5px/1.3 var(--mt-f);
  font-variant-numeric:tabular-nums;
  width:100%;height:100%;min-height:100%;
  display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto auto auto;
  overflow:hidden;position:relative;color-scheme:dark;
}
.tl-mt-root *,.tl-mt-root *::before,.tl-mt-root *::after{box-sizing:border-box;border-radius:0}
.tl-mt-root [hidden]{display:none!important}
.tl-mt-root button,.tl-mt-root input,.tl-mt-root a{font:inherit;color:inherit;text-decoration:none}
.tl-mt-root button{background:none;border:0;padding:0;cursor:pointer}
.tl-mt-root :focus-visible{outline:2px solid #fff;outline-offset:-2px}
.tl-mt-root .mt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

.tl-mt-root .mt-bar{display:flex;align-items:center;gap:4px;background:#3b444d;padding:4px 6px;color:#fff;flex-shrink:0}
.tl-mt-root .mt-nav{width:26px;height:26px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
.tl-mt-root .mt-nav:hover{background:#56616c}
.tl-mt-root .mt-box{background:#aab6c2;color:#0c1116;padding:4px 24px 4px 8px;white-space:nowrap;position:relative;line-height:1.35}
.tl-mt-root .mt-box::after{content:"";position:absolute;right:8px;top:10px;border:4px solid transparent;border-top-color:#0c1116}
.tl-mt-root .mt-cmd{flex:1;display:flex;min-width:0;max-width:640px;position:relative}
.tl-mt-root .mt-cmd:not(:focus-within)::after{content:"";position:absolute;left:4px;top:5px;width:2px;height:16px;background:#000;animation:mt-bk 1s steps(2) infinite}
.tl-mt-root .mt-cmd input{flex:1;min-width:0;background:var(--mt-a);color:#000;border:0;padding:0 8px;height:26px;font-size:13px;outline:none}
.tl-mt-root .mt-cmd input::placeholder{color:#4a2c00}
.tl-mt-root .mt-cmd button{background:#1ca34a;color:#fff;font-weight:700;padding:0 12px;height:26px;white-space:nowrap}
.tl-mt-root .mt-cmd button:hover{background:#27bd5a}
.tl-mt-root .mt-bar-nav{margin-left:auto;display:flex;gap:2px}
.tl-mt-root .mt-bar-nav>*{padding:5px 9px;white-space:nowrap}
.tl-mt-root .mt-bar-nav>*:hover{background:#56616c}

.tl-mt-root .mt-clk{background:#000;border-bottom:1px solid var(--mt-ln);display:flex;gap:22px;padding:3px 8px;white-space:nowrap;overflow-x:auto;scrollbar-width:none;color:var(--mt-a);flex-shrink:0}
.tl-mt-root .mt-clk i{font-style:normal;color:#fff}
.tl-mt-root .mt-clk .o{color:var(--mt-g)}
.tl-mt-root .mt-clk .c{color:var(--mt-r)}
.tl-mt-root .mt-clk .p{color:#ffe93b}
.tl-mt-root .mt-clk span:last-child{margin-left:auto}

.tl-mt-root .mt-main{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px;background:#3b444d;padding:0 0 4px;min-height:0;overflow:hidden}
.tl-mt-root .mt-win{background:#000;display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}

.tl-mt-root .mt-quote{padding:4px 8px 5px;min-height:46px;color:var(--mt-a);white-space:nowrap;overflow:hidden;flex-shrink:0}
.tl-mt-root .mt-quote div{display:flex;gap:14px;align-items:baseline}
.tl-mt-root .mt-quote .h{font-size:17px;color:#fff}
.tl-mt-root .mt-quote .h svg{width:74px;height:18px;align-self:center;flex:none}
.tl-mt-root .mt-quote i{font-style:normal;color:#fff}
.tl-mt-root .mt-quote .h small{font-size:13px;color:var(--mt-a)}
.tl-mt-root .up,.tl-mt-root .mt-t td.up,.tl-mt-root .mt-t .up{color:var(--mt-g)}
.tl-mt-root .dn,.tl-mt-root .mt-t td.dn,.tl-mt-root .mt-t .dn{color:var(--mt-r)}
.tl-mt-root .cy{color:var(--mt-cy)}

.tl-mt-root .mt-red{display:flex;align-items:stretch;background:var(--mt-red);color:#fff;min-height:23px;white-space:nowrap;overflow:hidden;flex-shrink:0}
.tl-mt-root .mt-red .sec{background:var(--mt-a);color:#000;font-weight:400;padding:3px 10px;min-width:154px}
.tl-mt-root .mt-red button,.tl-mt-root .mt-red a{padding:3px 12px;color:#fff}
.tl-mt-root .mt-red button:hover,.tl-mt-root .mt-red a:hover{background:#cf2235}
.tl-mt-root .mt-red .ttl{margin-left:auto;padding:3px 10px}
.tl-mt-root .mt-snd[aria-pressed="true"]{background:#1ca34a}

.tl-mt-root .mt-tabs{display:flex;background:#1d242b;overflow-x:auto;scrollbar-width:none;flex-shrink:0}
.tl-mt-root .mt-tabs button{background:#4a5560;color:#dfe6ec;padding:4px 16px 4px 9px;font-size:12px;white-space:nowrap;clip-path:polygon(0 0,calc(100% - 10px) 0,100% 100%,0 100%);margin-right:-4px}
.tl-mt-root .mt-tabs button:hover{background:#65727f}
.tl-mt-root .mt-tabs [aria-selected="true"]{background:#b4c0cc;color:#000}

.tl-mt-root .mt-tw{overflow-y:auto;overflow-x:hidden;flex-shrink:0;max-height:46%}
.tl-mt-root .mt-t{width:100%;border-collapse:collapse}
.tl-mt-root .mt-t th{font-weight:400;color:#fff;text-align:right;padding:2px 8px;border-bottom:1px solid var(--mt-ln);white-space:nowrap;background:#000}
.tl-mt-root .mt-t td{text-align:right;padding:2px 8px;white-space:nowrap}
.tl-mt-root .mt-t .l{text-align:left}
.tl-mt-root .mt-t tbody tr:nth-child(odd){background:var(--mt-row)}
.tl-mt-root .mt-t td.w,.tl-mt-root .mt-t .w{color:#fff}

.tl-mt-root .mt-mon tbody tr{cursor:pointer}
.tl-mt-root .mt-mon tbody tr:hover{background:#2b333b}
.tl-mt-root .mt-mon tr[aria-selected="true"]{background:#17306f!important}
.tl-mt-root .mt-mon td.l button{color:var(--mt-a);text-align:left;width:100%;padding:0}
.tl-mt-root .mt-mon td.l s{color:#fff;text-decoration:none;margin-right:6px}
.tl-mt-root .mt-mon tr.sc td:first-child{background:#3a2400}

.tl-mt-root .fu{animation:mt-fu .7s}
.tl-mt-root .fd{animation:mt-fd .7s}
.tl-mt-root .fa{animation:mt-fa .5s}
@keyframes mt-fu{0%,35%{background:#0f8a35;color:#fff}}
@keyframes mt-fd{0%,35%{background:#b3201a;color:#fff}}
@keyframes mt-fa{0%{background:#7a4b00}}
@keyframes mt-bk{50%{opacity:.15}}
@keyframes mt-tp{to{transform:translateX(-50%)}}
@keyframes mt-ni{0%{background:#ffa028}}
@keyframes mt-dt{to{background-position:15px 0}}

.tl-mt-root .mt-flt{display:flex;align-items:center;gap:4px 12px;padding:4px 8px;border-top:1px solid var(--mt-ln);flex-wrap:wrap;flex-shrink:0}
.tl-mt-root .mt-flt button{padding:3px 8px;color:var(--mt-a)}
.tl-mt-root .mt-flt button:hover{color:#fff}
.tl-mt-root .mt-flt [aria-pressed="true"]{background:var(--mt-a);color:#000}
.tl-mt-root .mt-flt [aria-pressed="true"]:hover{color:#000}
.tl-mt-root .mt-flt label{color:#fff}
.tl-mt-root .mt-flt input{background:var(--mt-a);color:#000;border:0;width:74px;height:22px;padding:0 6px;margin-left:6px;color-scheme:light}
.tl-mt-root .mt-ty{margin-left:auto;display:flex;gap:2px}

.tl-mt-root .mt-cv{flex:1;min-height:110px;position:relative}
.tl-mt-root .mt-cv canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;display:block}
.tl-mt-root .mt-leg{position:absolute;left:10px;top:8px;background:#000;border:1px solid #5b6670;padding:4px 8px;pointer-events:none;color:#fff;font-size:11.5px;z-index:2}
.tl-mt-root .mt-leg div{display:flex;justify-content:space-between;gap:16px}
.tl-mt-root .mt-leg b{font-weight:400;color:var(--mt-a)}

.tl-mt-root .mt-pg{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.tl-mt-root .mt-two{flex:1;min-height:0;display:grid;grid-template:minmax(0,1.1fr) minmax(0,1fr)/minmax(0,1.12fr) minmax(0,1fr);border-top:1px solid var(--mt-ln)}
.tl-mt-root .mt-cell{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden;border-right:1px solid var(--mt-ln);border-bottom:1px solid var(--mt-ln)}
.tl-mt-root .mt-cell h2,.tl-mt-root .mt-cell h2 small{font-size:12.5px;font-weight:400;color:#fff;margin:0}
.tl-mt-root .mt-cell h2{padding:3px 8px;background:#23292f;display:flex;justify-content:space-between;white-space:nowrap;flex-shrink:0}
.tl-mt-root .mt-cell h2 small{color:#c5ced6;font-size:11px;display:inline-flex;align-items:center}
.tl-mt-root .mt-fill{overflow:hidden;flex:1;min-height:0}
.tl-mt-root .mt-k{display:inline-block;width:9px;height:9px;margin:0 3px 0 6px}
.tl-mt-root .mt-k.y{background:#ffe93b}
.tl-mt-root .mt-k.b{background:#3f8cff}
.tl-mt-root .mt-k.r{background:#e8202e}
.tl-mt-root .mt-led{display:inline-block;width:8px;height:8px;background:var(--mt-g);margin:0 5px;animation:mt-bk 1s steps(2) infinite}
.tl-mt-root .mt-say{padding:6px 8px;color:#d5dbe0;line-height:1.45;margin:0}

.tl-mt-root .mt-ob td{position:relative}
.tl-mt-root .mt-ob .bb,.tl-mt-root .mt-ob .ba{background-repeat:no-repeat;background-position:right}
.tl-mt-root .mt-ob .ba{background-position:left}
.tl-mt-root .mt-ts .big td,.tl-mt-root .mt-ts .big td span{color:#000!important;background:#ffe93b}

.tl-mt-root .mt-heat{flex:1;position:relative;margin:3px;min-height:180px}
.tl-mt-root .mt-heat button{position:absolute;overflow:hidden;border:1px solid #000;color:#fff;text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.15;transition:background .35s}
.tl-mt-root .mt-heat button:hover{border-color:#fff}
.tl-mt-root .mt-heat b{font-weight:700}

.tl-mt-root .mt-mv{display:grid;grid-template-columns:1fr 1fr;gap:6px;overflow:auto;flex:1}
.tl-mt-root .mt-mv tbody tr{cursor:pointer}
.tl-mt-root .mt-mv tbody tr:hover{background:#2b333b}
.tl-mt-root .mt-mv small{color:#c5ced6;font-size:11px;margin-left:8px}

.tl-mt-root .mt-nl{overflow:auto;flex:1}
.tl-mt-root .mt-nl a{display:grid;grid-template-columns:62px 112px 1fr;gap:8px;padding:5px 8px;line-height:1.4;color:var(--mt-a);cursor:pointer}
.tl-mt-root .mt-nl a:nth-child(odd){background:var(--mt-row)}
.tl-mt-root .mt-nl a:hover{background:#17306f;color:#fff}
.tl-mt-root .mt-nl span:nth-child(2){color:#fff}
.tl-mt-root .mt-nl i,.tl-mt-root .mt-news i{font-style:normal;font-size:10px;padding:1px 5px;margin-right:6px;background:#ffe93b;color:#000;animation:mt-bk 1.2s steps(2) infinite}

.tl-mt-root .mt-big{display:flex;align-items:baseline;gap:14px;padding:8px;color:#fff;flex-wrap:wrap;flex-shrink:0}
.tl-mt-root .mt-big b{font-size:34px;font-weight:700;line-height:1}
.tl-mt-root .mt-big em{font-style:normal;font-size:15px}
.tl-mt-root .mt-cv.short{flex:0 0 28%;min-height:105px}
.tl-mt-root .mt-read{padding:4px 8px;overflow:auto;flex:1}
.tl-mt-root .mt-read div{display:grid;grid-template-columns:64px 1fr;gap:10px;padding:7px 0;border-top:1px solid var(--mt-ln);font-size:13.5px;color:#fff;line-height:1.45}
.tl-mt-root .mt-read i{font-style:normal;color:#000;text-align:center;align-self:start;padding:1px 0;font-weight:700}
.tl-mt-root .mt-read .v{font-size:18px;color:var(--mt-a)}

.tl-mt-root .mt-tape{background:#000;border-bottom:1px solid var(--mt-ln);overflow:hidden;height:23px;line-height:23px;flex-shrink:0}
.tl-mt-root .mt-tape div{display:inline-flex;white-space:nowrap;animation:mt-tp 90s linear infinite}
.tl-mt-root .mt-tape:hover div{animation-play-state:paused}
.tl-mt-root .mt-tape i{font-style:normal;padding:0 14px;color:#fff;cursor:pointer}
.tl-mt-root .mt-tape i:hover{color:var(--mt-a)}
.tl-mt-root .mt-tape i span{margin-left:6px}

.tl-mt-root .mt-al{background:#000;color:#fff;height:24px;line-height:24px;display:flex;gap:10px;overflow:hidden;white-space:nowrap;flex-shrink:0}
.tl-mt-root .mt-al b{background:#4a5560;color:#fff;padding:0 10px;font-weight:700}
.tl-mt-root .mt-al.hot b{background:#e8202e;animation:mt-bk .5s steps(2) 5}
.tl-mt-root .mt-al .n{color:#ffe93b}
.tl-mt-root .mt-al span+span{color:#8f9aa6}

.tl-mt-root .mt-news{background:var(--mt-blue);padding:4px 8px;height:68px;overflow:hidden;color:var(--mt-a);flex-shrink:0}
.tl-mt-root .mt-news a{display:grid;grid-template-columns:46px 56px 112px 1fr;gap:8px;padding:2px 0;color:var(--mt-a);white-space:nowrap;cursor:pointer}
.tl-mt-root .mt-news a span:last-child{overflow:hidden;text-overflow:ellipsis}
.tl-mt-root .mt-news a:hover span:last-child{color:#fff;text-decoration:underline}
.tl-mt-root .mt-news a span:nth-child(3){color:#fff}
.tl-mt-root .mt-news a span:first-child{color:#ffe93b}
.tl-mt-root .mt-news a.in{animation:mt-ni .8s}

.tl-mt-root .mt-ad{background:#000;color:#fff;display:flex;align-items:center;gap:18px;padding:6px 14px;font-weight:700;border-top:1px solid var(--mt-ln);flex-shrink:0}
.tl-mt-root .mt-ad p{font-size:14px;line-height:1.3;margin:0}
.tl-mt-root .mt-ad p span{display:block;font-weight:400;font-size:11.5px;color:#c5ced6}
.tl-mt-root .mt-dots{margin-left:auto;width:140px;height:28px;background:linear-gradient(90deg,transparent 36%,#ffe93b 36% 78%,var(--mt-a) 78%);position:relative;flex:none}
.tl-mt-root .mt-dots::after{content:"";position:absolute;inset:0;background:radial-gradient(circle,#fff 2px,transparent 2.4px) 0 0/15px 15px;animation:mt-dt 1.2s steps(5) infinite}
.tl-mt-root .mt-ad button{text-align:right;line-height:1.1}
.tl-mt-root .mt-ad button b{font-size:23px;font-weight:900;display:block;letter-spacing:-.01em;color:#fff}
.tl-mt-root .mt-ad button span{font-weight:400;font-size:11.5px;color:var(--mt-a)}
.tl-mt-root .mt-ad button:hover b{color:var(--mt-a)}

.tl-mt-root .mt-modal-bg{position:absolute;inset:0;background:rgba(0,0,0,.76);display:flex;align-items:center;justify-content:center;z-index:20;padding:14px}
.tl-mt-root .mt-modal{background:#000;color:var(--mt-a);border:2px solid #8b98a5;width:min(580px,96%);max-height:90%;overflow:auto}
.tl-mt-root .mt-hp td{text-align:left;padding:6px 10px;white-space:normal}

.tl-mt-root .mt-toast{position:absolute;left:50%;bottom:84px;transform:translateX(-50%);background:#ffe93b;color:#000;font-weight:700;padding:8px 16px;visibility:hidden;z-index:25;pointer-events:none}
.tl-mt-root .mt-toast.on{visibility:visible}

@media(max-width:1280px){.tl-mt-root .mt-quote .q3{display:none}}
@media(max-width:1100px){.tl-mt-root .mt-t .m{display:none}}
@media(max-width:820px){
  .tl-mt-root{display:block;height:auto;min-height:100%;overflow:visible;font-size:12px}
  .tl-mt-root .mt-bar{position:sticky;top:0;z-index:5;flex-wrap:wrap}
  .tl-mt-root .mt-cmd{order:5;flex:1 0 100%;max-width:none}
  .tl-mt-root .mt-cmd input{height:36px;font-size:15px}
  .tl-mt-root .mt-cmd button{height:36px}
  .tl-mt-root .mt-nav,.tl-mt-root .mt-box.fn,.tl-mt-root .mt-leg{display:none}
  .tl-mt-root .mt-main{grid-template-columns:minmax(0,1fr);padding:0;overflow:visible}
  .tl-mt-root .mt-tw{max-height:none}
  .tl-mt-root .mt-t .m{display:none}
  .tl-mt-root .mt-mon td{padding-block:6px}
  .tl-mt-root .mt-cv.chart{flex:none;height:280px}
  .tl-mt-root .mt-quote{white-space:normal}
  .tl-mt-root .mt-quote div{flex-wrap:wrap;gap:2px 10px}
  .tl-mt-root .mt-quote .h{font-size:20px}
  .tl-mt-root .mt-quote2{display:none}
  .tl-mt-root .mt-red{min-height:32px;overflow-x:auto}
  .tl-mt-root .mt-red .sec{min-width:0}
  .tl-mt-root .mt-left .mt-red .ttl{display:none}
  .tl-mt-root .mt-tabs button{padding-block:9px}
  .tl-mt-root .mt-flt button{padding:7px 9px}
  .tl-mt-root .mt-two{grid-template:none/minmax(0,1fr)}
  .tl-mt-root .mt-cell .mt-cv{flex:none;height:210px}
  .tl-mt-root .mt-fill{flex:none}
  .tl-mt-root .mt-pg>.mt-cv{flex:none;height:220px}
  .tl-mt-root .mt-pg>.mt-cv.short{height:130px}
  .tl-mt-root .mt-heat{flex:none;height:380px}
  .tl-mt-root .mt-mv{grid-template-columns:1fr}
  .tl-mt-root .mt-nl{max-height:420px}
  .tl-mt-root .mt-nl a{grid-template-columns:52px 86px 1fr}
  .tl-mt-root .mt-news{height:auto}
  .tl-mt-root .mt-news a{grid-template-columns:44px 1fr;padding:6px 0;white-space:normal}
  .tl-mt-root .mt-news a span:nth-child(2),.tl-mt-root .mt-news a span:nth-child(3){display:none}
  .tl-mt-root .mt-al{height:auto;white-space:normal;line-height:1.45}
  .tl-mt-root .mt-al span+span{display:none}
  .tl-mt-root .mt-ad{flex-wrap:wrap;gap:10px}
  .tl-mt-root .mt-dots{display:none}
  .tl-mt-root .mt-ad button{text-align:left}
  .tl-mt-root .mt-cmd:not(:focus-within)::after{top:10px}
}
@media(prefers-reduced-motion:reduce){.tl-mt-root *,.tl-mt-root *::after{animation:none!important;transition:none!important}}
`;

function ensureStyles() {
  if (typeof document === "undefined") return;
  let el = document.getElementById(STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  if (el.textContent !== TERMINAL_CSS) {
    el.textContent = TERMINAL_CSS;
  }
}

function dp(v) {
  return v >= 2 ? 2 : v >= 1 ? 3 : 5;
}

function fx(v, d) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "--";
  const dec = d === undefined ? dp(Math.abs(n)) : d;
  return n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

function sg(v, d) {
  return (v >= 0 ? "+" : "") + fx(v, d);
}

function pct(v) {
  return sg(v, Math.abs(v) >= 100 ? 0 : 2);
}

function cls(v) {
  return v >= 0 ? "up" : "dn";
}

function arr(v) {
  return v >= 0 ? "↑" : "↓";
}

function big(v) {
  const n = Number(v) || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return n.toFixed(0);
}

function big3(v) {
  const n = Number(v) || 0;
  return n >= 1000 ? big(n) : n >= 100 ? n.toFixed(0) : n.toFixed(2);
}

function hm(d, showSec) {
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    ...(showSec ? { second: "2-digit" } : {}),
  });
}

function md(d) {
  return String(d.getMonth() + 1).padStart(2, "0") + "/" + String(d.getDate()).padStart(2, "0");
}

function esc(s) {
  return String(s == null ? "" : s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function coinId(sym) {
  return CRYPTO_SET.has(sym) ? sym : `xyz:${sym}`;
}

function stripXyz(coin) {
  return String(coin || "").replace(/^xyz:/, "");
}

function flashCell(el, klass) {
  if (!el) return;
  el.classList.remove("fu", "fd", "fa");
  void el.offsetWidth;
  el.classList.add(klass);
}

function calcStep(range, count) {
  const r = Math.abs(range) || 1;
  const v = r / Math.max(1, count);
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v) || v;
}

function toChartSymbol(sym) {
  const s = String(sym || "NVDA").toUpperCase();
  if (CRYPTO_SET.has(s)) return `${s}-USD`;
  if (s === "SP500") return "SPY";
  if (s === "XYZ100") return "QQQ";
  if (s === "EUR") return "EUR-USD";
  if (s === "GOLD") return "XAU-USD";
  if (s === "SILVER") return "XAG-USD";
  return s;
}

export async function mount(container, ctx = {}) {
  if (!container || typeof container !== "object") {
    return () => {};
  }
  ensureStyles();

  let destroyed = false;
  const timers = [];
  const timeouts = [];
  const unsubs = [];

  const addInterval = (fn, ms) => {
    const id = setInterval(() => {
      if (!destroyed) fn();
    }, ms);
    timers.push(id);
    return id;
  };
  const addTimeout = (fn, ms) => {
    const id = setTimeout(() => {
      if (!destroyed) fn();
    }, ms);
    timeouts.push(id);
    return id;
  };

  container.innerHTML = `
    <div class="tl-mt-root" data-market-terminal="1">
      <header class="mt-bar">
        <button type="button" class="mt-nav" data-mt-act="back" aria-label="Previous security">&lt;</button>
        <button type="button" class="mt-nav" data-mt-act="fwd" aria-label="Next security">&gt;</button>
        <span class="mt-box" id="mt-b-sec">NVDA US Equity</span>
        <span class="mt-box fn" id="mt-b-fn">VAP</span>
        <div class="mt-cmd" id="mt-cmd" role="search">
          <label class="mt-sr" for="mt-ci">Type a ticker or a function, then press GO</label>
          <input id="mt-ci" spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="Type TSLA, BTC, GOLD or HELP" />
          <button type="button" id="mt-go-btn">&lt;GO&gt;</button>
        </div>
        <nav class="mt-bar-nav">
          <button type="button" data-go="CHART">Open in Charts</button>
          <button type="button" data-go="HELP">Help</button>
        </nav>
      </header>
      <div class="mt-clk" id="mt-clk"></div>
      <main class="mt-main">
        <section class="mt-win mt-left">
          <div class="mt-quote" id="mt-quote"></div>
          <div class="mt-red">
            <b class="sec" id="mt-l-sec">NVDA US Equity</b>
            <button type="button" data-go="CHART">96) Open Chart</button>
            <button type="button" data-go="FULL" id="mt-full-btn">97) Fullscreen</button>
            <span class="ttl">Market Monitor</span>
          </div>
          <div class="mt-tabs" id="mt-gr" role="tablist"></div>
          <div class="mt-tw">
            <table class="mt-t mt-mon" id="mt-mon">
              <thead>
                <tr>
                  <th class="l">Description</th>
                  <th>Last</th>
                  <th>Chg 24h</th>
                  <th>%24h</th>
                  <th class="m">Time</th>
                  <th class="m">Bid</th>
                  <th class="m">Ask</th>
                  <th class="m">Value</th>
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
          <div class="mt-flt" id="mt-flt">
            <span class="cy" id="mt-c-name">NVDA</span>
            <span id="mt-tf"></span>
            <span class="mt-ty" id="mt-ty"></span>
          </div>
          <div class="mt-cv chart">
            <canvas id="mt-chart" role="img" aria-label="Price chart"></canvas>
            <div class="mt-leg" id="mt-leg"></div>
          </div>
        </section>

        <section class="mt-win mt-right">
          <div class="mt-quote mt-quote2" id="mt-quote2"></div>
          <div class="mt-red">
            <b class="sec" id="mt-r-sec">NVDA US Equity</b>
            <button type="button" data-go="HELP">98) Help</button>
            <button type="button" class="mt-snd" id="mt-snd" aria-pressed="false">99) Sound off</button>
            <span class="ttl" id="mt-r-ttl">Price and Volume Dashboard</span>
          </div>
          <div class="mt-tabs" id="mt-tabs" role="tablist"></div>

          <div class="mt-pg" id="mt-pg-VAP">
            <table class="mt-t">
              <thead>
                <tr>
                  <th class="l">Calculation</th>
                  <th>VWAP</th>
                  <th>Volume</th>
                  <th>Value</th>
                  <th class="m">Trades</th>
                  <th class="m">Avg Size</th>
                  <th class="m">Std Dev</th>
                </tr>
              </thead>
              <tbody id="mt-vw"></tbody>
            </table>
            <div class="mt-two">
              <div class="mt-cell">
                <h2>Volume at Price, 24h <small><i class="mt-k y"></i>up <i class="mt-k b"></i>down <i class="mt-k r"></i>busiest</small></h2>
                <div class="mt-cv"><canvas id="mt-vap" role="img" aria-label="Volume at each price"></canvas></div>
              </div>
              <div class="mt-cell">
                <h2>Order Book <small id="mt-ob-s"></small></h2>
                <div class="mt-fill">
                  <table class="mt-t mt-ob">
                    <thead><tr><th>Size</th><th>Bid</th><th>Ask</th><th>Size</th></tr></thead>
                    <tbody id="mt-ob"></tbody>
                  </table>
                </div>
              </div>
              <div class="mt-cell">
                <h2>Trades, Live <small><i class="mt-led" id="mt-tps-led"></i><span id="mt-tps">connecting</span></small></h2>
                <div class="mt-fill">
                  <table class="mt-t mt-ts">
                    <thead><tr><th class="l">Time</th><th class="l">Symbol</th><th>Price</th><th>Value</th></tr></thead>
                    <tbody id="mt-ts"></tbody>
                  </table>
                </div>
              </div>
              <div class="mt-cell">
                <h2>Top Trades <small>since you opened this</small></h2>
                <div class="mt-fill">
                  <table class="mt-t">
                    <thead><tr><th class="l">Time</th><th class="l">Symbol</th><th>Price</th><th>Value</th></tr></thead>
                    <tbody id="mt-tt"></tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-pg" id="mt-pg-HEAT" hidden><div class="mt-heat" id="mt-heat"></div></div>

          <div class="mt-pg" id="mt-pg-MOV" hidden>
            <div class="mt-mv">
              <table class="mt-t"><thead><tr><th class="l">Top gainers, 24h</th><th>Last</th><th>%</th></tr></thead><tbody id="mt-up"></tbody></table>
              <table class="mt-t"><thead><tr><th class="l">Top losers, 24h</th><th>Last</th><th>%</th></tr></thead><tbody id="mt-dn"></tbody></table>
            </div>
          </div>

          <div class="mt-pg" id="mt-pg-BT" hidden>
            <p class="mt-say">Long when the fast moving average crosses above the slow moving average; flat when it crosses below. Uses live candles from the left chart.</p>
            <div class="mt-flt">
              <label>Fast <input type="number" id="mt-fa" min="2" max="60" value="10" inputmode="numeric" /></label>
              <label>Slow <input type="number" id="mt-sa" min="5" max="150" value="30" inputmode="numeric" /></label>
              <label>Fee % <input type="number" id="mt-fe" min="0" max="2" step="0.05" value="0.1" inputmode="decimal" /></label>
            </div>
            <table class="mt-t"><thead><tr><th class="l">Result</th><th>Return</th><th>Worst drop</th><th>Trades</th></tr></thead><tbody id="mt-bt"></tbody></table>
            <div class="mt-cv"><canvas id="mt-btc" role="img" aria-label="Strategy against holding"></canvas></div>
            <p class="mt-say" id="mt-bt-n"></p>
          </div>

          <div class="mt-pg" id="mt-pg-NEWS" hidden><div class="mt-nl" id="mt-nl"></div></div>

          <div class="mt-pg" id="mt-pg-PANIC" hidden>
            <div class="mt-big"><span>Stocks going up right now</span><b id="mt-fgv">...</b><em id="mt-fgc"></em></div>
            <div class="mt-cv short"><canvas id="mt-fng" role="img" aria-label="Return distribution across stocks"></canvas></div>
            <div class="mt-read" id="mt-read"></div>
            <p class="mt-say">Computed locally by deterministic rules from live market breadth. Informational only, not financial advice.</p>
          </div>
        </section>
      </main>

      <div class="mt-tape" aria-hidden="true"><div id="mt-tape"></div></div>
      <div class="mt-al" id="mt-al" role="log" aria-live="off"><b>ALERTS</b><span>Watching for trades over $25K and sudden 1m moves</span></div>
      <section class="mt-news" id="mt-news" aria-label="Headlines"></section>
      <footer class="mt-ad">
        <p>One Wall Street terminal seat costs $31,980 a year.<span id="mt-meter"> You would have paid $0.0000 since you opened this terminal</span></p>
        <i class="mt-dots" aria-hidden="true"></i>
        <button type="button" data-go="CHART"><b id="mt-adb">THIS ONE IS $0</b><span>Open in TradeLocal Charts &lt;GO&gt;</span></button>
      </footer>

      <div class="mt-modal-bg" id="mt-help-bg" hidden>
        <div class="mt-modal" role="dialog" aria-modal="true" aria-label="Terminal Help">
          <div class="mt-red"><b class="sec">HELP</b><button type="button" class="ttl" id="mt-hx">Close</button></div>
          <table class="mt-t mt-hp"><tbody id="mt-hp"></tbody></table>
        </div>
      </div>
      <div class="mt-toast" id="mt-toast" role="status" aria-live="polite"></div>
    </div>
  `;

  const root = typeof container.querySelector === "function" ? container.querySelector(".tl-mt-root") : null;
  if (!root || typeof document === "undefined" || typeof window === "undefined") {
    return () => {};
  }
  const q = (sel) => (typeof root.querySelector === "function" ? root.querySelector(sel) : null);
  const qa = (sel) => (typeof root.querySelectorAll === "function" ? Array.from(root.querySelectorAll(sel)) : []);

  const S = {
    sym: "NVDA",
    tf: "1D",
    ty: "Line",
    pg: "VAP",
    gr: "Stocks",
    c: [],
    all: [],
    m1: [],
    t: {},
    cat: null,
    hist: [],
    hi: -1,
    hover: null,
    externalSym: null,
    ts: [],
    top: [],
    msg: 0,
    lm: 0,
    tn: 0,
    vd: false,
    news: [],
    ni: 0,
    bk: null,
    bt: null,
    dirty: false,
    streamConnected: false,
    airplaneMode: typeof ctx.isAirplaneMode === "function" ? Boolean(ctx.isAirplaneMode()) : false,
    fullscreen: false,
  };

  let toastTimer = null;
  function toast(msg) {
    const el = q("#mt-toast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.classList.add("on");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = addTimeout(() => el.classList.remove("on"), 2400);
  }

  function getCanvas(sel) {
    const c = q(sel);
    if (!c || !c.parentElement) return null;
    const r = c.parentElement.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    if (w < 20 || h < 20) return null;
    if (c.width !== w * dpr || c.height !== h * dpr) {
      c.width = w * dpr;
      c.height = h * dpr;
    }
    const x = c.getContext("2d");
    if (!x) return null;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    return { x, w, h };
  }

  function drawText(x, s, px, py, color = "#fff", align = "left", sz = 11) {
    x.font = `${sz}px ${FONT}`;
    x.fillStyle = color;
    x.textAlign = align;
    x.textBaseline = "middle";
    x.fillText(s, px, py);
  }

  function drawGridLine(x, x1, y1, x2, y2) {
    x.strokeStyle = "#39424b";
    x.lineWidth = 1;
    x.setLineDash([1, 3]);
    x.beginPath();
    x.moveTo(x1, y1);
    x.lineTo(x2, y2);
    x.stroke();
    x.setLineDash([]);
  }

  async function hlInfo(payload) {
    if (S.airplaneMode) throw new Error("Airplane Mode is ON.");
    if (typeof ctx.terminalInfo !== "function") throw new Error("Terminal market bridge unavailable.");
    return ctx.terminalInfo(payload);
  }

  const getTicker = (sym) => S.t[sym] || (S.t[sym] = { p: 0, o: 0, v: 0, b: 0, a: 0, bs: 0, as: 0, d: 0, t: new Date(), ok: 0 });
  const pctChg = (sym) => {
    const t = S.t[sym];
    return t && t.o > 0 ? (t.p / t.o - 1) * 100 : 0;
  };
  const listedStocks = () =>
    Object.keys(S.t).filter(
      (s) =>
        S.t[s].ok &&
        S.t[s].o > 0 &&
        S.t[s].p > 0 &&
        (S.cat ? S.cat.has(s) : STOCK_LIST.includes(s) || MORE_STOCKS.includes(s)) &&
        !EXCLUDED_HEAT_ETFS.has(s) &&
        S.t[s].v > 5e4
    );

  function setPrice(sym, p) {
    const t = getTicker(sym);
    if (!p || !Number.isFinite(p)) return;
    if (p !== t.p) {
      t.d = p > t.p ? 1 : -1;
      t.p = p;
      t.f = 1;
    }
    S.dirty = true;
  }

  function ingestAssetCtx(sym, c) {
    if (!c || typeof c !== "object") return;
    const t = getTicker(sym);
    t.o = Number(c.prevDayPx) || t.o;
    t.v = Number(c.dayNtlVlm) || 0;
    if (!t.b && Array.isArray(c.impactPxs)) {
      t.b = Number(c.impactPxs[0]) || 0;
      t.a = Number(c.impactPxs[1]) || 0;
    }
    const mark = Number(c.markPx || c.midPx || 0);
    if (mark > 0 && (!t.tr || Date.now() - t.tr > 20000)) {
      setPrice(sym, mark);
    }
    t.ok = 1;
  }

  /* Chart drawing */
  function drawChart() {
    const c = S.c;
    const k = getCanvas("#mt-chart");
    if (!k) return;
    const { x, w, h } = k;
    if (c.length < 2) {
      drawText(
        x,
        S.airplaneMode ? "Airplane Mode is ON — turn off Airplane Mode for live streams" : `Loading ${S.sym} candles...`,
        w / 2,
        h / 2,
        GR,
        "center",
        12
      );
      return;
    }
    const n = c.length;
    const gut = 74;
    const X1 = w - gut;
    const vh = Math.min(70, h * 0.2);
    const bot = h - 24 - vh;
    const top = 8;
    const isLine = S.ty === "Line";
    const lo = Math.min(...c.map((a) => (isLine ? a[4] : a[1])));
    const hi = Math.max(...c.map((a) => (isLine ? a[4] : a[2])));
    const pd = (hi - lo) * 0.06 || 1;
    const Y = (v) => bot - ((bot - top) * (v - lo + pd)) / (hi - lo + 2 * pd);
    const cw = X1 / n;
    const mv = Math.max(...c.map((a) => a[5])) || 1;
    const st = calcStep(hi - lo, 5);

    for (let v = Math.ceil((lo - pd) / st) * st; v <= hi + pd; v += st) {
      drawGridLine(x, 0, Math.round(Y(v)) + 0.5, X1, Math.round(Y(v)) + 0.5);
      drawText(x, fx(v, st >= 1 ? 0 : dp(v)), X1 + 8, Y(v), "#fff");
    }

    const m = Math.max(2, Math.floor(X1 / 105));
    for (let i = 0; i < m; i += 1) {
      const j = Math.floor((n * (i + 0.5)) / m);
      const d = new Date(c[j][0] * 1e3);
      const X = Math.round(cw * (j + 0.5)) + 0.5;
      drawGridLine(x, X, top, X, h - 22);
      drawText(x, S.tf === "1H" || S.tf === "1D" ? hm(d) : md(d), X, h - 10, "#fff", "center");
    }

    if (isLine) {
      x.beginPath();
      c.forEach((a, i) => (i ? x.lineTo(cw * (i + 0.5), Y(a[4])) : x.moveTo(cw / 2, Y(a[4]))));
      x.lineTo(cw * (n - 0.5), bot);
      x.lineTo(cw / 2, bot);
      x.fillStyle = "rgba(28,66,170,.62)";
      x.fill();

      x.beginPath();
      c.forEach((a, i) => (i ? x.lineTo(cw * (i + 0.5), Y(a[4])) : x.moveTo(cw / 2, Y(a[4]))));
      x.strokeStyle = "#fff";
      x.lineWidth = 1.5;
      x.stroke();
    } else {
      c.forEach((a, i) => {
        const [, l, hiP, o, cl] = a;
        const X = cw * i;
        x.fillStyle = cl >= o ? G : R;
        x.fillRect(X + cw / 2 - 0.5, Y(hiP), 1, Math.max(1, Y(l) - Y(hiP)));
        x.fillRect(X + cw * 0.15, Math.min(Y(o), Y(cl)), Math.max(1, cw * 0.7), Math.max(1, Math.abs(Y(o) - Y(cl))));
      });
    }

    x.fillStyle = "#5b6670";
    x.fillRect(0, bot + 2, X1, 1);
    x.fillRect(X1, top, 1, h - 24 - top);
    c.forEach((a, i) => {
      const qh = ((vh - 10) * a[5]) / mv;
      x.fillStyle = a[4] >= a[3] ? G : R;
      x.fillRect(cw * i + cw * 0.15, h - 24 - qh, Math.max(1, cw * 0.7), qh);
    });
    drawText(x, "Vol " + big(mv), X1 + 8, bot + 12, GR);

    const L = c[n - 1][4];
    const yL = Y(L);
    x.fillStyle = "#fff";
    x.beginPath();
    x.moveTo(X1 - 1, yL);
    x.lineTo(X1 + 6, yL - 9);
    x.lineTo(w, yL - 9);
    x.lineTo(w, yL + 9);
    x.lineTo(X1 + 6, yL + 9);
    x.fill();
    drawText(x, fx(L, L >= 1000 ? 1 : dp(L)), X1 + 9, yL + 0.5, "#000");

    if (S.hover != null) {
      const idx = Math.max(0, Math.min(n - 1, Math.floor(S.hover / cw)));
      const a = c[idx];
      const X = cw * (idx + 0.5);
      const d = new Date(a[0] * 1e3);
      const label = `${md(d)} ${hm(d)}  O ${fx(a[3])}  H ${fx(a[2])}  L ${fx(a[1])}  C ${fx(a[4])}`;
      x.fillStyle = A;
      x.fillRect(X, top, 1, h - 24 - top);
      x.font = `11px ${FONT}`;
      const bw = Math.min(X1, x.measureText(label).width + 14);
      const bx = Math.max(0, Math.min(X1 - bw, X - bw / 2));
      x.fillStyle = A;
      x.fillRect(bx, bot - 20, bw, 18);
      drawText(x, label, bx + 7, bot - 11, "#000");
    }
  }

  function renderLegend() {
    const legEl = q("#mt-leg");
    if (!legEl) return;
    const c = S.c;
    if (!c.length) {
      legEl.hidden = true;
      return;
    }
    legEl.hidden = false;
    const hi = c.reduce((a, b) => (b[2] > a[2] ? b : a));
    const lo = c.reduce((a, b) => (b[1] < a[1] ? b : a));
    const av = c.reduce((a, b) => a + b[4], 0) / c.length;
    const fmtWhen = (bar) => {
      const d = new Date(bar[0] * 1e3);
      return S.tf === "1H" || S.tf === "1D" ? hm(d) : md(d);
    };
    legEl.innerHTML = [
      ["Last Price", c[c.length - 1][4]],
      ["High on " + fmtWhen(hi), hi[2]],
      ["Average", av],
      ["Low on " + fmtWhen(lo), lo[1]],
    ]
      .map(([l, v]) => `<div><span>${esc(l)}</span><b>${fx(v)}</b></div>`)
      .join("");
  }

  function parseHlCandle(k) {
    return {
      t: Number(k.t) / 1e3,
      a: [Number(k.t) / 1e3, Number(k.l), Number(k.h), Number(k.o), Number(k.c), Number(k.v)],
      n: Number(k.n || 0),
    };
  }

  let loadRetryTimer = null;
  async function loadCandles() {
    const key = S.sym + S.tf + (S.externalSym || "");
    const [iv, sec, count, tlTf] = TIMEFRAMES[S.tf];

    if (S.externalSym) {
      try {
        const bars = typeof ctx.getBars === "function" ? await ctx.getBars({ symbol: S.externalSym, timeframe: tlTf, limit: Math.max(count, 350) }) : [];
        if (destroyed || key !== S.sym + S.tf + (S.externalSym || "")) return;
        S.all = (bars || []).map((b) => [Number(b.time), Number(b.low), Number(b.high), Number(b.open), Number(b.close), Number(b.volume || 0)]);
        S.c = S.all.slice(-count);
        if (S.c.length) {
          const lastBar = S.c[S.c.length - 1];
          const firstBar = S.c[0];
          const t = getTicker(S.externalSym);
          t.p = lastBar[4];
          t.o = firstBar[3] || lastBar[3];
          t.v = S.c.reduce((acc, b) => acc + b[5] * b[4], 0);
          t.t = new Date(lastBar[0] * 1e3);
        }
        drawChart();
        renderLegend();
        renderQuote();
        runBacktest();
      } catch {
        toast(`Could not load ${S.externalSym} candles`);
      }
      return;
    }

    if (S.airplaneMode) {
      drawChart();
      return;
    }
    try {
      const now = Date.now();
      const j = await hlInfo({
        type: "candleSnapshot",
        req: {
          coin: coinId(S.sym),
          interval: iv,
          startTime: now - sec * 1e3 * Math.max(count, 350),
          endTime: now,
        },
      });
      if (destroyed || key !== S.sym + S.tf + (S.externalSym || "")) return;
      if (Array.isArray(j)) {
        S.all = j.map((k) => parseHlCandle(k).a);
        S.c = S.all.slice(-count);
        drawChart();
        renderLegend();
        renderQuote();
        runBacktest();
      }
    } catch {
      if (!S.airplaneMode) {
        toast("Price history is loading. Retrying...");
        if (loadRetryTimer) clearTimeout(loadRetryTimer);
        loadRetryTimer = addTimeout(loadCandles, 6000);
      }
    }
  }

  async function loadMinutes() {
    if (S.externalSym || S.airplaneMode) {
      if (S.externalSym) {
        q("#mt-vw").innerHTML = `<tr><td class="l" colspan="7">Live 1m VWAP &amp; order book stream is active for Hyperliquid 24/7 symbols. Click "Open in Charts" for full multi-broker charting.</td></tr>`;
      }
      return;
    }
    const sym = S.sym;
    try {
      const now = Date.now();
      const j = await hlInfo({
        type: "candleSnapshot",
        req: {
          coin: coinId(sym),
          interval: "1m",
          startTime: now - 864e5,
          endTime: now,
        },
      });
      if (destroyed || sym !== S.sym) return;
      if (Array.isArray(j)) {
        S.m1 = j.map((k) => {
          const parsed = parseHlCandle(k);
          return [...parsed.a, parsed.n];
        });
        renderVap();
      }
    } catch {
      const vwEl = q("#mt-vw");
      if (vwEl && !S.m1.length) {
        vwEl.innerHTML = '<tr><td class="l" colspan="7">Volume data is not loading</td></tr>';
      }
    }
  }

  async function loadUniverse(includeCrypto) {
    if (S.airplaneMode) return;
    try {
      const [xyzRes, cryptoRes] = await Promise.all([
        hlInfo({ type: "metaAndAssetCtxs", dex: "xyz" }),
        includeCrypto ? hlInfo({ type: "metaAndAssetCtxs" }) : Promise.resolve(null),
      ]);
      if (destroyed) return;
      if (Array.isArray(xyzRes) && xyzRes[0]?.universe && Array.isArray(xyzRes[1])) {
        xyzRes[0].universe.forEach((u, i) => {
          if (u && !u.isDelisted) ingestAssetCtx(stripXyz(u.name), xyzRes[1][i]);
        });
      }
      if (Array.isArray(cryptoRes) && cryptoRes[0]?.universe && Array.isArray(cryptoRes[1])) {
        cryptoRes[0].universe.forEach((u, i) => {
          if (u && CRYPTO_SET.has(u.name)) ingestAssetCtx(u.name, cryptoRes[1][i]);
        });
      }
      S.dirty = true;
    } catch {
      /* keep prior snapshot */
    }
    if (S.pg === "HEAT") renderHeatmap();
    if (S.pg === "MOV") renderMovers();
    if (S.pg === "PANIC") renderPanic();
  }

  async function loadCategories() {
    if (S.airplaneMode) return;
    try {
      const j = await hlInfo({ type: "perpCategories" });
      if (destroyed || !Array.isArray(j)) return;
      S.cat = new Set(j.filter((a) => Array.isArray(a) && a[1] === "stocks" && String(a[0]).startsWith("xyz:")).map((a) => stripXyz(a[0])));
    } catch {
      /* fallback to static stock list */
    }
  }

  /* Subscriptions via host stream bridge */
  function pushSubscriptions() {
    if (S.airplaneMode || typeof ctx.terminalSubscribe !== "function") return;
    const list = [];
    const seen = new Set();
    const add = (sub) => {
      const k = JSON.stringify(sub);
      if (!seen.has(k)) {
        seen.add(k);
        list.push(sub);
      }
    };
    for (const s of STOCK_LIST.concat(MORE_STOCKS)) {
      add({ type: "trades", coin: coinId(s) });
      add({ type: "activeAssetCtx", coin: coinId(s) });
    }
    for (const [s] of GROUPS[S.gr]) {
      add({ type: "bbo", coin: coinId(s) });
      add({ type: "activeAssetCtx", coin: coinId(s) });
      add({ type: "trades", coin: coinId(s) });
    }
    if (!S.externalSym) {
      const activeCoin = coinId(S.sym);
      add({ type: "trades", coin: activeCoin });
      add({ type: "bbo", coin: activeCoin });
      add({ type: "activeAssetCtx", coin: activeCoin });
      add({ type: "l2Book", coin: activeCoin });
      add({ type: "candle", coin: activeCoin, interval: "1m" });
    }
    ctx.terminalSubscribe(list).catch(() => {});
  }

  const bootTimeMs = Date.now();
  function handleTrades(tradesArr) {
    if (!Array.isArray(tradesArr)) return;
    for (const m of tradesArr) {
      const sym = stripXyz(m.coin);
      const p = Number(m.px);
      const qty = Number(m.sz);
      const val = p * qty;
      const old = Number(m.time) < bootTimeMs - 5000;
      const item = { s: sym, p, v: val, buy: m.side === "B", t: new Date(Number(m.time) || Date.now()) };
      if (!old) {
        const t = getTicker(sym);
        t.tr = Date.now();
        t.t = item.t;
        setPrice(sym, p);
        if (!S.externalSym && sym === S.sym && S.c.length) {
          const stepSec = TIMEFRAMES[S.tf][1];
          const bucket = Math.floor((Number(m.time) || Date.now()) / 1e3 / stepSec) * stepSec;
          let bar = S.c[S.c.length - 1];
          if (bucket > bar[0]) {
            bar = [bucket, p, p, p, p, 0];
            S.c.push(bar);
            S.c.shift();
          }
          bar[4] = p;
          bar[1] = Math.min(bar[1], p);
          bar[2] = Math.max(bar[2], p);
          bar[5] += qty;
        }
      }
      if (val < 50 || (CRYPTO_SET.has(sym) && S.gr !== "Crypto")) continue;
      S.ts.push(item);
      if (!old) {
        S.top.push(item);
        if (val >= 25000) {
          pushAlert(item.t, sym, `$${big(val)} ${item.buy ? "bought" : "sold"} in one trade at ${fx(p)}`);
        }
      }
    }
    if (S.ts.length > 400) {
      S.ts = S.ts.sort((a, b) => a.t - b.t).slice(-60);
    }
    S.tn += tradesArr.length;
  }

  function handleStreamFrame(frame) {
    if (!frame || typeof frame !== "object") return;
    S.msg += 1;
    const ch = frame.channel;
    const d = frame.data;
    if (ch === "trades") {
      handleTrades(d);
    } else if (ch === "bbo" && d) {
      const sym = stripXyz(d.coin);
      const t = getTicker(sym);
      const [b, a] = Array.isArray(d.bbo) ? d.bbo : [];
      if (b) t.b = Number(b.px);
      if (a) t.a = Number(a.px);
      t.bs = b ? Number(b.sz) : 0;
      t.as = a ? Number(a.sz) : 0;
      t.t = new Date(Number(d.time) || Date.now());
      S.dirty = true;
    } else if (ch === "activeAssetCtx" && d) {
      ingestAssetCtx(stripXyz(d.coin), d.ctx);
      S.dirty = true;
    } else if (ch === "l2Book" && d) {
      if (!S.externalSym && stripXyz(d.coin) === S.sym) {
        renderOrderBook(d.levels);
      }
    } else if (ch === "candle" && d && !S.externalSym && stripXyz(d.s) === S.sym && S.m1.length) {
      const parsed = parseHlCandle(d);
      const row = [...parsed.a, parsed.n];
      const lastBar = S.m1[S.m1.length - 1];
      if (lastBar[0] === row[0]) S.m1[S.m1.length - 1] = row;
      else if (row[0] > lastBar[0]) {
        S.m1.push(row);
        if (S.m1.length > 1441) S.m1.shift();
      }
      S.vd = true;
    }
  }

  /* Monitor table & quote header */
  function renderMonitorRows() {
    const tb = q("#mt-mon tbody");
    if (!tb) return;
    tb.innerHTML = GROUPS[S.gr]
      .map(
        ([s, name], i) =>
          `<tr data-s="${s}"><td class="l"><button type="button"><s>${21 + i})</s>${esc(name)}</button></td><td></td><td></td><td></td><td class="m"></td><td class="m"></td><td class="m"></td><td class="m"></td></tr>`
      )
      .join("");
    for (const [s] of GROUPS[S.gr]) {
      if (S.t[s]) S.t[s].f = 1;
    }
    qa("#mt-gr button").forEach((b) => b.setAttribute("aria-selected", String(b.textContent === S.gr)));
  }

  function updateMonitorCells() {
    const tbody = q("#mt-mon tbody");
    if (!tbody) return;
    for (const row of tbody.children) {
      const s = row.dataset.s;
      const t = S.t[s];
      row.setAttribute("aria-selected", String(s === S.sym && !S.externalSym));
      if (!t || !t.p) continue;
      const diff = t.p - t.o;
      const pctVal = t.o > 0 ? (diff / t.o) * 100 : 0;
      const cells = row.children;
      const vals = [0, fx(t.p), sg(diff, dp(t.p)), pct(pctVal), hm(t.t, 1), t.b ? fx(t.b) : "--", t.a ? fx(t.a) : "--", big(t.v)];
      for (let i = 1; i < 8; i += 1) {
        if (cells[i].textContent !== vals[i]) {
          const prev = cells[i].textContent;
          cells[i].textContent = vals[i];
          if (prev && (i === 1 || i === 5 || i === 6)) {
            flashCell(cells[i], i === 1 ? (t.d > 0 ? "fu" : "fd") : "fa");
          }
        }
      }
      [1, 2, 3].forEach((i) => {
        cells[i].classList.remove("up", "dn");
        cells[i].classList.add(cls(diff));
      });
    }
  }

  function renderQuote() {
    const q1 = q("#mt-quote");
    const q2 = q("#mt-quote2");
    if (!q1 || !q2) return;
    if (S.airplaneMode) {
      const offHtml = `<div class="h"><span>AIRPLANE MODE ON</span><small>Live feeds paused</small></div><div><span>Turn off <i>Airplane Mode</i> in the top bar to stream 24/7 prices and news.</span></div>`;
      q1.innerHTML = offHtml;
      q2.innerHTML = offHtml;
      return;
    }
    const activeSym = S.externalSym || S.sym;
    const t = S.t[activeSym];
    if (!t || !t.p) {
      q1.innerHTML = `<div class="h"><span>${esc(activeSym)}</span><small>Connecting to live feed...</small></div><div><span>24/7 Perp, Hyperliquid</span></div>`;
      q2.innerHTML = q1.innerHTML;
      return;
    }
    const diff = t.p - t.o;
    const closes = S.c.map((a) => a[4]);
    const loS = closes.length ? Math.min(...closes) : t.p;
    const hiS = closes.length ? Math.max(...closes) : t.p;
    const d1 = S.m1.length ? S.m1 : S.c;
    const Hi = d1.length ? Math.max(t.p, ...d1.map((a) => a[2])) : t.p;
    const Lo = d1.length ? Math.min(t.p, ...d1.map((a) => a[1])) : t.p;
    t.h = Hi;
    t.l = Lo;
    const spark =
      closes.length > 5
        ? `<svg viewBox="0 0 74 18" aria-hidden="true"><polyline fill="none" stroke="#fff" stroke-width="1.2" points="${closes
            .map((v, i) => `${((i * 74) / (closes.length - 1)).toFixed(1)},${(16 - (14 * (v - loS)) / (hiS - loS || 1)).toFixed(1)}`)
            .join(" ")}"/></svg>`
        : "";
    const venueLabel = S.externalSym ? "TradeLocal Feed" : "24/7 Perp, Hyperliquid";
    const html = `<div class="h"><span>${esc(activeSym)} $</span><span class="${cls(diff)}"><span class="${cls(t.d || diff)}">${arr(t.d || diff)}</span>${fx(t.p)}</span><span class="${cls(diff)}">${sg(diff, dp(t.p))}</span>${spark}<small>${t.b ? fx(t.b) + " / " + fx(t.a) : ""}</small><small class="q3">${t.bs ? big(t.bs) + " x " + big(t.as) : ""}</small></div><div><span>At <i>${hm(t.t, 1)}</i></span><span>Val <i>${big(t.v)}</i></span><span>24h ago <i>${fx(t.o)}</i></span><span>Hi <i>${fx(Hi)}</i></span><span>Lo <i>${fx(Lo)}</i></span><span class="q3">${venueLabel}</span></div>`;
    q1.innerHTML = html;
    q2.innerHTML = html;
  }

  /* Summary: VWAP + Volume at Price + Order Book + Live Tape */
  function renderVap() {
    const M = S.m1;
    if (!M.length || S.pg !== "VAP" || S.externalSym) return;
    S.vd = false;
    const mid = (c) => (c[1] + c[2] + c[4]) / 3;
    const stats = (arrBars) => {
      let qty = 0;
      let val = 0;
      let trades = 0;
      arrBars.forEach((c) => {
        qty += c[5];
        val += c[5] * mid(c);
        trades += c[6] || 0;
      });
      const vwap = qty > 0 ? val / qty : 0;
      const sd = Math.sqrt(arrBars.reduce((acc, c) => acc + c[5] * (mid(c) - vwap) ** 2, 0) / (qty || 1));
      return { q: qty, v: val, w: vwap, n: trades, sd };
    };
    q("#mt-vw").innerHTML = [
      ["Last 24 hours", M],
      ["Last hour", M.slice(-60)],
      ["Last 15 minutes", M.slice(-15)],
    ]
      .map(([lbl, slice]) => {
        const s = stats(slice);
        return `<tr><td class="l">${lbl}</td><td class="w">${s.q ? fx(s.w) : "--"}</td><td>${big(s.q)}</td><td>$${big(s.v)}</td><td class="m">${s.n.toLocaleString("en-US")}</td><td class="m">${s.n ? (s.q / s.n).toFixed(2) : "--"}</td><td class="m">${fx(s.sd, 3)}</td></tr>`;
      })
      .join("");

    const k = getCanvas("#mt-vap");
    if (!k) return;
    const lo = Math.min(...M.map(mid));
    const hi = Math.max(...M.map(mid));
    const N = 18;
    const bw = (hi - lo) / N || 1;
    const buckets = Array.from({ length: N }, (_, i) => ({ p: lo + bw * (i + 0.5), u: 0, d: 0 }));
    M.forEach((c) => {
      const idx = Math.max(0, Math.min(N - 1, Math.floor((mid(c) - lo) / bw)));
      buckets[idx][c[4] >= c[3] ? "u" : "d"] += c[5] * mid(c);
    });
    const { x, w, h } = k;
    const mx = Math.max(...buckets.map((b) => b.u + b.d)) || 1;
    const X1 = w - 54;
    const y0 = h - 20;
    const barW = X1 / N;
    const st = calcStep(mx, 4);
    const P = S.t[S.sym]?.p || 0;

    for (let v = 0; v <= mx; v += st) {
      const y = Math.round(y0 - ((y0 - 10) * v) / mx) + 0.5;
      drawGridLine(x, 0, y, X1, y);
      drawText(x, big(v), X1 + 6, y, "#fff", "left", 10);
    }
    buckets.forEach((b, i) => {
      let y = y0;
      const isPoc = b.u + b.d === mx;
      [
        [b.u, isPoc ? "#e8202e" : YE],
        [b.d, BL],
      ].forEach(([val, col]) => {
        const bh = ((y0 - 10) * val) / mx;
        x.fillStyle = col;
        x.fillRect(barW * i + 2.5, y - bh, Math.max(2, barW - 5), bh);
        y -= bh;
      });
      if (i % 4 === 1) {
        drawText(x, fx(b.p, b.p >= 1000 ? 0 : dp(b.p)), barW * (i + 0.5), h - 9, "#fff", "center", 10);
      }
    });
    const nowX = (X1 * (P - lo)) / (hi - lo || 1);
    if (nowX > 0 && nowX < X1) {
      x.fillStyle = "#fff";
      x.fillRect(nowX, 4, 1, y0 - 4);
      drawText(x, "now", nowX + (nowX > X1 - 40 ? -4 : 4), 9, "#fff", nowX > X1 - 40 ? "right" : "left", 10);
    }
  }

  function renderOrderBook(levels) {
    if (S.pg !== "VAP" || !Array.isArray(levels) || levels.length < 2) return;
    const [bids, asks] = levels;
    const N = 12;
    const bSlice = (bids || []).slice(0, N);
    const aSlice = (asks || []).slice(0, N);
    const mx = Math.max(1e-9, ...bSlice.map((item) => Number(item.sz)), ...aSlice.map((item) => Number(item.sz)));
    const bv = (bids || []).reduce((acc, item) => acc + Number(item.px) * Number(item.sz), 0);
    const av = (asks || []).reduce((acc, item) => acc + Number(item.px) * Number(item.sz), 0);
    S.bk = bv + av > 0 ? bv / (bv + av) : 0.5;
    const tb = q("#mt-ob");
    if (!tb) return;
    if (tb.children.length !== N) {
      tb.innerHTML = '<tr><td></td><td class="up bb"></td><td class="dn ba"></td><td></td></tr>'.repeat(N);
    }
    for (let i = 0; i < N; i += 1) {
      const cells = tb.children[i].children;
      const b = bSlice[i];
      const a = aSlice[i];
      const vals = [b ? big3(Number(b.sz)) : "", b ? fx(Number(b.px)) : "", a ? fx(Number(a.px)) : "", a ? big3(Number(a.sz)) : ""];
      vals.forEach((s, j) => {
        if (cells[j].textContent !== s) {
          const prev = cells[j].textContent;
          cells[j].textContent = s;
          if (prev) flashCell(cells[j], j === 0 ? "fu" : j === 3 ? "fd" : "fa");
        }
      });
      cells[1].style.backgroundImage = b ? "linear-gradient(90deg,#0c4a20,#0c4a20)" : "";
      cells[1].style.backgroundSize = b ? `${(100 * Number(b.sz)) / mx}% 100%` : "";
      cells[2].style.backgroundImage = a ? "linear-gradient(90deg,#5c1512,#5c1512)" : "";
      cells[2].style.backgroundSize = a ? `${(100 * Number(a.sz)) / mx}% 100%` : "";
    }
    const obSummary = q("#mt-ob-s");
    if (obSummary) obSummary.textContent = `${S.sym}, buyers hold ${Math.round(S.bk * 100)}%`;
  }

  let seenTapeKeys = null;
  const renderTradeRow = (item, klass = "") =>
    `<tr class="${klass}"><td class="l">${hm(item.t, 1)}</td><td class="l w">${esc(item.s)}</td><td>${fx(item.p)} <span class="${item.buy ? "up" : "dn"}">${item.buy ? "↑" : "↓"}</span></td><td class="w">$${big(item.v)}</td></tr>`;

  function renderTape() {
    if (!S.tn) return;
    S.tn = 0;
    const recent = S.ts.slice().sort((a, b) => b.t - a.t).slice(0, 14);
    const keyFn = (x) => `${x.s}:${+x.t}:${x.p}:${x.v}`;
    const prevSeen = seenTapeKeys || new Set();
    const tsEl = q("#mt-ts");
    if (tsEl) {
      tsEl.innerHTML = recent
        .map((x) => renderTradeRow(x, (x.v >= 25000 ? "big " : "") + (prevSeen.has(keyFn(x)) || !seenTapeKeys ? "" : x.buy ? "fu" : "fd")))
        .join("");
    }
    seenTapeKeys = new Set(recent.map(keyFn));
    S.top = S.top.sort((a, b) => b.v - a.v).slice(0, 14);
    const ttEl = q("#mt-tt");
    if (ttEl) {
      ttEl.innerHTML = S.top.map((x) => renderTradeRow(x)).join("") || '<tr><td class="l" colspan="4">Collecting trades...</td></tr>';
    }
  }

  /* Heatmap, Movers */
  function renderHeatmap() {
    const e = q("#mt-heat");
    if (!e) return;
    const W = e.clientWidth;
    const H = e.clientHeight;
    if (!W || !H) return;
    let items = listedStocks()
      .sort((a, b) => S.t[b].v - S.t[a].v)
      .slice(0, window.innerWidth < 700 ? 24 : 46)
      .map((s) => ({ s, w: Math.pow(S.t[s].v, 0.42) }));
    if (!items.length) return;
    const tot = items.reduce((a, b) => a + b.w, 0) || 1;
    items.forEach((item) => {
      item.a = (item.w / tot) * W * H;
    });
    let x = 0;
    let y = 0;
    let w = W;
    let h = H;
    const rects = [];
    while (items.length) {
      const sd = Math.min(w, h) || 1;
      let row = [];
      let best = 1e9;
      let sum = 0;
      while (items.length) {
        const cand = row.concat(items[0]);
        const s = sum + items[0].a;
        const worst = Math.max(...cand.map((item) => Math.max((sd * sd * item.a) / (s * s), (s * s) / (sd * sd * item.a))));
        if (worst > best) break;
        best = worst;
        row = cand;
        sum = s;
        items.shift();
      }
      const thick = sum / sd;
      let offset = 0;
      row.forEach((item) => {
        const len = item.a / (thick || 1);
        rects.push(w < h ? [item.s, x + offset, y, len, thick] : [item.s, x, y + offset, thick, len]);
        offset += len;
      });
      if (w < h) {
        y += thick;
        h -= thick;
      } else {
        x += thick;
        w -= thick;
      }
    }

    for (const [sym, rx, ry, rw, rh] of rects) {
      let btn = e.querySelector(`[data-go="${sym}"]`);
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.go = sym;
        btn.innerHTML = "<b></b><span></span>";
        e.append(btn);
      }
      const g = pctChg(sym);
      const k = Math.min(1, Math.abs(g) / 4);
      const txtPct = pct(g) + "%";
      btn.style.cssText = `left:${rx}px;top:${ry}px;width:${rw}px;height:${rh}px;background:${
        g >= 0 ? `rgb(${10 + 4 * k},${46 + 94 * k},${28 + 30 * k})` : `rgb(${60 + 140 * k},${16 + 8 * k},${18 + 10 * k})`
      };font-size:${Math.max(9, Math.min(26, rw / 5.2, rh / 3))}px`;
      btn.firstChild.textContent = sym;
      btn.title = `${NAMES[sym] || sym} ${txtPct}`;
      const span = btn.lastChild;
      if (span.textContent !== txtPct) {
        const prev = span.textContent;
        span.textContent = txtPct;
        if (prev) flashCell(span, "fa");
      }
      span.hidden = rh < 30 || rw < 44;
    }
    const keep = new Set(rects.map((r) => r[0]));
    Array.from(e.children).forEach((child) => {
      if (!keep.has(child.dataset.go)) child.remove();
    });
  }

  function renderMovers() {
    const l = listedStocks()
      .filter((s) => S.t[s].v > 3e5)
      .sort((a, b) => pctChg(b) - pctChg(a));
    const fmtRow = (s) =>
      `<tr data-go="${s}"><td class="l"><span class="w">${esc(s)}</span><small>${esc(NAMES[s] || "")}</small></td><td>${fx(S.t[s].p)}</td><td class="${cls(pctChg(s))}">${pct(pctChg(s))}</td></tr>`;
    const upEl = q("#mt-up");
    const dnEl = q("#mt-dn");
    if (upEl) upEl.innerHTML = l.slice(0, 16).map(fmtRow).join("");
    if (dnEl) dnEl.innerHTML = l.slice(-16).reverse().map(fmtRow).join("");
  }

  /* Backtest */
  function runBacktest() {
    const closes = S.all.map((a) => a[4]);
    if (closes.length < 10) return;
    const f = Math.max(2, Math.min(60, Number(q("#mt-fa")?.value) || 10));
    const l = Math.max(f + 1, Math.min(150, Number(q("#mt-sa")?.value) || 30));
    const fee = Math.max(0, Number(q("#mt-fe")?.value) || 0) / 100;
    const prefix = [0];
    closes.forEach((v, i) => prefix.push(prefix[i] + v));
    const ma = (idx, len) => (prefix[idx + 1] - prefix[idx + 1 - len]) / len;
    let eq = 1;
    let pos = 0;
    let trades = 0;
    const eqCurve = [1];
    const holdCurve = [1];
    for (let i = l; i < closes.length; i += 1) {
      const want = ma(i - 1, f) > ma(i - 1, l) ? 1 : 0;
      if (want !== pos) {
        eq *= 1 - fee;
        pos = want;
        trades += 1;
      }
      if (pos) eq *= closes[i] / closes[i - 1];
      eqCurve.push(eq);
      holdCurve.push(closes[i] / closes[l - 1]);
    }
    const maxDd = (curve) => {
      let peak = 1;
      let worst = 0;
      curve.forEach((v) => {
        peak = Math.max(peak, v);
        worst = Math.min(worst, v / peak - 1);
      });
      return worst * 100;
    };
    const stratRet = (eqCurve[eqCurve.length - 1] - 1) * 100;
    const holdRet = (holdCurve[holdCurve.length - 1] - 1) * 100;
    S.bt = { q: eqCurve, h: holdCurve };
    const activeName = S.externalSym || S.sym;
    q("#mt-bt").innerHTML = [
      [`MA Cross (${f} / ${l})`, stratRet, maxDd(eqCurve), trades],
      [`Just holding ${activeName}`, holdRet, maxDd(holdCurve), 1],
    ]
      .map(([lbl, ret, ddVal, cnt]) => `<tr><td class="l">${esc(lbl)}</td><td class="${cls(ret)}">${pct(ret)}%</td><td class="dn">${pct(ddVal)}%</td><td>${cnt}</td></tr>`)
      .join("");
    q("#mt-bt-n").textContent = `${
      stratRet > holdRet
        ? "This moving average crossover outperformed buy-and-hold on this window. Past tests do not predict future returns."
        : "Buy-and-hold outperformed this crossover on this window. Test any rule before trading it."
    } (${closes.length} candles, ${S.tf} chart)`;
    drawBacktestChart();
  }

  function drawBacktestChart() {
    if (!S.bt || S.pg !== "BT") return;
    const k = getCanvas("#mt-btc");
    if (!k) return;
    const { x, w, h } = k;
    const { q: eqCurve, h: holdCurve } = S.bt;
    const allVals = eqCurve.concat(holdCurve);
    const lo = Math.min(...allVals);
    const hi = Math.max(...allVals);
    const X1 = w - 60;
    const Y = (v) => h - 10 - ((h - 20) * (v - lo)) / (hi - lo || 1);
    const st = calcStep((hi - lo) * 100, 5) / 100;
    for (let v = Math.ceil((lo - 1) / st) * st; v <= hi - 1; v += st) {
      const y = Math.round(Y(v + 1)) + 0.5;
      drawGridLine(x, 0, y, X1, y);
      drawText(x, `${(Math.abs(v) < 1e-9 ? 0 : v * 100).toFixed(st < 0.01 ? 1 : 0)}%`, X1 + 8, y);
    }
    [
      [holdCurve, "#fff"],
      [eqCurve, A],
    ].forEach(([curve, col]) => {
      x.beginPath();
      curve.forEach((v, i) => (i ? x.lineTo((X1 * i) / (curve.length - 1), Y(v)) : x.moveTo(0, Y(v))));
      x.strokeStyle = col;
      x.lineWidth = 1.8;
      x.stroke();
    });
    x.fillStyle = "#000";
    x.fillRect(8, 8, 124, 38);
    x.strokeStyle = "#5b6670";
    x.strokeRect(8.5, 8.5, 124, 38);
    x.fillStyle = A;
    x.fillRect(16, 18, 12, 3);
    x.fillStyle = "#fff";
    x.fillRect(16, 34, 12, 3);
    drawText(x, "MA Strategy", 36, 20);
    drawText(x, "Just holding", 36, 36);
  }

  /* Should I Panic? Breadth check */
  function renderPanic() {
    const l = listedStocks();
    if (l.length < 5) return;
    const upCount = l.filter((s) => pctChg(s) > 0).length;
    const p = Math.round((upCount / l.length) * 100);
    const tone = p >= 55 ? "up" : p < 45 ? "dn" : "";
    const fgv = q("#mt-fgv");
    const fgc = q("#mt-fgc");
    if (fgv) {
      fgv.textContent = `${p}%`;
      fgv.className = tone;
    }
    if (fgc) {
      fgc.textContent = `${upCount} of ${l.length} are higher than 24 hours ago`;
      fgc.className = tone;
    }
    const k = S.pg === "PANIC" ? getCanvas("#mt-fng") : null;
    if (k) {
      const { x, w, h } = k;
      const edges = [-1e9, -6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 1e9];
      const counts = edges.slice(1).map((edge, i) => l.filter((s) => pctChg(s) >= edges[i] && pctChg(s) < edge).length);
      const mx = Math.max(1, ...counts);
      const bw = w / counts.length;
      const labels = ["<-6%", "-6", "-4", "-3", "-2", "-1", "0", "+1", "+2", "+3", "+4", ">6%"];
      counts.forEach((cnt, i) => {
        const bh = ((h - 40) * cnt) / mx;
        x.fillStyle = i < 6 ? "#e8202e" : G;
        x.fillRect(bw * i + 4, h - 20 - bh, Math.max(2, bw - 8), bh);
        drawText(x, String(cnt), bw * (i + 0.5), h - 28 - bh, "#fff", "center");
        drawText(x, labels[i], bw * (i + 0.5), h - 9, "#fff", "center", 10);
      });
    }
    const sp = S.t.SP500;
    const bull = [];
    const bear = [];
    const liquid = l.filter((s) => S.t[s].v > 3e5).sort((a, b) => pctChg(a) - pctChg(b));
    const cur = S.t[S.sym];
    if (sp && sp.o) {
      (sp.p >= sp.o ? bull : bear).push(`The S&P 500 is ${sp.p >= sp.o ? "up" : "down"} ${Math.abs(pctChg("SP500")).toFixed(2)}% in 24 hours.`);
    }
    (p >= 50 ? bull : bear).push(`${upCount} of ${l.length} stocks are up.`);
    if (liquid.length) {
      const best = liquid[liquid.length - 1];
      const worst = liquid[0];
      bull.push(`Best mover: ${NAMES[best] || best}, ${pct(pctChg(best))}%.`);
      bear.push(`Worst mover: ${NAMES[worst] || worst}, ${pct(pctChg(worst))}%.`);
    }
    const verdict = p >= 60 ? "Not today." : p >= 45 ? "Coin flip." : p >= 25 ? "Keep an eye on it." : "Yeah, maybe a little.";
    q("#mt-read").innerHTML =
      [
        ["BULL", G, bull.join(" ")],
        ["BEAR", R, bear.join(" ")],
        ["RISK", YE, cur && cur.h && cur.l ? `${NAMES[S.sym] || S.sym} moved ${((cur.h / cur.l - 1) * 100).toFixed(1)}% between its 24h low and high.` : ""],
      ]
        .map(([lbl, col, text]) => `<div><i style="background:${col}">${lbl}</i><span>${esc(text)}</span></div>`)
        .join("") + `<div class="v"><i style="background:#fff;font-size:14px">SO?</i><span>${esc(verdict)}</span></div>`;
  }

  /* Alerts & retro beep */
  let audioCtx = null;
  function beep() {
    if (!audioCtx) return;
    try {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "square";
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.05, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
      o.connect(g).connect(audioCtx.destination);
      o.start();
      o.stop(audioCtx.currentTime + 0.2);
    } catch {
      /* ignore audio unlock errors */
    }
  }

  const alerts = [];
  function pushAlert(t, sym, msg) {
    if (alerts[0] && t - alerts[0].t < 2500 && alerts[0].s === sym) return;
    alerts.unshift({ t, s: sym, m: msg });
    alerts.length = Math.min(alerts.length, 3);
    const el = q("#mt-al");
    if (!el) return;
    el.innerHTML =
      "<b>ALERT</b>" + alerts.map((a, i) => `<span class="${i ? "" : "n"}">${hm(a.t, 1)} ${esc(a.s)} ${esc(a.m)}</span>`).join("");
    el.classList.remove("hot");
    void el.offsetWidth;
    el.classList.add("hot");
    beep();
  }

  const minutePrices = {};
  addInterval(() => {
    const now = Date.now();
    for (const s of STOCK_LIST.concat(MORE_STOCKS)) {
      const t = S.t[s];
      if (!t || !t.tr) continue;
      const arrP = (minutePrices[s] = (minutePrices[s] || []).filter((p) => now - p[0] < 60000));
      if (arrP.length > 2) {
        const dPct = (t.p / arrP[0][1] - 1) * 100;
        if (Math.abs(dPct) >= 0.4) {
          pushAlert(new Date(), s, `moved ${pct(dPct)}% in the last minute, now ${fx(t.p)}`);
          minutePrices[s] = [];
        }
      }
      minutePrices[s].push([now, t.p]);
    }
  }, 5000);

  /* Newsroom feed via host bridge */
  const freshBadge = (n) => (Date.now() - n.t < 12e5 ? "<i>NEW</i>" : "");

  function renderNewsBand(hot) {
    const el = q("#mt-news");
    if (!el) return;
    if (S.airplaneMode) {
      el.innerHTML = `<div style="padding:6px 0;color:#c5ced6;">Airplane Mode is ON — live Bluesky newsroom wire paused.</div>`;
      return;
    }
    const list = S.news.filter((n) => n.market || MARKET_NEWS_RE.test(n.h)).slice(0, 24);
    if (!list.length) return;
    const idx = S.ni || 0;
    el.innerHTML = [0, 1, 2]
      .map((k) => {
        const j = (idx + k) % list.length;
        const n = list[j];
        return `<a class="${(hot && !k) || k === 2 ? "in" : ""}" data-ext-url="${esc(n.u)}" href="${esc(n.u)}" target="_blank" rel="noopener noreferrer"><span>${1001 + j}</span><span>${hm(n.t)}</span><span>${esc(n.s)}</span><span>${freshBadge(n)}${esc(n.h)}</span></a>`;
      })
      .join("");
    S.ni = (idx + 1) % list.length;
  }

  function renderNewsList() {
    const el = q("#mt-nl");
    if (!el) return;
    if (!S.news.length) {
      el.innerHTML = `<p class="mt-say">${S.airplaneMode ? "Airplane Mode is ON — turn it off for live newsroom headlines." : "Loading live newsroom headlines..."}</p>`;
      return;
    }
    el.innerHTML = S.news
      .slice(0, 60)
      .map(
        (n) =>
          `<a data-ext-url="${esc(n.u)}" href="${esc(n.u)}" target="_blank" rel="noopener noreferrer"><span>${
            new Date().toDateString() === n.t.toDateString() ? hm(n.t) : md(n.t)
          }</span><span>${esc(n.s)}</span><span>${freshBadge(n)}${esc(n.h)}</span></a>`
      )
      .join("");
  }

  async function loadNews() {
    if (S.airplaneMode) {
      renderNewsBand(false);
      renderNewsList();
      return;
    }
    try {
      const res = typeof ctx.terminalNews === "function" ? await ctx.terminalNews({ mode: "all" }) : { items: [] };
      if (destroyed) return;
      const rawItems = Array.isArray(res?.items) ? res.items : [];
      const mapped = rawItems
        .map((it) => ({
          s: NEWS_SOURCE_MAP[it.source] || String(it.source || "NEWS").toUpperCase(),
          h: String(it.title || "").trim(),
          u: String(it.url || "").trim(),
          t: new Date(it.publishedAt || Date.now()),
          market: Boolean(it.isMarketRelevant),
        }))
        .filter((n) => n.h && /^https?:\/\//i.test(n.u));
      if (!mapped.length) {
        if (!S.news.length) q("#mt-news").textContent = "Headlines are not loading right now";
        return;
      }
      const prevTop = S.news[0];
      S.news = mapped;
      if (prevTop && mapped[0].t > prevTop.t) {
        S.ni = 0;
        renderNewsBand(true);
      } else if (!prevTop) {
        renderNewsBand(false);
      }
      renderNewsList();
    } catch {
      if (!S.news.length && q("#mt-news")) {
        q("#mt-news").textContent = "Headlines are not loading right now";
      }
    }
  }

  /* Ticker tape, world clocks, scanline, savings meter */
  const TAPE_TICKERS = STOCK_LIST.concat(MORE_STOCKS, ["SP500", "GOLD", "CL", "BTC"]);
  let tapeTickCount = 0;
  function updateTickerTape() {
    const e = q("#mt-tape");
    if (!e) return;
    if (!e.children.length) {
      if (!TAPE_TICKERS.some((s) => S.t[s]?.p)) return;
      const html = TAPE_TICKERS.map((s) => `<i data-go="${s}">${s}<span></span><span></span></i>`).join("");
      e.innerHTML = html + html;
    }
    if (++tapeTickCount % 4) return;
    for (const item of e.children) {
      const s = item.dataset.go;
      const t = S.t[s];
      if (!t || !t.p || !t.o) continue;
      const [pEl, cEl] = item.querySelectorAll("span");
      const pStr = fx(t.p);
      const ch = pctChg(s);
      if (pEl.textContent !== pStr) {
        const prev = pEl.textContent;
        pEl.textContent = pStr;
        if (prev) flashCell(pEl, t.d > 0 ? "fu" : "fd");
        cEl.textContent = arr(ch) + pct(ch) + "%";
        cEl.className = cls(ch);
      }
    }
  }

  const clockFormatters = EXCHANGES.map(
    (ex) =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone: ex[1],
        weekday: "short",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      })
  );

  function updateClocks() {
    const clkEl = q("#mt-clk");
    if (!clkEl) return;
    const now = new Date();
    const rate = S.msg - S.lm;
    S.lm = S.msg;
    clkEl.innerHTML =
      EXCHANGES.map(([city, , sessions, ext, holidays, halfDays], i) => {
        const parts = Object.fromEntries(clockFormatters[i].formatToParts(now).map((p) => [p.type, p.value]));
        const mins = Number(parts.hour) * 60 + Number(parts.minute);
        const dayKey = `${parts.month}-${parts.day}`;
        const isOff = /Sat|Sun/.test(parts.weekday) || holidays.includes(dayKey);
        const endMin = halfDays[dayKey] || 1e4;
        const isOpen = !isOff && sessions.some(([a, b]) => mins >= a && mins < Math.min(b, endMin));
        const st = isOpen
          ? ["OPEN", "o"]
          : !isOff && ext && mins >= ext[0] && mins < sessions[0][0]
            ? ["PRE-MARKET", "p"]
            : !isOff && ext && mins >= Math.min(960, endMin) && mins < ext[1] && !halfDays[dayKey]
              ? ["AFTER HOURS", "p"]
              : ["CLOSED", "c"];
        return `<span>${city} <i>${parts.hour}:${parts.minute}:${parts.second}</i> <span class="${st[1]}">${st[0]}</span></span>`;
      }).join("") +
      `<span><i class="mt-led" style="${rate && !S.airplaneMode ? "" : "background:#ff4a3d"}"></i>${
        S.airplaneMode ? "offline" : `${rate} updates a second`
      }</span>`;
    const tpsEl = q("#mt-tps");
    const tpsLed = q("#mt-tps-led");
    if (tpsEl) tpsEl.textContent = S.airplaneMode ? "offline" : rate ? "live" : "waiting";
    if (tpsLed) tpsLed.style.background = !S.airplaneMode && (rate || S.streamConnected) ? G : R;
  }

  function securityKind(sym) {
    if (COMMODITY_SET.has(sym)) return `${sym} Comdty`;
    if (sym === "EUR") return "EUR Curncy";
    if (CRYPTO_SET.has(sym)) return `${sym} USD Crypto`;
    if ((S.cat && !S.cat.has(sym)) || GROUPS["Indices and Oil"].some((a) => a[0] === sym)) return `${sym} Index`;
    return `${sym} US Equity`;
  }

  function drawAll() {
    drawChart();
    renderVap();
    drawBacktestChart();
    if (S.pg === "HEAT") renderHeatmap();
    if (S.pg === "MOV") renderMovers();
    if (S.pg === "PANIC") renderPanic();
  }

  function switchPage(p) {
    if (!PAGES[p]) return;
    S.pg = p;
    for (const k of Object.keys(PAGES)) {
      const pgEl = q(`#mt-pg-${k}`);
      if (pgEl) pgEl.hidden = k !== p;
    }
    q("#mt-r-ttl").textContent = PAGES[p][1];
    q("#mt-b-fn").textContent = p;
    qa("#mt-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.p === p)));
    drawAll();
  }

  function syncToolbarPressed() {
    qa("#mt-tf button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === S.tf)));
    qa("#mt-ty button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === S.ty)));
  }

  function openSecurity(symRaw, skipHistory) {
    const s = String(symRaw || "NVDA").trim().toUpperCase();
    const knownHl =
      CRYPTO_SET.has(s) ||
      Boolean(S.t[s]?.ok) ||
      Boolean(NAMES[s]) ||
      MORE_STOCKS.includes(s);
    S.hover = null;
    S.externalSym = knownHl ? null : s;
    const full = knownHl ? securityKind(s) : `${s} · TradeLocal`;
    q("#mt-b-sec").textContent = full;
    q("#mt-l-sec").textContent = full;
    q("#mt-r-sec").textContent = full;
    q("#mt-c-name").textContent = knownHl ? NAMES[s] || s : `${s} (TradeLocal Feed)`;

    if (knownHl) {
      if (s !== S.sym || !S.c.length) {
        S.sym = s;
        S.c = [];
        S.all = [];
        S.m1 = [];
        S.bk = null;
        q("#mt-ob").innerHTML = "";
        loadCandles();
        loadMinutes();
        pushSubscriptions();
        hlInfo({ type: "l2Book", coin: coinId(s) })
          .then((j) => {
            if (!destroyed && j?.levels && s === S.sym) renderOrderBook(j.levels);
          })
          .catch(() => {});
      }
    } else {
      S.c = [];
      S.all = [];
      loadCandles();
    }

    if (!skipHistory) {
      S.hist = S.hist.slice(0, S.hi + 1).concat(s);
      S.hi = S.hist.length - 1;
    }
    S.dirty = true;
    syncToolbarPressed();
    updateMonitorCells();
    renderQuote();
  }

  const isSmallViewport = () => window.innerWidth <= 820;
  function scrollToEl(el) {
    if (isSmallViewport() && el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function runCommand(raw) {
    let v = String(raw || "")
      .trim()
      .toUpperCase()
      .replace(/^\$/, "")
      .replace(/\s*<?GO>?$/, "")
      .replace(/\s*(US EQUITY|USD CRYPTO|CRYPTO|EQUITY|INDEX|COMDTY|CURNCY)$/, "")
      .trim();
    if (!v) return;
    v = ALIAS[v] || v;

    const pageMap = {
      1: "VAP",
      SUM: "VAP",
      VWAP: "VAP",
      2: "HEAT",
      HEATMAP: "HEAT",
      STOCKS: "HEAT",
      3: "MOV",
      MOVERS: "MOV",
      4: "BT",
      TEST: "BT",
      BACKTEST: "BT",
      5: "NEWS",
      TOP: "NEWS",
      6: "PANIC",
      FEAR: "PANIC",
    };
    const targetPage = pageMap[v] || (PAGES[v] ? v : null);
    if (targetPage) {
      switchPage(targetPage);
      scrollToEl(q(".mt-right"));
      return;
    }

    if (v === "HELP" || v === "?" || v === "98") {
      q("#mt-help-bg").hidden = false;
      return;
    }
    if (v === "99" || v === "SOUND") {
      q("#mt-snd")?.click();
      return;
    }
    if (v === "96" || v === "CHART" || v === "OPEN") {
      const targetSym = toChartSymbol(S.externalSym || S.sym);
      const tfMap = { "1H": "1m", "1D": "15m", "1W": "1H", "1M": "4H", "300D": "1D" };
      if (typeof ctx.openChart === "function") {
        ctx.openChart({ symbol: targetSym, timeframe: tfMap[S.tf] || "15m" }).catch(() => {});
      }
      return;
    }
    if (v === "97" || v === "FULL" || v === "FULLSCREEN" || v === "ZEN") {
      if (typeof ctx.toggleFullscreen === "function") {
        ctx
          .toggleFullscreen()
          .then((isFs) => {
            S.fullscreen = Boolean(isFs);
            const btn = q("#mt-full-btn");
            if (btn) btn.textContent = S.fullscreen ? "97) Exit Full" : "97) Fullscreen";
            addTimeout(drawAll, 60);
          })
          .catch(() => {});
      }
      return;
    }

    const rowNum = Number(v);
    const activeGroup = GROUPS[S.gr];
    if (Number.isInteger(rowNum) && rowNum > 20 && rowNum <= 20 + activeGroup.length) {
      openSecurity(activeGroup[rowNum - 21][0]);
      return;
    }
    if (v === "GP") {
      scrollToEl(q("#mt-flt"));
      return;
    }
    if (/^[A-Z][A-Z0-9.-]{0,11}$/.test(v)) {
      openSecurity(v);
      scrollToEl(q(".mt-left"));
      return;
    }
    toast("Unknown command. Try TSLA, BTC, GOLD, HEAT or HELP");
  }

  /* Populate static controls */
  const tabsEl = q("#mt-tabs");
  if (tabsEl) {
    tabsEl.innerHTML = Object.entries(PAGES)
      .map(([k, [lbl]]) => `<button type="button" role="tab" data-p="${k}">${lbl}</button>`)
      .join("");
  }
  const grEl = q("#mt-gr");
  if (grEl) {
    grEl.innerHTML = Object.keys(GROUPS)
      .map((k) => `<button type="button" role="tab">${k}</button>`)
      .join("");
  }
  const tfEl = q("#mt-tf");
  if (tfEl) {
    tfEl.innerHTML = Object.keys(TIMEFRAMES)
      .map((t) => `<button type="button">${t}</button>`)
      .join("");
  }
  const tyEl = q("#mt-ty");
  if (tyEl) {
    tyEl.innerHTML = '<button type="button">Line</button><button type="button">Candle</button>';
  }
  const hpEl = q("#mt-hp");
  if (hpEl) {
    hpEl.innerHTML = [
      ["NVDA, TSLA, BTC, any symbol", "Chart, order book, VWAP and live trades"],
      ["GOLD, OIL, SPX, QQQ, EUR", "Metals, crude oil, indices and FX"],
      ["1 or VAP", "Price, VWAP, Volume at Price, Order Book and Live Tape"],
      ["2 or HEAT", "Volume-weighted Stock Heatmap"],
      ["3 or MOV", "Biggest 24h gainers and losers"],
      ["4 or BT", "Moving average crossover strategy tester"],
      ["5 or NEWS", "Live newsroom wire (Reuters, CNBC, WSJ, MarketWatch, AP...)"],
      ["6 or PANIC", "Market breadth & return distribution panic check"],
      ["96 or CHART", "Open active symbol directly in TradeLocal Charts"],
      ["97 or FULL", "Toggle edge-to-edge Fullscreen Terminal mode"],
      ["99 or SOUND", "Toggle retro square-wave whale/volatility alert sound"],
      ["21 to 32", "Jump directly to row 21)–32) in the active Market Monitor tab"],
    ]
      .map(([cmd, desc]) => `<tr><td class="w">${esc(cmd)}</td><td>${esc(desc)}</td></tr>`)
      .join("");
  }

  /* Event bindings (zero <form> submission so sandbox="allow-scripts" stays strict) */
  const submitCommand = () => {
    const ci = q("#mt-ci");
    if (!ci) return;
    const val = ci.value;
    ci.value = "";
    if (isSmallViewport()) ci.blur();
    runCommand(val);
  };
  q("#mt-go-btn")?.addEventListener("click", submitCommand);
  q("#mt-ci")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitCommand();
    }
  });

  root.addEventListener("click", (e) => {
    const extLink = e.target.closest("a[data-ext-url]");
    if (extLink) {
      const href = extLink.dataset.extUrl || extLink.getAttribute("href");
      if (href && typeof ctx.openExternalUrl === "function") {
        e.preventDefault();
        ctx.openExternalUrl(href).catch(() => {});
      }
      return;
    }
    const goBtn = e.target.closest("[data-go]");
    if (goBtn) {
      runCommand(goBtn.dataset.go);
      return;
    }
    const actBtn = e.target.closest("[data-mt-act]");
    if (actBtn) {
      const act = actBtn.dataset.mtAct;
      if (act === "back" && S.hi > 0) openSecurity(S.hist[--S.hi], true);
      if (act === "fwd" && S.hi < S.hist.length - 1) openSecurity(S.hist[++S.hi], true);
    }
  });

  q("#mt-mon")?.addEventListener("click", (e) => {
    const row = e.target.closest("tr[data-s]");
    if (row) openSecurity(row.dataset.s);
  });

  q("#mt-tabs")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-p]");
    if (b) switchPage(b.dataset.p);
  });

  q("#mt-gr")?.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && GROUPS[b.textContent]) {
      S.gr = b.textContent;
      renderMonitorRows();
      pushSubscriptions();
      S.dirty = true;
      updateMonitorCells();
    }
  });

  q("#mt-tf")?.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && TIMEFRAMES[b.textContent]) {
      S.tf = b.textContent;
      syncToolbarPressed();
      loadCandles();
    }
  });

  q("#mt-ty")?.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) {
      S.ty = b.textContent;
      syncToolbarPressed();
      drawChart();
    }
  });

  ["#mt-fa", "#mt-sa", "#mt-fe"].forEach((sel) => {
    q(sel)?.addEventListener("input", runBacktest);
  });

  q("#mt-snd")?.addEventListener("click", (e) => {
    const b = e.currentTarget;
    const nextOn = b.getAttribute("aria-pressed") !== "true";
    if (nextOn) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) audioCtx = audioCtx || new Ctor();
      beep();
    } else {
      if (audioCtx && typeof audioCtx.close === "function") {
        audioCtx.close().catch(() => {});
      }
      audioCtx = null;
    }
    b.setAttribute("aria-pressed", String(nextOn));
    b.textContent = nextOn ? "99) Sound on" : "99) Sound off";
  });

  q("#mt-hx")?.addEventListener("click", () => {
    const bg = q("#mt-help-bg");
    if (bg) bg.hidden = true;
  });
  q("#mt-help-bg")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) {
      const bg = q("#mt-help-bg");
      if (bg) bg.hidden = true;
    }
  });

  const chartCv = q("#mt-chart");
  const onChartPointer = (e) => {
    S.hover = e.offsetX;
    drawChart();
  };
  const onChartLeave = () => {
    S.hover = null;
    drawChart();
  };
  if (chartCv) {
    chartCv.addEventListener("pointermove", onChartPointer);
    chartCv.addEventListener("pointerdown", onChartPointer);
    chartCv.addEventListener("pointerleave", onChartLeave);
    chartCv.addEventListener("pointercancel", onChartLeave);
  }

  const onKeydown = (e) => {
    if (destroyed) return;
    if (e.key === "Escape") {
      if (!q("#mt-help-bg").hidden) {
        q("#mt-help-bg").hidden = true;
        return;
      }
      if (S.fullscreen && typeof ctx.toggleFullscreen === "function") {
        ctx.toggleFullscreen(false).then(() => {
          S.fullscreen = false;
          const btn = q("#mt-full-btn");
          if (btn) btn.textContent = "97) Fullscreen";
          addTimeout(drawAll, 60);
        }).catch(() => {});
      }
      return;
    }
    if (!q("#mt-help-bg").hidden) return;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[a-z0-9]$/i.test(e.key)) {
      const ci = q("#mt-ci");
      if (ci) ci.focus();
    }
  };
  window.addEventListener("keydown", onKeydown);

  /* Subscribe to host events */
  if (typeof ctx.onEvent === "function") {
    unsubs.push(
      ctx.onEvent("terminal:stream", (detail) => {
        const frames = Array.isArray(detail?.frames) ? detail.frames : [];
        for (const f of frames) handleStreamFrame(f);
      })
    );
    unsubs.push(
      ctx.onEvent("terminal:status", (detail) => {
        S.streamConnected = Boolean(detail?.connected);
        if (detail && detail.airplane_mode !== undefined) {
          S.airplaneMode = Boolean(detail.airplane_mode);
        }
        updateClocks();
      })
    );
    unsubs.push(
      ctx.onEvent("airplane:changed", (detail) => {
        const nextAm = Boolean(detail?.airplane_mode);
        if (nextAm === S.airplaneMode) return;
        S.airplaneMode = nextAm;
        renderQuote();
        updateClocks();
        if (!nextAm) {
          loadUniverse(true).then(() => {
            loadCandles();
            loadMinutes();
            pushSubscriptions();
          });
          loadNews();
        } else {
          renderNewsBand(false);
          renderNewsList();
        }
      })
    );
  }

  /* Periodic UI & data loops */
  addInterval(() => {
    if (document.hidden) return;
    if (S.dirty) {
      S.dirty = false;
      updateMonitorCells();
      renderQuote();
      drawChart();
      renderLegend();
    }
    if (S.pg === "VAP") renderTape();
    updateTickerTape();
  }, 250);

  addInterval(() => {
    if (!document.hidden && S.vd) renderVap();
  }, 2000);

  addInterval(async () => {
    if (document.hidden || S.pg !== "VAP" || S.externalSym || S.airplaneMode) return;
    const sym = S.sym;
    try {
      const j = await hlInfo({ type: "l2Book", coin: coinId(sym) });
      if (!destroyed && sym === S.sym && j?.levels) renderOrderBook(j.levels);
    } catch {
      /* ignore transient */
    }
  }, 3000);

  addInterval(() => {
    if (document.hidden) return;
    if (S.pg === "HEAT") renderHeatmap();
    if (S.pg === "MOV") renderMovers();
    if (S.pg === "PANIC") renderPanic();
  }, 1500);

  addInterval(() => {
    if (!document.hidden) updateClocks();
  }, 1000);

  let scanIdx = 0;
  addInterval(() => {
    if (document.hidden) return;
    const rows = q("#mt-mon tbody")?.children;
    if (!rows || !rows.length) return;
    Array.from(rows).forEach((r) => r.classList.remove("sc"));
    rows[(scanIdx = (scanIdx + 1) % rows.length)].classList.add("sc");
  }, 450);

  let adIdx = 0;
  addInterval(() => {
    const el = q("#mt-adb");
    if (el) el.textContent = AD_ROTATION[(adIdx = (adIdx + 1) % AD_ROTATION.length)];
  }, 3500);

  const openTs = Date.now();
  addInterval(() => {
    const el = q("#mt-meter");
    if (el) {
      const saved = (((Date.now() - openTs) / 1e3) * 31980) / 31536000;
      el.textContent = ` You would have paid $${saved.toFixed(4)} since you opened this terminal`;
    }
  }, 150);

  addInterval(() => {
    if (!document.hidden && !q("#mt-news")?.matches(":hover,:focus-within")) {
      renderNewsBand(false);
    }
  }, 4000);

  addInterval(() => {
    if (!document.hidden) loadNews();
  }, 60000);

  addInterval(() => {
    if (!document.hidden) loadUniverse(true);
  }, 15000);

  addInterval(() => {
    if (!document.hidden) loadCandles();
  }, 300000);

  let resizeTimer = null;
  const onResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = addTimeout(drawAll, 80);
  };
  window.addEventListener("resize", onResize);

  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(onResize);
    ro.observe(root);
  }

  /* Boot sequence */
  renderMonitorRows();
  switchPage("VAP");
  syncToolbarPressed();
  updateClocks();

  addTimeout(() => {
    if (!S.airplaneMode && !STOCK_LIST.some((s) => S.t[s]?.ok)) {
      const q1 = q("#mt-quote");
      if (q1) {
        q1.innerHTML =
          '<div class="h"><span>Waiting for live market feed</span></div><div><span>Check network connection or Airplane Mode toggle.</span></div>';
      }
    }
  }, 12000);

  (async () => {
    await Promise.all([loadUniverse(true), loadCategories()]);
    if (destroyed) return;
    openSecurity("NVDA");
  })();
  loadNews();

  return () => {
    destroyed = true;
    timers.forEach((id) => clearInterval(id));
    timeouts.forEach((id) => clearTimeout(id));
    unsubs.forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore */
      }
    });
    window.removeEventListener("keydown", onKeydown);
    window.removeEventListener("resize", onResize);
    if (ro) {
      try {
        ro.disconnect();
      } catch {
        /* ignore */
      }
    }
    if (audioCtx && typeof audioCtx.close === "function") {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    if (S.fullscreen && typeof ctx.toggleFullscreen === "function") {
      ctx.toggleFullscreen(false).catch(() => {});
    }
  };
}
