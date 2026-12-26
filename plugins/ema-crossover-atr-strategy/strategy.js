/**
 * TradeLocal.ai Starter Strategy: EMA Crossover + ATR Risk (Zero-Lookahead)
 */

export const meta = {
  id: "ema-crossover-atr-strategy",
  name: "EMA Crossover + ATR Risk",
  params: {
    fast_ema: 9,
    slow_ema: 21,
    atr_period: 14,
    atr_stop_mult: 1.5,
    reward_r: 2.0,
  },
};

export function onBar(state = {}, bar, index, bars, params = {}, ta = globalThis.ta) {
  const causalBars = Array.isArray(bars) ? bars.slice(0, index + 1) : [];
  const p = { ...meta.params, ...params };
  const slowLen = Math.max(3, Math.floor(Number(p.slow_ema || 21)));
  const fastLen = Math.max(2, Math.min(slowLen - 1, Math.floor(Number(p.fast_ema || 9))));
  const atrLen = Math.max(2, Math.floor(Number(p.atr_period || 14)));
  if (causalBars.length < Math.max(slowLen, atrLen) + 2 || !ta) return null;

  const fast = ta.ema(causalBars, fastLen);
  const slow = ta.ema(causalBars, slowLen);
  const atrVals = ta.atr(causalBars, atrLen);
  const i = causalBars.length - 1;
  if (
    fast[i] == null ||
    slow[i] == null ||
    fast[i - 1] == null ||
    slow[i - 1] == null ||
    atrVals[i] == null
  ) {
    return null;
  }

  const close = Number(bar?.close ?? causalBars[i].close);
  const stopDist = Math.max(Number(atrVals[i]) * Number(p.atr_stop_mult || 1.5), 1e-6);
  const rewardR = Math.max(0.25, Number(p.reward_r || 2.0));

  if (fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) {
    if (state?.positionSide === "short") {
      return { action: "reverse_long", side: "long", stop_price: close - stopDist, target_price: close + stopDist * rewardR, reason: "ema_bull_cross" };
    }
    return { action: "enter_long", side: "long", stop_price: close - stopDist, target_price: close + stopDist * rewardR, reason: "ema_bull_cross" };
  }
  if (fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) {
    if (state?.positionSide === "long") {
      return { action: "reverse_short", side: "short", stop_price: close + stopDist, target_price: close - stopDist * rewardR, reason: "ema_bear_cross" };
    }
    return { action: "enter_short", side: "short", stop_price: close + stopDist, target_price: close - stopDist * rewardR, reason: "ema_bear_cross" };
  }
  return null;
}

export function evaluateStrategy(bars = [], params = {}, ta = globalThis.ta) {
  const signals = new Array(bars.length).fill(null);
  for (let i = 0; i < bars.length; i++) {
    signals[i] = onBar({}, bars[i], i, bars.slice(0, i + 1), params, ta);
  }
  return { signals };
}
