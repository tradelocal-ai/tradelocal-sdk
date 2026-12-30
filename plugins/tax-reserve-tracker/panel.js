/**
 * TradeLocal.ai Sidebar App: Tax Reserve & Cashflow Tracker.
 * Runs 100% offline in Universal JS across Desktop, Web, and Mobile.
 * Reads real booked P&L and account balances via Core Vault Bridge (`ctx.getTrades`, `ctx.getAccounts`, `ctx.getLedgerSummary`)
 * and stores personal tax reserve transfers, withdrawals, and external cash locally via `ctx.getData`/`ctx.setData`.
 */

function fmtMoney(v, signed = false) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtWhole(v, signed = false) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function getQuarter(isoDate) {
  const m = Number(String(isoDate || "").slice(5, 7));
  if (!Number.isFinite(m) || m < 1 || m > 12) return 0;
  return Math.ceil(m / 3);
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
  let accounts = [];
  let trades = [];
  let period = "ytd"; // "ytd" | "quarter" | "month" | "all"
  let includePaper = false;

  let vault = {
    effectiveRatePct: 28,
    deductibleExpenses: 0,
    externalCash: 0,
    entries: [], // { id, date, kind: "tax_transfer" | "withdrawal" | "deposit", amount, note }
  };

  let draft = {
    date: new Date().toISOString().slice(0, 10),
    kind: "tax_transfer",
    amount: "",
    note: "",
  };

  async function loadAll() {
    try {
      const saved = await Promise.resolve(ctx.getData?.("tax_cashflow_v1", null));
      if (saved && typeof saved === "object") {
        if (Number.isFinite(Number(saved.effectiveRatePct))) vault.effectiveRatePct = Math.max(0, Math.min(65, Number(saved.effectiveRatePct)));
        if (Number.isFinite(Number(saved.deductibleExpenses))) vault.deductibleExpenses = Math.max(0, Number(saved.deductibleExpenses));
        if (Number.isFinite(Number(saved.externalCash))) vault.externalCash = Math.max(0, Number(saved.externalCash));
        if (Array.isArray(saved.entries)) vault.entries = saved.entries.filter((x) => x && x.id);
      }
    } catch (_) {}
    try {
      const [acctList, tradeList] = await Promise.all([
        ctx.getAccounts ? ctx.getAccounts().catch(() => []) : Promise.resolve([]),
        ctx.getTrades ? ctx.getTrades().catch(() => []) : Promise.resolve([]),
      ]);
      accounts = Array.isArray(acctList) ? acctList : [];
      trades = Array.isArray(tradeList) ? tradeList : [];
    } catch (_) {
      accounts = [];
      trades = [];
    }
    render();
  }

  async function saveVault() {
    try {
      await Promise.resolve(ctx.setData?.("tax_cashflow_v1", vault));
    } catch (_) {}
  }

  function inPeriod(isoStr) {
    const d = String(isoStr || "").slice(0, 10);
    if (!d) return period === "all";
    const now = new Date();
    const y = String(now.getUTCFullYear());
    if (period === "all") return true;
    if (period === "ytd") return d.startsWith(y);
    if (period === "month") return d.startsWith(now.toISOString().slice(0, 7));
    if (period === "quarter") {
      const curQ = Math.ceil((now.getUTCMonth() + 1) / 3);
      return d.startsWith(y) && getQuarter(d) === curQ;
    }
    return true;
  }

  function computeSummary() {
    const filteredTrades = trades.filter((t) => {
      if (!includePaper && (t.is_paper === 1 || t.is_paper === true)) return false;
      return inPeriod(t.exit_ts_utc || t.entry_ts_utc || t.closed_at || t.date);
    });

    const realizedPnl = filteredTrades.reduce((acc, t) => acc + (Number(t.net_pnl ?? t.pnl ?? 0) || 0), 0);
    const totalFees = filteredTrades.reduce((acc, t) => acc + Math.abs(Number(t.fees ?? t.commission ?? 0) || 0), 0);
    const taxableBase = Math.max(0, realizedPnl - vault.deductibleExpenses);
    const estimatedTax = taxableBase * (vault.effectiveRatePct / 100);

    const periodEntries = vault.entries.filter((e) => inPeriod(e.date));
    const taxSetAside = periodEntries
      .filter((e) => e.kind === "tax_transfer")
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
    const totalWithdrawn = periodEntries
      .filter((e) => e.kind === "withdrawal")
      .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);

    const reserveRemaining = Math.max(0, estimatedTax - taxSetAside);
    const afterTaxNet = realizedPnl - estimatedTax;

    const brokerEquity = accounts
      .filter((a) => includePaper || !(a.is_paper === 1 || a.is_paper === true || String(a.id || "").startsWith("paper")))
      .reduce((acc, a) => acc + (Number(a.current_balance ?? a.starting_balance ?? 0) || 0), 0);
    const liquidNetWorth = brokerEquity + vault.externalCash + taxSetAside;

    const curYear = String(new Date().getUTCFullYear());
    const quarters = [1, 2, 3, 4].map((q) => {
      const qTrades = trades.filter((t) => {
        if (!includePaper && (t.is_paper === 1 || t.is_paper === true)) return false;
        const d = String(t.exit_ts_utc || t.entry_ts_utc || "").slice(0, 10);
        return d.startsWith(curYear) && getQuarter(d) === q;
      });
      const qPnl = qTrades.reduce((acc, t) => acc + (Number(t.net_pnl ?? t.pnl ?? 0) || 0), 0);
      const qTax = Math.max(0, qPnl * (vault.effectiveRatePct / 100));
      const qSaved = vault.entries
        .filter((e) => e.kind === "tax_transfer" && String(e.date || "").startsWith(curYear) && getQuarter(e.date) === q)
        .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
      return { q, count: qTrades.length, pnl: qPnl, estTax: qTax, saved: qSaved };
    });

    return {
      tradeCount: filteredTrades.length,
      realizedPnl,
      totalFees,
      estimatedTax,
      taxSetAside,
      reserveRemaining,
      afterTaxNet,
      totalWithdrawn,
      brokerEquity,
      liquidNetWorth,
      quarters,
      curYear,
    };
  }

  function render() {
    if (destroyed) return;
    const s = computeSummary();

    container.innerHTML = `
      <div style="padding:18px 20px 32px;max-width:920px;display:flex;flex-direction:column;gap:20px;box-sizing:border-box;">
        <div style="display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <h2 style="margin:0;font-size:18px;font-weight:600;color:var(--text-primary, #ECECEC);">Tax Reserve &amp; Cashflow</h2>
            <div style="font-size:12px;color:var(--text-muted, #8A8F98);margin-top:4px;">
              Connected directly to your local trade vault · ${s.tradeCount} closed trade${s.tradeCount === 1 ? "" : "s"} in view
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            ${[
              ["ytd", "YTD"],
              ["quarter", "Quarter"],
              ["month", "Month"],
              ["all", "All Time"],
            ]
              .map(
                ([id, lbl]) =>
                  `<button type="button" class="ui-btn-ghost" data-tx-period="${id}" style="padding:4px 9px;font-size:11.5px;${period === id ? "border-color:var(--accent, #E5C983);color:var(--accent, #E5C983);font-weight:600;" : ""}">${lbl}</button>`
              )
              .join("")}
            <label style="display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--text-muted, #8A8F98);margin-left:6px;cursor:pointer;">
              <input type="checkbox" data-tx-paper ${includePaper ? "checked" : ""} />
              <span>Include paper</span>
            </label>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:16px;padding-bottom:16px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <div style="font-size:11.5px;color:var(--text-muted, #8A8F98);">Realized Net P&amp;L</div>
            <div class="mono" style="font-size:24px;font-weight:600;margin-top:5px;font-variant-numeric:tabular-nums;color:${s.realizedPnl >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${esc(fmtWhole(s.realizedPnl, true))}</div>
            <div style="font-size:11px;color:var(--text-muted, #8A8F98);margin-top:3px;">Fees logged: <span class="mono">${esc(fmtMoney(s.totalFees))}</span></div>
          </div>
          <div>
            <div style="font-size:11.5px;color:var(--text-muted, #8A8F98);">Tax Reserve Remaining</div>
            <div class="mono" style="font-size:24px;font-weight:600;margin-top:5px;font-variant-numeric:tabular-nums;color:var(--accent, #E5C983);">${esc(fmtWhole(s.reserveRemaining))}</div>
            <div style="font-size:11px;color:var(--text-muted, #8A8F98);margin-top:3px;">Est. ${esc(fmtWhole(s.estimatedTax))} · Set aside ${esc(fmtWhole(s.taxSetAside))}</div>
          </div>
          <div>
            <div style="font-size:11.5px;color:var(--text-muted, #8A8F98);">Est. After-Tax Net</div>
            <div class="mono" style="font-size:24px;font-weight:600;margin-top:5px;font-variant-numeric:tabular-nums;color:var(--text-primary, #ECECEC);">${esc(fmtWhole(s.afterTaxNet, true))}</div>
            <div style="font-size:11px;color:var(--text-muted, #8A8F98);margin-top:3px;">Liquid Net Worth: <span class="mono">${esc(fmtWhole(s.liquidNetWorth))}</span></div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px;padding-bottom:16px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div style="display:flex;flex-direction:column;gap:5px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <label style="font-size:11.5px;color:var(--text-muted, #8A8F98);">Est. Effective Tax Rate (%)</label>
              <div style="display:flex;gap:6px;">
                <button type="button" data-tx-preset="25" style="background:none;border:none;padding:0;font-size:10.5px;color:var(--accent, #E5C983);cursor:pointer;">60/40 (25%)</button>
                <button type="button" data-tx-preset="32" style="background:none;border:none;padding:0;font-size:10.5px;color:var(--accent, #E5C983);cursor:pointer;">ST (32%)</button>
              </div>
            </div>
            <input type="number" min="0" max="65" step="0.5" class="ui-input mono" data-tx-rate value="${esc(String(vault.effectiveRatePct))}" style="height:32px;font-size:12.5px;" />
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            <label style="font-size:11.5px;color:var(--text-muted, #8A8F98);">Deductible Data / Software Costs ($)</label>
            <input type="number" min="0" step="any" class="ui-input mono" data-tx-deduct value="${esc(String(vault.deductibleExpenses))}" style="height:32px;font-size:12.5px;" />
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            <label style="font-size:11.5px;color:var(--text-muted, #8A8F98);">External Cash / Savings Outside Broker ($)</label>
            <input type="number" min="0" step="any" class="ui-input mono" data-tx-extcash value="${esc(String(vault.externalCash))}" style="height:32px;font-size:12.5px;" />
          </div>
        </div>

        <div>
          <div style="font-size:13px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:8px;">${esc(s.curYear)} Quarterly Breakdown</div>
          <div style="display:grid;grid-template-columns:80px 1fr 1fr 1fr;gap:10px;padding:6px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));font-size:11px;color:var(--text-muted, #8A8F98);">
            <span>Quarter</span>
            <span style="text-align:right;">Realized P&amp;L</span>
            <span style="text-align:right;">Est. Tax</span>
            <span style="text-align:right;">Set Aside</span>
          </div>
          ${s.quarters
            .map(
              (q) => `
                <div style="display:grid;grid-template-columns:80px 1fr 1fr 1fr;gap:10px;padding:8px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12.5px;align-items:center;">
                  <span class="mono" style="color:var(--text-primary, #ECECEC);">Q${q.q} <span style="font-size:10.5px;color:var(--text-muted, #8A8F98);">(${q.count})</span></span>
                  <span class="mono" style="text-align:right;color:${q.pnl >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${esc(fmtWhole(q.pnl, true))}</span>
                  <span class="mono" style="text-align:right;color:var(--accent, #E5C983);">${esc(fmtWhole(q.estTax))}</span>
                  <span class="mono" style="text-align:right;color:var(--text-primary, #ECECEC);">${esc(fmtWhole(q.saved))}</span>
                </div>`
            )
            .join("")}
        </div>

        <div style="padding-top:4px;">
          <div style="font-size:13px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:8px;">Log Tax Transfer or Withdrawal</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;align-items:center;">
            <input type="date" class="ui-input mono" data-tx-edate value="${esc(draft.date)}" style="height:32px;font-size:12px;width:100%;" />
            <select class="ui-input" data-tx-ekind style="height:32px;font-size:12px;width:100%;">
              <option value="tax_transfer" ${draft.kind === "tax_transfer" ? "selected" : ""}>Tax Reserve Transfer</option>
              <option value="withdrawal" ${draft.kind === "withdrawal" ? "selected" : ""}>Trading Withdrawal</option>
              <option value="deposit" ${draft.kind === "deposit" ? "selected" : ""}>Capital Deposit</option>
            </select>
            <input type="number" min="0" step="any" placeholder="Amount ($)" class="ui-input mono" data-tx-eamt value="${esc(draft.amount)}" style="height:32px;font-size:12px;width:100%;" />
            <input type="text" placeholder="Note (e.g. Q1 set-aside)…" maxlength="100" class="ui-input" data-tx-enote value="${esc(draft.note)}" style="height:32px;font-size:12px;width:100%;" />
            <button type="button" class="ui-btn-primary" data-tx-add style="height:32px;padding:0 14px;font-size:12px;justify-content:center;">Log</button>
          </div>

          ${
            vault.entries.length
              ? `<div style="margin-top:12px;">
                   ${vault.entries
                     .slice(0, 12)
                     .map((e) => {
                       const lbl = e.kind === "tax_transfer" ? "Tax Reserve" : e.kind === "withdrawal" ? "Withdrawal" : "Deposit";
                       return `
                         <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;">
                           <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1 1 180px;">
                             <span class="mono" style="color:var(--text-muted, #8A8F98);flex:0 0 auto;">${esc(e.date)}</span>
                             <span style="color:var(--text-primary, #ECECEC);flex:0 0 auto;">${esc(lbl)}</span>
                             <span style="color:var(--text-muted, #8A8F98);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(e.note || "")}</span>
                           </div>
                           <div style="display:flex;align-items:center;gap:8px;flex:0 0 auto;">
                             <span class="mono" style="color:${e.kind === "tax_transfer" ? "var(--accent, #E5C983)" : "var(--text-primary, #ECECEC)"};">${esc(fmtMoney(e.amount))}</span>
                             <button type="button" data-tx-del="${esc(e.id)}" style="background:none;border:none;color:var(--text-muted, #8A8F98);cursor:pointer;font-size:14px;padding:0 4px;" title="Delete">×</button>
                           </div>
                         </div>`;
                     })
                     .join("")}
                 </div>`
              : `<div style="font-size:12px;color:var(--text-muted, #8A8F98);padding:12px 0;">No transfers or withdrawals logged yet. Everything saves locally in your TradeLocal vault.</div>`
          }
        </div>

        <div style="font-size:11px;color:var(--text-muted, #8A8F98);padding-top:6px;border-top:1px solid var(--border-hairline, rgba(255,255,255,0.06));">
          Personal planning estimate only — verify tax rates, wash sales, and quarterly obligations with a qualified tax professional.
        </div>
      </div>
    `;

    container.querySelectorAll("[data-tx-period]").forEach((btn) => {
      btn.addEventListener("click", () => {
        period = btn.dataset.txPeriod || "ytd";
        render();
      });
    });
    container.querySelector("[data-tx-paper]")?.addEventListener("change", (e) => {
      includePaper = Boolean(e.target.checked);
      render();
    });
    container.querySelectorAll("[data-tx-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        vault.effectiveRatePct = Number(btn.dataset.txPreset) || 28;
        await saveVault();
        render();
      });
    });
    container.querySelector("[data-tx-rate]")?.addEventListener("change", async (e) => {
      vault.effectiveRatePct = Math.max(0, Math.min(65, Number(e.target.value) || 0));
      await saveVault();
      render();
    });
    container.querySelector("[data-tx-deduct]")?.addEventListener("change", async (e) => {
      vault.deductibleExpenses = Math.max(0, Number(e.target.value) || 0);
      await saveVault();
      render();
    });
    container.querySelector("[data-tx-extcash]")?.addEventListener("change", async (e) => {
      vault.externalCash = Math.max(0, Number(e.target.value) || 0);
      await saveVault();
      render();
    });
    container.querySelector("[data-tx-edate]")?.addEventListener("change", (e) => {
      draft.date = String(e.target.value || "").slice(0, 10);
    });
    container.querySelector("[data-tx-ekind]")?.addEventListener("change", (e) => {
      draft.kind = String(e.target.value || "tax_transfer");
    });
    container.querySelector("[data-tx-eamt]")?.addEventListener("input", (e) => {
      draft.amount = String(e.target.value || "");
    });
    container.querySelector("[data-tx-enote]")?.addEventListener("input", (e) => {
      draft.note = String(e.target.value || "").slice(0, 100);
    });
    container.querySelector("[data-tx-add]")?.addEventListener("click", async () => {
      const amt = Number(draft.amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        ctx.showToast?.("Enter a positive dollar amount", "error");
        return;
      }
      vault.entries = [
        {
          id: `cf_${Date.now().toString(36)}`,
          date: draft.date || new Date().toISOString().slice(0, 10),
          kind: draft.kind || "tax_transfer",
          amount: amt,
          note: String(draft.note || "").trim().slice(0, 100),
        },
        ...vault.entries,
      ].slice(0, 200);
      draft.amount = "";
      draft.note = "";
      render();
      await saveVault();
      ctx.showToast?.("Logged cashflow entry locally", "success");
    });
    container.querySelectorAll("[data-tx-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = String(btn.dataset.txDel || "");
        vault.entries = vault.entries.filter((e) => e.id !== id);
        render();
        await saveVault();
      });
    });
  }

  render();
  loadAll();
  return () => {
    destroyed = true;
  };
}

export const render = mount;
