"""Free Official Zero-Key News RSS & Economic Calendar Plugin.

Pure Python 3.11+ stdlib (xml.etree.ElementTree + email.utils).
All HTTP requests route strictly through ctx.http_get() (Airplane Mode +
manifest allowed_hosts enforced).
"""

from __future__ import annotations

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
import re
from typing import Any
from urllib.parse import urlparse
import xml.etree.ElementTree as ET

DEFAULT_FEEDS: tuple[dict[str, str], ...] = (
    {
        "name": "Federal Reserve",
        "url": "https://www.federalreserve.gov/feeds/press_monetary.xml",
        "category": "economic",
    },
    {
        "name": "SEC Press",
        "url": "https://www.sec.gov/news/pressreleases.rss",
        "category": "news",
    },
    {
        "name": "Economic Calendar",
        "url": "https://www.myfxbook.com/rss/forex-economic-calendar-event",
        "category": "economic",
    },
    {
        "name": "CoinDesk",
        "url": "https://www.coindesk.com/arc/outboundfeeds/rss/",
        "category": "news",
    },
)

_HIGH_IMPACT_PATTERN = (
    r"\b(cpi|fomc|federal reserve|interest rate|fed funds|non[- ]?farm|nfp|payroll|pce|gdp|unemployment|powell|rate decision|inflation|high impact)\b"
)
_TAG_STRIP_PATTERN = r"<[^>]+>"


def _strip_html(raw: str) -> str:
    txt = re.sub(_TAG_STRIP_PATTERN, " ", html.unescape(raw or ""))
    return re.sub(r"\s+", " ", txt).strip()[:420]


def _parse_feed_ts(raw: str | None) -> str:
    s = str(raw or "").strip()
    if not s:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        dt = parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _local_tag(tag: str) -> str:
    return tag.split("}", 1)[1].lower() if "}" in tag else tag.lower()


def _parse_rss_or_atom(xml_bytes: bytes, *, source_name: str, default_category: str) -> list[dict[str, Any]]:
    root = ET.fromstring(xml_bytes)
    events: list[dict[str, Any]] = []
    nodes = [el for el in root.iter() if _local_tag(el.tag) in {"item", "entry"}]

    for node in nodes[:25]:
        title = ""
        link = ""
        summary = ""
        pub_raw = ""
        for child in node:
            ctag = _local_tag(child.tag)
            txt = (child.text or "").strip()
            if ctag == "title" and not title:
                title = _strip_html(txt)
            elif ctag == "link" and not link:
                link = txt or str(child.attrib.get("href") or "").strip()
            elif ctag in {"description", "summary", "content"} and not summary:
                summary = _strip_html(txt)
            elif ctag in {"pubdate", "published", "updated", "date"} and not pub_raw:
                pub_raw = txt

        if not title:
            continue
        ts_utc = _parse_feed_ts(pub_raw)
        is_high = bool(re.search(_HIGH_IMPACT_PATTERN, f"{title} {summary}", re.IGNORECASE))
        impact = "high" if is_high else ("medium" if default_category == "economic" else "low")
        category = "economic" if (default_category == "economic" or is_high) else "news"
        badge = "!" if (category == "economic" and impact == "high") else ("M" if category == "economic" else "N")
        ev_id = "rss-" + hashlib.sha256(f"{source_name}|{ts_utc}|{title}".encode("utf-8")).hexdigest()[:14]

        events.append(
            {
                "id": ev_id,
                "symbol": "*",
                "category": category,
                "impact": impact,
                "title": title[:220],
                "summary": summary[:420],
                "source_name": source_name,
                "source_url": link if link.startswith(("https://", "http://")) else "",
                "badge": badge,
                "event_ts_utc": ts_utc,
            }
        )
    return events


def register(ctx: Any) -> None:
    def sync_feeds(*, symbol: str | None = None) -> dict[str, Any]:
        feeds = list(DEFAULT_FEEDS)
        custom_urls = ctx.get_setting("custom_rss_urls", default=[])
        if isinstance(custom_urls, list):
            for u in custom_urls[:10]:
                u_str = str(u or "").strip()
                if u_str.startswith("https://"):
                    host = (urlparse(u_str).hostname or "Custom RSS").replace("www.", "")
                    feeds.append({"name": host, "url": u_str, "category": "news"})

        collected: list[dict[str, Any]] = []
        errors: list[str] = []
        for f in feeds:
            try:
                raw_bytes = ctx.http_get(
                    f["url"],
                    headers={"User-Agent": "TradeLocal.ai/1.0 (+https://tradelocal.ai)"},
                    timeout=10.0,
                )
                collected.extend(
                    _parse_rss_or_atom(
                        raw_bytes,
                        source_name=f["name"],
                        default_category=f["category"],
                    )
                )
            except Exception as exc:
                errors.append(f"{f['name']}: {str(exc)[:100]}")

        synced = ctx.upsert_chart_events(collected) if collected else 0
        return {"synced": synced, "errors": errors}

    ctx.register_event_source(
        {
            "id": "news-calendar-rss",
            "name": "News RSS & Economic Calendar",
            "categories": ["news", "economic"],
            "requires_symbol": False,
            "description": "Official Federal Reserve, SEC press releases, Myfxbook Economic Calendar RSS, and CoinDesk headlines.",
            "sync": sync_feeds,
        }
    )
    ctx.register_api("POST", "/sync", lambda _q, body: sync_feeds(symbol=body.get("symbol")))
