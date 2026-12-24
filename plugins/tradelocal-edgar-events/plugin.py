"""Free Official Zero-Key SEC EDGAR Stock Events Plugin.

Pulls public filings from data.sec.gov/submissions/CIK{cik}.json strictly via
ctx.http_get() (Airplane Mode + manifest allowed_hosts enforced) with zero API key.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

FALLBACK_CIKS: dict[str, str] = {
    "AAPL": "0000320193",
    "MSFT": "0000789019",
    "NVDA": "0001045810",
    "TSLA": "0001318605",
    "AMZN": "0001018724",
    "META": "0001326801",
    "GOOGL": "0001652044",
    "GOOG": "0001652044",
    "AMD": "0000002488",
    "JPM": "0000019617",
    "AVGO": "0001730168",
    "NFLX": "0001065280",
}

SEC_HEADERS = {"User-Agent": "TradeLocal.ai/1.0 (hello@tradelocal.ai)"}


def _parse_submissions(symbol: str, cik_padded: str, payload: dict[str, Any]) -> list[dict[str, Any]]:
    sym = symbol.strip().upper()
    recent = ((payload.get("filings") or {}).get("recent")) or {}
    forms = recent.get("form") or []
    filing_dates = recent.get("filingDate") or []
    accessions = recent.get("accessionNumber") or []
    primary_docs = recent.get("primaryDocument") or []
    descriptions = recent.get("primaryDocDescription") or []
    cik_num = str(int(cik_padded)) if cik_padded.isdigit() else cik_padded

    events: list[dict[str, Any]] = []
    for i, form in enumerate(forms[:200]):
        f_up = str(form or "").strip().upper()
        if f_up not in {"10-Q", "10-K", "8-K", "4"}:
            continue
        fdate = str(filing_dates[i] if i < len(filing_dates) else "").strip()
        if not fdate:
            continue
        acc = str(accessions[i] if i < len(accessions) else "").strip()
        acc_clean = acc.replace("-", "")
        pdoc = str(primary_docs[i] if i < len(primary_docs) else "").strip()
        desc = str(descriptions[i] if i < len(descriptions) else "").strip()
        url = (
            f"https://www.sec.gov/Archives/edgar/data/{cik_num}/{acc_clean}/{pdoc}"
            if (acc_clean and pdoc)
            else f"https://www.sec.gov/edgar/browse/?CIK={cik_padded}"
        )

        if f_up in {"10-Q", "10-K"}:
            category, impact, badge = "earnings", "high", "E"
            title = f"{sym} {f_up} Filing" + (f" — {desc}" if desc and desc.upper() != f_up else "")
            summary = f"Official SEC {f_up} periodic earnings filing dated {fdate}."
        elif f_up == "8-K":
            category, impact, badge = "filing", "medium", "8-K"
            title = f"{sym} 8-K Material Report"
            summary = f"Official SEC Form 8-K current report filed {fdate}." + (f" {desc}" if desc else "")
        else:
            category, impact, badge = "insider", "low", "I"
            title = f"{sym} Form 4 Insider Filing"
            summary = f"Official SEC Form 4 insider ownership transaction filed {fdate}."

        ev_id = "edgar-" + hashlib.sha256(f"{sym}|{f_up}|{acc or fdate}".encode("utf-8")).hexdigest()[:14]
        events.append(
            {
                "id": ev_id,
                "symbol": sym,
                "category": category,
                "impact": impact,
                "title": title[:220],
                "summary": summary[:420],
                "source_name": "SEC EDGAR",
                "source_url": url,
                "badge": badge,
                "event_ts_utc": f"{fdate}T13:30:00Z",
                "meta": {"form": f_up, "cik": cik_padded, "accession": acc},
            }
        )
        if len(events) >= 30:
            break
    return events


def register(ctx: Any) -> None:
    def _lookup_cik(symbol: str) -> str | None:
        sym = symbol.strip().upper()
        if not sym:
            return None
        try:
            rows = ctx.query_readonly(
                f"SELECT cik FROM symbols WHERE UPPER(ticker) = '{sym.replace(chr(39), '')}' AND cik != '' LIMIT 1",
                max_rows=1,
            )
            if rows and rows[0].get("cik"):
                digits = "".join(ch for ch in str(rows[0]["cik"]) if ch.isdigit())
                if digits:
                    return digits.zfill(10)
        except Exception:
            pass
        return FALLBACK_CIKS.get(sym)

    def sync_edgar(*, symbol: str | None = None) -> dict[str, Any]:
        targets = [symbol.strip().upper()] if symbol else ["AAPL", "NVDA", "MSFT", "TSLA"]
        collected: list[dict[str, Any]] = []
        skipped: list[str] = []
        for sym in targets[:6]:
            cik = _lookup_cik(sym)
            if not cik:
                skipped.append(sym)
                continue
            url = f"https://data.sec.gov/submissions/CIK{cik}.json"
            payload = json.loads(ctx.http_get(url, headers=SEC_HEADERS, timeout=12.0).decode("utf-8"))
            collected.extend(_parse_submissions(sym, cik, payload))
        synced = ctx.upsert_chart_events(collected) if collected else 0
        return {"synced": synced, "skipped": skipped}

    ctx.register_event_source(
        {
            "id": "sec-edgar-events",
            "name": "SEC EDGAR Stock Events",
            "categories": ["earnings", "filing", "insider"],
            "requires_symbol": True,
            "description": "Official public SEC EDGAR filings: 10-Q/10-K Earnings (E), 8-K Material Reports, and Form 4 Insiders (I).",
            "sync": sync_edgar,
        }
    )
    ctx.register_api("POST", "/sync", lambda _q, body: sync_edgar(symbol=body.get("symbol")))
