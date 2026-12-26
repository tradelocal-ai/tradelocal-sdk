/**
 * TradeLocal.ai Starter Grader: Revenge Risk & Playbook Grade Rule
 * Strictly partitions tilt/revenge detection by (account_id, is_paper, backtest_session_id).
 */

export const meta = {
  id: "revenge-risk-and-grade-rule",
  name: "Revenge Risk & Playbook Grade Rule",
  params: {
    revenge_window_minutes: 15,
    loss_streak_threshold: 2,
    max_risk_r: 1.5,
  },
};

function scopeKey(t = {}) {
  return `${t.account_id ?? ""}|${Number(t.is_paper || 0)}|${String(t.backtest_session_id || "")}`;
}

function parseTs(ts) {
  if (!ts) return 0;
  const ms = Date.parse(String(ts));
  return Number.isFinite(ms) ? ms : 0;
}

export function gradeTrade(trade = {}, contextTrades = [], playbooks = [], params = {}) {
  const p = { ...meta.params, ...params };
  const myScope = scopeKey(trade);
  const entryMs = parseTs(trade.entry_time || trade.ts_utc);
  const windowMs = Math.max(1, Number(p.revenge_window_minutes || 15)) * 60000;
  const maxRiskR = Math.max(0.25, Number(p.max_risk_r || 1.5));

  const sameScopePrior = (Array.isArray(contextTrades) ? contextTrades : [])
    .filter((prev) => prev && prev.id !== trade.id && scopeKey(prev) === myScope)
    .filter((prev) => {
      const prevExit = parseTs(prev.exit_time || prev.entry_time || prev.ts_utc);
      return entryMs === 0 || prevExit <= entryMs;
    })
    .sort((a, b) => parseTs(a.exit_time || a.entry_time) - parseTs(b.exit_time || b.entry_time));

  const tags = [];
  const violations = [];

  for (let i = sameScopePrior.length - 1; i >= 0; i--) {
    const prev = sameScopePrior[i];
    const prevR = Number(prev.r_multiple || 0);
    const prevExit = parseTs(prev.exit_time || prev.entry_time || prev.ts_utc);
    if (prevR < 0 && entryMs > 0 && prevExit > 0 && entryMs - prevExit <= windowMs) {
      tags.push("Revenge Risk");
      violations.push("rapid_reentry_after_loss");
      break;
    }
  }

  let lossStreak = 0;
  for (let i = sameScopePrior.length - 1; i >= 0; i--) {
    if (Number(sameScopePrior[i].r_multiple || 0) < 0) lossStreak++;
    else break;
  }
  if (lossStreak >= Number(p.loss_streak_threshold || 2) && !tags.includes("Revenge Risk")) {
    tags.push("Revenge Risk");
    violations.push("loss_streak_reentry");
  }

  const rMult = Number(trade.r_multiple || 0);
  if (rMult < -maxRiskR) {
    tags.push("Oversized");
    violations.push("exceeded_max_risk_r");
  }

  const followedPlan = Boolean(trade.followed_plan);
  const playbookIds = new Set((Array.isArray(playbooks) ? playbooks : []).map((pb) => pb?.id).filter(Boolean));
  const hasPlaybook = Boolean(trade.playbook_id) && (!playbookIds.size || playbookIds.has(trade.playbook_id));

  let grade = "C";
  if (followedPlan && violations.length === 0 && hasPlaybook && rMult >= 1.0) {
    grade = "A+";
  } else if (followedPlan && violations.length === 0 && rMult >= 0.0) {
    grade = "A";
  } else if (violations.length <= 1 && rMult >= -1.0 && !tags.includes("Revenge Risk")) {
    grade = "B";
  }

  return {
    grade,
    tags,
    adherence_delta: violations.length ? Number((-0.2 * violations.length).toFixed(2)) : 0.1,
    violations,
    notes: tags.length ? `Auto-tagged: ${tags.join(", ")}` : "Within plan boundaries",
  };
}
