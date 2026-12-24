/**
 * TradeLocal.ai Universal JS Panel Plugin: Session Levels Inspector.
 * Works identically on both Web (/chart/ right dock) and Desktop (sidebar plugin tab).
 */

import { computeSessionStats } from "./indicator.js";

function fmtPx(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return Math.abs(n) >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : n.toFixed(2);
}

function fmtPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;
}

export function mount(container, ctx = {}) {
  const esc = typeof ctx.esc === "function" ? ctx.esc : (s) => String(s ?? "").replace(/[<>&"]/g, "");

  async function renderPanel() {
    let bars = [];
    let symbol = typeof ctx.getSymbol === "function" ? ctx.getSymbol() : ctx.symbol || "BTC-USD";
    let timeframe = typeof ctx.getTimeframe === "function" ? ctx.getTimeframe() : ctx.timeframe || "1H";

    if (typeof ctx.getBars === "function") {
      try {
        bars = (await ctx.getBars()) || [];
      } catch {
        bars = [];
      }
    }
    if (!bars.length && typeof ctx.api === "function") {
      try {
        const res = await ctx.api(`/api/charts/bars?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`);
        bars = res?.candles || [];
      } catch {
        bars = [];
      }
    }

    const stats = computeSessionStats(bars, 3);
    if (!stats) {
      container.innerHTML = `
        <div class="ui-empty" style="padding:28px 16px;">
          <div class="ui-empty-title">Session Levels (${esc(symbol)})</div>
          <div class="text-sec" style="font-size:12px;margin-top:4px;">Load chart bars to compute Prior Day High, Prior Day Low, Today Open, and Opening Range levels.</div>
        </div>
      `;
      return;
    }

    const vsOpenPct = stats.todayOpen > 0 ? ((stats.lastPrice - stats.todayOpen) / stats.todayOpen) * 100 : 0;
    const dayRangePct = stats.todayOpen > 0 ? ((stats.todayHigh - stats.todayLow) / stats.todayOpen) * 100 : 0;
    let zoneState = "Inside Prior Range";
    if (stats.pdh != null && stats.lastPrice > stats.pdh) zoneState = "Above PDH";
    else if (stats.pdl != null && stats.lastPrice < stats.pdl) zoneState = "Below PDL";
    else if (stats.pdh == null) zoneState = "Single Session";

    const levels = [
      { label: "Prior Day High (PDH)", price: stats.pdh, color: "#E06C75" },
      { label: "Opening Range High", price: stats.orHigh, color: "#E5C983" },
      { label: "Today Open", price: stats.todayOpen, color: "#E5C983" },
      { label: "Opening Range Low", price: stats.orLow, color: "#E5C983" },
      { label: "Prior Day Close (PDC)", price: stats.pdc, color: "#94A3B8" },
      { label: "Prior Day Low (PDL)", price: stats.pdl, color: "#6AB070" },
    ].filter((r) => r.price != null);

    container.innerHTML = `
      <div style="padding:18px 20px;display:flex;flex-direction:column;gap:18px;">
        <div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));padding-bottom:12px;">
          <div>
            <div style="font-size:15px;font-weight:600;color:var(--text-primary, #ECECEC);">${esc(symbol)} · ${esc(timeframe)}</div>
            <div class="text-sec" style="font-size:12px;margin-top:2px;">Session Levels (Universal JS · ${ctx.host === "web" ? "Web" : "Desktop"})</div>
          </div>
          <button type="button" class="ui-btn ui-btn-ghost" data-sl-refresh style="font-size:11px;padding:4px 10px;">Refresh</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));padding-bottom:14px;">
          <div>
            <div class="text-muted" style="font-size:11px;">vs Today Open</div>
            <div class="mono" style="font-size:18px;font-weight:600;margin-top:4px;color:${vsOpenPct >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #E06C75)"};">${esc(fmtPct(vsOpenPct))}</div>
          </div>
          <div>
            <div class="text-muted" style="font-size:11px;">Today Range</div>
            <div class="mono" style="font-size:18px;font-weight:600;margin-top:4px;color:var(--text-primary, #ECECEC);">${esc(dayRangePct.toFixed(2))}%</div>
          </div>
          <div>
            <div class="text-muted" style="font-size:11px;">Prior Day Zone</div>
            <div style="font-size:14px;font-weight:600;margin-top:6px;color:var(--accent, #E5C983);">${esc(zoneState)}</div>
          </div>
        </div>

        <div>
          <div style="font-size:12px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:8px;">Active Reference Levels</div>
          <div style="display:flex;flex-direction:column;">
            ${levels
              .map((lvl) => {
                const distPct = stats.lastPrice > 0 ? ((lvl.price - stats.lastPrice) / stats.lastPrice) * 100 : 0;
                return `
                  <div style="display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;">
                    <span style="display:inline-flex;align-items:center;gap:8px;color:var(--text-primary, #ECECEC);">
                      <span style="width:7px;height:7px;border-radius:2px;background:${esc(lvl.color)};display:inline-block;"></span>
                      ${esc(lvl.label)}
                    </span>
                    <span class="mono" style="color:var(--text-primary, #ECECEC);">${esc(fmtPx(lvl.price))}</span>
                    <span class="mono text-muted" style="font-size:11px;min-width:58px;text-align:right;">${esc(fmtPct(distPct))}</span>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>

        <div>
          <div style="font-size:12px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:8px;">Recent Sessions (UTC)</div>
          <div style="display:flex;flex-direction:column;">
            ${stats.recentDays
              .map(
                (d) => `
                  <div style="display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;">
                    <span class="mono text-sec">${esc(d.day)}</span>
                    <span class="mono" style="color:var(--text-primary, #ECECEC);">${esc(fmtPx(d.low))} – ${esc(fmtPx(d.high))}</span>
                    <span class="mono text-muted" style="font-size:11px;min-width:54px;text-align:right;">${esc(d.rangePct.toFixed(2))}%</span>
                  </div>
                `,
              )
              .join("")}
          </div>
        </div>
      </div>
    `;

    container.querySelector("[data-sl-refresh]")?.addEventListener("click", () => {
      renderPanel();
    });
  }

  renderPanel();
  return () => {};
}

export const render = mount;
