/**
 * TradeLocal.ai Right-Panel App: Drawdown Cooldown & Focus Timer.
 * Reads today's real trades from the Core Vault Bridge and runs a calm local
 * cooldown or focus timer right beside live candles.
 */

const RESET_STEPS = [
  { id: "away", label: "Hands off execution for the full cooldown" },
  { id: "emotion", label: "Write down trigger & emotion from last trade" },
  { id: "cap", label: "Verify remaining daily risk limit before resuming" },
];

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function fmtClock(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function fmtR(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "0.00R";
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
  let timerId = null;
  let unsubSym = null;

  let prefs = {
    maxLossStreak: 2,
    maxDailyTrades: 5,
    cooldownMinutes: 15,
    focusMinutes: 25,
    cooldownsCompleted: 0,
    focusCompleted: 0,
  };

  let session = {
    tradesToday: 0,
    lossStreak: 0,
    netR: 0,
    netPnl: 0,
  };

  let mode = "cooldown"; // "cooldown" | "focus"
  let totalSeconds = 15 * 60;
  let remainingSeconds = 15 * 60;
  let running = false;
  let resetChecks = { away: false, emotion: false, cap: false };
  let showRules = false;

  async function loadPrefs() {
    try {
      const saved = await Promise.resolve(ctx.getData?.("tilt_timer_prefs_v1", null));
      if (saved && typeof saved === "object") {
        if (Number.isFinite(Number(saved.maxLossStreak)) && Number(saved.maxLossStreak) >= 1) prefs.maxLossStreak = Math.floor(Number(saved.maxLossStreak));
        if (Number.isFinite(Number(saved.maxDailyTrades)) && Number(saved.maxDailyTrades) >= 1) prefs.maxDailyTrades = Math.floor(Number(saved.maxDailyTrades));
        if (Number.isFinite(Number(saved.cooldownMinutes)) && Number(saved.cooldownMinutes) >= 1) prefs.cooldownMinutes = Math.floor(Number(saved.cooldownMinutes));
        if (Number.isFinite(Number(saved.focusMinutes)) && Number(saved.focusMinutes) >= 1) prefs.focusMinutes = Math.floor(Number(saved.focusMinutes));
        if (Number.isFinite(Number(saved.cooldownsCompleted))) prefs.cooldownsCompleted = Math.max(0, Math.floor(Number(saved.cooldownsCompleted)));
        if (Number.isFinite(Number(saved.focusCompleted))) prefs.focusCompleted = Math.max(0, Math.floor(Number(saved.focusCompleted)));
      }
    } catch (_) {}
    totalSeconds = (mode === "focus" ? prefs.focusMinutes : prefs.cooldownMinutes) * 60;
    remainingSeconds = totalSeconds;
  }

  async function savePrefs() {
    try {
      await Promise.resolve(ctx.setData?.("tilt_timer_prefs_v1", prefs));
    } catch (_) {}
  }

  async function refreshSessionStats() {
    let list = [];
    try {
      list = (await ctx.getTrades?.()) || [];
    } catch (_) {
      list = [];
    }
    if (!Array.isArray(list)) list = [];
    const today = todayUtc();
    const sorted = [...list].sort((a, b) =>
      String(a.exit_ts_utc || a.entry_ts_utc || "").localeCompare(String(b.exit_ts_utc || b.entry_ts_utc || ""))
    );
    const todayTrades = sorted.filter((t) => String(t.exit_ts_utc || t.entry_ts_utc || "").slice(0, 10) === today);
    const streakPool = todayTrades.length ? todayTrades : sorted.slice(-10);
    let streak = 0;
    for (let i = streakPool.length - 1; i >= 0; i -= 1) {
      const pnl = Number(streakPool[i].net_pnl ?? streakPool[i].pnl ?? 0) || 0;
      if (pnl < 0) streak += 1;
      else break;
    }
    session = {
      tradesToday: todayTrades.length,
      lossStreak: streak,
      netR: todayTrades.reduce((acc, t) => acc + (Number(t.r_multiple ?? t.net_r ?? 0) || 0), 0),
      netPnl: todayTrades.reduce((acc, t) => acc + (Number(t.net_pnl ?? t.pnl ?? 0) || 0), 0),
    };
  }

  function stopClock() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    running = false;
  }

  function startClock() {
    if (running) return;
    if (remainingSeconds <= 0) {
      remainingSeconds = totalSeconds;
    }
    running = true;
    timerId = setInterval(async () => {
      if (destroyed) {
        stopClock();
        return;
      }
      remainingSeconds = Math.max(0, remainingSeconds - 1);
      if (remainingSeconds === 0) {
        stopClock();
        if (mode === "focus") prefs.focusCompleted += 1;
        else prefs.cooldownsCompleted += 1;
        await savePrefs();
        ctx.showToast?.(mode === "focus" ? "Focus block complete" : "Cooldown complete — ready to reassess calmly", "success");
      }
      updateTickDisplay();
      if (!running) render();
    }, 1000);
    render();
  }

  function updateTickDisplay() {
    const clockEl = container.querySelector("[data-tt-clock]");
    const barEl = container.querySelector("[data-tt-bar]");
    if (clockEl) clockEl.textContent = fmtClock(remainingSeconds);
    if (barEl) {
      const pct = totalSeconds > 0 ? Math.max(0, Math.min(100, ((totalSeconds - remainingSeconds) / totalSeconds) * 100)) : 0;
      barEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  function render() {
    if (destroyed) return;
    const hitLossCap = session.lossStreak >= prefs.maxLossStreak;
    const hitTradeCap = session.tradesToday >= prefs.maxDailyTrades;
    const alertActive = hitLossCap || hitTradeCap;
    const statusDotColor = alertActive ? "var(--neg, #CE6D51)" : "var(--pos, #6AB070)";
    const statusText = hitLossCap
      ? `Cooldown recommended (${session.lossStreak} consecutive losses)`
      : hitTradeCap
        ? `Daily trade cap reached (${session.tradesToday}/${prefs.maxDailyTrades})`
        : "Guardrails intact";

    const pct = totalSeconds > 0 ? Math.max(0, Math.min(100, ((totalSeconds - remainingSeconds) / totalSeconds) * 100)) : 0;
    const checkedCount = RESET_STEPS.filter((s) => resetChecks[s.id]).length;

    container.innerHTML = `
      <div style="padding:14px 16px 24px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:10px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <div style="font-size:13px;font-weight:600;color:var(--text-primary, #ECECEC);">Cooldown &amp; Focus Timer</div>
            <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:${alertActive ? "var(--neg, #CE6D51)" : "var(--text-muted, #8A8F98)"};margin-top:3px;">
              <span style="width:6px;height:6px;border-radius:50%;background:${statusDotColor};display:inline-block;flex:0 0 auto;"></span>
              <span>${esc(statusText)}</span>
            </div>
          </div>
          <button type="button" class="ui-btn-ghost" data-tt-refresh style="padding:4px 8px;font-size:11px;">Refresh</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-bottom:12px;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">Loss Streak</div>
            <div class="mono" style="font-size:17px;font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums;color:${hitLossCap ? "var(--neg, #CE6D51)" : "var(--text-primary, #ECECEC)"};">${session.lossStreak} / ${prefs.maxLossStreak}</div>
          </div>
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">Today Trades</div>
            <div class="mono" style="font-size:17px;font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums;color:${hitTradeCap ? "var(--neg, #CE6D51)" : "var(--text-primary, #ECECEC)"};">${session.tradesToday} / ${prefs.maxDailyTrades}</div>
          </div>
          <div>
            <div style="font-size:10.5px;color:var(--text-muted, #8A8F98);">Today Net</div>
            <div class="mono" style="font-size:17px;font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums;color:${session.netR >= 0 ? "var(--pos, #6AB070)" : "var(--neg, #CE6D51)"};">${esc(fmtR(session.netR))}</div>
          </div>
        </div>

        <div style="display:flex;gap:6px;">
          <button type="button" class="ui-btn-ghost" data-tt-mode="cooldown" style="flex:1;justify-content:center;padding:5px 8px;font-size:12px;${mode === "cooldown" ? "border-color:var(--accent, #E5C983);color:var(--accent, #E5C983);font-weight:600;" : ""}">Cooldown (${prefs.cooldownMinutes}m)</button>
          <button type="button" class="ui-btn-ghost" data-tt-mode="focus" style="flex:1;justify-content:center;padding:5px 8px;font-size:12px;${mode === "focus" ? "border-color:var(--accent, #E5C983);color:var(--accent, #E5C983);font-weight:600;" : ""}">Focus (${prefs.focusMinutes}m)</button>
        </div>

        <div style="padding:10px 0 4px;">
          <div class="mono" data-tt-clock style="font-size:38px;font-weight:600;letter-spacing:-0.02em;color:var(--text-primary, #ECECEC);font-variant-numeric:tabular-nums;line-height:1.1;">${esc(fmtClock(remainingSeconds))}</div>
          <div style="height:2px;background:var(--border-hairline, rgba(255,255,255,0.1));margin-top:10px;overflow:hidden;">
            <div data-tt-bar style="height:100%;width:${pct.toFixed(1)}%;background:${mode === "cooldown" ? "var(--neg, #CE6D51)" : "var(--accent, #E5C983)"};transition:width 0.3s linear;"></div>
          </div>
          <div style="display:flex;gap:6px;margin-top:12px;">
            <button type="button" class="ui-btn-primary" data-tt-toggle style="flex:1;justify-content:center;height:32px;font-size:12px;">${running ? "Pause" : remainingSeconds < totalSeconds && remainingSeconds > 0 ? "Resume" : "Start"}</button>
            <button type="button" class="ui-btn-ghost" data-tt-reset style="height:32px;padding:0 12px;font-size:12px;">Reset</button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px;">
            <span style="font-size:11px;color:var(--text-muted, #8A8F98);">Quick preset:</span>
            <div style="display:flex;gap:4px;">
              ${[5, 10, 15, 25, 45]
                .map(
                  (m) =>
                    `<button type="button" class="ui-btn-ghost mono" data-tt-min="${m}" style="padding:2px 6px;font-size:11px;">${m}m</button>`
                )
                .join("")}
            </div>
          </div>
        </div>

        <div style="padding-top:10px;border-top:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <span style="font-size:11.5px;font-weight:600;color:var(--text-primary, #ECECEC);">Mental Reset Protocol</span>
            <span class="mono" style="font-size:11px;color:var(--text-muted, #8A8F98);">${checkedCount}/${RESET_STEPS.length}</span>
          </div>
          ${RESET_STEPS.map(
            (st) => `
              <label style="display:flex;align-items:flex-start;gap:8px;padding:6px 0;border-bottom:1px solid var(--border-hairline, rgba(255,255,255,0.06));font-size:12px;cursor:pointer;">
                <input type="checkbox" data-tt-step="${esc(st.id)}" ${resetChecks[st.id] ? "checked" : ""} style="margin-top:2px;" />
                <span style="${resetChecks[st.id] ? "text-decoration:line-through;color:var(--text-muted, #8A8F98);" : "color:var(--text-primary, #ECECEC);"}">${esc(st.label)}</span>
              </label>`
          ).join("")}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--text-muted, #8A8F98);">
          <span>Completed: <span class="mono" style="color:var(--text-primary, #ECECEC);">${prefs.cooldownsCompleted}</span> cooldowns · <span class="mono" style="color:var(--text-primary, #ECECEC);">${prefs.focusCompleted}</span> focus</span>
          <button type="button" data-tt-rules-toggle style="background:none;border:none;padding:0;font-size:11px;color:var(--accent, #E5C983);cursor:pointer;">${showRules ? "Hide limits" : "Edit limits"}</button>
        </div>

        ${
          showRules
            ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding-top:8px;border-top:1px solid var(--border-hairline, rgba(255,255,255,0.08));">
                 <label style="font-size:11px;color:var(--text-muted, #8A8F98);">Max Loss Streak
                   <input type="number" min="1" max="10" class="ui-input mono" data-tt-p="maxLossStreak" value="${prefs.maxLossStreak}" style="width:100%;height:28px;margin-top:4px;font-size:12px;" />
                 </label>
                 <label style="font-size:11px;color:var(--text-muted, #8A8F98);">Max Daily Trades
                   <input type="number" min="1" max="50" class="ui-input mono" data-tt-p="maxDailyTrades" value="${prefs.maxDailyTrades}" style="width:100%;height:28px;margin-top:4px;font-size:12px;" />
                 </label>
                 <label style="font-size:11px;color:var(--text-muted, #8A8F98);">Cooldown (min)
                   <input type="number" min="1" max="120" class="ui-input mono" data-tt-p="cooldownMinutes" value="${prefs.cooldownMinutes}" style="width:100%;height:28px;margin-top:4px;font-size:12px;" />
                 </label>
                 <label style="font-size:11px;color:var(--text-muted, #8A8F98);">Focus (min)
                   <input type="number" min="1" max="120" class="ui-input mono" data-tt-p="focusMinutes" value="${prefs.focusMinutes}" style="width:100%;height:28px;margin-top:4px;font-size:12px;" />
                 </label>
               </div>`
            : ""
        }
      </div>
    `;

    container.querySelector("[data-tt-refresh]")?.addEventListener("click", async () => {
      await refreshSessionStats();
      render();
    });
    container.querySelectorAll("[data-tt-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopClock();
        mode = btn.dataset.ttMode === "focus" ? "focus" : "cooldown";
        totalSeconds = (mode === "focus" ? prefs.focusMinutes : prefs.cooldownMinutes) * 60;
        remainingSeconds = totalSeconds;
        render();
      });
    });
    container.querySelector("[data-tt-toggle]")?.addEventListener("click", () => {
      if (running) {
        stopClock();
        render();
      } else {
        startClock();
      }
    });
    container.querySelector("[data-tt-reset]")?.addEventListener("click", () => {
      stopClock();
      remainingSeconds = totalSeconds;
      resetChecks = { away: false, emotion: false, cap: false };
      render();
    });
    container.querySelectorAll("[data-tt-min]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopClock();
        const mins = Math.max(1, Math.min(180, Number(btn.dataset.ttMin) || 15));
        totalSeconds = mins * 60;
        remainingSeconds = totalSeconds;
        render();
      });
    });
    container.querySelectorAll("[data-tt-step]").forEach((cb) => {
      cb.addEventListener("change", () => {
        resetChecks[cb.dataset.ttStep] = Boolean(cb.checked);
        render();
      });
    });
    container.querySelector("[data-tt-rules-toggle]")?.addEventListener("click", () => {
      showRules = !showRules;
      render();
    });
    container.querySelectorAll("[data-tt-p]").forEach((inp) => {
      inp.addEventListener("change", async () => {
        const k = inp.dataset.ttP;
        const v = Math.max(1, Math.floor(Number(inp.value) || 1));
        prefs[k] = v;
        if (!running) {
          totalSeconds = (mode === "focus" ? prefs.focusMinutes : prefs.cooldownMinutes) * 60;
          remainingSeconds = totalSeconds;
        }
        await savePrefs();
        render();
      });
    });
  }

  if (typeof ctx.onEvent === "function") {
    unsubSym = ctx.onEvent("symbol:changed", async () => {
      if (destroyed) return;
      await refreshSessionStats();
      if (!running) render();
    });
  }

  render();
  (async () => {
    await loadPrefs();
    await refreshSessionStats();
    if (!destroyed) render();
  })();

  return () => {
    destroyed = true;
    stopClock();
    if (typeof unsubSym === "function") {
      try {
        unsubSym();
      } catch (_) {}
    }
  };
}

export const render = mount;
