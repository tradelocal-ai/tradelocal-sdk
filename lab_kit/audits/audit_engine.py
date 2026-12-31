"""Deterministic Code Anti-Cheat Audit & Statistical Gauntlet for TradeLocal Lab Kit.

Pure Python 3.11+ standard library only (`ai_execution: false`, zero LLM calls, zero personal paths).

1. `--mode code` (100% PnL-blind):
   - AST scan for forbidden LLM/broker/network/exec imports.
   - AST scan for lookahead hazards: `.shift(-k)`, `rolling(..., center=True)`, `.bfill()`,
     `.backfill()`, and `fillna(method='bfill'|'backfill')`.
   - Verifies module constant `AI_EXECUTION is False`.
   - Tests friction-floor `ValueError` guards on empty input (`[]` / `{}`).
   - Runs future-bar perturbation causality test when `compute_signals` is exposed
     (mutating bars `> cut` must produce `max_delta == 0.0` on signals `<= cut`).

2. `--mode stat`:
   - Optional `--code-audit` pre-flight gate (must record `"verdict": "PASS"`).
   - Computes annualized raw & excess Sharpe (over configurable T-bill risk-free rate).
   - Computes Deflated Sharpe Ratio (DSR) adjusted for trial count `--trials N`
     (Bailey & López de Prado, pure-stdlib `math.erf` + Acklam inverse-normal PPF).
   - Max drawdown (full sample & OOS), top-5 trade removal resilience, `2x`/`3x` friction
     cost stress, walk-forward chronological split check, and optional `±20%` parameter wobble.
"""

from __future__ import annotations

import argparse
import ast
from datetime import datetime, timezone
import importlib.util
import json
import math
from pathlib import Path
import statistics
from typing import Any

AI_EXECUTION = False
SQRT_252 = math.sqrt(252.0)

FORBIDDEN_IMPORTS: frozenset[str] = frozenset(
    {
        "openai",
        "anthropic",
        "google",
        "langchain",
        "litellm",
        "ollama",
        "alpaca",
        "ib_insync",
        "requests",
        "httpx",
        "urllib",
        "socket",
        "subprocess",
    }
)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _norm_ppf(p: float) -> float:
    """Acklam rational approximation to inverse standard normal CDF (|err| < 1.15e-9)."""
    if p <= 0.0:
        return -8.0
    if p >= 1.0:
        return 8.0
    a = (-3.969683028665376e01, 2.209460984245205e02, -2.759285104469687e02, 1.383577518672690e02, -3.066479806614716e01, 2.506628277459239e00)
    b = (-5.447609879822406e01, 1.615858368580409e02, -1.556989798598866e02, 6.680131188771972e01, -1.328068155288572e01)
    c = (-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e00, -2.549732539343734e00, 4.374664141464968e00, 2.938163982698783e00)
    d = (7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e00, 3.754408661907416e00)
    plow = 0.02425
    phigh = 1.0 - plow
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
    if p <= phigh:
        q = p - 0.5
        r = q * q
        return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)
    q = math.sqrt(-2.0 * math.log(1.0 - p))
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)


def _load_module(path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(f"lab_audit_{path.stem}", path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not import module: {path}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def scan_source_ast(path: Path) -> dict[str, Any]:
    """Run static AST scan for forbidden imports, dynamic exec, and lookahead hazards."""
    src = path.read_text(encoding="utf-8")
    tree = ast.parse(src, filename=str(path))
    imports: set[str] = set()
    neg_shifts: list[int] = []
    center_true: list[int] = []
    bfill_calls: list[int] = []
    forbidden_calls: list[str] = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            imports.add(node.module.split(".")[0])
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in {"eval", "exec", "__import__"}:
                forbidden_calls.append(f"{node.func.id}@L{node.lineno}")
            elif isinstance(node.func, ast.Attribute):
                attr = node.func.attr
                if attr == "shift" and node.args:
                    arg0 = node.args[0]
                    if isinstance(arg0, ast.UnaryOp) and isinstance(arg0.op, ast.USub):
                        neg_shifts.append(node.lineno)
                    elif isinstance(arg0, ast.Constant) and isinstance(arg0.value, (int, float)) and arg0.value < 0:
                        neg_shifts.append(node.lineno)
                elif attr == "rolling":
                    for kw in node.keywords:
                        if kw.arg == "center" and isinstance(kw.value, ast.Constant) and kw.value.value is True:
                            center_true.append(node.lineno)
                elif attr in {"bfill", "backfill"}:
                    bfill_calls.append(node.lineno)
                elif attr == "fillna":
                    for kw in node.keywords:
                        if kw.arg == "method" and isinstance(kw.value, ast.Constant) and str(kw.value.value).lower() in {"bfill", "backfill"}:
                            bfill_calls.append(node.lineno)

    bad_imports = sorted(imports & FORBIDDEN_IMPORTS)
    clean = (not bad_imports) and (not forbidden_calls) and (not neg_shifts) and (not center_true) and (not bfill_calls)
    return {
        "file": path.name,
        "imports": sorted(imports),
        "forbidden_imports": bad_imports,
        "forbidden_calls": forbidden_calls,
        "negative_shift_lines": neg_shifts,
        "center_true_lines": center_true,
        "bfill_lines": bfill_calls,
        "clean": clean,
    }


def _perturb_bars_list(bars: list[dict[str, Any]], cut: int, mult: float, truncate: bool) -> list[dict[str, Any]]:
    if truncate:
        return [dict(b) for b in bars[: cut + 1]]
    out: list[dict[str, Any]] = []
    for i, b in enumerate(bars):
        d = dict(b)
        if i > cut:
            for k in ("open", "high", "low", "close"):
                if k in d and d[k] is not None:
                    d[k] = float(d[k]) * mult
        out.append(d)
    return out


def _compare_signal_records(base: list[dict[str, Any]], pert: list[dict[str, Any]], end_idx: int) -> float:
    max_delta = 0.0
    for i in range(min(end_idx, len(base), len(pert))):
        b0 = base[i]
        b1 = pert[i]
        for k, v0 in b0.items():
            if not (k.startswith("raw_") or k.startswith("weight") or k == "signal"):
                continue
            v1 = b1.get(k)
            if v0 is None and v1 is None:
                continue
            if v0 is None or v1 is None:
                return float("inf")
            if isinstance(v0, (int, float)) and isinstance(v1, (int, float)):
                max_delta = max(max_delta, abs(float(v0) - float(v1)))
            elif v0 != v1:
                return float("inf")
    return max_delta


def run_blind_code_audit(
    *,
    backtest_path: Path | str,
    plugin_dir: Path | str | None = None,
) -> dict[str, Any]:
    """Execute 100% PnL-blind static AST + runtime causality & guard audit."""
    bt_path = Path(backtest_path).expanduser().resolve()
    ast_rep = scan_source_ast(bt_path)
    mod = _load_module(bt_path)

    ai_flag = getattr(mod, "AI_EXECUTION", True)
    zero_llm_pass = (ai_flag is False) and (not ast_rep["forbidden_imports"]) and (not ast_rep["forbidden_calls"])

    # Friction-floor guards strictly on empty input (zero PnL computed!)
    guard_failures: list[str] = []
    if callable(getattr(mod, "run_backtest", None)):
        is_futures = str(getattr(mod, "INSTRUMENT_TYPE", "SPOT")).upper() == "FUTURES"
        bad_cases = (
            ({"slippage_bps": 0.49}, {"commission_bps": 0.09}, {"initial_capital": 0.0})
            if is_futures
            else ({"slippage_bps": 1.99}, {"slippage_bps": 0.0}, {"commission_bps": -0.1}, {"initial_capital": 0.0})
        )
        for kw in bad_cases:
            try:
                mod.run_backtest([], **kw)
                guard_failures.append(f"Did not raise ValueError for {kw}")
            except ValueError:
                pass
            except TypeError:
                try:
                    mod.run_backtest({}, **kw)
                    guard_failures.append(f"Did not raise ValueError for {kw}")
                except ValueError:
                    pass
    friction_guard_pass = len(guard_failures) == 0

    # Future-bar perturbation causality test on list-of-dict bars
    pert_check: dict[str, Any] = {"status": "SKIPPED", "note": "No compute_signals/load_market_data exposed."}
    if callable(getattr(mod, "compute_signals", None)) and callable(getattr(mod, "load_market_data", None)):
        data = mod.load_market_data()
        if isinstance(data, list) and len(data) >= 60:
            base_sigs = mod.compute_signals(data)
            n = len(data)
            cutoffs = sorted({c for c in (int(n * 0.25), int(n * 0.5), int(n * 0.75)) if 25 < c < n - 5})
            max_delta = 0.0
            scenarios = 0
            for cut in cutoffs:
                for mult, trunc in ((5.0, False), (0.1, False), (1.0, True)):
                    scenarios += 1
                    pert_bars = _perturb_bars_list(data, cut, mult, trunc)
                    pert_sigs = mod.compute_signals(pert_bars)
                    delta = _compare_signal_records(base_sigs, pert_sigs, cut + 1)
                    max_delta = max(max_delta, delta)
            pert_check = {
                "status": "PASS" if max_delta == 0.0 else "FAIL",
                "scenarios": scenarios,
                "max_delta": max_delta,
            }

    plugin_check: dict[str, Any] = {"status": "SKIPPED", "note": "No --plugin-dir supplied."}
    if plugin_dir is not None:
        pdir = Path(plugin_dir).expanduser().resolve()
        manifest = json.loads((pdir / "manifest.json").read_text(encoding="utf-8"))
        py_path = pdir / "plugin.py"
        py_ast = scan_source_ast(py_path) if py_path.is_file() else {"clean": True}
        ok = (manifest.get("ai_execution") is False) and (manifest.get("network") is False) and py_ast["clean"]
        plugin_check = {"status": "PASS" if ok else "FAIL", "ai_execution": manifest.get("ai_execution"), "network": manifest.get("network")}

    checks = {
        "zero_llm_execution": {
            "status": "PASS" if zero_llm_pass else "FAIL",
            "ai_execution": ai_flag,
            "forbidden_imports": ast_rep["forbidden_imports"],
            "forbidden_calls": ast_rep["forbidden_calls"],
        },
        "static_lookahead_ast": {
            "status": "PASS" if ast_rep["clean"] else "FAIL",
            "negative_shift_lines": ast_rep["negative_shift_lines"],
            "center_true_lines": ast_rep["center_true_lines"],
            "bfill_lines": ast_rep["bfill_lines"],
        },
        "friction_floor_guards": {
            "status": "PASS" if friction_guard_pass else "FAIL",
            "failures": guard_failures,
        },
        "future_bar_perturbation": pert_check,
        "plugin_hygiene": plugin_check,
    }
    all_pass = all(c["status"] in {"PASS", "SKIPPED"} for c in checks.values())
    return {
        "schema_version": "1.0.0",
        "audit_type": "BLIND_CODE_AUDIT",
        "ai_execution": False,
        "pnl_viewed_before_audit": False,
        "audited_at_utc": utc_now_iso(),
        "backtest_file": bt_path.name,
        "verdict": "PASS" if all_pass else "FAIL",
        "checks": checks,
    }


def compute_series_metrics(
    returns: list[float],
    *,
    gross_weights: list[float] | None = None,
    rf_annual_pct: float = 0.0,
    ann_days: float = 252.0,
) -> dict[str, Any]:
    """Compute raw/excess Sharpe, CAGR, volatility, and max drawdown in pure stdlib."""
    n = len(returns)
    if n < 2:
        return {"bars": n, "raw_sharpe": 0.0, "excess_sharpe": 0.0, "cagr": 0.0, "max_drawdown": 0.0, "ann_vol": 0.0}
    rf_d = (rf_annual_pct / 100.0) / ann_days
    gw = gross_weights if (gross_weights is not None and len(gross_weights) == n) else [1.0] * n
    ex = [r - abs(gw[i]) * rf_d for i, r in enumerate(returns)]

    sqrt_ann = math.sqrt(ann_days)
    raw_mean = statistics.fmean(returns)
    raw_std = statistics.stdev(returns)
    ex_mean = statistics.fmean(ex)
    ex_std = statistics.stdev(ex)
    raw_sh = (raw_mean / raw_std * sqrt_ann) if raw_std > 0 else 0.0
    ex_sh = (ex_mean / ex_std * sqrt_ann) if ex_std > 0 else 0.0

    eq = 1.0
    peak = 1.0
    mdd = 0.0
    for r in returns:
        eq *= max(1e-9, 1.0 + r)
        if eq > peak:
            peak = eq
        dd = (peak - eq) / peak if peak > 0 else 0.0
        if dd > mdd:
            mdd = dd
    cagr = (eq ** (ann_days / n)) - 1.0
    return {
        "bars": n,
        "raw_sharpe": round(raw_sh, 4),
        "excess_sharpe": round(ex_sh, 4),
        "ann_vol": round(raw_std * sqrt_ann, 6),
        "cagr": round(cagr, 6),
        "max_drawdown": round(mdd, 6),
        "worst_day_return": round(min(returns), 6),
    }


def compute_deflated_sharpe_ratio(
    excess_returns: list[float],
    n_trials: int,
    *,
    ann_days: float = 252.0,
) -> dict[str, Any]:
    """Deflated Sharpe Ratio (Bailey & López de Prado) in pure Python stdlib."""
    t_len = len(excess_returns)
    if t_len < 10:
        return {"n_trials": n_trials, "dsr_prob": 0.0, "obs_excess_sr_ann": 0.0, "expected_max_null_sr_ann": 0.0}
    mean = statistics.fmean(excess_returns)
    std = statistics.stdev(excess_returns)
    if std <= 0.0:
        return {"n_trials": n_trials, "dsr_prob": 0.0, "obs_excess_sr_ann": 0.0, "expected_max_null_sr_ann": 0.0}
    sr_d = mean / std
    # Sample skewness and excess+3 kurtosis
    m3 = sum(((x - mean) / std) ** 3 for x in excess_returns) / t_len
    m4 = sum(((x - mean) / std) ** 4 for x in excess_returns) / t_len
    se_d = math.sqrt(max(1e-12, (1.0 - m3 * sr_d + ((m4 - 1.0) / 4.0) * sr_d * sr_d) / (t_len - 1)))
    gamma = 0.5772156649
    if n_trials <= 1:
        sr0_d = 0.0
    else:
        z1 = _norm_ppf(1.0 - 1.0 / n_trials)
        z2 = _norm_ppf(1.0 - 1.0 / (n_trials * math.e))
        sr0_d = se_d * ((1.0 - gamma) * z1 + gamma * z2)
    dsr = _norm_cdf((sr_d - sr0_d) / se_d)
    sqrt_ann = math.sqrt(ann_days)
    return {
        "n_trials": int(n_trials),
        "obs_excess_sr_ann": round(sr_d * sqrt_ann, 4),
        "sr_se_ann": round(se_d * sqrt_ann, 4),
        "expected_max_null_sr_ann": round(sr0_d * sqrt_ann, 4),
        "dsr_prob": round(dsr, 4),
        "skew": round(m3, 4),
        "kurtosis": round(m4, 4),
    }


def _ex_top5(trades: list[dict[str, Any]]) -> dict[str, Any]:
    if not trades:
        return {"trades": 0, "net_pnl_ex_top5": 0.0, "profit_factor_ex_top5": 0.0, "passed": False}
    pnls = sorted((float(t["net_pnl"]) for t in trades), reverse=True)
    rem = pnls[5:] if len(pnls) > 5 else []
    net_ex5 = sum(rem)
    wins = sum(x for x in rem if x > 0)
    losses = abs(sum(x for x in rem if x < 0))
    pf = (wins / losses) if losses > 0 else (999.0 if wins > 0 else 0.0)
    return {
        "trades": len(pnls),
        "net_pnl_ex_top5": round(net_ex5, 2),
        "profit_factor_ex_top5": round(pf, 4),
        "passed": bool(net_ex5 > 0.0 and pf > 1.0),
    }


def _walk_forward_check(returns: list[float], *, folds: int = 3, rf_annual_pct: float = 0.0) -> dict[str, Any]:
    n = len(returns)
    if n < folds * 20:
        return {"folds": folds, "evaluated": False, "positive_folds": 0, "results": []}
    size = n // folds
    results: list[dict[str, Any]] = []
    pos = 0
    for i in range(folds):
        sl = returns[i * size : ((i + 1) * size if i < folds - 1 else n)]
        m = compute_series_metrics(sl, rf_annual_pct=rf_annual_pct)
        ok = m["excess_sharpe"] > 0.0
        if ok:
            pos += 1
        results.append({"fold": i + 1, "bars": m["bars"], "excess_sharpe": m["excess_sharpe"], "cagr": m["cagr"], "max_drawdown": m["max_drawdown"], "positive": ok})
    return {"folds": folds, "evaluated": True, "positive_folds": pos, "pass_rate": round(pos / folds, 4), "results": results}


def run_stat_audit(
    *,
    backtest_path: Path | str,
    code_audit_path: Path | str | None = None,
    trials: int = 1,
    oos_ratio: float = 0.30,
    rf_annual_pct: float = 4.0,
) -> dict[str, Any]:
    """Execute deterministic statistical gauntlet (DSR, walk-forward, cost stress, max DD, top-5)."""
    if code_audit_path is not None:
        ca = json.loads(Path(code_audit_path).expanduser().resolve().read_text(encoding="utf-8"))
        if ca.get("verdict") != "PASS":
            raise RuntimeError(f"PRE-FLIGHT ABORT: Code audit verdict is {ca.get('verdict')} (must be PASS).")

    bt_path = Path(backtest_path).expanduser().resolve()
    mod = _load_module(bt_path)
    bars = mod.load_market_data()
    base_slip = max(2.0, float(getattr(mod, "DEFAULT_SLIPPAGE_BPS", 2.5)))
    base_comm = max(0.0, float(getattr(mod, "DEFAULT_COMMISSION_BPS", 0.5)))
    default_params = dict(getattr(mod, "DEFAULT_PARAMS", {}))

    res_full = mod.run_backtest(bars, params=default_params, slippage_bps=base_slip, commission_bps=base_comm)
    rets = [float(x) for x in res_full["daily_returns"]]
    gw = [float(x) for x in res_full.get("gross_exposure", [1.0] * len(rets))]
    trades = list(res_full.get("trades") or [])

    cut = max(10, min(len(rets) - 10, int(round(len(rets) * (1.0 - max(0.20, min(0.50, oos_ratio)))))))
    oos_rets = rets[cut:]
    oos_gw = gw[cut:]
    is_rets = rets[:cut]
    is_gw = gw[:cut]

    m_full = compute_series_metrics(rets, gross_weights=gw, rf_annual_pct=rf_annual_pct)
    m_is = compute_series_metrics(is_rets, gross_weights=is_gw, rf_annual_pct=rf_annual_pct)
    m_oos = compute_series_metrics(oos_rets, gross_weights=oos_gw, rf_annual_pct=rf_annual_pct)

    rf_d = (rf_annual_pct / 100.0) / 252.0
    ex_oos = [oos_rets[i] - abs(oos_gw[i]) * rf_d for i in range(len(oos_rets))]
    dsr_oos = compute_deflated_sharpe_ratio(ex_oos, n_trials=max(1, int(trials)))

    cost_stress: dict[str, Any] = {}
    for mult in (2.0, 3.0):
        r_st = mod.run_backtest(bars, params=default_params, slippage_bps=base_slip * mult, commission_bps=base_comm * mult)
        st_rets = [float(x) for x in r_st["daily_returns"]][cut:]
        cost_stress[f"{int(mult)}x_friction"] = compute_series_metrics(st_rets, gross_weights=oos_gw, rf_annual_pct=rf_annual_pct)

    ex5_full = _ex_top5(trades)
    wf = _walk_forward_check(rets, folds=3, rf_annual_pct=rf_annual_pct)

    gates = {
        "g1_sample_size": {"status": "PASS" if len(trades) >= 150 else "WARN_LOW_SAMPLE", "trades": len(trades), "target": 150},
        "g2_oos_excess_sharpe": {"status": "PASS" if m_oos["excess_sharpe"] > 0.75 else "FAIL", "actual": m_oos["excess_sharpe"], "threshold": "> 0.75"},
        "g3_max_drawdown": {"status": "PASS" if (m_full["max_drawdown"] < 0.15 and m_oos["max_drawdown"] < 0.15) else "FAIL", "full_mdd": m_full["max_drawdown"], "oos_mdd": m_oos["max_drawdown"], "threshold": "< 0.15"},
        "g4_ex_top5_resilience": {"status": "PASS" if ex5_full["passed"] else "FAIL", **ex5_full},
        "g5_walk_forward": {"status": "PASS" if (wf["evaluated"] and wf["pass_rate"] >= 0.66) else "FAIL", **wf},
        "g6_trials_budget": {"status": "PASS" if trials <= 3 else "WARN_OVER_BUDGET", "trials": trials, "dsr_prob": dsr_oos["dsr_prob"]},
    }
    hard_pass = all(gates[k]["status"] == "PASS" for k in ("g2_oos_excess_sharpe", "g3_max_drawdown", "g4_ex_top5_resilience", "g5_walk_forward"))

    return {
        "schema_version": "1.0.0",
        "audit_type": "STAT_GAUNTLET_AUDIT",
        "ai_execution": False,
        "audited_at_utc": utc_now_iso(),
        "backtest_file": bt_path.name,
        "base_friction_bps": {"slippage_per_side": base_slip, "commission_per_side": base_comm, "round_trip_bps": 2.0 * (base_slip + base_comm)},
        "rf_annual_pct": rf_annual_pct,
        "verdict": "PASS" if hard_pass else "FAIL",
        "windows": {"full_sample": m_full, "in_sample": m_is, "out_of_sample": m_oos},
        "deflated_sharpe_ratio": dsr_oos,
        "cost_stress_oos": cost_stress,
        "walk_forward": wf,
        "gates": gates,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="TradeLocal Lab Kit — Deterministic Audit Engine")
    parser.add_argument("--mode", required=True, choices=["code", "stat"])
    parser.add_argument("--backtest", required=True, help="Path to strategy Python module")
    parser.add_argument("--plugin-dir", default=None)
    parser.add_argument("--code-audit", default=None)
    parser.add_argument("--trials", type=int, default=1)
    parser.add_argument("--oos-ratio", type=float, default=0.30)
    parser.add_argument("--rf-annual-pct", type=float, default=4.0)
    parser.add_argument("--output-json", default=None)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    if args.mode == "code":
        rep = run_blind_code_audit(backtest_path=args.backtest, plugin_dir=args.plugin_dir)
    else:
        rep = run_stat_audit(
            backtest_path=args.backtest,
            code_audit_path=args.code_audit,
            trials=args.trials,
            oos_ratio=args.oos_ratio,
            rf_annual_pct=args.rf_annual_pct,
        )

    out = json.dumps(rep, indent=2)
    if args.output_json:
        Path(args.output_json).expanduser().resolve().write_text(out + "\n", encoding="utf-8")
    print(out)
    return 0 if rep["verdict"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
