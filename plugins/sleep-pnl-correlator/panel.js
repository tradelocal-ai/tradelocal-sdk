/**
 * TradeLocal.ai Right-Panel App: Sleep & Tilt vs. Real P&L Correlator.
 * Runs 100% offline in Universal JS across Desktop, Web, and Mobile.
 * Uses the Core Vault Bridge (`ctx.getTrades`, `ctx.getData`, `ctx.setData`, `ctx.showToast`).
 */

const MOODS = ["Calm", "Alert", "Tired", "Stressed", "FOMO"];
const QUICK_HOURS = [4.5, 5.5, 6.5, 7.5, 8.5];

function isoDateOffset(daysAgo) {
  const dt = new Date(Date.now() - daysAgo * 86400000);
  return dt.toISOString().slice(0, 10);
}

function buildSampleDataset() {
  const sampleLogs = [
    { date: isoDateOffset(13), hours: 7.5, mood: "Calm", note: "Full rest before open" },
    { date: isoDateOffset(12), hours: 8.0, mood: "Calm", note: "Clear pre-market levels" },
    { date: isoDateOffset(11), hours: 5.0, mood: "Tired", note: "Late screen time" },
    { date: isoDateOffset(10), hours: 4.5, mood: "FOMO", note: "Chased opening spike" },
    { date: isoDateOffset(9), hours: 7.0, mood: "Alert", note: "Waited for pullback" },
    { date: isoDateOffset(8), hours: 5.5, mood: "Stressed", note: "Rushed morning" },
    { date: isoDateOffset(7), hours: 8.0, mood: "Calm", note: "Zero revenge trades" },
    { date: isoDateOffset(6), hours: 6.5, mood: "Alert", note: "Stopped after 2 wins" },
    { date: isoDateOffset(5), hours: 4.5, mood: "FOMO", note: "Overtraded chop" },
    { date: isoDateOffset(4), hours: 7.5, mood: "Calm", note: "Clean execution" },
    { date: isoDateOffset(3), hours: 7.0, mood: "Calm", note: "Stuck to 1R cap" },
    { date: isoDateOffset(2), hours: 5.0, mood: "Tired", note: "Cut winner early" },
    { date: isoDateOffset(1), hours: 8.0, mood: "Calm", note: "Patient A+ entry" },
  ];
  const sampleTrades = [
    { exit_ts_utc: `${isoDateOffset(13)}T15:10:00Z`, net_pnl: 420, r_multiple: 1.7 },
    { exit_ts_utc: `${isoDateOffset(12)}T14:45:00Z`, net_pnl: 310, r_multiple: 1.2 },
    { exit_ts_utc: `${isoDateOffset(11)}T15:05:00Z`, net_pnl: -260, r_multiple: -1.0 },
    { exit_ts_utc: `${isoDateOffset(10)}T14:20:00Z`, net_pnl: -510, r_multiple: -2.0 },
    { exit_ts_utc: `${isoDateOffset(9)}T15:30:00Z`, net_pnl: 280, r_multiple: 1.1 },
    { exit_ts_utc: `${isoDateOffset(8)}T14:55:00Z`, net_pnl: -340, r_multiple: -1.4 },
    { exit_ts_utc: `${isoDateOffset(7)}T15:15:00Z`, net_pnl: 490, r_multiple: 2.0 },
    { exit_ts_utc: `${isoDateOffset(6)}T14:40:00Z`, net_pnl: 190, r_multiple: 0.8 },
    { exit_ts_utc: `${isoDateOffset(5)}T15:50:00Z`, net_pnl: -440, r_multiple: -1.8 },
    { exit_ts_utc: `${isoDateOffset(4)}T15:00:00Z`, net_pnl: 360, r_multiple: 1.4 },
    { exit_ts_utc: `${isoDateOffset(3)}T14:50:00Z`, net_pnl: 240, r_multiple: 1.0 },
    { exit_ts_utc: `${isoDateOffset(2)}T15:25:00Z`, net_pnl: -180, r_multiple: -0.7 },
    { exit_ts_utc: `${isoDateOffset(1)}T15:05:00Z`, net_pnl: 530, r_multiple: 2.1 },
  ];
  return { sampleLogs, sampleTrades };
}

function fmtMoney(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function fmtPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${Math.round(n)}%`;
}

function fmtR(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}R`;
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
  let logs = [];
  let trades = [];
  let useSample = false;
  let draft = {
    date: isoDateOffset(0),
    hours: 7.5,
    mood: "Calm",
    note: "",
  };

  async function loadAll() {
    try {
      const saved = await Promise.resolve(ctx.getData?.("sleep_pnl_logs_v1", []));
      logs = Array.isArray(saved) ? saved.filter((x) => x && x.date) : [];
    } catch (_) {
      logs = [];
    }
    try {
      const list = (await ctx.getTrades?.()) || [];
      trades = Array.isArray(list) ? list : [];
    } catch (_) {
      trades = [];
    }
    const existingToday = logs.find((r) => r.date === draft.date);
    if (existingToday) {
      draft.hours = Number(existingToday.hours) || 7.5;
      draft.mood = MOODS.includes(existingToday.mood) ? existingToday.mood : "Calm";
      draft.note = String(existingToday.note || "");
    }
    render();
  }

  async function saveLogs() {
    try {
      await Promise.resolve(ctx.setData?.("sleep_pnl_logs_v1", logs));
    } catch (_) {}
  }

  function computeAnalytics() {
    const activeLogs = useSample ? buildSampleDataset().sampleLogs : logs;
    const activeTrades = useSample ? buildSampleDataset().sampleTrades : trades;

    const byDate = new Map();
    for (const tr of activeTrades) {
      const d = String(tr.exit_ts_utc || tr.entry_ts_utc || tr.closed_at || tr.date || "").slice(0, 10);
      if (!d) continue;
      const cur = byDate.get(d) || { pnl: 0, r: 0, count: 0, wins: 0 };
      const pnl = Number(tr.net_pnl ?? tr.pnl ?? 0) || 0;
      const rVal = Number(tr.r_multiple ?? tr.net_r ?? 0) || 0;
      cur.pnl += pnl;
      cur.r += rVal;
      cur.count += 1;
      if (pnl > 0) cur.wins += 1;
      byDate.set(d, cur);
    }

    const sleepBuckets = [
      { id: "low", label: "Under 6h", test: (h) => h < 6, days: 0, pnl: 0, r: 0, trades: 0, wins: 0 },
      { id: "mid", label: "6h – 7h", test: (h) => h >= 6 && h < 7, days: 0, pnl: 0, r: 0, trades: 0, wins: 0 },
      { id: "high", label: "7h+", test: (h) => h >= 7, days: 0, pnl: 0, r: 0, trades: 0, wins: 0 },
    ];

    const moodMap = new Map(MOODS.map((m) => [m, { mood: m, days: 0, pnl: 0, r: 0, trades: 0, wins: 0 }]));
    let matchedDays = 0;

    for (const row of activeLogs) {
      const day = byDate.get(String(row.date || "").slice(0, 10));
      if (!day) continue;
      matchedDays += 1;
      const hrs = Number(row.hours) || 0;
      const bucket = sleepBuckets.find((b) => b.test(hrs));
      if (bucket) {
        bucket.days += 1;
        bucket.pnl += day.pnl;
        bucket.r += day.r;
        bucket.trades += day.count;
        bucket.wins += day.wins;
      }
      const mKey = MOODS.includes(row.mood) ? row.mood : "Calm";
      const mRec = moodMap.get(mKey);
      if (mRec) {
        mRec.days += 1;
        mRec.pnl += day.pnl;
        mRec.r += day.r;
        mRec.trades += day.count;
        mRec.wins += day.wins;
      }
    }

    const lowB = sleepBuckets[0];
    const highB = sleepBuckets[2];
    const calmRec = moodMap.get("Calm");
    const stressDays = ["Tired", "Stressed", "FOMO"].map((k) => moodMap.get(k));
    const stressTrades = stressDays.reduce((acc, x) => acc + (x?.trades || 0), 0);
    const stressWins = stressDays.reduce((acc, x) => acc + (x?.wins || 0), 0);

    let insight = "Log your morning sleep and state to correlate with your real trade log.";
    if (lowB.days > 0 && highB.days > 0) {
      const lowAvg = lowB.pnl / lowB.days;
      const highAvg = highB.pnl / highB.days;
      const diff = highAvg - lowAvg;
      if (diff > 0) {
        insight = `Sessions under 6h sleep average ${fmtMoney(lowAvg)} vs ${fmtMoney(highAvg)} on 7h+ days (${fmtMoney(-diff)} sleep gap per session).`;
      } else {
        insight = `Under 6h averages ${fmtMoney(lowAvg)} (${lowB.days}d) vs ${fmtMoney(highAvg)} on 7h+ days (${highB.days}d).`;
      }
    } else if (matchedDays > 0) {
      insight = `${matchedDays} session(s) matched with your trade log. Log both rested and low-sleep days to measure your sleep gap.`;
    }

    return {
      activeLogs,
      byDate,
      matchedDays,
      sleepBuckets,
      moodRows: Array.from(moodMap.values()).filter((x) => x.days > 0),
      lowAvg: lowB.days ? lowB.pnl / lowB.days : null,
      highAvg: highB.days ? highB.pnl / highB.days : null,
      calmWr: calmRec && calmRec.trades ? (calmRec.wins / calmRec.trades) * 100 : null,
      stressWr: stressTrades ? (stressWins / stressTrades) * 100 : null,
      insight,
    };
  }

  function render() {
    if (destroyed) return;
    const a = computeAnalytics();

    container.innerHTML = `
      <div style="padding:14px 16px 24px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <div style="font-size:13px;font-weight:600;color:var(--text-primary, #ECECEC);">Sleep &amp; Tilt vs. Real P&amp;L</div>
            <div style="font-size:11px;color:var(--text-muted, #8A8F98);margin-top:2px;">
              ${useSample ? "Sample 14-day preview · vault untouched" : `${a.matchedDays} matched day${a.matchedDays === 1 ? "" : "s"} · ${trades.length} trade${trades.length === 1 ? "" : "s"}`}
            </div>
          </div>
          <button type="button" class="ui-btn-ghost" data-sp-sample style="padding:4px 8px;font-size:11px;">
            ${useSample ? "Use My Vault" : "Sample"}
          </button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-bottom:12px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">&lt;6h Avg/Day</div>
            <div class="mono" style="font-size:16px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums;color:${a.lowAvg != null && a.lowAvg < 0 ? "var(--neg, #CE6D51)" : "var(--text-primary, #ECECEC)"};">${esc(fmtMoney(a.lowAvg))}</div>
          </div>
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">7h+ Avg/Day</div>
            <div class="mono" style="font-size:16px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums;color:${a.highAvg != null && a.highAvg >= 0 ? "var(--pos, #6AB070)" : "var(--text-primary, #ECECEC)"};">${esc(fmtMoney(a.highAvg))}</div>
          </div>
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">Calm Win %</div>
            <div class="mono" style="font-size:16px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums;color:var(--accent, #E5C983);">${esc(fmtPct(a.calmWr))}</div>
            ${a.stressWr != null ? `<div style="font-size:10px;color:var(--text-muted, #8A8F98);">Tilt ${esc(fmtPct(a.stressWr))}</div>` : ""}
          </div>
        </div>

        <div style="font-size:11.5px;line-height:1.45;color:var(--text-sec, #A8ACB4);">${esc(a.insight)}</div>

        <div style="display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span style="font-size:11.5px;font-weight:600;color:var(--text-primary, #ECECEC);">Morning Check-In</span>
            <input type="date" class="ui-input mono" data-sp-date value="${esc(draft.date)}" style="height:26px;font-size:11px;width:128px;" />
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="font-size:11px;color:var(--text-muted, #8A8F98);">Sleep (hrs)</span>
            <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
              ${QUICK_HOURS.map(
                (h) =>
                  `<button type="button" class="ui-btn-ghost mono" data-sp-qh="${h}" style="padding:2px 6px;font-size:11px;${Number(draft.hours) === h ? "border-color:var(--accent, #E5C983);color:var(--accent, #E5C983);" : ""}">${h}h</button>`
              ).join("")}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:92px 1fr;gap:8px;">
            <input type="number" step="0.5" min="0" max="16" class="ui-input mono" data-sp-hours value="${esc(String(draft.hours))}" style="height:30px;font-size:12px;" />
            <select class="ui-input" data-sp-mood style="height:30px;font-size:12px;">
              ${MOODS.map((m) => `<option value="${esc(m)}" ${draft.mood === m ? "selected" : ""}>${esc(m)}</option>`).join("")}
            </select>
          </div>

          <div style="display:flex;gap:6px;">
            <input type="text" class="ui-input" data-sp-note value="${esc(draft.note)}" placeholder="Optional note (e.g. rested, rushed open)…" maxlength="120" style="flex:1;height:30px;font-size:12px;" />
            <button type="button" class="ui-btn-primary" data-sp-save style="height:30px;padding:0 12px;font-size:12px;">Save</button>
          </div>
        </div>

        <div style="padding-top:10px;border-top:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div style="font-size:11.5px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:6px;">By Sleep Bucket</div>
          ${a.sleepBuckets
            .map((b) => {
              const avg = b.days ? b.pnl / b.days : null;
              const wr = b.trades ? (b.wins / b.trades) * 100 : null;
              return `
                <div style="display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;">
                  <span style="color:var(--text-primary, #ECECEC);">${esc(b.label)} <span class="mono" style="font-size:10.5px;color:var(--text-muted, #8A8F98);">(${b.days}d)</span></span>
                  <span class="mono" style="font-size:11.5px;color:var(--text-muted, #8A8F98);">${esc(fmtPct(wr))}</span>
                  <span class="mono" style="text-align:right;color:${avg == null ? "var(--text-muted, #8A8F98)" : avg >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${esc(fmtMoney(avg))}</span>
                </div>`;
            })
            .join("")}
        </div>

        ${
          a.moodRows.length
            ? `<div style="padding-top:6px;">
                 <div style="font-size:11.5px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:6px;">By Mental State</div>
                 ${a.moodRows
                   .map((m) => {
                     const wr = m.trades ? (m.wins / m.trades) * 100 : null;
                     return `
                       <div style="display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;">
                         <span style="color:var(--text-primary, #ECECEC);">${esc(m.mood)} <span class="mono" style="font-size:10.5px;color:var(--text-muted, #8A8F98);">(${m.days}d)</span></span>
                         <span class="mono" style="font-size:11.5px;color:var(--text-muted, #8A8F98);">${esc(fmtPct(wr))}</span>
                         <span class="mono" style="text-align:right;color:${m.pnl >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${esc(fmtMoney(m.pnl))}</span>
                       </div>`;
                   })
                   .join("")}
               </div>`
            : ""
        }

        ${
          !useSample && logs.length
            ? `<div style="padding-top:6px;">
                 <div style="font-size:11.5px;font-weight:600;color:var(--text-primary, #ECECEC);margin-bottom:6px;">Recent Check-Ins</div>
                 ${logs
                   .slice(0, 7)
                   .map((row) => {
                     const day = a.byDate.get(row.date);
                     return `
                       <div style="display:grid;grid-template-columns:82px 1fr auto auto;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:11.5px;">
                         <span class="mono" style="color:var(--text-muted, #8A8F98);">${esc(row.date)}</span>
                         <span style="color:var(--text-primary, #ECECEC);">${esc(String(row.hours))}h · ${esc(row.mood)}</span>
                         <span class="mono" style="color:${!day ? "var(--text-muted, #8A8F98)" : day.pnl >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${day ? esc(fmtR(day.r)) : "—"}</span>
                         <button type="button" data-sp-del="${esc(row.date)}" style="background:none;border:none;color:var(--text-muted, #8A8F98);cursor:pointer;padding:0 2px;font-size:13px;" title="Remove">×</button>
                       </div>`;
                   })
                   .join("")}
               </div>`
            : ""
        }
      </div>
    `;

    container.querySelector("[data-sp-sample]")?.addEventListener("click", () => {
      useSample = !useSample;
      render();
    });
    container.querySelector("[data-sp-date]")?.addEventListener("change", (e) => {
      draft.date = String(e.target.value || isoDateOffset(0)).slice(0, 10);
      const hit = logs.find((r) => r.date === draft.date);
      if (hit) {
        draft.hours = Number(hit.hours) || 7.5;
        draft.mood = MOODS.includes(hit.mood) ? hit.mood : "Calm";
        draft.note = String(hit.note || "");
      }
      render();
    });
    container.querySelectorAll("[data-sp-qh]").forEach((btn) => {
      btn.addEventListener("click", () => {
        draft.hours = Number(btn.dataset.spQh) || 7.5;
        render();
      });
    });
    container.querySelector("[data-sp-hours]")?.addEventListener("input", (e) => {
      draft.hours = Math.max(0, Math.min(16, Number(e.target.value) || 0));
    });
    container.querySelector("[data-sp-mood]")?.addEventListener("change", (e) => {
      draft.mood = MOODS.includes(e.target.value) ? e.target.value : "Calm";
    });
    container.querySelector("[data-sp-note]")?.addEventListener("input", (e) => {
      draft.note = String(e.target.value || "").slice(0, 120);
    });
    container.querySelector("[data-sp-save]")?.addEventListener("click", async () => {
      useSample = false;
      const entry = {
        date: draft.date || isoDateOffset(0),
        hours: Math.max(0, Math.min(16, Number(draft.hours) || 0)),
        mood: MOODS.includes(draft.mood) ? draft.mood : "Calm",
        note: String(draft.note || "").trim().slice(0, 120),
      };
      logs = [entry, ...logs.filter((r) => r.date !== entry.date)]
        .sort((x, y) => String(y.date).localeCompare(String(x.date)))
        .slice(0, 180);
      render();
      await saveLogs();
      ctx.showToast?.(`Saved ${entry.hours}h · ${entry.mood}`, "success");
    });
    container.querySelectorAll("[data-sp-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const d = String(btn.dataset.spDel || "");
        logs = logs.filter((r) => r.date !== d);
        render();
        await saveLogs();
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
