/**
 * TradeLocal.ai Universal JS Panel Plugin: Four-Stage Stock Market & Narrative Scanner.
 * Weinstein / Wyckoff / Minervini four-stage equity structure scanner with 100-point Stage 1
 * accumulation scoring, Sector & Narrative pump/dump cohesion radar, interactive RRG rotation
 * quadrant map, daily candlestick dossier preview, whole-market progressive sync, offline CSV
 * import, and 1-click chart overlay pinning.
 *
 * Security: network=false, ai_execution=false; all live data flows strictly through
 * TradeLocal's allowlisted read-only `ctx.equityStage*` RPC bridge.
 */

const GICS_SECTORS = [
  "Technology",
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Energy",
  "Financials",
  "Health Care",
  "Industrials",
  "Materials",
  "Real Estate",
  "Utilities",
];

const STAGE_META = {
  "1": { short: "Base", tone: "gold" },
  "1A": { short: "Early Base", tone: "muted" },
  "1B": { short: "Coiling", tone: "gold" },
  "2": { short: "Advance", tone: "pos" },
  "2A": { short: "Fresh Brk", tone: "pos" },
  "2B": { short: "Advancing", tone: "pos" },
  "2C": { short: "Extended", tone: "blue" },
  "3": { short: "Top", tone: "blue" },
  "3A": { short: "Dist Early", tone: "blue" },
  "3B": { short: "Dist Late", tone: "neg" },
  "4": { short: "Decline", tone: "neg" },
  "4A": { short: "Breakdown", tone: "neg" },
  "4B": { short: "Downtrend", tone: "neg" },
};

const EVENT_LABELS = {
  SPR: "Spring undercut & reclaim",
  VDU: "Volume dry-up in upper base",
  PP: "Pocket pivot accumulation",
  VCP: "Volatility contraction pattern",
  SOS: "Sign of strength expansion",
};

const PROVIDER_LIST = [
  { key: "alpaca", label: "Alpaca" },
  { key: "massive", label: "Massive" },
  { key: "schwab", label: "Schwab" },
  { key: "tradier", label: "Tradier" },
  { key: "tastytrade", label: "Tastytrade" },
  { key: "tiingo", label: "Tiingo" },
  { key: "twelvedata", label: "TwelveData" },
];

function num(v, fallback = null) {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clampTimeframe(tf) {
  const s = String(tf || "1D").trim().toUpperCase();
  return s === "1W" || s === "W" || s === "WEEKLY" ? "1W" : "1D";
}

function normSymbol(raw) {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.\-^]/g, "");
}

function fmtPrice(v) {
  const n = num(v);
  if (n === null || n <= 0) return "—";
  if (n >= 1000) return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(2);
  return n.toFixed(4);
}

function fmtPct(v, signed = true, decimals = 2) {
  const n = num(v);
  if (n === null) return "—";
  const prefix = signed && n > 0 ? "+" : "";
  return `${prefix}${n.toFixed(decimals)}%`;
}

function fmtSigned(v, decimals = 2) {
  const n = num(v);
  if (n === null) return "—";
  const prefix = n > 0 ? "+" : "";
  return `${prefix}${n.toFixed(decimals)}`;
}

function fmtCompactUsd(v) {
  const n = num(v);
  if (n === null || n <= 0) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${Math.round(n)}`;
}

function fmtRvol(v) {
  const n = num(v);
  if (n === null || n <= 0) return "—";
  return `${n.toFixed(2)}x`;
}

function fmtInt(v) {
  const n = num(v);
  if (n === null) return "0";
  return Math.round(n).toLocaleString();
}

function fmtUtcShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  const day = d.getUTCDate();
  return `${mon} ${day} · ${hh}:${mm} UTC`;
}

function fmtBarDate(ts) {
  const n = num(ts);
  if (n === null) return "";
  const ms = n > 1e11 ? n : n * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
  return `${mon} ${d.getUTCDate()}, ${String(d.getUTCFullYear()).slice(2)}`;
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

function getCanvasPalette() {
  const light = isLightThemeActive();
  if (light) {
    return {
      light: true,
      bg: "#F6F2E7",
      surface: "#EDE7D7",
      elevated: "#FBF8F0",
      grid: "rgba(20, 21, 18, 0.08)",
      axis: "rgba(20, 21, 18, 0.22)",
      text: "#3F3C35",
      muted: "#6E685D",
      primary: "#141512",
      gold: "#8C6112",
      pos: "#2F6134",
      neg: "#8D3A21",
      blue: "#1D4ED8",
      sma10: "#1D4ED8",
      sma20: "#3B82F6",
      sma50: "#8C6112",
      sma200: "#8D3A21",
      ribbonFill: "rgba(29, 78, 216, 0.08)",
      baseBoxFill: "rgba(140, 97, 18, 0.085)",
      baseBoxStroke: "rgba(140, 97, 18, 0.40)",
      quadLead: "rgba(47, 97, 52, 0.045)",
      quadImprove: "rgba(29, 78, 216, 0.035)",
      quadWeaken: "rgba(140, 97, 18, 0.04)",
      quadLag: "rgba(141, 58, 33, 0.045)",
      tooltipBg: "#FBF8F0",
      tooltipBorder: "#D4CBB8",
      volUp: "rgba(47, 97, 52, 0.34)",
      volDown: "rgba(141, 58, 33, 0.32)",
    };
  }
  return {
    light: false,
    bg: "#050507",
    surface: "#0E1015",
    elevated: "#161920",
    grid: "rgba(246, 242, 231, 0.065)",
    axis: "rgba(246, 242, 231, 0.18)",
    text: "#CDC8BC",
    muted: "#9C988E",
    primary: "#F6F2E7",
    gold: "#E5C983",
    pos: "#6AB070",
    neg: "#CE6D51",
    blue: "#60A5FA",
    sma10: "#60A5FA",
    sma20: "#93C5FD",
    sma50: "#E5C983",
    sma200: "#CE6D51",
    ribbonFill: "rgba(96, 165, 250, 0.08)",
    baseBoxFill: "rgba(229, 201, 131, 0.08)",
    baseBoxStroke: "rgba(229, 201, 131, 0.36)",
    quadLead: "rgba(106, 176, 112, 0.04)",
    quadImprove: "rgba(96, 165, 250, 0.035)",
    quadWeaken: "rgba(229, 201, 131, 0.035)",
    quadLag: "rgba(206, 109, 81, 0.04)",
    tooltipBg: "#161920",
    tooltipBorder: "#262933",
    volUp: "rgba(106, 176, 112, 0.36)",
    volDown: "rgba(206, 109, 81, 0.34)",
  };
}

function stageTone(substage, stage) {
  const key = String(substage || stage || "").toUpperCase();
  if (STAGE_META[key]) return STAGE_META[key].tone;
  if (key.startsWith("1")) return "gold";
  if (key.startsWith("2")) return "pos";
  if (key.startsWith("3")) return "blue";
  if (key.startsWith("4")) return "neg";
  return "muted";
}

function stageShortLabel(substage, stageLabel) {
  const key = String(substage || "").toUpperCase();
  if (STAGE_META[key]) return STAGE_META[key].short;
  if (stageLabel) {
    const parts = String(stageLabel).split("·");
    return (parts[1] || parts[0] || "").trim();
  }
  return "";
}

function pumpTone(score, stateLabel) {
  const s = num(score, 0);
  const st = String(stateLabel || "").toUpperCase();
  if (s >= 25 || st.includes("PUMP") || st.includes("ACCUM")) return "pos";
  if (s <= -25 || st.includes("DUMP") || st.includes("DIST")) return "neg";
  return "muted";
}

function pumpShortState(stateLabel, score) {
  const st = String(stateLabel || "").toUpperCase();
  if (st === "SYNCHRONIZED PUMP") return "SYNC PUMP";
  if (st === "BROAD ACCUMULATION") return "ACCUM";
  if (st === "BROAD DISTRIBUTION") return "DISTRIB";
  if (st === "SYNCHRONIZED DUMP") return "SYNC DUMP";
  if (st === "MIXED") return "MIXED";
  const s = num(score, 0);
  if (s >= 45) return "SYNC PUMP";
  if (s >= 20) return "ACCUM";
  if (s <= -45) return "SYNC DUMP";
  if (s <= -20) return "DISTRIB";
  return "MIXED";
}

function rrgTone(quad) {
  const q = String(quad || "").toLowerCase();
  if (q === "leading") return "pos";
  if (q === "improving") return "blue";
  if (q === "weakening") return "gold";
  if (q === "lagging") return "neg";
  return "muted";
}

function regimeTone(status) {
  const s = String(status || "").toLowerCase();
  if (s === "green") return "pos";
  if (s === "red") return "neg";
  return "gold";
}

function hasWholeMarketByo(status) {
  const p = status?.providers;
  if (!p || typeof p !== "object") return false;
  return Boolean(p.alpaca || p.massive);
}

function hasQuoteByo(status) {
  const p = status?.providers;
  if (!p || typeof p !== "object") return false;
  return Boolean(p.schwab || p.tradier);
}

function hasByoProvider(status) {
  return hasWholeMarketByo(status) || hasQuoteByo(status);
}

function getStyles() {
  return `
    <style>
      .scs-wrap {
        --scs-bg: var(--bg-canvas, #050507);
        --scs-surface: var(--bg-surface, #0E1015);
        --scs-elevated: var(--bg-elevated, #161920);
        --scs-hover: var(--bg-hover, rgba(246, 242, 231, 0.045));
        --scs-border: var(--border-hairline, #262933);
        --scs-border-soft: rgba(246, 242, 231, 0.07);
        --scs-text: var(--text-primary, #F6F2E7);
        --scs-text-2: var(--text-secondary, #CDC8BC);
        --scs-muted: var(--text-muted, #9C988E);
        --scs-gold: var(--brand-gold, var(--accent, var(--accent-primary, #E5C983)));
        --scs-gold-ink: var(--accent-primary-ink, #050507);
        --scs-pos: var(--status-success-ink, var(--pos, #6AB070));
        --scs-neg: var(--status-error-ink, var(--neg, #CE6D51));
        --scs-blue: #60A5FA;
        --scs-row-active: rgba(229, 201, 131, 0.08);
        --scs-track: rgba(246, 242, 231, 0.09);

        font-family: var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif);
        color: var(--scs-text);
        background: var(--scs-bg);
        padding: 20px 24px 32px;
        min-height: 100%;
        height: 100%;
        max-width: 100%;
        overflow-x: hidden;
        overflow-y: auto;
        box-sizing: border-box;
        position: relative;
        -webkit-font-smoothing: antialiased;
      }

      :root[data-theme="tradelocal-light"] .scs-wrap,
      :root[style*="color-scheme: light"] .scs-wrap {
        --scs-bg: #F6F2E7;
        --scs-surface: #EDE7D7;
        --scs-elevated: #FBF8F0;
        --scs-hover: rgba(20, 21, 18, 0.045);
        --scs-border: #D4CBB8;
        --scs-border-soft: rgba(20, 21, 18, 0.08);
        --scs-text: #141512;
        --scs-text-2: #3F3C35;
        --scs-muted: #6E685D;
        --scs-gold: #8C6112;
        --scs-gold-ink: #FBF8F0;
        --scs-pos: #2F6134;
        --scs-neg: #8D3A21;
        --scs-blue: #1D4ED8;
        --scs-row-active: rgba(140, 97, 18, 0.09);
        --scs-track: rgba(20, 21, 18, 0.09);
      }

      .scs-wrap *,
      .scs-wrap *::before,
      .scs-wrap *::after {
        box-sizing: border-box;
      }

      .scs-mono {
        font-family: var(--font-mono, "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace);
        font-variant-numeric: tabular-nums;
      }

      .scs-num {
        font-variant-numeric: tabular-nums;
      }

      .scs-pos { color: var(--scs-pos); }
      .scs-neg { color: var(--scs-neg); }
      .scs-gold { color: var(--scs-gold); }
      .scs-blue { color: var(--scs-blue); }
      .scs-muted { color: var(--scs-muted); }
      .scs-text-2 { color: var(--scs-text-2); }

      .scs-dot {
        display: inline-block;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        vertical-align: middle;
        flex-shrink: 0;
        background: var(--scs-muted);
      }
      .scs-dot-pos { background: var(--scs-pos); }
      .scs-dot-neg { background: var(--scs-neg); }
      .scs-dot-gold { background: var(--scs-gold); }
      .scs-dot-blue { background: var(--scs-blue); }
      .scs-dot-muted { background: var(--scs-muted); }

      /* Top Command Bar */
      .scs-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px 16px;
        padding-bottom: 14px;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-head-left {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .scs-title {
        font-size: 18px;
        font-weight: 600;
        letter-spacing: -0.02em;
        margin: 0;
        color: var(--scs-text);
        line-height: 1.25;
      }

      .scs-status-line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        font-size: 12px;
        color: var(--scs-muted);
      }

      .scs-status-item {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .scs-head-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .scs-tf-group {
        display: inline-flex;
        align-items: center;
        border: 1px solid var(--scs-border);
        border-radius: 5px;
        overflow: hidden;
      }

      .scs-tf-btn {
        font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);
        font-size: 11px;
        font-weight: 600;
        padding: 5px 10px;
        border: 0;
        background: transparent;
        color: var(--scs-muted);
        cursor: pointer;
        transition: background 120ms ease, color 120ms ease;
      }
      .scs-tf-btn + .scs-tf-btn {
        border-left: 1px solid var(--scs-border);
      }
      .scs-tf-btn:hover {
        color: var(--scs-text);
        background: var(--scs-hover);
      }
      .scs-tf-btn.active {
        color: var(--scs-gold);
        background: var(--scs-row-active);
      }

      .scs-btn {
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        padding: 6px 11px;
        border-radius: 5px;
        border: 1px solid var(--scs-border);
        background: transparent;
        color: var(--scs-text);
        cursor: pointer;
        transition: background 120ms ease, border-color 120ms ease;
        white-space: nowrap;
      }
      .scs-btn:hover {
        background: var(--scs-hover);
      }
      .scs-btn:disabled {
        opacity: 0.42;
        cursor: not-allowed;
        pointer-events: none;
      }
      .scs-btn-primary {
        background: var(--scs-gold);
        color: var(--scs-gold-ink);
        border-color: transparent;
        font-weight: 600;
      }
      .scs-btn-primary:hover {
        background: var(--scs-gold);
        filter: brightness(0.95);
      }
      .scs-btn-ghost {
        border-color: transparent;
        color: var(--scs-text-2);
        padding: 5px 8px;
      }
      .scs-btn-ghost:hover {
        color: var(--scs-text);
        background: var(--scs-hover);
      }

      .scs-link-btn {
        font-family: inherit;
        font-size: inherit;
        font-weight: inherit;
        color: inherit;
        background: transparent;
        border: 0;
        padding: 0;
        cursor: pointer;
        text-align: left;
      }
      .scs-link-btn:hover {
        text-decoration: underline;
        text-underline-offset: 2px;
      }

      /* 3-KPI Borderless Summary Strip */
      .scs-kpis {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 16px 24px;
        padding: 16px 0;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-kpi {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .scs-kpi-label {
        font-size: 12px;
        color: var(--scs-muted);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .scs-kpi-val {
        font-size: 16px;
        font-weight: 600;
        letter-spacing: -0.015em;
        color: var(--scs-text);
        display: flex;
        align-items: center;
        gap: 7px;
        flex-wrap: wrap;
        line-height: 1.3;
      }

      .scs-kpi-meta {
        font-size: 11px;
        color: var(--scs-text-2);
        line-height: 1.45;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 10px;
      }

      .scs-kpi-sub {
        font-size: 11px;
        color: var(--scs-muted);
        line-height: 1.4;
      }

      /* Navigation Tabs */
      .scs-nav {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        border-bottom: 1px solid var(--scs-border);
        padding-top: 6px;
      }

      .scs-tabs {
        display: flex;
        align-items: center;
        gap: 20px;
        overflow-x: auto;
        scrollbar-width: none;
        max-width: 100%;
      }
      .scs-tabs::-webkit-scrollbar { display: none; }

      .scs-tab {
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        padding: 9px 2px 10px;
        border: 0;
        border-bottom: 2px solid transparent;
        background: transparent;
        color: var(--scs-muted);
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        gap: 7px;
        transition: color 120ms ease, border-color 120ms ease;
      }
      .scs-tab:hover {
        color: var(--scs-text);
      }
      .scs-tab.active {
        color: var(--scs-text);
        border-bottom-color: var(--scs-gold);
      }
      .scs-tab-count {
        font-size: 11px;
        color: var(--scs-muted);
      }
      .scs-tab.active .scs-tab-count {
        color: var(--scs-gold);
      }

      /* Banner / Sync Progress Strip */
      .scs-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 16px;
        padding: 10px 0;
        border-bottom: 1px solid var(--scs-border);
        font-size: 12px;
      }

      .scs-banner-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1 1 240px;
      }

      .scs-progress-track {
        width: 100%;
        height: 3px;
        background: var(--scs-track);
        border-radius: 2px;
        overflow: hidden;
        margin-top: 6px;
      }

      .scs-progress-fill {
        height: 100%;
        background: var(--scs-gold);
        transition: width 220ms ease;
      }

      .scs-progress-indet {
        width: 38%;
        background: var(--scs-gold);
        height: 100%;
      }

      /* Filter Bars */
      .scs-filters {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 14px;
        padding: 12px 0;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-filter-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        max-width: 100%;
      }

      .scs-seg-group {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        flex-wrap: wrap;
      }

      .scs-seg {
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        padding: 5px 8px;
        border: 0;
        border-bottom: 1.5px solid transparent;
        background: transparent;
        color: var(--scs-muted);
        cursor: pointer;
        white-space: nowrap;
        transition: color 120ms ease, border-color 120ms ease;
      }
      .scs-seg:hover {
        color: var(--scs-text);
      }
      .scs-seg.active {
        color: var(--scs-gold);
        border-bottom-color: var(--scs-gold);
      }

      .scs-select,
      .scs-input {
        font-family: inherit;
        font-size: 12px;
        padding: 5px 9px;
        border-radius: 5px;
        border: 1px solid var(--scs-border);
        background: var(--scs-bg);
        color: var(--scs-text);
        max-width: 100%;
      }
      .scs-select:focus,
      .scs-input:focus,
      .scs-textarea:focus {
        outline: 1px solid var(--scs-gold);
        outline-offset: -1px;
      }

      .scs-input-search {
        width: 170px;
      }

      .scs-check-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--scs-text-2);
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
      }

      .scs-active-filter-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 0;
        border-bottom: 1px solid var(--scs-border-soft);
        font-size: 12px;
        color: var(--scs-text-2);
      }

      /* Institutional Tables */
      .scs-table-wrap {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }

      .scs-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }

      .scs-table thead th {
        text-align: right;
        padding: 9px 10px 8px;
        font-size: 11px;
        font-weight: 500;
        color: var(--scs-muted);
        border-bottom: 1px solid var(--scs-border);
        white-space: nowrap;
        background: var(--scs-bg);
      }

      .scs-table thead th.scs-left,
      .scs-table tbody td.scs-left {
        text-align: left;
      }

      .scs-table thead th.scs-sort-th {
        cursor: pointer;
        user-select: none;
      }
      .scs-table thead th.scs-sort-th:hover {
        color: var(--scs-text);
      }
      .scs-table thead th.scs-sort-active {
        color: var(--scs-gold);
      }

      .scs-table tbody tr {
        cursor: pointer;
        transition: background 100ms ease;
      }
      .scs-table tbody tr:hover {
        background: var(--scs-hover);
      }
      .scs-table tbody tr.scs-row-selected {
        background: var(--scs-row-active);
      }

      .scs-table tbody td {
        padding: 9px 10px;
        text-align: right;
        border-bottom: 1px solid var(--scs-border-soft);
        vertical-align: middle;
        white-space: nowrap;
        color: var(--scs-text);
      }

      .scs-sym-cell {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 136px;
        max-width: 220px;
      }

      .scs-sym-top {
        display: flex;
        align-items: baseline;
        gap: 6px;
      }

      .scs-sym-code {
        font-weight: 600;
        font-size: 13px;
        color: var(--scs-text);
        letter-spacing: -0.01em;
      }

      .scs-sym-name {
        font-size: 11px;
        color: var(--scs-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 150px;
      }

      .scs-sym-sub {
        font-size: 11px;
        color: var(--scs-muted);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .scs-cell-stack {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
      }
      .scs-cell-stack.scs-left {
        align-items: flex-start;
      }

      .scs-cell-sub {
        font-size: 11px;
        color: var(--scs-muted);
      }

      .scs-stage-inline {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
        font-size: 12px;
      }

      .scs-score-bar {
        width: 44px;
        height: 2px;
        background: var(--scs-track);
        margin-top: 3px;
        overflow: hidden;
      }
      .scs-score-bar-fill {
        height: 100%;
        background: var(--scs-gold);
      }

      .scs-events-inline {
        font-size: 11px;
        color: var(--scs-text-2);
        letter-spacing: 0.02em;
      }

      .scs-table-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px 0 4px;
        font-size: 12px;
        color: var(--scs-muted);
      }

      /* Empty State */
      .scs-empty {
        padding: 44px 16px;
        text-align: center;
        max-width: 480px;
        margin: 0 auto;
      }
      .scs-empty-title {
        font-size: 15px;
        font-weight: 600;
        color: var(--scs-text);
        margin: 0 0 6px;
      }
      .scs-empty-copy {
        font-size: 13px;
        color: var(--scs-muted);
        line-height: 1.5;
        margin: 0 0 16px;
      }
      .scs-empty-actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      /* Tab 2: Sectors & Narratives */
      .scs-sector-hero {
        display: grid;
        grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
        gap: 24px;
        padding: 16px 0 20px;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-rrg-box {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .scs-section-head {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }

      .scs-section-title {
        font-size: 13px;
        font-weight: 600;
        color: var(--scs-text);
        margin: 0;
      }

      .scs-section-sub {
        font-size: 11px;
        color: var(--scs-muted);
      }

      .scs-canvas-frame {
        width: 100%;
        position: relative;
        border-top: 1px solid var(--scs-border);
        border-bottom: 1px solid var(--scs-border);
        background: var(--scs-bg);
      }

      .scs-rrg-canvas {
        display: block;
        width: 100%;
        height: 310px;
        cursor: crosshair;
      }

      .scs-rrg-selected-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 0 2px;
        font-size: 12px;
        color: var(--scs-text-2);
      }

      .scs-movers-col {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .scs-mover-group {
        display: flex;
        flex-direction: column;
      }

      .scs-mover-list {
        display: flex;
        flex-direction: column;
        margin-top: 6px;
        border-top: 1px solid var(--scs-border);
      }

      .scs-mover-item {
        padding: 10px 0;
        border-bottom: 1px solid var(--scs-border-soft);
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .scs-mover-top {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .scs-mover-name {
        font-size: 13px;
        font-weight: 600;
        color: var(--scs-text);
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .scs-mover-metrics {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px 14px;
        font-size: 11px;
        color: var(--scs-text-2);
      }

      .scs-cohesion-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .scs-cohesion-bar {
        width: 48px;
        height: 3px;
        background: var(--scs-track);
        overflow: hidden;
      }
      .scs-cohesion-fill {
        height: 100%;
      }

      .scs-mover-leaders {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 10px;
        font-size: 11px;
        color: var(--scs-muted);
      }

      .scs-leader-btn {
        font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);
        font-variant-numeric: tabular-nums;
        font-size: 11px;
        color: var(--scs-text-2);
        background: transparent;
        border: 0;
        padding: 1px 0;
        cursor: pointer;
      }
      .scs-leader-btn:hover {
        color: var(--scs-gold);
        text-decoration: underline;
        text-underline-offset: 2px;
      }

      .scs-skew-note {
        font-size: 11px;
        color: var(--scs-gold);
      }

      .scs-gauge-wrap {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        justify-content: flex-end;
      }

      .scs-bi-track {
        width: 46px;
        height: 3px;
        background: var(--scs-track);
        position: relative;
        overflow: hidden;
      }

      .scs-bi-mid {
        position: absolute;
        left: 50%;
        top: 0;
        bottom: 0;
        width: 1px;
        background: var(--scs-border);
      }

      .scs-bi-fill {
        position: absolute;
        top: 0;
        bottom: 0;
      }

      /* Tab 4: 4-Stage Distribution + Data & CSV */
      .scs-dist-section {
        padding: 16px 0;
        border-bottom: 1px solid var(--scs-border);
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .scs-dist-bar {
        width: 100%;
        height: 8px;
        display: flex;
        overflow: hidden;
        background: var(--scs-track);
        border-radius: 2px;
      }

      .scs-dist-seg {
        height: 100%;
        cursor: pointer;
        transition: opacity 120ms ease;
      }
      .scs-dist-seg:hover { opacity: 0.85; }
      .scs-dist-s1 { background: var(--scs-gold); }
      .scs-dist-s2 { background: var(--scs-pos); }
      .scs-dist-s3 { background: var(--scs-blue); }
      .scs-dist-s4 { background: var(--scs-neg); }

      .scs-dist-legend {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px 16px;
      }

      .scs-dist-item {
        background: transparent;
        border: 0;
        padding: 4px 0;
        text-align: left;
        cursor: pointer;
        color: var(--scs-text);
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .scs-dist-item:hover .scs-dist-name {
        color: var(--scs-gold);
      }
      .scs-dist-name {
        font-size: 12px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .scs-dist-val {
        font-size: 13px;
        font-weight: 600;
      }
      .scs-dist-sub {
        font-size: 11px;
        color: var(--scs-muted);
      }

      .scs-data-panel {
        padding: 22px 0 12px;
        border-top: 1px solid var(--scs-border);
        margin-top: 20px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }

      .scs-data-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 24px 32px;
      }

      .scs-data-col {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .scs-waves {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        padding: 8px 0;
        border-top: 1px solid var(--scs-border-soft);
        border-bottom: 1px solid var(--scs-border-soft);
      }

      .scs-wave-step {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 11px;
        color: var(--scs-muted);
      }
      .scs-wave-step.active {
        color: var(--scs-gold);
      }
      .scs-wave-step.done {
        color: var(--scs-pos);
      }

      .scs-provider-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 14px;
        font-size: 12px;
        color: var(--scs-text-2);
      }

      .scs-provider-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }

      .scs-sync-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .scs-key-list {
        margin: 0;
        padding-left: 16px;
        font-size: 12px;
        color: var(--scs-text-2);
        line-height: 1.6;
      }

      .scs-csv-form {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 14px;
        border-top: 1px solid var(--scs-border);
      }

      .scs-csv-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .scs-textarea {
        width: 100%;
        min-height: 92px;
        padding: 8px 10px;
        border-radius: 5px;
        border: 1px solid var(--scs-border);
        background: var(--scs-bg);
        color: var(--scs-text);
        font-family: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);
        font-size: 11px;
        line-height: 1.45;
        resize: vertical;
      }

      /* Right-Hand Institutional Dossier Drawer */
      .scs-drawer-backdrop {
        position: fixed;
        inset: 0;
        z-index: 40;
        background: rgba(5, 5, 7, 0.56);
        display: flex;
        justify-content: flex-end;
      }
      .scs-drawer-backdrop[hidden] {
        display: none;
      }

      .scs-drawer {
        width: 560px;
        max-width: 100%;
        height: 100%;
        background: var(--scs-surface);
        border-left: 1px solid var(--scs-border);
        display: flex;
        flex-direction: column;
        overflow-y: auto;
        padding: 18px 22px 28px;
        gap: 16px;
      }

      .scs-drawer-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-drawer-title-wrap {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .scs-drawer-sym {
        font-size: 18px;
        font-weight: 600;
        letter-spacing: -0.02em;
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 8px;
      }

      .scs-drawer-sub {
        font-size: 12px;
        color: var(--scs-muted);
        line-height: 1.45;
      }

      .scs-drawer-cta-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .scs-dossier-canvas-wrap {
        width: 100%;
        border-top: 1px solid var(--scs-border);
        border-bottom: 1px solid var(--scs-border);
        background: var(--scs-bg);
        position: relative;
      }

      .scs-dossier-canvas {
        display: block;
        width: 100%;
        height: 256px;
        cursor: crosshair;
      }

      .scs-drawer-metrics {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px 14px;
        padding-bottom: 14px;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-dm-item {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .scs-dm-label {
        font-size: 11px;
        color: var(--scs-muted);
      }

      .scs-dm-val {
        font-size: 13px;
        font-weight: 600;
        color: var(--scs-text);
      }

      .scs-dm-sub {
        font-size: 11px;
        color: var(--scs-text-2);
      }

      .scs-pillars {
        display: flex;
        flex-direction: column;
        gap: 9px;
        padding-bottom: 14px;
        border-bottom: 1px solid var(--scs-border);
      }

      .scs-pillar-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .scs-pillar-head {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        color: var(--scs-text-2);
      }

      .scs-pillar-track {
        width: 100%;
        height: 4px;
        background: var(--scs-track);
        overflow: hidden;
      }

      .scs-pillar-fill {
        height: 100%;
        background: var(--scs-gold);
      }

      .scs-notes-list {
        margin: 0;
        padding-left: 16px;
        font-size: 12px;
        color: var(--scs-text-2);
        line-height: 1.55;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      /* Responsive <= 820px (including 390x844 Mobile) */
      @media (max-width: 820px) {
        .scs-wrap {
          padding: 14px 12px 24px;
        }
        .scs-kpis {
          grid-template-columns: 1fr;
          gap: 12px;
          padding: 12px 0;
        }
        .scs-tabs {
          gap: 14px;
        }
        .scs-sector-hero {
          grid-template-columns: 1fr;
          gap: 18px;
        }
        .scs-rrg-canvas {
          height: 260px;
        }
        .scs-dist-legend {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .scs-data-grid {
          grid-template-columns: 1fr;
          gap: 18px;
        }
        .scs-waves {
          grid-template-columns: 1fr;
        }
        .scs-input-search {
          width: 100%;
          flex: 1 1 160px;
        }
        .scs-drawer {
          width: 100%;
          border-left: 0;
          padding: 14px 14px 24px;
        }
        .scs-drawer-metrics {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    </style>
  `;
}

/**
 * Draw Daily/Weekly Candlestick + Moving Averages + Stage 1 Base Box + Pivot/Stop + Volume.
 * Returns layout metadata for interactive hover mapping.
 */
function drawDossierCandlestickChart(canvas, row, detail, hoverIdx, palette) {
  if (!canvas || typeof canvas.getContext !== "function") return null;
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) return null;

  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(260, Math.floor(rect.width || 500));
  const cssH = Math.max(200, Math.floor(rect.height || 256));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Clear canvas
  ctx2d.fillStyle = palette.bg;
  ctx2d.fillRect(0, 0, cssW, cssH);

  const rawBars = Array.isArray(detail?.bars) ? detail.bars : [];
  const bars = rawBars.filter((b) => num(b?.close) !== null && num(b?.high) !== null && num(b?.low) !== null);

  if (bars.length < 2) {
    ctx2d.fillStyle = palette.muted;
    ctx2d.font = "12px Inter, -apple-system, sans-serif";
    ctx2d.textAlign = "center";
    ctx2d.textBaseline = "middle";
    ctx2d.fillText("Daily bar history unavailable for inline preview — open chart to inspect.", cssW / 2, cssH / 2);
    return null;
  }

  const padTop = 26;
  const padLeft = 10;
  const padRight = 56;
  const padBottom = 18;
  const volRatio = 0.21;
  const totalPlotH = cssH - padTop - padBottom;
  const priceH = Math.floor(totalPlotH * (1 - volRatio - 0.04));
  const volTop = padTop + priceH + Math.floor(totalPlotH * 0.04);
  const volH = cssH - padBottom - volTop;
  const plotW = Math.max(100, cssW - padLeft - padRight);

  // Price range across bars + active overlay levels (bounded sensibly so outliers don't flatten candles)
  let barMin = Infinity;
  let barMax = -Infinity;
  let maxVol = 0;

  for (const b of bars) {
    const hi = num(b.high);
    const lo = num(b.low);
    const v = num(b.volume, 0);
    if (lo < barMin) barMin = lo;
    if (hi > barMax) barMax = hi;
    if (v > maxVol) maxVol = v;
  }

  let minP = barMin;
  let maxP = barMax;
  const barSpan = Math.max(barMax - barMin, barMax * 0.02, 0.01);

  const maybeInclude = (val) => {
    const v = num(val);
    if (v === null || v <= 0) return;
    if (v >= barMin - barSpan * 0.65 && v <= barMax + barSpan * 0.65) {
      if (v < minP) minP = v;
      if (v > maxP) maxP = v;
    }
  };

  for (const b of bars) {
    maybeInclude(b.sma10);
    maybeInclude(b.sma20);
    maybeInclude(b.sma50);
    maybeInclude(b.sma200);
  }
  const activeRow = detail?.row || row || {};
  maybeInclude(activeRow.base_high);
  maybeInclude(activeRow.base_low);
  maybeInclude(activeRow.pivot_price);
  maybeInclude(activeRow.stop_price);

  const padRange = Math.max((maxP - minP) * 0.08, maxP * 0.008);
  minP -= padRange;
  maxP += padRange;
  const span = Math.max(maxP - minP, 1e-6);

  const yOf = (price) => padTop + ((maxP - price) / span) * priceH;
  const step = plotW / bars.length;
  const xOf = (idx) => padLeft + (idx + 0.5) * step;

  // Horizontal price grid + right-axis price ticks
  ctx2d.strokeStyle = palette.grid;
  ctx2d.lineWidth = 1;
  ctx2d.fillStyle = palette.muted;
  ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx2d.textAlign = "left";
  ctx2d.textBaseline = "middle";

  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const t = i / ticks;
    const p = maxP - t * span;
    const y = Math.round(padTop + t * priceH) + 0.5;
    ctx2d.beginPath();
    ctx2d.moveTo(padLeft, y);
    ctx2d.lineTo(cssW - padRight, y);
    ctx2d.stroke();
    ctx2d.fillText(fmtPrice(p), cssW - padRight + 6, y);
  }

  // Volume separator hairline
  ctx2d.strokeStyle = palette.grid;
  ctx2d.beginPath();
  ctx2d.moveTo(padLeft, Math.round(volTop - 3) + 0.5);
  ctx2d.lineTo(cssW - padRight, Math.round(volTop - 3) + 0.5);
  ctx2d.stroke();

  // Stage 1 Base Box (shaded region High..Low + Mid dashed)
  const baseHigh = num(activeRow.base_high);
  const baseLow = num(activeRow.base_low);
  const baseMid = num(activeRow.base_mid);
  if (baseHigh !== null && baseLow !== null && baseHigh > baseLow) {
    const yHi = Math.max(padTop, Math.min(padTop + priceH, yOf(baseHigh)));
    const yLo = Math.max(padTop, Math.min(padTop + priceH, yOf(baseLow)));
    const boxH = Math.max(2, yLo - yHi);
    const ageBars = Math.min(bars.length, Math.max(10, Math.round(num(activeRow.base_age_bars, bars.length * 0.65))));
    const startIdx = Math.max(0, bars.length - ageBars);
    const boxX = Math.max(padLeft, xOf(startIdx) - step * 0.5);
    const boxW = Math.max(8, cssW - padRight - boxX);

    ctx2d.fillStyle = palette.baseBoxFill;
    ctx2d.fillRect(boxX, yHi, boxW, boxH);

    ctx2d.strokeStyle = palette.baseBoxStroke;
    ctx2d.lineWidth = 1;
    ctx2d.strokeRect(boxX + 0.5, yHi + 0.5, Math.max(1, boxW - 1), Math.max(1, boxH - 1));

    if (baseMid !== null && baseMid > baseLow && baseMid < baseHigh) {
      const yMid = Math.round(yOf(baseMid)) + 0.5;
      ctx2d.save();
      ctx2d.setLineDash([3, 3]);
      ctx2d.strokeStyle = palette.baseBoxStroke;
      ctx2d.beginPath();
      ctx2d.moveTo(boxX, yMid);
      ctx2d.lineTo(boxX + boxW, yMid);
      ctx2d.stroke();
      ctx2d.restore();
    }
  }

  // SMA 10-20 subtle ribbon fill
  const ribbonPts = [];
  for (let i = 0; i < bars.length; i++) {
    const s10 = num(bars[i].sma10);
    const s20 = num(bars[i].sma20);
    if (s10 !== null && s20 !== null && s10 > 0 && s20 > 0) {
      ribbonPts.push({ x: xOf(i), y10: yOf(s10), y20: yOf(s20) });
    }
  }
  if (ribbonPts.length >= 2) {
    ctx2d.fillStyle = palette.ribbonFill;
    ctx2d.beginPath();
    ctx2d.moveTo(ribbonPts[0].x, ribbonPts[0].y10);
    for (let i = 1; i < ribbonPts.length; i++) ctx2d.lineTo(ribbonPts[i].x, ribbonPts[i].y10);
    for (let i = ribbonPts.length - 1; i >= 0; i--) ctx2d.lineTo(ribbonPts[i].x, ribbonPts[i].y20);
    ctx2d.closePath();
    ctx2d.fill();
  }

  // Volume bars
  const candleW = Math.max(1.5, Math.min(8, step * 0.64));
  if (maxVol > 0 && volH > 6) {
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const v = num(b.volume, 0);
      if (v <= 0) continue;
      const up = num(b.close, 0) >= num(b.open, b.close);
      const h = Math.max(1, (v / maxVol) * (volH - 2));
      const x = xOf(i) - candleW / 2;
      ctx2d.fillStyle = up ? palette.volUp : palette.volDown;
      ctx2d.fillRect(x, volTop + volH - h, candleW, h);
    }
  }

  // Candlesticks
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const o = num(b.open, b.close);
    const h = num(b.high);
    const l = num(b.low);
    const c = num(b.close);
    const up = c >= o;
    const x = xOf(i);
    const col = up ? palette.pos : palette.neg;

    // Wick
    ctx2d.strokeStyle = col;
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.moveTo(Math.round(x) + 0.5, yOf(h));
    ctx2d.lineTo(Math.round(x) + 0.5, yOf(l));
    ctx2d.stroke();

    // Body
    const yOpen = yOf(o);
    const yClose = yOf(c);
    const topY = Math.min(yOpen, yClose);
    const bodyH = Math.max(1.2, Math.abs(yClose - yOpen));
    ctx2d.fillStyle = col;
    ctx2d.fillRect(x - candleW / 2, topY, candleW, bodyH);
  }

  // Moving Average Curves
  const drawMa = (field, color, width) => {
    ctx2d.strokeStyle = color;
    ctx2d.lineWidth = width;
    ctx2d.beginPath();
    let started = false;
    for (let i = 0; i < bars.length; i++) {
      const v = num(bars[i][field]);
      if (v === null || v <= 0) {
        started = false;
        continue;
      }
      const x = xOf(i);
      const y = yOf(v);
      if (y < padTop - 20 || y > padTop + priceH + 20) {
        started = false;
        continue;
      }
      if (!started) {
        ctx2d.moveTo(x, y);
        started = true;
      } else {
        ctx2d.lineTo(x, y);
      }
    }
    ctx2d.stroke();
  };

  drawMa("sma200", palette.sma200, 1.5);
  drawMa("sma50", palette.sma50, 1.35);
  drawMa("sma20", palette.sma20, 1.0);
  drawMa("sma10", palette.sma10, 1.0);

  // Pivot & Stop Dashed Lines (place PIVOT above line and STOP below line to prevent overlap on tight coils)
  const drawLevelLine = (price, label, color, placeBelow = false) => {
    const p = num(price);
    if (p === null || p <= 0) return;
    const y = yOf(p);
    if (y < padTop || y > padTop + priceH) return;
    const ry = Math.round(y) + 0.5;
    ctx2d.save();
    ctx2d.setLineDash([4, 3]);
    ctx2d.strokeStyle = color;
    ctx2d.lineWidth = 1.1;
    ctx2d.beginPath();
    ctx2d.moveTo(padLeft, ry);
    ctx2d.lineTo(cssW - padRight, ry);
    ctx2d.stroke();
    ctx2d.restore();

    ctx2d.fillStyle = color;
    ctx2d.font = "600 9.5px 'JetBrains Mono', ui-monospace, monospace";
    ctx2d.textAlign = "left";
    ctx2d.textBaseline = placeBelow ? "top" : "bottom";
    ctx2d.fillText(`${label} ${fmtPrice(p)}`, padLeft + 4, placeBelow ? ry + 3 : ry - 3);
  };

  drawLevelLine(activeRow.pivot_price, "PIVOT", palette.pos, false);
  drawLevelLine(activeRow.stop_price, "STOP", palette.neg, true);

  // Top-left inline legend
  ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx2d.textAlign = "left";
  ctx2d.textBaseline = "middle";
  const legendItems = [
    { label: "200", color: palette.sma200 },
    { label: "50", color: palette.sma50 },
    { label: "20", color: palette.sma20 },
    { label: "10", color: palette.sma10 },
    { label: "Base", color: palette.gold },
  ];
  let lx = padLeft + 2;
  for (const item of legendItems) {
    ctx2d.fillStyle = item.color;
    ctx2d.fillRect(lx, 11, 8, 2);
    ctx2d.fillStyle = palette.muted;
    ctx2d.fillText(item.label, lx + 11, 12);
    lx += ctx2d.measureText(item.label).width + 22;
  }

  // Bottom date labels (first, middle, last)
  ctx2d.fillStyle = palette.muted;
  ctx2d.font = "9.5px 'JetBrains Mono', ui-monospace, monospace";
  ctx2d.textBaseline = "top";
  const dFirst = fmtBarDate(bars[0]?.time);
  const dMid = fmtBarDate(bars[Math.floor(bars.length / 2)]?.time);
  const dLast = fmtBarDate(bars[bars.length - 1]?.time);
  if (dFirst) {
    ctx2d.textAlign = "left";
    ctx2d.fillText(dFirst, padLeft, cssH - 13);
  }
  if (dMid) {
    ctx2d.textAlign = "center";
    ctx2d.fillText(dMid, padLeft + plotW / 2, cssH - 13);
  }
  if (dLast) {
    ctx2d.textAlign = "right";
    ctx2d.fillText(dLast, cssW - padRight, cssH - 13);
  }

  // Hover crosshair & OHLC readout
  if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < bars.length) {
    const hb = bars[hoverIdx];
    const hx = Math.round(xOf(hoverIdx)) + 0.5;
    const hy = Math.round(yOf(num(hb.close))) + 0.5;

    ctx2d.save();
    ctx2d.setLineDash([2, 3]);
    ctx2d.strokeStyle = palette.axis;
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.moveTo(hx, padTop);
    ctx2d.lineTo(hx, cssH - padBottom);
    ctx2d.moveTo(padLeft, hy);
    ctx2d.lineTo(cssW - padRight, hy);
    ctx2d.stroke();
    ctx2d.restore();

    const dateStr = fmtBarDate(hb.time);
    const hud = `${dateStr}  O ${fmtPrice(hb.open)}  H ${fmtPrice(hb.high)}  L ${fmtPrice(hb.low)}  C ${fmtPrice(hb.close)}`;
    ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
    const tw = ctx2d.measureText(hud).width;
    const bx = Math.max(padLeft, Math.min(cssW - padRight - tw - 10, hx - tw / 2));
    ctx2d.fillStyle = palette.tooltipBg;
    ctx2d.strokeStyle = palette.tooltipBorder;
    ctx2d.lineWidth = 1;
    ctx2d.fillRect(bx, 3, tw + 10, 17);
    ctx2d.strokeRect(bx + 0.5, 3.5, tw + 9, 16);
    ctx2d.fillStyle = palette.primary;
    ctx2d.textAlign = "left";
    ctx2d.textBaseline = "middle";
    ctx2d.fillText(hud, bx + 5, 11.5);
  }

  return { padLeft, padRight, step, barsCount: bars.length };
}

/**
 * Draw interactive RRG Rotation Quadrant Map with 5-step trails and collision-free labels.
 * Returns array of hit targets for mousemove tooltip + click selection.
 */
function drawRrgQuadrantMap(canvas, items, selectedId, hoverId, palette) {
  if (!canvas || typeof canvas.getContext !== "function") return [];
  const ctx2d = canvas.getContext("2d");
  if (!ctx2d) return [];

  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(260, Math.floor(rect.width || 520));
  const cssH = Math.max(220, Math.floor(rect.height || 310));
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx2d.fillStyle = palette.bg;
  ctx2d.fillRect(0, 0, cssW, cssH);

  const valid = (Array.isArray(items) ? items : []).filter(
    (b) => Number(b?.count) > 0 && num(b?.rrg_x) !== null && num(b?.rrg_y) !== null
  );
  if (!valid.length) {
    ctx2d.fillStyle = palette.muted;
    ctx2d.font = "12px Inter, -apple-system, sans-serif";
    ctx2d.textAlign = "center";
    ctx2d.textBaseline = "middle";
    ctx2d.fillText("No sector or narrative rotation data loaded yet.", cssW / 2, cssH / 2);
    return [];
  }

  const padL = 34;
  const padR = 16;
  const padT = 22;
  const padB = 26;
  const plotW = Math.max(120, cssW - padL - padR);
  const plotH = Math.max(120, cssH - padT - padB);

  // Symmetric bounds centered on (100, 100)
  let maxDx = 3.5;
  let maxDy = 3.5;
  for (const g of valid) {
    const dx = Math.abs(num(g.rrg_x, 100) - 100);
    const dy = Math.abs(num(g.rrg_y, 100) - 100);
    if (dx > maxDx) maxDx = dx;
    if (dy > maxDy) maxDy = dy;
    if (Array.isArray(g.rrg_trail)) {
      for (const pt of g.rrg_trail) {
        const tx = Math.abs(num(pt?.x, 100) - 100);
        const ty = Math.abs(num(pt?.y, 100) - 100);
        if (tx > maxDx) maxDx = tx;
        if (ty > maxDy) maxDy = ty;
      }
    }
  }
  maxDx = Math.min(25, maxDx * 1.18);
  maxDy = Math.min(25, maxDy * 1.18);

  const xOf = (val) => padL + ((val - (100 - maxDx)) / (2 * maxDx)) * plotW;
  const yOf = (val) => padT + ((100 + maxDy - val) / (2 * maxDy)) * plotH;

  const cx = xOf(100);
  const cy = yOf(100);

  // Subtle quadrant tints
  ctx2d.fillStyle = palette.quadImprove;
  ctx2d.fillRect(padL, padT, cx - padL, cy - padT);
  ctx2d.fillStyle = palette.quadLead;
  ctx2d.fillRect(cx, padT, padL + plotW - cx, cy - padT);
  ctx2d.fillStyle = palette.quadLag;
  ctx2d.fillRect(padL, cy, cx - padL, padT + plotH - cy);
  ctx2d.fillStyle = palette.quadWeaken;
  ctx2d.fillRect(cx, cy, padL + plotW - cx, padT + plotH - cy);

  // Subtle quarter grid lines
  ctx2d.strokeStyle = palette.grid;
  ctx2d.lineWidth = 1;
  for (const frac of [0.25, 0.75]) {
    const gx = Math.round(padL + plotW * frac) + 0.5;
    const gy = Math.round(padT + plotH * frac) + 0.5;
    ctx2d.beginPath();
    ctx2d.moveTo(gx, padT);
    ctx2d.lineTo(gx, padT + plotH);
    ctx2d.moveTo(padL, gy);
    ctx2d.lineTo(padL + plotW, gy);
    ctx2d.stroke();
  }

  // Center (100, 100) dashed axes
  ctx2d.save();
  ctx2d.setLineDash([4, 3]);
  ctx2d.strokeStyle = palette.axis;
  ctx2d.lineWidth = 1;
  ctx2d.beginPath();
  ctx2d.moveTo(Math.round(cx) + 0.5, padT);
  ctx2d.lineTo(Math.round(cx) + 0.5, padT + plotH);
  ctx2d.moveTo(padL, Math.round(cy) + 0.5);
  ctx2d.lineTo(padL + plotW, Math.round(cy) + 0.5);
  ctx2d.stroke();
  ctx2d.restore();

  // Quadrant corner labels
  ctx2d.font = "600 10px Inter, -apple-system, sans-serif";
  ctx2d.textBaseline = "top";
  ctx2d.textAlign = "left";
  ctx2d.fillStyle = palette.blue;
  ctx2d.fillText("Improving", padL + 6, padT + 5);
  ctx2d.textAlign = "right";
  ctx2d.fillStyle = palette.pos;
  ctx2d.fillText("Leading", padL + plotW - 6, padT + 5);

  ctx2d.textBaseline = "bottom";
  ctx2d.textAlign = "left";
  ctx2d.fillStyle = palette.neg;
  ctx2d.fillText("Lagging", padL + 6, padT + plotH - 5);
  ctx2d.textAlign = "right";
  ctx2d.fillStyle = palette.gold;
  ctx2d.fillText("Weakening", padL + plotW - 6, padT + plotH - 5);

  // Axis captions
  ctx2d.fillStyle = palette.muted;
  ctx2d.font = "9.5px 'JetBrains Mono', ui-monospace, monospace";
  ctx2d.textAlign = "center";
  ctx2d.textBaseline = "top";
  ctx2d.fillText("RS-Ratio (100 = SPY)", padL + plotW / 2, padT + plotH + 8);

  ctx2d.save();
  ctx2d.translate(11, padT + plotH / 2);
  ctx2d.rotate(-Math.PI / 2);
  ctx2d.textAlign = "center";
  ctx2d.textBaseline = "middle";
  ctx2d.fillText("RS-Momentum", 0, 0);
  ctx2d.restore();

  const colorForGroup = (g) => {
    const q = String(g.rrg_quadrant || "").toLowerCase();
    if (q === "leading") return palette.pos;
    if (q === "improving") return palette.blue;
    if (q === "weakening") return palette.gold;
    if (q === "lagging") return palette.neg;
    const pd = num(g.pump_dump_score, 0);
    if (pd >= 25) return palette.pos;
    if (pd <= -25) return palette.neg;
    return palette.muted;
  };

  // Draw trails first, then head dots
  const hitTargets = [];
  for (const g of valid) {
    const gx = xOf(num(g.rrg_x, 100));
    const gy = yOf(num(g.rrg_y, 100));
    const col = colorForGroup(g);
    const isSel = selectedId && g.id === selectedId;
    const isHov = hoverId && g.id === hoverId;
    const emphasized = isSel || isHov;

    const trail = Array.isArray(g.rrg_trail) ? g.rrg_trail.slice(-5) : [];
    if (trail.length >= 2) {
      ctx2d.save();
      ctx2d.strokeStyle = col;
      ctx2d.globalAlpha = emphasized ? 0.85 : 0.34;
      ctx2d.lineWidth = emphasized ? 1.8 : 1.1;
      ctx2d.beginPath();
      for (let i = 0; i < trail.length; i++) {
        const tx = xOf(num(trail[i]?.x, 100));
        const ty = yOf(num(trail[i]?.y, 100));
        if (i === 0) ctx2d.moveTo(tx, ty);
        else ctx2d.lineTo(tx, ty);
      }
      ctx2d.lineTo(gx, gy);
      ctx2d.stroke();

      // Tiny trail step nodes
      for (let i = 0; i < trail.length; i++) {
        const tx = xOf(num(trail[i]?.x, 100));
        const ty = yOf(num(trail[i]?.y, 100));
        ctx2d.fillStyle = col;
        ctx2d.globalAlpha = emphasized ? 0.65 : 0.25;
        ctx2d.beginPath();
        ctx2d.arc(tx, ty, emphasized ? 2.2 : 1.6, 0, Math.PI * 2);
        ctx2d.fill();
      }
      ctx2d.restore();
    }

    const r = emphasized ? 6 : g.kind === "sector" ? 4.8 : 4;
    ctx2d.fillStyle = col;
    ctx2d.beginPath();
    ctx2d.arc(gx, gy, r, 0, Math.PI * 2);
    ctx2d.fill();

    if (emphasized) {
      ctx2d.strokeStyle = palette.primary;
      ctx2d.lineWidth = 1.6;
      ctx2d.beginPath();
      ctx2d.arc(gx, gy, r + 2.5, 0, Math.PI * 2);
      ctx2d.stroke();
    }

    hitTargets.push({ id: g.id, x: gx, y: gy, r: r + 8, item: g, col });
  }

  // Smart collision-free labels
  const rankedForLabels = [...hitTargets].sort((a, b) => {
    const aPri = (a.id === hoverId ? 1000 : 0) + (a.id === selectedId ? 800 : 0) + (a.item.kind === "sector" ? 40 : 0) + Math.abs(num(a.item.pump_dump_score, 0));
    const bPri = (b.id === hoverId ? 1000 : 0) + (b.id === selectedId ? 800 : 0) + (b.item.kind === "sector" ? 40 : 0) + Math.abs(num(b.item.pump_dump_score, 0));
    return bPri - aPri;
  });

  const placedBoxes = [];
  const maxLabels = valid.length <= 14 ? valid.length : 14;
  ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
  ctx2d.textBaseline = "middle";

  let labelCount = 0;
  for (const t of rankedForLabels) {
    const mustDraw = t.id === hoverId || t.id === selectedId;
    if (!mustDraw && labelCount >= maxLabels) continue;

    const rawText = t.item.etf && valid.length > 14 ? `${t.item.etf}` : String(t.item.name || t.item.etf || "");
    const text = rawText.length > 16 ? `${rawText.slice(0, 15)}…` : rawText;
    const tw = ctx2d.measureText(text).width;
    const th = 12;

    const candidates = [
      { lx: t.x + 8, ly: t.y, align: "left" },
      { lx: t.x - 8, ly: t.y, align: "right" },
      { lx: t.x, ly: t.y - 11, align: "center" },
      { lx: t.x, ly: t.y + 12, align: "center" },
    ];

    let chosen = null;
    for (const c of candidates) {
      const bx0 = c.align === "left" ? c.lx : c.align === "right" ? c.lx - tw : c.lx - tw / 2;
      const bx1 = bx0 + tw;
      const by0 = c.ly - th / 2;
      const by1 = c.ly + th / 2;
      if (bx0 < padL + 2 || bx1 > padL + plotW - 2 || by0 < padT + 14 || by1 > padT + plotH - 14) continue;
      const overlaps = placedBoxes.some((b) => !(bx1 + 3 < b.x0 || bx0 - 3 > b.x1 || by1 + 2 < b.y0 || by0 - 2 > b.y1));
      if (!overlaps || mustDraw) {
        chosen = { ...c, x0: bx0, x1: bx1, y0: by0, y1: by1 };
        break;
      }
    }

    if (chosen) {
      placedBoxes.push(chosen);
      labelCount += 1;
      ctx2d.textAlign = chosen.align;
      ctx2d.fillStyle = mustDraw ? palette.primary : palette.text;
      ctx2d.fillText(text, chosen.lx, chosen.ly);
    }
  }

  // Hover tooltip box
  const hovered = hoverId ? hitTargets.find((t) => t.id === hoverId) : null;
  if (hovered) {
    const g = hovered.item;
    const line1 = `${g.name}${g.etf ? ` (${g.etf})` : ""}`;
    const line2 = `${g.rrg_quadrant || "—"}  RS ${num(g.rrg_x, 100).toFixed(1)} / Mom ${num(g.rrg_y, 100).toFixed(1)}`;
    const line3 = `Flow ${fmtSigned(g.pump_dump_score, 0)}  EW ${fmtPct(g.equal_weight_1d_pct)}  Up ${fmtPct(g.pct_advancing, false, 0)}`;

    ctx2d.font = "600 11px Inter, -apple-system, sans-serif";
    const w1 = ctx2d.measureText(line1).width;
    ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
    const w2 = ctx2d.measureText(line2).width;
    const w3 = ctx2d.measureText(line3).width;
    const boxW = Math.max(w1, w2, w3) + 18;
    const boxH = 54;

    let bx = hovered.x + 12;
    let by = hovered.y - boxH / 2;
    if (bx + boxW > cssW - 6) bx = hovered.x - boxW - 12;
    if (bx < 6) bx = 6;
    if (by < 6) by = 6;
    if (by + boxH > cssH - 6) by = cssH - boxH - 6;

    ctx2d.fillStyle = palette.tooltipBg;
    ctx2d.strokeStyle = palette.tooltipBorder;
    ctx2d.lineWidth = 1;
    ctx2d.fillRect(bx, by, boxW, boxH);
    ctx2d.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

    ctx2d.textAlign = "left";
    ctx2d.textBaseline = "top";
    ctx2d.fillStyle = palette.primary;
    ctx2d.font = "600 11px Inter, -apple-system, sans-serif";
    ctx2d.fillText(line1, bx + 9, by + 7);

    ctx2d.fillStyle = palette.text;
    ctx2d.font = "10px 'JetBrains Mono', ui-monospace, monospace";
    ctx2d.fillText(line2, bx + 9, by + 23);

    ctx2d.fillStyle = hovered.col;
    ctx2d.fillText(line3, bx + 9, by + 37);
  }

  return hitTargets;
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
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");

  let destroyed = false;
  let scanSeq = 0;
  let detailSeq = 0;
  let searchTimer = null;
  let resizeTimer = null;
  let syncPollTimer = null;
  let inFlightStatusPoll = false;
  let lastPollCompleted = 0;
  let rrgHitTargets = [];
  let dossierLayout = null;

  const state = {
    tab: "stage1", // "stage1" | "sectors" | "leaders" | "all"
    timeframe: "1D", // "1D" | "1W"

    // Stage 1 filters
    stage1Sub: "1", // "1" | "1B" | "1A" | "stage1_plus_2a"
    eventFilter: "all",
    sectorFilter: "all",
    themeFilter: "all",
    minPrice: 5,
    minDollarVol: 0,
    maxAtrPct: 15,
    minScore: 0,
    search: "",
    limit: 150,
    offset: 0,

    // Per-tab sort preferences
    tabSort: {
      stage1: { by: "stage1_score", dir: "desc" },
      leaders: { by: "rs_rank", dir: "desc" },
      all: { by: "stage1_score", dir: "desc" },
    },

    // Tab 2: Sectors & Narratives
    sectorView: "all", // "all" | "sectors" | "themes"
    sectorSortBy: "pump_dump_score",
    sectorSortDir: "desc",
    selectedGroupId: null,
    rrgHoverId: null,

    // Tab 3: Market Leaders
    leadersMode: "2ab", // "2ab" | "2A" | "2B"
    leadersInclude2C: false,
    leadersEarlyOnly: false,
    leadersRsOnly: false,

    // Tab 4: All Stages & Data
    allStageFilter: "all", // "all" | "1" | "2" | "3" | "4" | "1A".."4B"

    // Live data state
    status: null,
    scan: null,
    cachedSectors: [],
    cachedThemes: [],
    cachedTopPumping: [],
    cachedTopDumping: [],
    cachedRegime: null,
    loading: true,
    initialSyncing: false,
    autoSyncAttempted: false,
    error: "",
    notice: "",

    // Dossier Drawer
    drawerOpen: false,
    drawerSymbol: null,
    drawerRow: null,
    drawerDetail: null,
    drawerLoading: false,
    drawerError: "",
    chartHoverIdx: null,

    // Offline CSV Importer
    csvSymbol: "",
    csvSector: "",
    csvText: "",
    csvImporting: false,
    csvMessage: "",
    csvError: "",
  };

  // Mount stable DOM skeleton once
  container.innerHTML = `
    ${getStyles()}
    <div class="scs-wrap" id="scs-root">
      <header class="scs-head" data-region="head"></header>
      <section class="scs-kpis" data-region="kpis"></section>
      <nav class="scs-nav" data-region="nav"></nav>
      <div data-region="banner"></div>
      <main data-region="main"></main>
      <div class="scs-drawer-backdrop" data-region="drawer" hidden></div>
    </div>
  `;

  const elHead = container.querySelector('[data-region="head"]');
  const elKpis = container.querySelector('[data-region="kpis"]');
  const elNav = container.querySelector('[data-region="nav"]');
  const elBanner = container.querySelector('[data-region="banner"]');
  const elMain = container.querySelector('[data-region="main"]');
  const elDrawer = container.querySelector('[data-region="drawer"]');

  function getActiveSort() {
    return state.tabSort[state.tab] || { by: "stage1_score", dir: "desc" };
  }

  function buildScanPayload(overrides = {}) {
    const tf = clampTimeframe(state.timeframe);
    const activeSort = getActiveSort();
    let view = state.tab;
    let stage = "all";
    let eventFilter = state.eventFilter;
    let minPrice = state.minPrice;
    let minDollarVol = state.minDollarVol;
    let minScore = state.minScore;
    let maxAtrPct = state.maxAtrPct;
    let sector = state.sectorFilter;
    let theme = state.themeFilter;
    let search = state.search.trim();

    if (state.tab === "stage1") {
      view = "stage1";
      stage = state.stage1Sub;
    } else if (state.tab === "sectors") {
      view = "sectors";
      stage = "all";
      eventFilter = "all";
      minPrice = 0;
      minDollarVol = 0;
      minScore = 0;
      maxAtrPct = 100;
      sector = "all";
      theme = "all";
      search = "";
    } else if (state.tab === "leaders") {
      view = "leaders";
      const leaderMode = String(state.leadersMode || "2ab").toLowerCase();
      if (leaderMode === "2a") stage = "2A";
      else if (leaderMode === "2b") stage = "2B";
      else stage = state.leadersInclude2C ? "2" : "2ab";
      eventFilter = state.leadersRsOnly ? "rs_leading" : "all";
      minScore = 0;
    } else {
      view = "all";
      stage = state.allStageFilter;
      eventFilter = "all";
      minScore = 0;
    }

    return {
      timeframe: tf,
      view,
      stage,
      sector,
      theme,
      event_filter: eventFilter,
      min_price: minPrice,
      min_dollar_vol: minDollarVol,
      max_atr_pct: maxAtrPct,
      min_score: minScore,
      search,
      sort_by: activeSort.by,
      sort_dir: activeSort.dir,
      limit: state.limit,
      offset: state.offset,
      detail_symbol: null,
      ...overrides,
    };
  }

  function findRowInState(symbol) {
    const sym = normSymbol(symbol);
    const rows = Array.isArray(state.scan?.rows) ? state.scan.rows : [];
    const exact = rows.find((r) => normSymbol(r.symbol) === sym);
    if (exact) return exact;
    if (state.drawerRow && normSymbol(state.drawerRow.symbol) === sym) return state.drawerRow;
    return null;
  }

  function getDisplaySectorsAndThemes() {
    const rawSectors = Array.isArray(state.scan?.sectors) && state.scan.sectors.length
      ? state.scan.sectors
      : state.cachedSectors;
    const rawThemes = Array.isArray(state.scan?.themes) && state.scan.themes.length
      ? state.scan.themes
      : state.cachedThemes;
    const sectors = (Array.isArray(rawSectors) ? rawSectors : []).filter((b) => Number(b?.count) > 0);
    const themes = (Array.isArray(rawThemes) ? rawThemes : []).filter((b) => Number(b?.count) > 0);
    return { sectors, themes };
  }

  function getActiveSectorItems() {
    const { sectors, themes } = getDisplaySectorsAndThemes();
    if (state.sectorView === "sectors") return sectors;
    if (state.sectorView === "themes") return themes;
    return [...sectors, ...themes];
  }

  function sortSectorItems(items) {
    const col = state.sectorSortBy;
    const dir = state.sectorSortDir === "asc" ? 1 : -1;
    const arr = [...items];
    arr.sort((a, b) => {
      if (col === "name" || col === "state" || col === "rrg_quadrant") {
        return String(a[col] || "").localeCompare(String(b[col] || "")) * dir;
      }
      const va = num(a[col], -999999);
      const vb = num(b[col], -999999);
      if (va === vb) return String(a.name || "").localeCompare(String(b.name || ""));
      return (va - vb) * dir;
    });
    return arr;
  }

  function renderHeader() {
    if (!elHead) return;
    const st = state.status || {};
    const scan = state.scan || {};
    const airplane = Boolean(st.airplane_mode ?? scan.airplane_mode);
    const tierLabel = st.tier_label || scan.tier_label || (airplane ? "Offline Local Cache" : "Starter Live");
    const symCount = num(st.cached_symbols, num(scan.universe_scanned, 0));
    const asOf = fmtUtcShort(scan.as_of_utc || st.last_sync_utc);
    const syncRunning = Boolean(st.sync_job?.running);

    elHead.innerHTML = `
      <div class="scs-head-left">
        <h1 class="scs-title">Four-Stage Stock Scanner</h1>
        <div class="scs-status-line">
          <span class="scs-status-item">
            <span class="scs-dot ${airplane ? "scs-dot-gold" : symCount > 0 ? "scs-dot-pos" : "scs-dot-muted"}"></span>
            <span>${esc(tierLabel)}</span>
            <span class="scs-mono">· ${fmtInt(symCount)} symbols</span>
          </span>
          ${asOf ? `<span class="scs-mono">As of ${esc(asOf)}</span>` : ""}
          ${
            airplane
              ? `<span class="scs-status-item scs-gold"><span class="scs-dot scs-dot-gold"></span>Airplane Mode · Offline</span>`
              : ""
          }
        </div>
      </div>
      <div class="scs-head-actions">
        <div class="scs-tf-group" role="group" aria-label="Timeframe">
          <button type="button" class="scs-tf-btn ${state.timeframe === "1D" ? "active" : ""}" data-action="set-tf" data-tf="1D">1D</button>
          <button type="button" class="scs-tf-btn ${state.timeframe === "1W" ? "active" : ""}" data-action="set-tf" data-tf="1W">1W</button>
        </div>
        <button type="button" class="scs-btn" data-action="refresh" ${state.loading && !state.scan ? "disabled" : ""}>Refresh</button>
        <button type="button" class="scs-btn scs-btn-primary" data-action="scan-full" ${syncRunning ? "disabled" : ""}>
          ${syncRunning ? "Syncing US Market…" : "Scan Full US Market"}
        </button>
        <button type="button" class="scs-btn" data-action="jump-csv">Import CSV</button>
      </div>
    `;
  }

  function renderKpis() {
    if (!elKpis) return;
    const regime = state.scan?.market_regime || state.cachedRegime || null;
    const stageCounts = regime?.stage_counts || {};
    const benchmarks = Array.isArray(regime?.benchmarks) ? regime.benchmarks.slice(0, 2) : [];

    // KPI 1: Market Regime
    const rTone = regimeTone(regime?.status);
    const rLabel = regime?.label || (state.loading ? "Evaluating…" : "Awaiting Data");
    const rBenchHtml = benchmarks.length
      ? benchmarks
          .map((b) => {
            const cTone = num(b.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
            return `<span><strong class="scs-mono">${esc(b.symbol)}</strong> <span class="scs-mono">${esc(b.substage || `S${b.stage ?? ""}`)}</span> <span class="scs-mono ${cTone}">${fmtPct(b.change_1d_pct, true, 1)}</span></span>`;
          })
          .join('<span class="scs-muted">·</span>')
      : `<span class="scs-muted">SPY / QQQ breadth benchmark</span>`;

    const breadthLine =
      regime && (num(regime.pct_above_50) !== null || num(regime.pct_above_200) !== null)
        ? `>50 SMA <span class="scs-mono">${fmtPct(regime.pct_above_50, false, 1)}</span> · >200 SMA <span class="scs-mono">${fmtPct(regime.pct_above_200, false, 1)}</span>`
        : esc(regime?.posture || "Daily & weekly trend health");

    // KPI 2: Today's Sector Flow
    const topPumping = (Array.isArray(state.scan?.top_pumping) && state.scan.top_pumping.length
      ? state.scan.top_pumping
      : state.cachedTopPumping
    ).filter((b) => Number(b?.count) > 0);
    const topDumping = (Array.isArray(state.scan?.top_dumping) && state.scan.top_dumping.length
      ? state.scan.top_dumping
      : state.cachedTopDumping
    ).filter((b) => Number(b?.count) > 0);
    const { sectors, themes } = getDisplaySectorsAndThemes();
    const combinedGroups = [...sectors, ...themes];
    const sortedByFlow = [...combinedGroups].sort((a, b) => num(b.pump_dump_score, 0) - num(a.pump_dump_score, 0));

    const bestPump = topPumping[0] || (sortedByFlow[0] && num(sortedByFlow[0].pump_dump_score, 0) > 0 ? sortedByFlow[0] : null);
    const worstDump =
      topDumping[0] ||
      (sortedByFlow.length && num(sortedByFlow[sortedByFlow.length - 1].pump_dump_score, 0) < 0
        ? sortedByFlow[sortedByFlow.length - 1]
        : null);

    // KPI 3: Stage 1 Accumulation
    const c1b = num(stageCounts["1B"], 0);
    const c1a = num(stageCounts["1A"], 0);
    const c2a = num(stageCounts["2A"], 0);
    const scanned = num(state.scan?.universe_scanned, num(state.status?.cached_symbols, 0));

    elKpis.innerHTML = `
      <div class="scs-kpi">
        <div class="scs-kpi-label"><span>Market Regime</span></div>
        <div class="scs-kpi-val">
          <span class="scs-dot scs-dot-${rTone}"></span>
          <span class="scs-${rTone}">${esc(rLabel)}</span>
        </div>
        <div class="scs-kpi-meta">${rBenchHtml}</div>
        <div class="scs-kpi-sub">${breadthLine}</div>
      </div>

      <div class="scs-kpi">
        <div class="scs-kpi-label">
          <span>Today's Sector Flow</span>
          <button type="button" class="scs-link-btn scs-muted" data-action="jump-sectors">Radar →</button>
        </div>
        <div class="scs-kpi-val">
          ${
            bestPump
              ? `<button type="button" class="scs-link-btn scs-pos" data-action="jump-sectors">
                   <span class="scs-dot scs-dot-pos"></span>
                   ${esc(bestPump.name)} <span class="scs-mono">${fmtSigned(bestPump.pump_dump_score, 0)}</span>
                   <span class="scs-mono scs-muted" style="font-size:12px;font-weight:400;">(${fmtPct(bestPump.pct_advancing, false, 0)} up)</span>
                 </button>`
              : `<span class="scs-muted">Balanced rotation</span>`
          }
        </div>
        <div class="scs-kpi-meta">
          ${
            worstDump
              ? `<button type="button" class="scs-link-btn scs-neg" data-action="jump-sectors">
                   <span class="scs-dot scs-dot-neg"></span>
                   ${esc(worstDump.name)} <span class="scs-mono">${fmtSigned(worstDump.pump_dump_score, 0)}</span>
                   <span class="scs-mono scs-muted">(${fmtPct(worstDump.pct_advancing, false, 0)} up)</span>
                 </button>`
              : `<span class="scs-muted">No synchronized sector dump active</span>`
          }
        </div>
        <div class="scs-kpi-sub">${esc(regime?.posture || "Equal-weight breadth & narrative cohesion")}</div>
      </div>

      <div class="scs-kpi">
        <div class="scs-kpi-label"><span>Stage 1 Accumulation</span></div>
        <div class="scs-kpi-val">
          <button type="button" class="scs-link-btn scs-gold" data-action="quick-stage" data-stage="1B">
            <span class="scs-mono">${fmtInt(c1b)}</span> 1B Coiling
          </button>
        </div>
        <div class="scs-kpi-meta">
          <button type="button" class="scs-link-btn scs-text-2" data-action="quick-stage" data-stage="1A">
            <span class="scs-mono">${fmtInt(c1a)}</span> 1A Early Base
          </button>
          <span class="scs-muted">·</span>
          <button type="button" class="scs-link-btn scs-pos" data-action="quick-stage" data-stage="2A">
            <span class="scs-mono">${fmtInt(c2a)}</span> 2A Fresh Breakouts
          </button>
        </div>
        <div class="scs-kpi-sub scs-mono">${fmtInt(scanned)} symbols scanned</div>
      </div>
    `;
  }

  function renderNav() {
    if (!elNav) return;
    const sc = (state.scan?.market_regime || state.cachedRegime)?.stage_counts || {};
    const s1Count = num(sc["1"], num(sc["1A"], 0) + num(sc["1B"], 0));
    const s2Count = num(sc["2"], num(sc["2A"], 0) + num(sc["2B"], 0) + num(sc["2C"], 0));
    const { sectors, themes } = getDisplaySectorsAndThemes();
    const groupsCount = sectors.length + themes.length;
    const totalCount = num(state.scan?.universe_scanned, num(state.status?.cached_symbols, 0));

    const tabs = [
      { id: "stage1", label: "Stage 1 Bases", count: s1Count },
      { id: "sectors", label: "Sectors & Narratives", count: groupsCount },
      { id: "leaders", label: "Market Leaders", count: s2Count },
      { id: "all", label: "All Stages & Data", count: totalCount },
    ];

    elNav.innerHTML = `
      <div class="scs-tabs" role="tablist">
        ${tabs
          .map(
            (t) => `
          <button type="button" role="tab" aria-selected="${state.tab === t.id ? "true" : "false"}" class="scs-tab ${
              state.tab === t.id ? "active" : ""
            }" data-action="set-tab" data-tab="${t.id}">
            <span>${esc(t.label)}</span>
            ${t.count > 0 ? `<span class="scs-tab-count scs-mono">${fmtInt(t.count)}</span>` : ""}
          </button>
        `
          )
          .join("")}
      </div>
    `;
  }

  function renderBanner() {
    if (!elBanner) return;
    const job = state.status?.sync_job || {};
    const parts = [];

    if (state.initialSyncing) {
      parts.push(`
        <div class="scs-banner">
          <div class="scs-banner-left" style="flex-direction:column;align-items:stretch;">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="scs-dot scs-dot-gold"></span>
              <span>Loading live starter US equities &amp; sector baskets…</span>
            </div>
            <div class="scs-progress-track"><div class="scs-progress-indet"></div></div>
          </div>
        </div>
      `);
    } else if (job.running) {
      const done = num(job.completed, 0);
      const total = num(job.total, 0);
      const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 20;
      const waveStr = num(job.wave, 0) > 0 ? `Wave ${job.wave}/${job.total_waves || 3}` : "Syncing";
      parts.push(`
        <div class="scs-banner">
          <div class="scs-banner-left" style="flex-direction:column;align-items:stretch;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="scs-dot scs-dot-gold"></span>
                <strong>${esc(waveStr)}</strong>
                <span class="scs-text-2">${esc(job.message || `Fetching ${job.scope || "market"} data…`)}</span>
              </span>
              <span class="scs-mono scs-muted">${total > 0 ? `${fmtInt(done)} / ${fmtInt(total)} (${pct}%)` : "In progress…"}</span>
            </div>
            <div class="scs-progress-track"><div class="scs-progress-fill" style="width:${pct}%;"></div></div>
          </div>
          <button type="button" class="scs-btn" data-action="sync-stop">Stop</button>
        </div>
      `);
    }

    if (state.error) {
      parts.push(`
        <div class="scs-banner">
          <div class="scs-banner-left">
            <span class="scs-dot scs-dot-neg"></span>
            <span class="scs-neg">${esc(state.error)}</span>
          </div>
          <button type="button" class="scs-btn-ghost scs-btn" data-action="clear-banner">Dismiss</button>
        </div>
      `);
    } else if (state.notice) {
      parts.push(`
        <div class="scs-banner">
          <div class="scs-banner-left">
            <span class="scs-dot scs-dot-pos"></span>
            <span class="scs-text-2">${esc(state.notice)}</span>
          </div>
          <button type="button" class="scs-btn-ghost scs-btn" data-action="clear-banner">Dismiss</button>
        </div>
      `);
    }

    elBanner.innerHTML = parts.join("");
  }

  function renderSectorThemeSelect() {
    const { sectors, themes } = getDisplaySectorsAndThemes();
    const curVal =
      state.sectorFilter !== "all"
        ? `sector:${state.sectorFilter}`
        : state.themeFilter !== "all"
          ? `theme:${state.themeFilter}`
          : "all";

    const sectorOpts = sectors.length ? sectors.map((s) => s.name) : GICS_SECTORS;
    return `
      <select class="scs-select" data-filter="sector-theme" aria-label="Sector or Narrative">
        <option value="all" ${curVal === "all" ? "selected" : ""}>All Sectors &amp; Themes</option>
        <optgroup label="Sectors">
          ${sectorOpts
            .map((name) => `<option value="sector:${esc(name)}" ${curVal === `sector:${name}` ? "selected" : ""}>${esc(name)}</option>`)
            .join("")}
        </optgroup>
        ${
          themes.length
            ? `<optgroup label="Narratives / Themes">
                ${themes
                  .map((t) => `<option value="theme:${esc(t.name)}" ${curVal === `theme:${t.name}` ? "selected" : ""}>${esc(t.name)}</option>`)
                  .join("")}
              </optgroup>`
            : ""
        }
      </select>
    `;
  }

  function renderSortHeader(label, colKey, alignLeft = false) {
    const active = getActiveSort();
    const isAct = active.by === colKey;
    const arrow = isAct ? (active.dir === "asc" ? " ↑" : " ↓") : "";
    return `<th class="${alignLeft ? "scs-left " : ""}scs-sort-th ${isAct ? "scs-sort-active" : ""}" data-action="sort-col" data-col="${colKey}">${esc(label)}${arrow}</th>`;
  }

  function renderOfflineEmptyState() {
    const airplane = Boolean(state.status?.airplane_mode ?? state.scan?.airplane_mode);
    const cached = num(state.status?.cached_symbols, 0);
    if (airplane && cached === 0) {
      return `
        <div class="scs-empty">
          <h3 class="scs-empty-title">Airplane Mode is ON — Local Cache Empty</h3>
          <p class="scs-empty-copy">
            No cached US equity history is stored locally yet. Import a daily OHLCV CSV file to scan offline immediately, or disable Airplane Mode to load Starter Live equities.
          </p>
          <div class="scs-empty-actions">
            <button type="button" class="scs-btn scs-btn-primary" data-action="jump-csv">Import Local CSV</button>
            <button type="button" class="scs-btn" data-action="refresh">Check Status</button>
          </div>
        </div>
      `;
    }
    if (state.loading || state.initialSyncing) {
      return `
        <div class="scs-empty">
          <h3 class="scs-empty-title">Scanning Four-Stage Structure…</h3>
          <p class="scs-empty-copy">Computing moving average ribbons, Stage 1 base boxes, Wyckoff volume clues, and sector cohesion.</p>
        </div>
      `;
    }
    return `
      <div class="scs-empty">
        <h3 class="scs-empty-title">No symbols matched current filters</h3>
        <p class="scs-empty-copy">
          Try widening the sub-stage, lowering minimum score, clearing sector/event filters, or syncing additional US equities.
        </p>
        <div class="scs-empty-actions">
          <button type="button" class="scs-btn scs-btn-primary" data-action="reset-filters">Reset Filters</button>
          ${
            state.tab === "stage1" && state.stage1Sub !== "stage1_plus_2a"
              ? `<button type="button" class="scs-btn" data-action="set-stage1-sub" data-val="stage1_plus_2a">Include Fresh 2A</button>`
              : ""
          }
          <button type="button" class="scs-btn" data-action="set-tab" data-tab="all">View All Stages</button>
        </div>
      </div>
    `;
  }

  function renderStage1Tab() {
    const rows = Array.isArray(state.scan?.rows) ? state.scan.rows : [];
    const totalMatched = num(state.scan?.total_matched, rows.length);
    const hasCustomFilters =
      state.stage1Sub !== "1" ||
      state.eventFilter !== "all" ||
      state.sectorFilter !== "all" ||
      state.themeFilter !== "all" ||
      state.minPrice !== 5 ||
      state.minDollarVol !== 0 ||
      state.minScore !== 0 ||
      state.search.trim() !== "";

    const stageSegs = [
      { id: "1", label: "All Stage 1" },
      { id: "1B", label: "1B Coiling" },
      { id: "1A", label: "1A Base" },
      { id: "stage1_plus_2a", label: "+ Fresh 2A" },
    ];

    const eventOpts = [
      { id: "all", label: "All Clues" },
      { id: "spring", label: "Spring" },
      { id: "vdu", label: "Volume Dry-Up" },
      { id: "pocket_pivot", label: "Pocket Pivot" },
      { id: "vcp", label: "VCP" },
      { id: "weekly_aligned", label: "Weekly Aligned" },
      { id: "rs_leading", label: "RS Leading" },
    ];

    const filterHtml = `
      <div class="scs-filters">
        <div class="scs-filter-row">
          <div class="scs-seg-group" role="group" aria-label="Stage 1 sub-stage">
            ${stageSegs
              .map(
                (s) =>
                  `<button type="button" class="scs-seg ${state.stage1Sub === s.id ? "active" : ""}" data-action="set-stage1-sub" data-val="${s.id}">${esc(s.label)}</button>`
              )
              .join("")}
          </div>
          <select class="scs-select" data-filter="event" aria-label="Event filter">
            ${eventOpts.map((e) => `<option value="${e.id}" ${state.eventFilter === e.id ? "selected" : ""}>${esc(e.label)}</option>`).join("")}
          </select>
          ${renderSectorThemeSelect()}
        </div>
        <div class="scs-filter-row">
          <select class="scs-select scs-mono" data-filter="min-price" aria-label="Minimum price">
            <option value="0" ${state.minPrice === 0 ? "selected" : ""}>Price Any</option>
            <option value="5" ${state.minPrice === 5 ? "selected" : ""}>Price ≥ $5</option>
            <option value="10" ${state.minPrice === 10 ? "selected" : ""}>Price ≥ $10</option>
            <option value="20" ${state.minPrice === 20 ? "selected" : ""}>Price ≥ $20</option>
          </select>
          <select class="scs-select scs-mono" data-filter="min-dvol" aria-label="Minimum dollar volume">
            <option value="0" ${state.minDollarVol === 0 ? "selected" : ""}>$Vol Any</option>
            <option value="10000000" ${state.minDollarVol === 10000000 ? "selected" : ""}>$Vol ≥ $10M</option>
            <option value="20000000" ${state.minDollarVol === 20000000 ? "selected" : ""}>$Vol ≥ $20M</option>
            <option value="50000000" ${state.minDollarVol === 50000000 ? "selected" : ""}>$Vol ≥ $50M</option>
          </select>
          <select class="scs-select scs-mono" data-filter="min-score" aria-label="Minimum score">
            <option value="0" ${state.minScore === 0 ? "selected" : ""}>Score Any</option>
            <option value="55" ${state.minScore === 55 ? "selected" : ""}>Score ≥ 55</option>
            <option value="70" ${state.minScore === 70 ? "selected" : ""}>Score ≥ 70</option>
            <option value="85" ${state.minScore === 85 ? "selected" : ""}>Score ≥ 85</option>
          </select>
          <input type="text" id="scs-search" class="scs-input scs-input-search" placeholder="Search ticker or name…" value="${esc(state.search)}" />
          ${hasCustomFilters ? `<button type="button" class="scs-btn scs-btn-ghost" data-action="reset-filters">Reset</button>` : ""}
        </div>
      </div>
    `;

    const activeGroupBanner =
      state.sectorFilter !== "all" || state.themeFilter !== "all"
        ? `
          <div class="scs-active-filter-bar">
            <span>Filtered by <strong>${esc(state.sectorFilter !== "all" ? state.sectorFilter : state.themeFilter)}</strong></span>
            <button type="button" class="scs-link-btn scs-gold" data-action="clear-group-filter">Clear group filter</button>
          </div>
        `
        : "";

    if (!rows.length) {
      return `${filterHtml}${activeGroupBanner}${renderOfflineEmptyState()}`;
    }

    const rowsHtml = rows
      .map((r) => {
        const sTone = stageTone(r.substage, r.stage);
        const shortSt = stageShortLabel(r.substage, r.stage_label);
        const chgTone = num(r.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
        const scoreVal = num(r.stage1_score, 0);
        const scoreTone = scoreVal >= 80 ? "scs-gold" : scoreVal >= 65 ? "scs-pos" : "scs-text";
        const ud50 = num(r.ud_vol_50);
        const udTone = ud50 === null ? "scs-muted" : ud50 >= 1.15 ? "scs-pos" : ud50 <= 0.85 ? "scs-neg" : "scs-text-2";
        const events = Array.isArray(r.events) ? r.events.slice(0, 4) : [];
        const mrs = num(r.mansfield_rs);
        const mrsTone = mrs === null ? "scs-muted" : mrs >= 0 ? "scs-pos" : "scs-neg";
        const selected = state.drawerOpen && normSymbol(state.drawerSymbol) === normSymbol(r.symbol);
        const firstTheme = Array.isArray(r.themes) && r.themes.length ? r.themes[0] : "";
        const subSector = [r.sector, firstTheme].filter(Boolean).join(" · ");
        const confTag = r.stage_confidence === "emerging_50d" ? "50D" : r.stage_confidence === "intraday_only" ? "INTRA" : "";
        const boxPct = num(r.box_pos) !== null ? `${Math.round(num(r.box_pos) * 100)}%` : "—";
        const tightStr = num(r.ribbon_tightness_atr) !== null ? `${num(r.ribbon_tightness_atr).toFixed(2)} ATR` : "—";

        return `
          <tr class="${selected ? "scs-row-selected" : ""}" data-action="open-dossier" data-symbol="${esc(r.symbol)}">
            <td class="scs-left">
              <div class="scs-sym-cell">
                <div class="scs-sym-top">
                  <span class="scs-sym-code scs-mono">${esc(r.symbol)}</span>
                  <span class="scs-sym-name" title="${esc(r.name || "")}">${esc(r.name || "")}</span>
                  ${confTag ? `<span class="scs-mono scs-muted" style="font-size:10px;">${confTag}</span>` : ""}
                </div>
                <div class="scs-sym-sub" title="${esc(subSector)}">${esc(subSector || "US Equity")}</div>
              </div>
            </td>
            <td class="scs-left">
              <div class="scs-cell-stack scs-left">
                <span class="scs-stage-inline scs-${sTone}">
                  <span class="scs-dot scs-dot-${sTone}"></span>
                  <span class="scs-mono">${esc(r.substage || `S${r.stage ?? ""}`)}</span>
                  <span class="scs-text-2" style="font-weight:400;">${esc(shortSt)}</span>
                </span>
                <span class="scs-cell-sub scs-mono">${r.weekly_substage ? `W:${esc(r.weekly_substage)}` : ""}${r.weekly_aligned ? " · Aligned" : ""}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono ${scoreTone}" style="font-weight:600;">${scoreVal} <span style="font-weight:500;">${esc(r.grade || "")}</span></span>
                <div class="scs-score-bar"><div class="scs-score-bar-fill" style="width:${Math.max(0, Math.min(100, scoreVal))}%;"></div></div>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${fmtPrice(r.close)} <span class="${chgTone}">${fmtPct(r.change_1d_pct)}</span></span>
                <span class="scs-cell-sub scs-mono">RVOL ${fmtRvol(r.rvol_20d)}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${fmtPct(r.dist_200_pct, true, 1)}</span>
                <span class="scs-cell-sub scs-mono">Slope ${fmtPct(r.slope_200_pct, true, 2)}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">D ${fmtPct(r.base_depth_pct, false, 1)} · Box ${boxPct}</span>
                <span class="scs-cell-sub scs-mono">${tightStr}${num(r.base_age_bars) !== null ? ` · ${Math.round(r.base_age_bars)}${state.timeframe === "1W" ? "w" : "d"}` : ""}</span>
              </div>
            </td>
            <td class="scs-left">
              <div class="scs-cell-stack scs-left">
                <span class="scs-mono ${udTone}">UD50 ${ud50 !== null ? ud50.toFixed(2) : "—"}</span>
                <span class="scs-events-inline scs-mono">${events.length ? esc(events.join(" · ")) : "—"}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono ${mrsTone}">${fmtSigned(mrs, 2)}</span>
                <span class="scs-cell-sub scs-mono">Rank ${num(r.rs_rank) !== null ? Math.round(r.rs_rank) : "—"}${r.rs_leading ? " · Lead" : ""}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono scs-pos">${fmtPrice(r.pivot_price)}</span>
                <span class="scs-cell-sub scs-mono scs-neg">${fmtPrice(r.stop_price)} (${fmtPct(r.stop_dist_pct !== null && r.stop_dist_pct !== undefined ? -Math.abs(num(r.stop_dist_pct, 0)) : null, true, 1)})</span>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    return `
      ${filterHtml}
      ${activeGroupBanner}
      <div class="scs-table-wrap">
        <table class="scs-table">
          <thead>
            <tr>
              <th class="scs-left">Ticker</th>
              <th class="scs-left">Stage</th>
              ${renderSortHeader("Score", "stage1_score")}
              ${renderSortHeader("1D % / RVOL", "change_1d_pct")}
              ${renderSortHeader("vs 200 SMA", "dist_200_pct")}
              ${renderSortHeader("Base Box", "ribbon_tightness_atr")}
              <th class="scs-left">Volume Clues</th>
              ${renderSortHeader("RS", "rs_rank")}
              <th>Pivot / Stop</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="scs-table-foot">
        <span class="scs-mono">Showing ${fmtInt(rows.length)} of ${fmtInt(totalMatched)} matched · Click any row for chart &amp; 5-pillar dossier</span>
        ${
          rows.length < totalMatched
            ? `<button type="button" class="scs-btn" data-action="load-more">Load More</button>`
            : ""
        }
      </div>
    `;
  }

  function renderMoverCard(g) {
    const tone = pumpTone(g.pump_dump_score, g.state);
    const pdScore = num(g.pump_dump_score, 0);
    const cohesion = Math.max(0, Math.min(100, num(g.cohesion_score, 0)));
    const ewTone = num(g.equal_weight_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
    const leaders = Array.isArray(g.top_leaders) ? g.top_leaders.slice(0, 3) : [];
    const top1Pct = num(g.top1_contrib_share) !== null ? `${Math.round(num(g.top1_contrib_share) * 100)}%` : "";

    return `
      <div class="scs-mover-item">
        <div class="scs-mover-top">
          <button type="button" class="scs-link-btn scs-mover-name" data-action="filter-by-group" data-kind="${esc(g.kind || "sector")}" data-name="${esc(g.name)}">
            <span class="scs-dot scs-dot-${tone}"></span>
            <span>${esc(g.name)}</span>
            ${g.etf ? `<span class="scs-mono scs-muted" style="font-size:11px;font-weight:400;">${esc(g.etf)}</span>` : ""}
          </button>
          <span class="scs-mono scs-${tone}" style="font-size:12px;font-weight:600;">
            ${esc(pumpShortState(g.state, pdScore))} ${fmtSigned(pdScore, 0)}
          </span>
        </div>
        <div class="scs-mover-metrics scs-mono">
          <span class="scs-cohesion-wrap">
            <span>Cohesion ${Math.round(cohesion)}</span>
            <span class="scs-cohesion-bar"><span class="scs-cohesion-fill" style="display:block;width:${cohesion}%;background:var(--scs-${tone});"></span></span>
          </span>
          <span>${fmtPct(g.pct_advancing, false, 0)} up</span>
          <span class="${ewTone}">EW ${fmtPct(g.equal_weight_1d_pct)}</span>
          <span>RVOL ${fmtRvol(g.theme_rvol)}</span>
        </div>
        ${
          g.single_name_skew
            ? `<div class="scs-skew-note">Single-name skew detected${top1Pct ? ` · Top constituent accounts for ${top1Pct} of move` : ""}</div>`
            : ""
        }
        ${
          leaders.length
            ? `<div class="scs-mover-leaders">
                <span>Leaders:</span>
                ${leaders
                  .map((l) => {
                    const lt = num(l.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
                    return `<button type="button" class="scs-leader-btn" data-action="open-dossier" data-symbol="${esc(l.symbol)}"><strong>${esc(l.symbol)}</strong> <span class="${lt}">${fmtPct(l.change_1d_pct, true, 1)}</span></button>`;
                  })
                  .join("")}
              </div>`
            : ""
        }
      </div>
    `;
  }

  function renderSectorSortHeader(label, colKey, alignLeft = false) {
    const isAct = state.sectorSortBy === colKey;
    const arrow = isAct ? (state.sectorSortDir === "asc" ? " ↑" : " ↓") : "";
    return `<th class="${alignLeft ? "scs-left " : ""}scs-sort-th ${isAct ? "scs-sort-active" : ""}" data-action="sort-sector" data-col="${colKey}">${esc(label)}${arrow}</th>`;
  }

  function renderSectorsTab() {
    const activeItems = getActiveSectorItems();
    const sorted = sortSectorItems(activeItems);
    const { sectors, themes } = getDisplaySectorsAndThemes();

    const rawPumping =
      Array.isArray(state.scan?.top_pumping) && state.scan.top_pumping.length
        ? state.scan.top_pumping
        : state.cachedTopPumping;
    const rawDumping =
      Array.isArray(state.scan?.top_dumping) && state.scan.top_dumping.length
        ? state.scan.top_dumping
        : state.cachedTopDumping;

    const filterByView = (list) => {
      const populated = (Array.isArray(list) ? list : []).filter((b) => Number(b?.count) > 0);
      if (state.sectorView === "sectors") return populated.filter((g) => (g.kind || "sector") === "sector");
      if (state.sectorView === "themes") return populated.filter((g) => g.kind === "theme");
      return populated;
    };

    const filteredPump = filterByView(rawPumping);
    const filteredDump = filterByView(rawDumping);

    const pumpingSource = filteredPump.length
      ? filteredPump
      : [...activeItems].filter((g) => num(g.pump_dump_score, 0) > 0).sort((a, b) => num(b.pump_dump_score, 0) - num(a.pump_dump_score, 0)).slice(0, 3);

    const dumpingSource = filteredDump.length
      ? filteredDump
      : [...activeItems].filter((g) => num(g.pump_dump_score, 0) < 0).sort((a, b) => num(a.pump_dump_score, 0) - num(b.pump_dump_score, 0)).slice(0, 3);

    const selectedGroup = state.selectedGroupId ? activeItems.find((g) => g.id === state.selectedGroupId) : null;

    const viewSwitch = `
      <div class="scs-filters">
        <div class="scs-seg-group" role="group" aria-label="Sector view">
          <button type="button" class="scs-seg ${state.sectorView === "all" ? "active" : ""}" data-action="set-sector-view" data-val="all">All (${sectors.length + themes.length})</button>
          <button type="button" class="scs-seg ${state.sectorView === "sectors" ? "active" : ""}" data-action="set-sector-view" data-val="sectors">11 Sectors (${sectors.length})</button>
          <button type="button" class="scs-seg ${state.sectorView === "themes" ? "active" : ""}" data-action="set-sector-view" data-val="themes">22 Narratives (${themes.length})</button>
        </div>
        <span class="scs-section-sub">Click any RRG node or table row to drill into Stage 1 setups</span>
      </div>
    `;

    if (!activeItems.length) {
      return `${viewSwitch}${renderOfflineEmptyState()}`;
    }

    const tableRows = sorted
      .map((g) => {
        const pd = num(g.pump_dump_score, 0);
        const pTone = pumpTone(pd, g.state);
        const qTone = rrgTone(g.rrg_quadrant);
        const ewTone = num(g.equal_weight_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
        const coh = Math.max(0, Math.min(100, num(g.cohesion_score, 0)));
        const magPct = Math.min(50, Math.abs(pd) / 2);
        const fillLeft = pd >= 0 ? 50 : 50 - magPct;
        const leaders = Array.isArray(g.top_leaders) ? g.top_leaders.slice(0, 3) : [];
        const isSel = state.selectedGroupId === g.id;

        return `
          <tr class="${isSel ? "scs-row-selected" : ""}" data-action="filter-by-group" data-kind="${esc(g.kind || "sector")}" data-name="${esc(g.name)}">
            <td class="scs-left">
              <div class="scs-cell-stack scs-left">
                <span style="font-weight:600;">${esc(g.name)} ${g.etf ? `<span class="scs-mono scs-muted" style="font-weight:400;">${esc(g.etf)}</span>` : ""}</span>
                <span class="scs-cell-sub">${g.kind === "theme" ? "Narrative" : "Sector"} · <span class="scs-mono">${fmtInt(g.count)}</span> stocks${g.single_name_skew ? ` · <span class="scs-gold">Skew</span>` : ""}</span>
              </div>
            </td>
            <td class="scs-left">
              <span class="scs-stage-inline scs-${pTone}">
                <span class="scs-dot scs-dot-${pTone}"></span>
                <span class="scs-mono">${esc(pumpShortState(g.state, pd))}</span>
              </span>
            </td>
            <td>
              <div class="scs-gauge-wrap">
                <span class="scs-mono scs-${pTone}" style="font-weight:600;">${fmtSigned(pd, 0)}</span>
                <span class="scs-bi-track">
                  <span class="scs-bi-mid"></span>
                  <span class="scs-bi-fill" style="left:${fillLeft}%;width:${magPct}%;background:var(--scs-${pTone});"></span>
                </span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${Math.round(coh)}</span>
                <div class="scs-score-bar"><div class="scs-score-bar-fill" style="width:${coh}%;background:var(--scs-${pTone});"></div></div>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono ${ewTone}">${fmtPct(g.equal_weight_1d_pct)}</span>
                <span class="scs-cell-sub scs-mono">Med ${fmtPct(g.median_1d_pct, true, 1)} · 20D ${fmtPct(g.change_20d_pct, true, 1)}</span>
              </div>
            </td>
            <td class="scs-mono">${fmtPct(g.pct_advancing, false, 0)}</td>
            <td class="scs-mono">${fmtRvol(g.theme_rvol)}</td>
            <td class="scs-left">
              <div class="scs-cell-stack scs-left">
                <span class="scs-${qTone}" style="font-weight:500;">${esc(g.rrg_quadrant || "—")}</span>
                <span class="scs-cell-sub scs-mono">${num(g.rrg_x) !== null ? num(g.rrg_x).toFixed(1) : "—"} / ${num(g.rrg_y) !== null ? num(g.rrg_y).toFixed(1) : "—"}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono scs-gold">${fmtPct(g.stage_1b_2a_pct, false, 1)}</span>
                <span class="scs-cell-sub scs-mono">${fmtInt(g.stage_1b_count)}·1B / ${fmtInt(g.stage_2a_count)}·2A</span>
              </div>
            </td>
            <td class="scs-left">
              <div class="scs-mover-leaders">
                ${
                  leaders.length
                    ? leaders
                        .map((l) => {
                          const lt = num(l.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
                          return `<button type="button" class="scs-leader-btn" data-action="open-dossier" data-symbol="${esc(l.symbol)}"><strong>${esc(l.symbol)}</strong> <span class="${lt}">${fmtPct(l.change_1d_pct, true, 1)}</span></button>`;
                        })
                        .join("")
                    : `<span class="scs-muted">—</span>`
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    return `
      ${viewSwitch}
      <div class="scs-sector-hero">
        <div class="scs-rrg-box">
          <div class="scs-section-head">
            <h2 class="scs-section-title">Relative Rotation Map (RRG vs SPY)</h2>
            <span class="scs-section-sub">5-step trail · Hover or click any node</span>
          </div>
          <div class="scs-canvas-frame">
            <canvas id="scs-rrg-canvas" class="scs-rrg-canvas"></canvas>
          </div>
          ${
            selectedGroup
              ? `<div class="scs-rrg-selected-bar">
                  <span>
                    <strong>${esc(selectedGroup.name)}</strong>
                    <span class="scs-mono scs-muted"> · ${esc(selectedGroup.rrg_quadrant || "")} · EW ${fmtPct(selectedGroup.equal_weight_1d_pct)} · ${fmtInt(selectedGroup.stage_1b_count)} 1B / ${fmtInt(selectedGroup.stage_2a_count)} 2A</span>
                  </span>
                  <button type="button" class="scs-btn scs-btn-primary" data-action="filter-by-group" data-kind="${esc(selectedGroup.kind || "sector")}" data-name="${esc(selectedGroup.name)}">Filter Stage 1 Bases →</button>
                </div>`
              : `<div class="scs-rrg-selected-bar"><span class="scs-muted">Top-right Leading · Top-left Improving · Bottom-right Weakening · Bottom-left Lagging</span></div>`
          }
        </div>

        <div class="scs-movers-col">
          <div class="scs-mover-group">
            <div class="scs-section-head">
              <h2 class="scs-section-title scs-pos">Pumping Altogether</h2>
              <span class="scs-section-sub">High breadth + cohesion</span>
            </div>
            <div class="scs-mover-list">
              ${
                pumpingSource.length
                  ? pumpingSource.slice(0, 3).map(renderMoverCard).join("")
                  : `<div class="scs-mover-item scs-muted" style="font-size:12px;">No synchronized sector pump active today.</div>`
              }
            </div>
          </div>

          <div class="scs-mover-group">
            <div class="scs-section-head">
              <h2 class="scs-section-title scs-neg">Dumping Altogether</h2>
              <span class="scs-section-sub">Broad synchronized pressure</span>
            </div>
            <div class="scs-mover-list">
              ${
                dumpingSource.length
                  ? dumpingSource.slice(0, 3).map(renderMoverCard).join("")
                  : `<div class="scs-mover-item scs-muted" style="font-size:12px;">No synchronized sector dump active today.</div>`
              }
            </div>
          </div>
        </div>
      </div>

      <div class="scs-table-wrap" style="margin-top:10px;">
        <table class="scs-table">
          <thead>
            <tr>
              ${renderSectorSortHeader("Sector / Narrative", "name", true)}
              ${renderSectorSortHeader("State", "state", true)}
              ${renderSectorSortHeader("Pump/Dump", "pump_dump_score")}
              ${renderSectorSortHeader("Cohesion", "cohesion_score")}
              ${renderSectorSortHeader("EW / Med 1D%", "equal_weight_1d_pct")}
              ${renderSectorSortHeader("% Up", "pct_advancing")}
              ${renderSectorSortHeader("RVOL", "theme_rvol")}
              ${renderSectorSortHeader("RRG", "rrg_quadrant", true)}
              ${renderSectorSortHeader("1B+2A %", "stage_1b_2a_pct")}
              <th class="scs-left">Top Leaders</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    `;
  }

  function renderLeadersTab() {
    let rows = Array.isArray(state.scan?.rows) ? [...state.scan.rows] : [];
    if (state.leadersMode === "2ab" && !state.leadersInclude2C) {
      rows = rows.filter((r) => String(r.substage || "").toUpperCase() !== "2C");
    }
    if (state.leadersEarlyOnly) {
      rows = rows.filter((r) => {
        const d = num(r.dist_200_pct, 999);
        const sl = num(r.slope_200_pct, -1);
        return d >= 0 && d <= 15 && sl >= 0;
      });
    }

    const filterHtml = `
      <div class="scs-filters">
        <div class="scs-filter-row">
          <div class="scs-seg-group" role="group" aria-label="Leader sub-stage">
            <button type="button" class="scs-seg ${state.leadersMode === "2ab" ? "active" : ""}" data-action="set-leaders-mode" data-val="2ab">2A + 2B Leaders</button>
            <button type="button" class="scs-seg ${state.leadersMode === "2A" ? "active" : ""}" data-action="set-leaders-mode" data-val="2A">2A Fresh Breakouts</button>
            <button type="button" class="scs-seg ${state.leadersMode === "2B" ? "active" : ""}" data-action="set-leaders-mode" data-val="2B">2B Advancing</button>
          </div>
          <label class="scs-check-label">
            <input type="checkbox" data-filter="leaders-2c" ${state.leadersInclude2C ? "checked" : ""} />
            <span>Include 2C Extended</span>
          </label>
          <label class="scs-check-label">
            <input type="checkbox" data-filter="leaders-early" ${state.leadersEarlyOnly ? "checked" : ""} />
            <span>Early 0–15% &gt; 200 SMA</span>
          </label>
          <label class="scs-check-label">
            <input type="checkbox" data-filter="leaders-rs" ${state.leadersRsOnly ? "checked" : ""} />
            <span>RS Leading</span>
          </label>
        </div>
        <div class="scs-filter-row">
          ${renderSectorThemeSelect()}
          <input type="text" id="scs-search" class="scs-input scs-input-search" placeholder="Search leaders…" value="${esc(state.search)}" />
        </div>
      </div>
    `;

    if (!rows.length) {
      return `${filterHtml}${renderOfflineEmptyState()}`;
    }

    const bodyRows = rows
      .map((r) => {
        const sTone = stageTone(r.substage, r.stage);
        const chgTone = num(r.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
        const chg20Tone = num(r.change_20d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
        const mrs = num(r.mansfield_rs);
        const mrsTone = mrs === null ? "scs-muted" : mrs >= 0 ? "scs-pos" : "scs-neg";
        const secPd = num(r.sector_pump_dump);
        const secTone = pumpTone(secPd, "");
        const events = Array.isArray(r.events) ? r.events.slice(0, 4) : [];
        const selected = state.drawerOpen && normSymbol(state.drawerSymbol) === normSymbol(r.symbol);

        return `
          <tr class="${selected ? "scs-row-selected" : ""}" data-action="open-dossier" data-symbol="${esc(r.symbol)}">
            <td class="scs-left">
              <div class="scs-sym-cell">
                <div class="scs-sym-top">
                  <span class="scs-sym-code scs-mono">${esc(r.symbol)}</span>
                  <span class="scs-sym-name">${esc(r.name || "")}</span>
                </div>
                <div class="scs-sym-sub">${esc(r.sector || "US Equity")}</div>
              </div>
            </td>
            <td class="scs-left">
              <div class="scs-cell-stack scs-left">
                <span class="scs-stage-inline scs-${sTone}">
                  <span class="scs-dot scs-dot-${sTone}"></span>
                  <span class="scs-mono">${esc(r.substage || `S${r.stage ?? ""}`)}</span>
                  <span class="scs-text-2" style="font-weight:400;">${esc(stageShortLabel(r.substage, r.stage_label))}</span>
                </span>
                <span class="scs-cell-sub scs-mono">${r.weekly_substage ? `W:${esc(r.weekly_substage)}` : ""}${r.weekly_aligned ? " · Aligned" : ""}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono scs-pos" style="font-weight:600;">RS ${num(r.rs_rank) !== null ? Math.round(r.rs_rank) : "—"}</span>
                <span class="scs-cell-sub scs-mono ${mrsTone}">Mansfield ${fmtSigned(mrs, 2)}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${fmtPrice(r.close)} <span class="${chgTone}">${fmtPct(r.change_1d_pct)}</span></span>
                <span class="scs-cell-sub scs-mono ${chg20Tone}">20D ${fmtPct(r.change_20d_pct, true, 1)}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${fmtPct(r.dist_200_pct, true, 1)}</span>
                <span class="scs-cell-sub scs-mono">Slope ${fmtPct(r.slope_200_pct, true, 2)}</span>
              </div>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono">${fmtRvol(r.rvol_20d)}</span>
                <span class="scs-cell-sub scs-mono">${fmtCompactUsd(r.dollar_vol_20d)}</span>
              </div>
            </td>
            <td class="scs-left">
              <span class="scs-events-inline scs-mono">${events.length ? esc(events.join(" · ")) : "—"}</span>
            </td>
            <td>
              <div class="scs-cell-stack">
                <span class="scs-mono scs-${secTone}">${secPd !== null ? fmtSigned(secPd, 0) : "—"}</span>
                <span class="scs-cell-sub">${esc(r.sector_rrg || "—")}</span>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    return `
      ${filterHtml}
      <div class="scs-table-wrap">
        <table class="scs-table">
          <thead>
            <tr>
              <th class="scs-left">Ticker</th>
              <th class="scs-left">Stage</th>
              ${renderSortHeader("RS Rank", "rs_rank")}
              ${renderSortHeader("1D % / 20D %", "change_1d_pct")}
              ${renderSortHeader("vs 200 SMA", "dist_200_pct")}
              ${renderSortHeader("RVOL / $Vol", "rvol_20d")}
              <th class="scs-left">Signals</th>
              <th>Sector Flow</th>
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
      <div class="scs-table-foot">
        <span class="scs-mono">Showing ${fmtInt(rows.length)} Stage 2 leaders · Click any row for chart &amp; structural dossier</span>
      </div>
    `;
  }

  function renderAllDataTab() {
    const sc = (state.scan?.market_regime || state.cachedRegime)?.stage_counts || {};
    const c1 = num(sc["1"], num(sc["1A"], 0) + num(sc["1B"], 0));
    const c2 = num(sc["2"], num(sc["2A"], 0) + num(sc["2B"], 0) + num(sc["2C"], 0));
    const c3 = num(sc["3"], 0);
    const c4 = num(sc["4"], 0);
    const totalStages = Math.max(1, c1 + c2 + c3 + c4);
    const p1 = (c1 / totalStages) * 100;
    const p2 = (c2 / totalStages) * 100;
    const p3 = (c3 / totalStages) * 100;
    const p4 = (c4 / totalStages) * 100;

    const rows = Array.isArray(state.scan?.rows) ? state.scan.rows : [];
    const totalMatched = num(state.scan?.total_matched, rows.length);

    const st = state.status || {};
    const job = st.sync_job || {};
    const airplane = Boolean(st.airplane_mode ?? state.scan?.airplane_mode);
    const wave = num(job.wave, 0);
    const cachedSyms = num(st.cached_symbols, 0);
    const taxSyms = num(st.taxonomy_symbols, 5600);
    const providers = st.providers || {};

    const stageTabs = [
      { id: "all", label: "All Stages" },
      { id: "1", label: "Stage 1 Base" },
      { id: "2", label: "Stage 2 Advance" },
      { id: "3", label: "Stage 3 Top" },
      { id: "4", label: "Stage 4 Decline" },
    ];

    const tableRows = rows
      .map((r) => {
        const sTone = stageTone(r.substage, r.stage);
        const chgTone = num(r.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
        const selected = state.drawerOpen && normSymbol(state.drawerSymbol) === normSymbol(r.symbol);
        return `
          <tr class="${selected ? "scs-row-selected" : ""}" data-action="open-dossier" data-symbol="${esc(r.symbol)}">
            <td class="scs-left">
              <div class="scs-sym-cell">
                <div class="scs-sym-top">
                  <span class="scs-sym-code scs-mono">${esc(r.symbol)}</span>
                  <span class="scs-sym-name">${esc(r.name || "")}</span>
                </div>
                <div class="scs-sym-sub">${esc(r.sector || "US Equity")}</div>
              </div>
            </td>
            <td class="scs-left">
              <span class="scs-stage-inline scs-${sTone}">
                <span class="scs-dot scs-dot-${sTone}"></span>
                <span class="scs-mono">${esc(r.substage || `S${r.stage ?? ""}`)}</span>
                <span class="scs-text-2" style="font-weight:400;">${esc(stageShortLabel(r.substage, r.stage_label))}</span>
              </span>
            </td>
            <td class="scs-mono">${num(r.stage1_score, 0)} ${esc(r.grade || "")}</td>
            <td class="scs-mono">${fmtPrice(r.close)} <span class="${chgTone}">${fmtPct(r.change_1d_pct)}</span></td>
            <td class="scs-mono">${fmtPct(r.dist_200_pct, true, 1)}</td>
            <td class="scs-mono">${num(r.rs_rank) !== null ? Math.round(r.rs_rank) : "—"}</td>
            <td class="scs-mono">${fmtRvol(r.rvol_20d)}</td>
            <td class="scs-mono">${fmtCompactUsd(r.dollar_vol_20d)}</td>
          </tr>
        `;
      })
      .join("");

    return `
      <div class="scs-dist-section">
        <div class="scs-section-head">
          <h2 class="scs-section-title">Four-Stage Market Distribution</h2>
          <span class="scs-section-sub scs-mono">${fmtInt(c1 + c2 + c3 + c4)} classified symbols</span>
        </div>
        <div class="scs-dist-bar">
          <div class="scs-dist-seg scs-dist-s1" style="width:${p1.toFixed(2)}%;" title="Stage 1 Basing" data-action="set-all-stage" data-val="1"></div>
          <div class="scs-dist-seg scs-dist-s2" style="width:${p2.toFixed(2)}%;" title="Stage 2 Advancing" data-action="set-all-stage" data-val="2"></div>
          <div class="scs-dist-seg scs-dist-s3" style="width:${p3.toFixed(2)}%;" title="Stage 3 Topping" data-action="set-all-stage" data-val="3"></div>
          <div class="scs-dist-seg scs-dist-s4" style="width:${p4.toFixed(2)}%;" title="Stage 4 Declining" data-action="set-all-stage" data-val="4"></div>
        </div>
        <div class="scs-dist-legend">
          <button type="button" class="scs-dist-item" data-action="set-all-stage" data-val="1">
            <span class="scs-dist-name"><span class="scs-dot scs-dot-gold"></span>Stage 1 Basing</span>
            <span class="scs-dist-val scs-mono">${fmtInt(c1)} <span class="scs-muted" style="font-weight:400;">(${p1.toFixed(1)}%)</span></span>
            <span class="scs-dist-sub scs-mono">1A ${fmtInt(sc["1A"])} · 1B ${fmtInt(sc["1B"])}</span>
          </button>
          <button type="button" class="scs-dist-item" data-action="set-all-stage" data-val="2">
            <span class="scs-dist-name"><span class="scs-dot scs-dot-pos"></span>Stage 2 Advancing</span>
            <span class="scs-dist-val scs-mono">${fmtInt(c2)} <span class="scs-muted" style="font-weight:400;">(${p2.toFixed(1)}%)</span></span>
            <span class="scs-dist-sub scs-mono">2A ${fmtInt(sc["2A"])} · 2B ${fmtInt(sc["2B"])} · 2C ${fmtInt(sc["2C"])}</span>
          </button>
          <button type="button" class="scs-dist-item" data-action="set-all-stage" data-val="3">
            <span class="scs-dist-name"><span class="scs-dot scs-dot-blue"></span>Stage 3 Topping</span>
            <span class="scs-dist-val scs-mono">${fmtInt(c3)} <span class="scs-muted" style="font-weight:400;">(${p3.toFixed(1)}%)</span></span>
            <span class="scs-dist-sub scs-mono">Distribution &amp; rollover</span>
          </button>
          <button type="button" class="scs-dist-item" data-action="set-all-stage" data-val="4">
            <span class="scs-dist-name"><span class="scs-dot scs-dot-neg"></span>Stage 4 Declining</span>
            <span class="scs-dist-val scs-mono">${fmtInt(c4)} <span class="scs-muted" style="font-weight:400;">(${p4.toFixed(1)}%)</span></span>
            <span class="scs-dist-sub scs-mono">Below falling 200 SMA</span>
          </button>
        </div>
      </div>

      <div class="scs-filters">
        <div class="scs-filter-row">
          <div class="scs-seg-group">
            ${stageTabs
              .map(
                (t) =>
                  `<button type="button" class="scs-seg ${state.allStageFilter === t.id ? "active" : ""}" data-action="set-all-stage" data-val="${t.id}">${esc(t.label)}</button>`
              )
              .join("")}
          </div>
          ${renderSectorThemeSelect()}
        </div>
        <div class="scs-filter-row">
          <select class="scs-select scs-mono" data-filter="min-price" aria-label="Minimum price">
            <option value="0" ${state.minPrice === 0 ? "selected" : ""}>Price Any</option>
            <option value="5" ${state.minPrice === 5 ? "selected" : ""}>Price ≥ $5</option>
            <option value="10" ${state.minPrice === 10 ? "selected" : ""}>Price ≥ $10</option>
          </select>
          <input type="text" id="scs-search" class="scs-input scs-input-search" placeholder="Search universe…" value="${esc(state.search)}" />
        </div>
      </div>

      ${
        state.sectorFilter !== "all" || state.themeFilter !== "all"
          ? `<div class="scs-active-filter-bar">
               <span>Filtered by <strong>${esc(state.sectorFilter !== "all" ? state.sectorFilter : state.themeFilter)}</strong></span>
               <button type="button" class="scs-link-btn scs-gold" data-action="clear-group-filter">Clear group filter</button>
             </div>`
          : ""
      }

      ${
        rows.length
          ? `
            <div class="scs-table-wrap">
              <table class="scs-table">
                <thead>
                  <tr>
                    <th class="scs-left">Ticker</th>
                    <th class="scs-left">Stage</th>
                    ${renderSortHeader("S1 Score", "stage1_score")}
                    ${renderSortHeader("1D %", "change_1d_pct")}
                    ${renderSortHeader("vs 200 SMA", "dist_200_pct")}
                    ${renderSortHeader("RS Rank", "rs_rank")}
                    ${renderSortHeader("RVOL", "rvol_20d")}
                    ${renderSortHeader("$Vol 20D", "dollar_vol_20d")}
                  </tr>
                </thead>
                <tbody>${tableRows}</tbody>
              </table>
            </div>
            <div class="scs-table-foot">
              <span class="scs-mono">Showing ${fmtInt(rows.length)} of ${fmtInt(totalMatched)} symbols</span>
              ${rows.length < totalMatched ? `<button type="button" class="scs-btn" data-action="load-more">Load More</button>` : ""}
            </div>
          `
          : renderOfflineEmptyState()
      }

      <section class="scs-data-panel" id="scs-data-panel">
        <div class="scs-section-head">
          <h2 class="scs-section-title">Whole-Market Data, Progressive Sync &amp; Offline CSV</h2>
          <span class="scs-section-sub scs-mono">${fmtInt(cachedSyms)} / ${fmtInt(taxSyms)} cached · ${esc(st.tier_label || "Starter Live")}</span>
        </div>

        <div class="scs-data-grid">
          <div class="scs-data-col">
            <div class="scs-section-title" style="font-size:12px;">Sync Waves &amp; Connected Feeds</div>
            <div class="scs-waves">
              <div class="scs-wave-step ${job.running && wave === 1 ? "active" : cachedSyms >= 150 ? "done" : ""}">
                <strong>Wave 1 / 3</strong>
                <span>Sector ETFs &amp; Top 180</span>
              </div>
              <div class="scs-wave-step ${job.running && wave === 2 ? "active" : cachedSyms >= 1200 ? "done" : ""}">
                <strong>Wave 2 / 3</strong>
                <span>Top 1,500 Liquid</span>
              </div>
              <div class="scs-wave-step ${job.running && wave === 3 ? "active" : cachedSyms >= 4000 ? "done" : ""}">
                <strong>Wave 3 / 3</strong>
                <span>Full 5,500+ US Market</span>
              </div>
            </div>

            <div class="scs-provider-row">
              ${PROVIDER_LIST.map(
                (p) => `
                  <span class="scs-provider-item">
                    <span class="scs-dot ${providers[p.key] ? "scs-dot-pos" : "scs-dot-muted"}"></span>
                    <span class="${providers[p.key] ? "" : "scs-muted"}">${esc(p.label)}</span>
                  </span>
                `
              ).join("")}
            </div>

            <div class="scs-sync-actions">
              <button type="button" class="scs-btn" data-action="sync-scope" data-scope="zero_key" ${airplane || job.running ? "disabled" : ""}>Sync Starter Live</button>
              <button type="button" class="scs-btn" data-action="sync-scope" data-scope="wave1" ${airplane || job.running ? "disabled" : ""}>Sync Wave 1 (2s)</button>
              <button type="button" class="scs-btn" data-action="sync-scope" data-scope="wave2" ${airplane || job.running ? "disabled" : ""}>Sync Top 1,500 (18s)</button>
              <button type="button" class="scs-btn scs-btn-primary" data-action="sync-scope" data-scope="full" ${airplane || job.running ? "disabled" : ""}>Sync Full 5,500+ Market (65s)</button>
              <button type="button" class="scs-btn" data-action="sync-scope" data-scope="intraday_breadth" ${airplane || job.running ? "disabled" : ""}>Live Intraday Breadth</button>
              ${job.running ? `<button type="button" class="scs-btn" data-action="sync-stop">Stop</button>` : ""}
            </div>
            ${
              airplane
                ? `<div class="scs-section-sub scs-gold">Airplane Mode is ON — network sync is paused. Offline scanning and CSV import remain fully active.</div>`
                : hasQuoteByo(st) && !hasWholeMarketByo(st)
                  ? `<div class="scs-section-sub">Quote-only feed connected (Schwab/Tradier) — Live Intraday Breadth is ready. Connect Alpaca or Massive for whole-market daily bar sweeps.</div>`
                  : ""
            }
          </div>

          <div class="scs-data-col">
            <div class="scs-section-title" style="font-size:12px;">Connect Free Whole-Market Key</div>
            <p class="scs-section-sub" style="margin:0;line-height:1.5;color:var(--scs-text-2);">
              Unlock daily bar history and live breadth across all 5,500+ US equities with a free brokerage or market-data API key stored locally on your machine:
            </p>
            <ul class="scs-key-list">
              <li><strong>Alpaca Paper (Free Key)</strong> — sweeps 5,500+ US stocks in ~65s with SIP/IEX daily bars.</li>
              <li><strong>Massive (Free Key)</strong> — 1-call whole-market end-of-day sweep.</li>
              <li><strong>Schwab / Tradier</strong> — reuse your existing market-data connection.</li>
            </ul>
            <div>
              <button type="button" class="scs-btn scs-btn-primary" data-action="open-connections">Open Market Data Connections →</button>
            </div>
          </div>
        </div>

        <div class="scs-csv-form" id="scs-csv-panel">
          <div class="scs-section-head">
            <h3 class="scs-section-title">Offline CSV Importer</h3>
            <span class="scs-section-sub">Works 100% offline (even in Airplane Mode) · Columns: date,open,high,low,close,volume</span>
          </div>
          <div class="scs-csv-controls">
            <input type="text" id="scs-csv-sym" class="scs-input scs-mono" style="width:110px;text-transform:uppercase;" placeholder="Symbol (AAPL)" value="${esc(state.csvSymbol)}" />
            <select id="scs-csv-sector" class="scs-select">
              <option value="" ${state.csvSector === "" ? "selected" : ""}>Sector (Auto)</option>
              ${GICS_SECTORS.map((s) => `<option value="${esc(s)}" ${state.csvSector === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
            </select>
            <input type="file" id="scs-csv-file" accept=".csv,text/csv" multiple hidden />
            <button type="button" class="scs-btn" data-action="pick-csv-file" ${state.csvImporting ? "disabled" : ""}>Choose .csv File(s)</button>
            <button type="button" class="scs-btn scs-btn-primary" data-action="submit-csv" ${state.csvImporting ? "disabled" : ""}>
              ${state.csvImporting ? "Importing…" : "Import CSV & Compute Stage"}
            </button>
          </div>
          <textarea id="scs-csv-text" class="scs-textarea" placeholder="date,open,high,low,close,volume&#10;2026-01-02,185.10,187.40,184.20,186.90,42100000">${esc(state.csvText)}</textarea>
          ${state.csvMessage ? `<div class="scs-pos" style="font-size:12px;">${esc(state.csvMessage)}</div>` : ""}
          ${state.csvError ? `<div class="scs-neg" style="font-size:12px;">${esc(state.csvError)}</div>` : ""}
        </div>
      </section>
    `;
  }

  function renderMain() {
    if (!elMain) return;
    // Preserve focus if user is actively typing in #scs-search
    const activeEl = typeof document !== "undefined" ? document.activeElement : null;
    const focusInfo =
      activeEl && elMain.contains(activeEl) && activeEl.id === "scs-search"
        ? { id: activeEl.id, start: activeEl.selectionStart, end: activeEl.selectionEnd }
        : null;

    if (state.tab === "stage1") elMain.innerHTML = renderStage1Tab();
    else if (state.tab === "sectors") elMain.innerHTML = renderSectorsTab();
    else if (state.tab === "leaders") elMain.innerHTML = renderLeadersTab();
    else elMain.innerHTML = renderAllDataTab();

    if (focusInfo) {
      const nextEl = elMain.querySelector(`#${focusInfo.id}`);
      if (nextEl && typeof nextEl.focus === "function") {
        nextEl.focus();
        if (typeof nextEl.setSelectionRange === "function" && focusInfo.start !== null) {
          try {
            nextEl.setSelectionRange(focusInfo.start, focusInfo.end);
          } catch {
            /* ignore */
          }
        }
      }
    }

    if (state.tab === "sectors") {
      redrawRrgCanvas();
    }
  }

  function renderDrawer() {
    if (!elDrawer) return;
    if (!state.drawerOpen) {
      elDrawer.hidden = true;
      elDrawer.innerHTML = "";
      return;
    }

    elDrawer.hidden = false;
    const row = state.drawerDetail?.row || state.drawerRow || {};
    const sym = row.symbol || state.drawerSymbol || "";
    const sTone = stageTone(row.substage, row.stage);
    const chgTone = num(row.change_1d_pct, 0) >= 0 ? "scs-pos" : "scs-neg";
    const sb = row.score_breakdown || {};
    const notes = Array.isArray(state.drawerDetail?.notes) ? state.drawerDetail.notes : [];
    const themes = Array.isArray(row.themes) ? row.themes : [];
    const events = Array.isArray(row.events) ? row.events : [];
    const tfWord = state.timeframe === "1W" ? "Weekly" : "Daily";

    const pillars = [
      { label: "Secular Base & MAs", val: num(sb.base_ma, 0), max: 25 },
      { label: "Volatility Contraction", val: num(sb.volatility, 0), max: 20 },
      { label: "Wyckoff Volume", val: num(sb.volume, 0), max: 25 },
      { label: "Relative Strength", val: num(sb.relative_strength, 0), max: 15 },
      { label: "Weekly & Sector Tailwind", val: num(sb.mtf_sector, 0), max: 15 },
    ];
    const penalties = num(sb.penalties, 0);

    elDrawer.innerHTML = `
      <aside class="scs-drawer" role="dialog" aria-label="Symbol Dossier">
        <div class="scs-drawer-head">
          <div class="scs-drawer-title-wrap">
            <div class="scs-drawer-sym">
              <span class="scs-mono">${esc(sym)}</span>
              <span class="scs-stage-inline scs-${sTone}" style="font-size:13px;">
                <span class="scs-dot scs-dot-${sTone}"></span>
                <span class="scs-mono">${esc(row.stage_label || row.substage || "Loading…")}</span>
              </span>
              ${
                num(row.stage1_score) !== null
                  ? `<span class="scs-mono scs-gold" style="font-size:13px;">Score ${num(row.stage1_score, 0)} ${esc(row.grade || "")}</span>`
                  : ""
              }
            </div>
            <div class="scs-drawer-sub">
              ${esc(row.name || "")}${row.sector ? ` · ${esc(row.sector)}` : ""}${row.industry_group ? ` · ${esc(row.industry_group)}` : ""}
              ${themes.length ? `<br/>Narratives: ${esc(themes.join(" · "))}` : ""}
            </div>
          </div>
          <button type="button" class="scs-btn scs-btn-ghost" data-action="close-drawer" aria-label="Close dossier">✕</button>
        </div>

        <div class="scs-drawer-cta-bar">
          <span class="scs-mono" style="font-size:13px;">
            ${fmtPrice(row.close)} <span class="${chgTone}">${fmtPct(row.change_1d_pct)}</span>
            <span class="scs-muted" style="font-size:11px;"> · W:${esc(row.weekly_substage || "—")}${row.weekly_aligned ? " Aligned" : ""} · ${fmtInt(row.bars_count)} bars</span>
          </span>
          <button type="button" class="scs-btn scs-btn-primary" data-action="open-chart-overlay">
            Open ${tfWord} Chart + Overlay →
          </button>
        </div>

        <div class="scs-dossier-canvas-wrap">
          ${
            state.drawerLoading
              ? `<div style="height:256px;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--scs-muted);">Loading ${tfWord.toLowerCase()} bars &amp; moving average ribbon…</div>`
              : `<canvas id="scs-dossier-canvas" class="scs-dossier-canvas"></canvas>`
          }
        </div>
        ${state.drawerError ? `<div class="scs-neg" style="font-size:12px;">${esc(state.drawerError)}</div>` : ""}

        <div class="scs-drawer-metrics">
          <div class="scs-dm-item">
            <span class="scs-dm-label">Pivot / Stop</span>
            <span class="scs-dm-val scs-mono scs-pos">${fmtPrice(row.pivot_price)}</span>
            <span class="scs-dm-sub scs-mono scs-neg">Stop ${fmtPrice(row.stop_price)} (${row.stop_dist_pct !== null && row.stop_dist_pct !== undefined ? fmtPct(-Math.abs(num(row.stop_dist_pct, 0)), true, 1) : "—"})</span>
          </div>
          <div class="scs-dm-item">
            <span class="scs-dm-label">Base Box</span>
            <span class="scs-dm-val scs-mono">${fmtPrice(row.base_low)} – ${fmtPrice(row.base_high)}</span>
            <span class="scs-dm-sub scs-mono">Depth ${fmtPct(row.base_depth_pct, false, 1)} · Box ${num(row.box_pos) !== null ? `${Math.round(num(row.box_pos) * 100)}%` : "—"} · ${num(row.base_age_bars) !== null ? `${Math.round(row.base_age_bars)}${state.timeframe === "1W" ? "w" : "d"}` : "—"}</span>
          </div>
          <div class="scs-dm-item">
            <span class="scs-dm-label">200 SMA &amp; Ribbon</span>
            <span class="scs-dm-val scs-mono">${fmtPct(row.dist_200_pct, true, 1)} <span class="scs-muted" style="font-weight:400;">(${fmtPrice(row.sma200)})</span></span>
            <span class="scs-dm-sub scs-mono">Slope ${fmtPct(row.slope_200_pct, true, 2)} · Tight ${num(row.ribbon_tightness_atr) !== null ? `${num(row.ribbon_tightness_atr).toFixed(2)} ATR` : "—"}</span>
          </div>
          <div class="scs-dm-item">
            <span class="scs-dm-label">Wyckoff Volume</span>
            <span class="scs-dm-val scs-mono">UD50 ${num(row.ud_vol_50) !== null ? num(row.ud_vol_50).toFixed(2) : "—"} · RVOL ${fmtRvol(row.rvol_20d)}</span>
            <span class="scs-dm-sub scs-mono">CMF21 ${fmtSigned(row.cmf_21, 2)} · $Vol ${fmtCompactUsd(row.dollar_vol_20d)}</span>
          </div>
          <div class="scs-dm-item">
            <span class="scs-dm-label">Relative Strength</span>
            <span class="scs-dm-val scs-mono">Rank ${num(row.rs_rank) !== null ? Math.round(row.rs_rank) : "—"} · MRS ${fmtSigned(row.mansfield_rs, 2)}</span>
            <span class="scs-dm-sub scs-mono">63D Rank ${num(row.rs_63_rank) !== null ? Math.round(row.rs_63_rank) : "—"} · Prior DD ${fmtPct(row.prior_drawdown_pct, true, 1)}</span>
          </div>
          <div class="scs-dm-item">
            <span class="scs-dm-label">Volume &amp; Pattern Clues</span>
            <span class="scs-dm-val scs-mono">${events.length ? esc(events.join(" · ")) : "—"}</span>
            <span class="scs-dm-sub">${row.vcp_contractions ? `${row.vcp_contractions} VCP contractions · ` : ""}Sector ${esc(row.sector_rrg || "—")} (${fmtSigned(row.sector_pump_dump, 0)})</span>
          </div>
        </div>

        <div class="scs-pillars">
          <div class="scs-section-head">
            <h3 class="scs-section-title">5-Pillar Stage 1 Score Breakdown</h3>
            <span class="scs-mono scs-gold" style="font-size:12px;font-weight:600;">${num(row.stage1_score, 0)} / 100 (${esc(row.grade || "—")})</span>
          </div>
          ${pillars
            .map((p) => {
              const pct = Math.max(0, Math.min(100, (p.val / p.max) * 100));
              return `
                <div class="scs-pillar-row">
                  <div class="scs-pillar-head">
                    <span>${esc(p.label)}</span>
                    <span class="scs-mono">${Math.round(p.val)} / ${p.max}</span>
                  </div>
                  <div class="scs-pillar-track"><div class="scs-pillar-fill" style="width:${pct.toFixed(1)}%;"></div></div>
                </div>
              `;
            })
            .join("")}
          ${
            penalties !== 0
              ? `<div class="scs-pillar-head scs-neg"><span>Structural Penalties</span><span class="scs-mono">${fmtSigned(penalties, 0)}</span></div>`
              : ""
          }
        </div>

        <div>
          <h3 class="scs-section-title" style="margin-bottom:8px;">Structural Diagnostic Notes</h3>
          ${
            notes.length
              ? `<ul class="scs-notes-list">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
              : events.length
                ? `<ul class="scs-notes-list">${events.map((e) => `<li><strong class="scs-mono">${esc(e)}</strong> — ${esc(EVENT_LABELS[e] || "Confirmed stage event")}</li>`).join("")}</ul>`
                : `<div class="scs-section-sub">Inspect daily moving average alignment, base box bounds, and volume expansion on chart.</div>`
          }
        </div>
      </aside>
    `;

    if (!state.drawerLoading) {
      redrawDossierCanvas();
    }
  }

  function redrawDossierCanvas() {
    if (!state.drawerOpen || state.drawerLoading) return;
    const canvas = elDrawer?.querySelector("#scs-dossier-canvas");
    if (!canvas) return;
    const palette = getCanvasPalette();
    const row = state.drawerDetail?.row || state.drawerRow || {};
    dossierLayout = drawDossierCandlestickChart(canvas, row, state.drawerDetail, state.chartHoverIdx, palette);
  }

  function redrawRrgCanvas() {
    if (state.tab !== "sectors") return;
    const canvas = elMain?.querySelector("#scs-rrg-canvas");
    if (!canvas) return;
    const palette = getCanvasPalette();
    const items = getActiveSectorItems();
    rrgHitTargets = drawRrgQuadrantMap(canvas, items, state.selectedGroupId, state.rrgHoverId, palette);
  }

  function renderAll() {
    if (destroyed) return;
    renderHeader();
    renderKpis();
    renderNav();
    renderBanner();
    renderMain();
    renderDrawer();
  }

  async function fetchStatus() {
    if (destroyed || typeof ctx.equityStageStatus !== "function") return null;
    try {
      const res = await ctx.equityStageStatus();
      if (destroyed) return null;
      if (res && typeof res === "object") {
        state.status = res;
        if (res.sync_job?.running) startSyncPolling();
        else stopSyncPolling();
      }
      return res;
    } catch (err) {
      if (!destroyed) {
        state.error = err instanceof Error ? err.message : "Unable to load equity scanner status.";
      }
      return null;
    }
  }

  async function runScan(opts = {}) {
    if (destroyed) return null;
    if (typeof ctx.equityStageScan !== "function") {
      state.loading = false;
      state.error = "Equity stage scanner bridge is unavailable in this environment.";
      renderAll();
      return null;
    }
    const seq = ++scanSeq;
    if (!opts.silent) {
      state.loading = true;
      renderBanner();
    }
    try {
      const payload = buildScanPayload(opts.overrides || {});
      const res = await ctx.equityStageScan(payload);
      if (destroyed || seq !== scanSeq) return null;
      if (res && res.ok !== false) {
        state.scan = res;
        state.error = "";
        if (Array.isArray(res.sectors) && res.sectors.length) state.cachedSectors = res.sectors;
        if (Array.isArray(res.themes) && res.themes.length) state.cachedThemes = res.themes;
        if (Array.isArray(res.top_pumping) && res.top_pumping.length) state.cachedTopPumping = res.top_pumping;
        if (Array.isArray(res.top_dumping) && res.top_dumping.length) state.cachedTopDumping = res.top_dumping;
        if (res.market_regime) state.cachedRegime = res.market_regime;
      } else if (res?.error) {
        state.error = String(res.error);
      }
      return res;
    } catch (err) {
      if (!destroyed && seq === scanSeq) {
        state.error = err instanceof Error ? err.message : "Equity stage scan failed.";
      }
      return null;
    } finally {
      if (!destroyed && seq === scanSeq) {
        state.loading = false;
        renderAll();
      }
    }
  }

  async function openDossier(symbol) {
    const sym = normSymbol(symbol);
    if (!sym) return;
    const localRow = findRowInState(sym);
    state.drawerOpen = true;
    state.drawerSymbol = sym;
    state.drawerRow = localRow || { symbol: sym };
    state.drawerDetail = null;
    state.drawerLoading = true;
    state.drawerError = "";
    state.chartHoverIdx = null;
    renderMain();
    renderDrawer();

    if (typeof ctx.equityStageScan !== "function") {
      state.drawerLoading = false;
      renderDrawer();
      return;
    }

    const seq = ++detailSeq;
    try {
      const res = await ctx.equityStageScan(
        buildScanPayload({
          detail_symbol: sym,
          limit: 1,
          offset: 0,
        })
      );
      if (destroyed || seq !== detailSeq) return;
      if (res && res.detail) {
        state.drawerDetail = res.detail;
        if (res.detail.row) state.drawerRow = res.detail.row;
      } else if (res?.error) {
        state.drawerError = String(res.error);
      }
    } catch (err) {
      if (!destroyed && seq === detailSeq) {
        state.drawerError = err instanceof Error ? err.message : "Unable to load symbol bar history.";
      }
    } finally {
      if (!destroyed && seq === detailSeq) {
        state.drawerLoading = false;
        renderDrawer();
      }
    }
  }

  async function pinAndOpenChart() {
    const row = state.drawerDetail?.row || state.drawerRow;
    if (!row || !row.symbol) return;
    const normSym = normSymbol(row.chart_symbol || row.symbol);
    const payload = {
      symbol: row.symbol,
      stage: row.stage ?? null,
      substage: row.substage || "",
      stage_label: row.stage_label || "",
      stage1_score: num(row.stage1_score, 0),
      grade: row.grade || "",
      sector: row.sector || "",
      themes: Array.isArray(row.themes) ? row.themes : [],
      base_high: num(row.base_high),
      base_mid: num(row.base_mid),
      base_low: num(row.base_low),
      pivot_price: num(row.pivot_price),
      stop_price: num(row.stop_price),
      mansfield_rs: num(row.mansfield_rs),
      rs_rank: num(row.rs_rank),
      events: Array.isArray(row.events) ? row.events : [],
      sector_pump_dump: num(row.sector_pump_dump),
      updated_at: new Date().toISOString(),
    };

    if (typeof ctx.setSetting === "function") {
      const prev = typeof ctx.getSetting === "function" ? ctx.getSetting("pinned_stage_by_symbol", {}) || {} : {};
      const baseSym = normSymbol(row.symbol);
      const nextMap = {
        ...(prev && typeof prev === "object" ? prev : {}),
        [normSym]: payload,
        ...(baseSym && baseSym !== normSym ? { [baseSym]: payload } : {}),
      };
      ctx.setSetting("pinned_stage_by_symbol", nextMap);
    }

    if (typeof ctx.showToast === "function") {
      ctx.showToast(`Pinned ${normSym} (${row.substage || "Stage"}) base levels to ${state.timeframe} chart`);
    }

    if (typeof ctx.openChart === "function") {
      await ctx.openChart({
        symbol: row.chart_symbol || row.symbol,
        timeframe: clampTimeframe(state.timeframe),
        enableIndicator: "stage-cycle-scanner",
      });
    }
  }

  function startSyncPolling() {
    if (syncPollTimer || destroyed) return;
    lastPollCompleted = num(state.status?.sync_job?.completed, 0);
    syncPollTimer = setInterval(async () => {
      if (destroyed || inFlightStatusPoll) return;
      inFlightStatusPoll = true;
      try {
        const prevRunning = Boolean(state.status?.sync_job?.running);
        const res = await ctx.equityStageStatus?.();
        if (destroyed || !res) return;
        state.status = res;
        const job = res.sync_job || {};
        const nowDone = num(job.completed, 0);
        renderHeader();
        renderBanner();
        if (state.tab === "all") renderMain();

        if (job.running && nowDone - lastPollCompleted >= 50) {
          lastPollCompleted = nowDone;
          runScan({ silent: true });
        }

        if (!job.running) {
          stopSyncPolling();
          if (prevRunning) {
            if (job.error) {
              state.error = String(job.error);
            } else {
              state.notice = `Sync complete · ${fmtInt(res.cached_symbols)} US equities cached.`;
            }
            await runScan({ silent: true });
          }
        }
      } catch {
        /* keep calm during transient poll errors */
      } finally {
        inFlightStatusPoll = false;
      }
    }, 1500);
  }

  function stopSyncPolling() {
    if (syncPollTimer) {
      clearInterval(syncPollTimer);
      syncPollTimer = null;
    }
  }

  async function triggerSync(scope, provider = "auto") {
    if (destroyed || typeof ctx.equityStageSync !== "function") return;
    if (state.status?.airplane_mode && scope !== "stop") {
      state.error = "Airplane Mode is ON. Offline scan and CSV import remain available.";
      renderBanner();
      return;
    }
    state.error = "";
    state.notice = "";
    try {
      const res = await ctx.equityStageSync({ scope, provider });
      if (destroyed) return;
      if (res && res.ok === false) {
        state.error = String(res.error || "Sync request declined.");
        if (res.airplane_mode && state.status) state.status.airplane_mode = true;
        renderHeader();
        renderBanner();
        return;
      }
      if (res?.status) {
        state.status = res.status;
      } else {
        await fetchStatus();
      }
      if (state.status?.sync_job?.running) {
        startSyncPolling();
        renderHeader();
        renderBanner();
        if (state.tab === "all") renderMain();
      } else {
        if (scope === "stop") {
          state.notice = "Sync stopped.";
        } else if (num(res?.synced_count, 0) > 0) {
          state.notice = `Synced ${fmtInt(res.synced_count)} symbols.`;
        }
        await runScan();
      }
    } catch (err) {
      if (!destroyed) {
        state.error = err instanceof Error ? err.message : "Sync failed.";
        renderBanner();
      }
    }
  }

  async function submitCsvImport(payload) {
    if (destroyed || typeof ctx.equityStageImportCsv !== "function") {
      state.csvError = "Offline CSV importer bridge is unavailable.";
      renderMain();
      return;
    }
    state.csvImporting = true;
    state.csvError = "";
    state.csvMessage = "";
    renderMain();
    try {
      const res = await ctx.equityStageImportCsv(payload);
      if (destroyed) return;
      const barsCount = num(res?.imported_bars, 0);
      if (res && res.ok !== false && barsCount > 0) {
        const syms = Array.isArray(res.imported_symbols) ? res.imported_symbols : [];
        state.csvMessage = `Imported ${syms.length ? syms.join(", ") : "CSV data"} (${fmtInt(barsCount)} bars) and recomputed stages.`;
        state.csvText = "";
        state.notice = state.csvMessage;
        await fetchStatus();
        await runScan();
      } else {
        state.csvError = String(res?.error || "No valid OHLCV rows found in CSV input.");
      }
    } catch (err) {
      if (!destroyed) {
        state.csvError = err instanceof Error ? err.message : "CSV import failed.";
      }
    } finally {
      if (!destroyed) {
        state.csvImporting = false;
        renderMain();
        renderBanner();
      }
    }
  }

  function scrollToElement(selector) {
    const target = container.querySelector(selector);
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function resetFilters() {
    state.stage1Sub = "1";
    state.eventFilter = "all";
    state.sectorFilter = "all";
    state.themeFilter = "all";
    state.minPrice = 5;
    state.minDollarVol = 0;
    state.minScore = 0;
    state.search = "";
    state.offset = 0;
    state.limit = 150;
    state.allStageFilter = "all";
    state.leadersMode = "2ab";
    state.leadersInclude2C = false;
    state.leadersEarlyOnly = false;
    state.leadersRsOnly = false;
    runScan();
  }

  // Delegated Click Handling (zero inline handlers)
  async function handleClick(e) {
    const target = e.target;
    if (!target) return;

    // Clicking backdrop outside drawer closes it
    if (target === elDrawer && state.drawerOpen) {
      state.drawerOpen = false;
      renderDrawer();
      renderMain();
      return;
    }

    // Canvas click on RRG map
    if (target.id === "scs-rrg-canvas") {
      const rect = target.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let nearest = null;
      let bestDist = 20;
      for (const t of rrgHitTargets) {
        const d = Math.hypot(t.x - mx, t.y - my);
        if (d < bestDist) {
          bestDist = d;
          nearest = t;
        }
      }
      state.selectedGroupId = nearest ? nearest.id : null;
      renderMain();
      return;
    }

    const actEl = target.closest?.("[data-action]");
    if (!actEl || !container.contains(actEl)) return;
    const action = actEl.getAttribute("data-action");

    if (action === "open-dossier") {
      e.stopPropagation();
      const sym = actEl.getAttribute("data-symbol");
      if (sym) openDossier(sym);
      return;
    }

    if (action === "close-drawer") {
      state.drawerOpen = false;
      renderDrawer();
      renderMain();
      return;
    }

    if (action === "open-chart-overlay") {
      await pinAndOpenChart();
      return;
    }

    if (action === "set-tf") {
      const tf = clampTimeframe(actEl.getAttribute("data-tf"));
      if (tf !== state.timeframe) {
        state.timeframe = tf;
        state.offset = 0;
        renderHeader();
        await runScan();
        if (state.drawerOpen && state.drawerSymbol) {
          openDossier(state.drawerSymbol);
        }
      }
      return;
    }

    if (action === "refresh") {
      state.error = "";
      state.notice = "";
      await fetchStatus();
      await runScan();
      return;
    }

    if (action === "scan-full") {
      const st = state.status || {};
      if (!st.airplane_mode && hasWholeMarketByo(st)) {
        await triggerSync("wave1", "auto");
      } else {
        if (!st.airplane_mode && hasQuoteByo(st)) {
          state.notice = "Schwab/Tradier powers Live Intraday Breadth; connect Alpaca or Massive below for whole-market daily bar sweeps.";
        }
        state.tab = "all";
        renderNav();
        await runScan();
        scrollToElement("#scs-data-panel");
      }
      return;
    }

    if (action === "jump-csv") {
      state.tab = "all";
      renderNav();
      await runScan();
      scrollToElement("#scs-csv-panel");
      const symInput = container.querySelector("#scs-csv-sym");
      if (symInput && typeof symInput.focus === "function") symInput.focus();
      return;
    }

    if (action === "jump-sectors") {
      if (state.tab !== "sectors") {
        state.tab = "sectors";
        renderNav();
        await runScan();
      }
      return;
    }

    if (action === "quick-stage") {
      const stg = actEl.getAttribute("data-stage");
      if (stg === "2A") {
        state.tab = "leaders";
        state.leadersMode = "2A";
      } else {
        state.tab = "stage1";
        state.stage1Sub = stg || "1B";
      }
      state.offset = 0;
      renderNav();
      await runScan();
      return;
    }

    if (action === "set-tab") {
      const nextTab = actEl.getAttribute("data-tab");
      if (nextTab && nextTab !== state.tab) {
        state.tab = nextTab;
        state.offset = 0;
        renderNav();
        renderMain();
        await runScan();
      }
      return;
    }

    if (action === "set-stage1-sub") {
      const val = actEl.getAttribute("data-val") || "1";
      state.stage1Sub = val;
      state.offset = 0;
      await runScan();
      return;
    }

    if (action === "set-sector-view") {
      state.sectorView = actEl.getAttribute("data-val") || "all";
      renderMain();
      return;
    }

    if (action === "sort-sector") {
      const col = actEl.getAttribute("data-col");
      if (!col) return;
      if (state.sectorSortBy === col) {
        state.sectorSortDir = state.sectorSortDir === "desc" ? "asc" : "desc";
      } else {
        state.sectorSortBy = col;
        state.sectorSortDir = col === "name" || col === "state" || col === "rrg_quadrant" ? "asc" : "desc";
      }
      renderMain();
      return;
    }

    if (action === "filter-by-group") {
      const kind = actEl.getAttribute("data-kind") || "sector";
      const name = actEl.getAttribute("data-name") || "";
      if (!name) return;
      if (kind === "theme") {
        state.themeFilter = name;
        state.sectorFilter = "all";
      } else {
        state.sectorFilter = name;
        state.themeFilter = "all";
      }
      state.tab = "stage1";
      state.stage1Sub = "stage1_plus_2a";
      state.offset = 0;
      renderNav();
      await runScan();
      return;
    }

    if (action === "clear-group-filter") {
      state.sectorFilter = "all";
      state.themeFilter = "all";
      state.offset = 0;
      await runScan();
      return;
    }

    if (action === "set-leaders-mode") {
      state.leadersMode = actEl.getAttribute("data-val") || "2ab";
      state.offset = 0;
      await runScan();
      return;
    }

    if (action === "set-all-stage") {
      state.allStageFilter = actEl.getAttribute("data-val") || "all";
      state.offset = 0;
      await runScan();
      return;
    }

    if (action === "sort-col") {
      const col = actEl.getAttribute("data-col");
      if (!col) return;
      const cur = getActiveSort();
      const nextDir = cur.by === col ? (cur.dir === "desc" ? "asc" : "desc") : col === "ribbon_tightness_atr" ? "asc" : "desc";
      state.tabSort[state.tab] = { by: col, dir: nextDir };
      state.offset = 0;
      await runScan();
      return;
    }

    if (action === "load-more") {
      state.limit = Math.min(500, state.limit + 150);
      await runScan();
      return;
    }

    if (action === "reset-filters") {
      resetFilters();
      return;
    }

    if (action === "clear-banner") {
      state.error = "";
      state.notice = "";
      renderBanner();
      return;
    }

    if (action === "sync-scope") {
      const scope = actEl.getAttribute("data-scope") || "zero_key";
      await triggerSync(scope, "auto");
      return;
    }

    if (action === "sync-stop") {
      await triggerSync("stop", "auto");
      return;
    }

    if (action === "open-connections") {
      if (typeof ctx.openConnections === "function") {
        await ctx.openConnections();
      } else if (typeof ctx.showToast === "function") {
        ctx.showToast("Open Plugins -> Connections -> Market Data to add Alpaca, Massive, Schwab, or Tradier.");
      }
      return;
    }

    if (action === "pick-csv-file") {
      const fileInput = container.querySelector("#scs-csv-file");
      if (fileInput) fileInput.click();
      return;
    }

    if (action === "submit-csv") {
      const sym = normSymbol(state.csvSymbol);
      const csvText = String(state.csvText || "").trim();
      if (!csvText) {
        state.csvError = "Paste CSV rows or select a .csv file first.";
        renderMain();
        return;
      }
      if (!sym) {
        state.csvError = "Enter a ticker symbol (e.g. AAPL) for pasted CSV data.";
        renderMain();
        return;
      }
      await submitCsvImport({
        symbol: sym,
        ...(state.csvSector ? { sector: state.csvSector } : {}),
        csv_text: csvText,
      });
    }
  }

  async function handleChange(e) {
    const target = e.target;
    if (!target) return;

    if (target.id === "scs-csv-file") {
      const files = Array.from(target.files || []);
      if (!files.length) return;
      try {
        if (files.length === 1) {
          const file = files[0];
          const text = await file.text();
          const inferred = normSymbol(file.name.replace(/\.csv$/i, ""));
          const sym = normSymbol(state.csvSymbol) || inferred;
          state.csvSymbol = sym;
          state.csvText = text;
          await submitCsvImport({
            symbol: sym || "IMPORT",
            ...(state.csvSector ? { sector: state.csvSector } : {}),
            csv_text: text,
          });
        } else {
          const batch = [];
          for (const f of files) {
            const text = await f.text();
            const inferred = normSymbol(f.name.replace(/\.csv$/i, "")) || "IMPORT";
            batch.push({
              symbol: inferred,
              ...(state.csvSector ? { sector: state.csvSector } : {}),
              csv_text: text,
            });
          }
          await submitCsvImport({ files: batch });
        }
      } catch (err) {
        state.csvError = err instanceof Error ? err.message : "Failed to read local CSV file.";
        renderMain();
      } finally {
        target.value = "";
      }
      return;
    }

    if (target.id === "scs-csv-sector") {
      state.csvSector = target.value || "";
      return;
    }

    const filterKey = target.getAttribute?.("data-filter");
    if (!filterKey) return;

    if (filterKey === "event") {
      state.eventFilter = target.value || "all";
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "sector-theme") {
      const val = target.value || "all";
      if (val.startsWith("sector:")) {
        state.sectorFilter = val.slice(7);
        state.themeFilter = "all";
      } else if (val.startsWith("theme:")) {
        state.themeFilter = val.slice(6);
        state.sectorFilter = "all";
      } else {
        state.sectorFilter = "all";
        state.themeFilter = "all";
      }
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "min-price") {
      state.minPrice = num(target.value, 0);
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "min-dvol") {
      state.minDollarVol = num(target.value, 0);
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "min-score") {
      state.minScore = num(target.value, 0);
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "leaders-2c") {
      state.leadersInclude2C = Boolean(target.checked);
      state.offset = 0;
      await runScan();
      return;
    }
    if (filterKey === "leaders-early") {
      state.leadersEarlyOnly = Boolean(target.checked);
      renderMain();
      return;
    }
    if (filterKey === "leaders-rs") {
      state.leadersRsOnly = Boolean(target.checked);
      state.offset = 0;
      await runScan();
    }
  }

  function handleInput(e) {
    const target = e.target;
    if (!target) return;

    if (target.id === "scs-search") {
      state.search = target.value || "";
      state.offset = 0;
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (!destroyed) runScan({ silent: true });
      }, 210);
      return;
    }
    if (target.id === "scs-csv-sym") {
      state.csvSymbol = target.value || "";
      return;
    }
    if (target.id === "scs-csv-text") {
      state.csvText = target.value || "";
    }
  }

  function handleMouseMove(e) {
    const target = e.target;
    if (!target) return;

    if (target.id === "scs-rrg-canvas") {
      const rect = target.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let nearest = null;
      let bestDist = 18;
      for (const t of rrgHitTargets) {
        const d = Math.hypot(t.x - mx, t.y - my);
        if (d < bestDist) {
          bestDist = d;
          nearest = t;
        }
      }
      const nextHover = nearest ? nearest.id : null;
      if (nextHover !== state.rrgHoverId) {
        state.rrgHoverId = nextHover;
        redrawRrgCanvas();
      }
      return;
    }

    if (target.id === "scs-dossier-canvas" && dossierLayout) {
      const rect = target.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const idx = Math.floor((mx - dossierLayout.padLeft) / dossierLayout.step);
      const clamped = idx >= 0 && idx < dossierLayout.barsCount ? idx : null;
      if (clamped !== state.chartHoverIdx) {
        state.chartHoverIdx = clamped;
        redrawDossierCanvas();
      }
    }
  }

  function handleMouseLeave(e) {
    const target = e.target;
    if (!target) return;
    if (target.id === "scs-rrg-canvas" && state.rrgHoverId !== null) {
      state.rrgHoverId = null;
      redrawRrgCanvas();
    }
    if (target.id === "scs-dossier-canvas" && state.chartHoverIdx !== null) {
      state.chartHoverIdx = null;
      redrawDossierCanvas();
    }
  }

  function handleResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (destroyed) return;
      if (state.tab === "sectors") redrawRrgCanvas();
      if (state.drawerOpen && !state.drawerLoading) redrawDossierCanvas();
    }, 90);
  }

  function handleKeyDown(e) {
    if (e.key === "Escape" && state.drawerOpen) {
      state.drawerOpen = false;
      renderDrawer();
      renderMain();
    }
  }

  if (typeof container?.addEventListener === "function") {
    container.addEventListener("click", handleClick);
    container.addEventListener("change", handleChange);
    container.addEventListener("input", handleInput);
    container.addEventListener("mousemove", handleMouseMove);
    container.addEventListener("mouseout", handleMouseLeave);
  }
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", handleResize);
    window.addEventListener("keydown", handleKeyDown);
  }

  // Subscribe to TradeLocal workspace events
  const unsubs = [];
  if (typeof ctx.onEvent === "function") {
    const addSub = (ev, fn) => {
      try {
        const off = ctx.onEvent(ev, fn);
        if (typeof off === "function") unsubs.push(off);
      } catch {
        /* ignore */
      }
    };

    addSub("theme:changed", () => {
      if (destroyed) return;
      renderAll();
      redrawRrgCanvas();
      redrawDossierCanvas();
    });

    addSub("airplane:changed", async (detail) => {
      if (destroyed) return;
      const nextAir =
        typeof detail?.airplane_mode === "boolean"
          ? detail.airplane_mode
          : typeof detail?.enabled === "boolean"
            ? detail.enabled
            : null;
      if (nextAir !== null && state.status) {
        state.status.airplane_mode = nextAir;
      }
      if (nextAir === true) {
        stopSyncPolling();
      }
      await fetchStatus();
      renderAll();
      redrawRrgCanvas();
      redrawDossierCanvas();
    });

    addSub("providers:updated", async () => {
      if (destroyed) return;
      await fetchStatus();
      renderHeader();
      if (state.tab === "all") renderMain();
    });
  }

  // First-load automatic bootstrap: works out of the box with zero clicks
  async function bootstrap() {
    renderAll();
    const st = await fetchStatus();
    if (destroyed) return;

    const cached = num(st?.cached_symbols, 0);
    const airplane = Boolean(st?.airplane_mode);

    if (cached === 0 && !airplane && !state.autoSyncAttempted && typeof ctx.equityStageSync === "function") {
      state.autoSyncAttempted = true;
      state.initialSyncing = true;
      renderHeader();
      renderBanner();
      try {
        await ctx.equityStageSync({ scope: "zero_key", provider: "auto" });
        if (destroyed) return;
        await fetchStatus();
      } catch (err) {
        if (!destroyed) {
          state.error = err instanceof Error ? err.message : "Starter sync failed — try Refresh or Import CSV.";
        }
      } finally {
        if (!destroyed) {
          state.initialSyncing = false;
        }
      }
    }

    if (!destroyed) {
      await runScan();
    }
  }

  bootstrap();

  return () => {
    destroyed = true;
    stopSyncPolling();
    if (searchTimer) clearTimeout(searchTimer);
    if (resizeTimer) clearTimeout(resizeTimer);
    if (typeof container?.removeEventListener === "function") {
      container.removeEventListener("click", handleClick);
      container.removeEventListener("change", handleChange);
      container.removeEventListener("input", handleInput);
      container.removeEventListener("mousemove", handleMouseMove);
      container.removeEventListener("mouseout", handleMouseLeave);
    }
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", handleKeyDown);
    }
    for (const off of unsubs) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
  };
}
