"""Free Official Zero-Key News RSS, Bluesky Newsrooms & Economic Calendar Plugin (3-Stage TET Pipeline).

Architecture (Transform -> Extract -> Transform/Normalize):
1. transform_query(params)       — normalizes symbol, category, feed filter, as_of_ts, and optional FRED release IDs
2. extract_raw(query, ctx)       — fetches allowlisted zero-key RSS feeds, 8 official Bluesky financial newsrooms,
                                   and optional FRED releases strictly via ctx.http_get()
3. normalize_records(raw, query) — emits canonical TradeLocal event dicts with cross-source headline dedup and
                                   explicit point-in-time as_of_ts_utc hygiene

Pure Python 3.11+ stdlib only (xml.etree.ElementTree, email.utils, json, urllib.parse).
All HTTP requests route strictly through ctx.http_get() (Airplane Mode + manifest allowed_hosts enforced).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
import html
import json
import math
import re
from typing import Any
from urllib.parse import urlencode, urlparse
import xml.etree.ElementTree as ET

DEFAULT_FEEDS: tuple[dict[str, str], ...] = (
    {
        "name": "Federal Reserve",
        "url": "https://www.federalreserve.gov/feeds/press_monetary.xml",
        "category": "economic",
    },
    {
        "name": "Economic Calendar",
        "url": "https://nfs.faireconomy.media/ff_calendar_thisweek.json",
        "category": "economic",
        "kind": "ff_calendar_json",
    },
    {
        "name": "SEC Press",
        "url": "https://www.sec.gov/news/pressreleases.rss",
        "category": "news",
    },
    {
        "name": "WSJ Markets",
        "url": "https://feeds.content.dowjones.io/public/rss/RSSMarketsMain",
        "category": "news",
    },
    {
        "name": "FXStreet",
        "url": "https://www.fxstreet.com/rss/news",
        "category": "news",
    },
    {
        "name": "The Block",
        "url": "https://www.theblock.co/rss.xml",
        "category": "news",
    },
)

BLUESKY_FEED_ENDPOINT = "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed"

BLUESKY_NEWSROOMS: tuple[dict[str, str], ...] = (
    {"name": "Bloomberg", "actor": "bloomberg.com", "category": "news"},
    {"name": "Reuters", "actor": "reuters.com", "category": "news"},
    {"name": "WSJ", "actor": "wsj.com", "category": "news"},
    {"name": "CNBC", "actor": "cnbc.com", "category": "news"},
)

FRED_RELEASES_DATES_URL = "https://api.stlouisfed.org/fred/releases/dates"
FRED_SINGLE_RELEASE_DATES_URL = "https://api.stlouisfed.org/fred/release/dates"

# High-impact FRED release IDs (CPI, Employment Situation, GDP, PCE, FOMC, PPI, Retail Sales)
_FRED_HIGH_IMPACT_IDS: frozenset[str] = frozenset({"9", "10", "46", "50", "53", "54", "101"})

_HIGH_IMPACT_PATTERN = (
    r"\b(cpi|consumer price|fomc|federal reserve|interest rate|fed funds|non[- ]?farm|nfp|"
    r"employment situation|payroll|pce|personal income|gdp|gross domestic|unemployment|"
    r"powell|rate decision|inflation|producer price|ppi|retail sales|high impact)\b"
)

_MARKET_RELEVANCE_PATTERN = (
    r"\b(stocks?|shares|markets?|equit(?:y|ies)|wall street|s&p|sp500|nasdaq|dow|russell|"
    r"fed|federal reserve|fomc|interest rates?|rate cuts?|rate hikes?|inflation|cpi|pce|ppi|gdp|"
    r"payroll|jobs report|unemployment|recession|tariffs?|trade war|treasury|treasuries|bonds?|yields?|"
    r"earnings|revenue|guidance|ipo|sec|etf|chips?|semiconductors?|ai|artificial intelligence|"
    r"nvidia|nvda|apple|aapl|tesla|tsla|microsoft|msft|meta|alphabet|google|googl|amazon|amzn|"
    r"amd|palantir|pltr|coinbase|microstrategy|broadcom|avgo|netflix|nflx|intel|intc|oracle|orcl|tsmc|"
    r"openai|anthropic|spacex|bitcoin|btc|ethereum|eth|solana|sol|xrp|crypto|cryptocurrency|stablecoin|defi|"
    r"oil|crude|wti|brent|opec|gold|silver|copper|commodities|natural gas|forex|dollar|euro|yen)\b"
)

_SYMBOL_TAG_RULES: tuple[tuple[str, str], ...] = (
    ("NVDA", r"\b(?:nvda|nvidia)\b"),
    ("AAPL", r"\b(?:aapl|apple)\b"),
    ("TSLA", r"\b(?:tsla|tesla)\b"),
    ("MSFT", r"\b(?:msft|microsoft)\b"),
    ("META", r"\b(?:meta platforms?|meta|facebook|instagram)\b"),
    ("GOOGL", r"\b(?:googl|goog|alphabet|google)\b"),
    ("AMZN", r"\b(?:amzn|amazon|aws)\b"),
    ("AMD", r"\b(?:amd|advanced micro devices)\b"),
    ("PLTR", r"\b(?:pltr|palantir)\b"),
    ("COIN", r"(?:\$coin\b|\bcoinbase\b)"),
    ("MSTR", r"\b(?:mstr|microstrategy)\b"),
    ("NFLX", r"\b(?:nflx|netflix)\b"),
    ("AVGO", r"\b(?:avgo|broadcom)\b"),
    ("INTC", r"\b(?:intc|intel)\b"),
    ("ORCL", r"\b(?:orcl|oracle)\b"),
    ("TSM", r"(?:\$tsm\b|\btsmc\b|\btaiwan semiconductor\b)"),
    ("BTC", r"\b(?:btc|bitcoin)\b"),
    ("ETH", r"\b(?:eth|ethereum)\b"),
    ("SOL", r"(?:\$sol\b|\bsolana\b)"),
    ("XRP", r"\b(?:xrp|ripple)\b"),
    ("GOLD", r"\b(?:gold|bullion|xau)\b"),
    ("SILVER", r"\b(?:silver|xag)\b"),
    ("CL", r"\b(?:crude oil|wti|brent|oil prices?|oil futures?|opec)\b"),
    ("SP500", r"\b(?:s&p\s*500|s&p|sp500|spy|wall street)\b"),
    ("XYZ100", r"\b(?:nasdaq(?:\s*100)?|qqq|tech stocks?)\b"),
    ("FED", r"\b(?:fed|federal reserve|fomc|powell|interest rates?|cpi|pce|inflation|payroll|treasury|yields?)\b"),
    ("AI", r"\b(?:openai|anthropic|semiconductors?|ai chips?)\b"),
    ("CRYPTO", r"\b(?:crypto|cryptocurrency|stablecoin|defi|blockchain)\b"),
)

_BROAD_SECTOR_SYMBOLS: frozenset[str] = frozenset({"SP500", "XYZ100", "FED", "AI", "CRYPTO"})

_SYMBOL_QUERY_ALIASES: dict[str, str] = {
    "SPY": "SP500",
    "SPX": "SP500",
    "ES1!": "SP500",
    "QQQ": "XYZ100",
    "NDX": "XYZ100",
    "NQ1!": "XYZ100",
    "XAU": "GOLD",
    "GC1!": "GOLD",
    "XAG": "SILVER",
    "SI1!": "SILVER",
    "WTI": "CL",
    "OIL": "CL",
    "CL1!": "CL",
    "BRENTOIL": "CL",
    "GOOG": "GOOGL",
}

_IMPACT_RANK: dict[str, int] = {"high": 3, "medium": 2, "low": 1}
_TAG_STRIP_PATTERN = r"<[^>]+>"
_VALID_CATEGORIES: frozenset[str] = frozenset({"economic", "news", "macro"})


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _strip_html(raw: str) -> str:
    txt = re.sub(_TAG_STRIP_PATTERN, " ", html.unescape(raw or ""))
    return re.sub(r"\s+", " ", txt).strip()[:420]


def _normalize_headline_key(title: str) -> str:
    cleaned = _strip_html(title or "").lower()
    return re.sub(r"[^a-z0-9]+", " ", cleaned).strip()


def _tag_symbols(text: str) -> list[str]:
    if not text:
        return []
    found: list[str] = []
    for sym, pattern in _SYMBOL_TAG_RULES:
        if re.search(pattern, text, re.IGNORECASE):
            found.append(sym)
    return found


def _canonical_symbol_root(symbol: str) -> str:
    s = str(symbol or "").strip().upper()
    if not s or s == "*":
        return "*"
    if s.startswith("XYZ:"):
        s = s[4:]
    if s in _SYMBOL_QUERY_ALIASES:
        return _SYMBOL_QUERY_ALIASES[s]
    for suffix in ("-USD", "-USDT", "-USDC", "-PERP", "USDT", "USD"):
        if len(s) > len(suffix) + 1 and s.endswith(suffix):
            base = s[: -len(suffix)]
            return _SYMBOL_QUERY_ALIASES.get(base, base)
    return s


def _parse_strict_iso_dt(raw: Any) -> datetime | None:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw.astimezone(timezone.utc) if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        if not math.isfinite(val) or val <= 0:
            return None
        sec = val / 1000.0 if val >= 1e12 else val
        return datetime.fromtimestamp(sec, tz=timezone.utc)
    s = str(raw).strip()
    if not s:
        return None
    if s.isdigit():
        num = float(s)
        sec = num / 1000.0 if num >= 1e12 else num
        return datetime.fromtimestamp(sec, tz=timezone.utc)
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _normalize_as_of_ts(raw: str | int | float | None) -> str | None:
    if raw is None:
        return None
    if isinstance(raw, (int, float)) and not isinstance(raw, bool):
        val = float(raw)
        if not math.isfinite(val) or val <= 0:
            return None
        sec = val / 1000.0 if val >= 1e12 else val
        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    s = str(raw).strip()
    if not s:
        return None
    if s.isdigit():
        num = float(s)
        sec = num / 1000.0 if num >= 1e12 else num
        return datetime.fromtimestamp(sec, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if len(s) == 10 and s[4:5] == "-" and s[7:8] == "-":
        return f"{s}T23:59:59Z"
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return None


def _parse_feed_ts(raw: str | None) -> str:
    s = str(raw or "").strip()
    if not s:
        return _utc_now_iso()
    if len(s) == 10 and s[4:5] == "-" and s[7:8] == "-":
        return f"{s}T13:30:00Z"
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
        return _utc_now_iso()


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


def _parse_bluesky_feed(
    json_bytes: bytes | bytearray | str | dict[str, Any],
    *,
    actor: str,
    source_name: str,
    now_utc: datetime | str | int | float | None = None,
    market_only: bool = True,
) -> list[dict[str, Any]]:
    """Parse a Bluesky getAuthorFeed JSON response into normalized TradeLocal event dicts.

    Strict wire hygiene:
    - Discards reposts (any item with a truthy `reason`).
    - Requires an external link card (`post.embed.external` or `post.embed.media.external`)
      with an `http://` or `https://` URI and non-empty title.
    - Discards future-skewed timestamps (> now_utc + 60s).
    - Extracts market-relevant headlines and tags detected ticker/sector symbols.
    - Deduplicates by normalized headline string.
    """
    payload: Any = json_bytes
    if isinstance(payload, (bytes, bytearray)):
        try:
            payload = json.loads(bytes(payload).decode("utf-8"))
        except Exception:
            return []
    elif isinstance(payload, str):
        try:
            payload = json.loads(payload)
        except Exception:
            return []
    if not isinstance(payload, dict):
        return []

    feed_items = payload.get("feed")
    if not isinstance(feed_items, list):
        return []

    now_dt = _parse_strict_iso_dt(now_utc) if now_utc is not None else datetime.now(timezone.utc)
    if now_dt is None:
        now_dt = datetime.now(timezone.utc)
    max_allowed_dt = now_dt + timedelta(seconds=60)

    dedup_by_headline: dict[str, dict[str, Any]] = {}

    for item in feed_items[:40]:
        if not isinstance(item, dict):
            continue
        # 1. Discard reposts
        if item.get("reason"):
            continue

        post = item.get("post")
        if not isinstance(post, dict):
            continue

        # 2. Require external link card with http(s) URI and non-empty title
        embed = post.get("embed")
        ext: dict[str, Any] | None = None
        if isinstance(embed, dict):
            if isinstance(embed.get("external"), dict):
                ext = embed["external"]
            elif isinstance(embed.get("media"), dict) and isinstance(embed["media"].get("external"), dict):
                ext = embed["media"]["external"]
        if not isinstance(ext, dict):
            continue

        uri = str(ext.get("uri") or "").strip()
        if not uri.lower().startswith(("https://", "http://")):
            continue
        title = _strip_html(str(ext.get("title") or ""))[:220]
        if not title:
            continue

        # 3. Validate timestamp and discard future-skewed timestamps (> now_utc + 60s)
        record = post.get("record") if isinstance(post.get("record"), dict) else {}
        raw_ts = record.get("createdAt") or post.get("indexedAt")
        ev_dt = _parse_strict_iso_dt(raw_ts)
        if ev_dt is None or ev_dt > max_allowed_dt:
            continue
        ts_utc = ev_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        # 4. Extract summary, tag ticker/sector symbols, and filter market relevance
        summary = _strip_html(str(ext.get("description") or record.get("text") or ""))[:420]
        combined = f"{title} {summary}"
        symbols = _tag_symbols(combined)
        is_market = bool(symbols) or bool(re.search(_MARKET_RELEVANCE_PATTERN, combined, re.IGNORECASE))
        if market_only and not is_market:
            continue

        is_high = bool(re.search(_HIGH_IMPACT_PATTERN, combined, re.IGNORECASE))
        impact = "high" if is_high else ("medium" if symbols else "low")
        category = "economic" if is_high else "news"
        badge = "!" if (category == "economic" and impact == "high") else "N"

        specific_symbols = [s for s in symbols if s not in _BROAD_SECTOR_SYMBOLS]
        primary_symbol = specific_symbols[0] if specific_symbols else "*"

        ev_id = "bsky-" + hashlib.sha256(f"{actor}|{ts_utc}|{title}".encode("utf-8")).hexdigest()[:14]
        event = {
            "id": ev_id,
            "symbol": primary_symbol,
            "symbols": symbols,
            "category": category,
            "impact": impact,
            "title": title,
            "summary": summary,
            "source_name": source_name,
            "source_url": uri[:500],
            "badge": badge,
            "event_ts_utc": ts_utc,
            "meta": {
                "provider": "bluesky",
                "actor": actor,
                "symbols": symbols,
                "post_uri": str(post.get("uri") or "")[:300],
            },
        }

        hkey = _normalize_headline_key(title) or ev_id
        prev = dedup_by_headline.get(hkey)
        if prev is None or ts_utc > str(prev.get("event_ts_utc") or ""):
            dedup_by_headline[hkey] = event

    events = list(dedup_by_headline.values())
    events.sort(key=lambda e: (str(e.get("event_ts_utc") or ""), str(e.get("id") or "")), reverse=True)
    return events


def _parse_fred_releases(
    payload: dict[str, Any],
    *,
    source_name: str = "FRED Economic Releases",
) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    release_dates = payload.get("release_dates")
    if not isinstance(release_dates, list):
        return []

    events: list[dict[str, Any]] = []
    for entry in release_dates[:50]:
        if not isinstance(entry, dict):
            continue
        rid = str(entry.get("release_id") or "").strip()
        rname = str(entry.get("release_name") or "").strip()
        date_raw = str(entry.get("date") or "").strip()
        if not date_raw:
            continue
        title = rname or (f"FRED Economic Release #{rid}" if rid else "FRED Economic Release")
        ts_utc = _parse_feed_ts(date_raw)
        is_high = (rid in _FRED_HIGH_IMPACT_IDS) or bool(re.search(_HIGH_IMPACT_PATTERN, title, re.IGNORECASE))
        impact = "high" if is_high else "medium"
        badge = "!" if impact == "high" else "M"
        ev_id = "fred-" + hashlib.sha256(f"fred|{rid}|{ts_utc}|{title}".encode("utf-8")).hexdigest()[:14]
        source_url = (
            f"https://fred.stlouisfed.org/release?rid={rid}"
            if rid.isdigit()
            else "https://fred.stlouisfed.org/releases/calendar"
        )
        events.append(
            {
                "id": ev_id,
                "symbol": "*",
                "category": "economic",
                "impact": impact,
                "title": title[:220],
                "summary": f"Official Federal Reserve Bank of St. Louis (FRED) scheduled release date ({date_raw}).",
                "source_name": source_name,
                "source_url": source_url,
                "badge": badge,
                "event_ts_utc": ts_utc,
                "meta": {
                    "provider": "fred",
                    "release_id": rid,
                    "release_date": date_raw,
                },
            }
        )
    return events


# =====================================================================
# 3-STAGE TET PIPELINE: transform_query -> extract_raw -> normalize_records
# =====================================================================


def transform_query(params: dict[str, Any] | None = None) -> dict[str, Any]:
    """Stage 1 (Transform): normalize raw query inputs into a deterministic query spec."""
    p = params if isinstance(params, dict) else {}

    sym_raw = str(p.get("symbol") or "*").strip().upper()[:32]
    symbol = sym_raw or "*"

    cat_raw = str(p.get("category") or "").strip().lower()
    category = cat_raw if cat_raw in _VALID_CATEGORIES else None

    ff_raw = p.get("feed_filter") if p.get("feed_filter") is not None else p.get("feeds")
    feed_filter: list[str] = []
    if isinstance(ff_raw, str):
        feed_filter = [tok.strip().lower() for tok in ff_raw.split(",") if tok.strip()]
    elif isinstance(ff_raw, list):
        feed_filter = [str(tok or "").strip().lower() for tok in ff_raw if str(tok or "").strip()]

    as_of_ts = _normalize_as_of_ts(p.get("as_of_ts") or p.get("as_of_ts_utc"))

    rel_raw = p.get("fred_release_ids") if p.get("fred_release_ids") is not None else p.get("release_ids")
    fred_release_ids: list[str] = []
    if isinstance(rel_raw, (str, int)):
        parts = str(rel_raw).split(",")
        fred_release_ids = [x.strip() for x in parts if x.strip().isdigit()]
    elif isinstance(rel_raw, list):
        fred_release_ids = [str(x).strip() for x in rel_raw if str(x).strip().isdigit()]

    series_raw = p.get("fred_series_ids") if p.get("fred_series_ids") is not None else p.get("series_ids")
    fred_series_ids: list[str] = []
    if isinstance(series_raw, str):
        fred_series_ids = [x.strip().upper() for x in series_raw.split(",") if x.strip()]
    elif isinstance(series_raw, list):
        fred_series_ids = [str(x or "").strip().upper() for x in series_raw if str(x or "").strip()]

    custom_raw = p.get("custom_rss_urls")
    custom_rss_urls: list[str] = []
    if isinstance(custom_raw, list):
        for u in custom_raw[:10]:
            u_str = str(u or "").strip()
            if u_str.startswith("https://"):
                custom_rss_urls.append(u_str)

    limit_raw = p.get("limit", 25)
    try:
        limit = max(1, min(100, int(limit_raw)))
    except Exception:
        limit = 25

    include_fred = bool(p.get("include_fred", True))
    include_bluesky = bool(p.get("include_bluesky", True))

    return {
        "symbol": symbol,
        "category": category,
        "feed_filter": feed_filter,
        "as_of_ts": as_of_ts,
        "fred_release_ids": fred_release_ids[:5],
        "fred_series_ids": fred_series_ids[:10],
        "custom_rss_urls": custom_rss_urls,
        "include_fred": include_fred,
        "include_bluesky": include_bluesky,
        "limit": limit,
    }


def _feed_matches_filter(feed: dict[str, str], feed_filter: list[str]) -> bool:
    if not feed_filter:
        return True
    hay = (
        f"{feed.get('name', '')} {feed.get('url', '')} {feed.get('category', '')} "
        f"{feed.get('actor', '')} {feed.get('provider', '')}"
    ).lower()
    return any(tok in hay for tok in feed_filter)


def extract_raw(query: dict[str, Any], ctx: Any) -> list[dict[str, Any]]:
    """Stage 2 (Extract): fetch allowlisted RSS XML, Bluesky newsrooms, and optional FRED JSON via ctx.http_get()."""
    q = query if isinstance(query, dict) else transform_query()
    feeds = list(DEFAULT_FEEDS)
    seen_urls = {f["url"] for f in feeds}

    setting_urls = ctx.get_setting("custom_rss_urls", default=[]) if hasattr(ctx, "get_setting") else []
    extra_urls: list[str] = []
    if isinstance(setting_urls, list):
        extra_urls.extend(str(u or "").strip() for u in setting_urls[:10])
    extra_urls.extend(q.get("custom_rss_urls") or [])

    for u_str in extra_urls:
        if u_str.startswith("https://") and u_str not in seen_urls:
            seen_urls.add(u_str)
            host = (urlparse(u_str).hostname or "Custom RSS").replace("www.", "")
            feeds.append({"name": host, "url": u_str, "category": "news"})

    feed_filter = list(q.get("feed_filter") or [])
    fetched_at = ctx.utc_now_iso() if hasattr(ctx, "utc_now_iso") else _utc_now_iso()
    headers = {"User-Agent": "TradeLocal.ai/1.0 (+https://tradelocal.ai)"}
    raw_items: list[dict[str, Any]] = []

    for f in feeds:
        if not _feed_matches_filter(f, feed_filter):
            continue
        try:
            raw_bytes = ctx.http_get(f["url"], headers=headers, timeout=10.0)
            raw_items.append(
                {
                    "kind": str(f.get("kind") or "rss_xml"),
                    "source_name": f["name"],
                    "source_url": f["url"],
                    "default_category": f["category"],
                    "payload_bytes": raw_bytes,
                    "fetched_at_utc": fetched_at,
                }
            )
        except Exception as exc:
            raw_items.append(
                {
                    "kind": "error",
                    "source_name": f["name"],
                    "error": str(exc)[:100],
                    "fetched_at_utc": fetched_at,
                }
            )

    # Zero-key official Bluesky financial newsrooms (strictly via ctx.http_get)
    if q.get("include_bluesky", True):
        bsky_headers = {**headers, "Accept": "application/json"}
        for newsroom in BLUESKY_NEWSROOMS:
            qs = urlencode(
                {
                    "actor": newsroom["actor"],
                    "limit": "20",
                    "filter": "posts_no_replies",
                }
            )
            bsky_url = f"{BLUESKY_FEED_ENDPOINT}?{qs}"
            feed_meta = {
                "name": newsroom["name"],
                "url": bsky_url,
                "category": newsroom["category"],
                "actor": newsroom["actor"],
                "provider": "bluesky",
            }
            if not _feed_matches_filter(feed_meta, feed_filter):
                continue
            try:
                raw_bytes = ctx.http_get(bsky_url, headers=bsky_headers, timeout=10.0)
                raw_items.append(
                    {
                        "kind": "bluesky_json",
                        "actor": newsroom["actor"],
                        "source_name": newsroom["name"],
                        "source_url": bsky_url,
                        "default_category": newsroom["category"],
                        "payload_bytes": raw_bytes,
                        "fetched_at_utc": fetched_at,
                    }
                )
            except Exception as exc:
                raw_items.append(
                    {
                        "kind": "error",
                        "source_name": newsroom["name"],
                        "error": str(exc)[:100],
                        "fetched_at_utc": fetched_at,
                    }
                )

    # Optional FRED economic release dates (runs ONLY if user configured FRED_API_KEY)
    fred_allowed = q.get("include_fred", True) and (
        not feed_filter or any(tok in {"fred", "economic", "macro", "stlouisfed"} for tok in feed_filter)
    )
    fred_key: str | None = None
    if fred_allowed and hasattr(ctx, "get_secret"):
        for candidate_key in ("FRED_API_KEY", "NEWS_FRED_API_KEY"):
            try:
                fred_key = ctx.get_secret(candidate_key)
                if fred_key:
                    break
            except PermissionError:
                fred_key = None
    if fred_key:
        as_of_ts = q.get("as_of_ts")
        limit = int(q.get("limit") or 25)
        release_ids = list(q.get("fred_release_ids") or [])

        targets: list[tuple[str, str]] = []
        if release_ids:
            for rid in release_ids[:5]:
                qs_params: dict[str, str] = {
                    "release_id": rid,
                    "api_key": fred_key,
                    "file_type": "json",
                    "include_release_dates_with_no_data": "true",
                    "sort_order": "desc",
                    "limit": str(limit),
                }
                if as_of_ts:
                    qs_params["realtime_end"] = str(as_of_ts)[:10]
                targets.append((f"FRED Release #{rid}", f"{FRED_SINGLE_RELEASE_DATES_URL}?{urlencode(qs_params)}"))
        else:
            qs_params = {
                "api_key": fred_key,
                "file_type": "json",
                "include_release_dates_with_no_data": "true",
                "sort_order": "desc",
                "limit": str(limit),
            }
            if as_of_ts:
                qs_params["realtime_end"] = str(as_of_ts)[:10]
            targets.append(("FRED Economic Releases", f"{FRED_RELEASES_DATES_URL}?{urlencode(qs_params)}"))

        for src_label, url in targets:
            try:
                raw_bytes = ctx.http_get(url, headers=headers, timeout=10.0)
                parsed_json = json.loads(raw_bytes.decode("utf-8"))
                raw_items.append(
                    {
                        "kind": "fred_releases_json",
                        "source_name": src_label,
                        "source_url": "https://fred.stlouisfed.org/releases/calendar",
                        "default_category": "economic",
                        "payload_json": parsed_json,
                        "fetched_at_utc": fetched_at,
                    }
                )
            except Exception as exc:
                safe_err = str(exc).replace(fred_key, "***")[:100]
                raw_items.append(
                    {
                        "kind": "error",
                        "source_name": src_label,
                        "error": safe_err,
                        "fetched_at_utc": fetched_at,
                    }
                )

    return raw_items


def _event_matches_target_symbol(ev: dict[str, Any], target_sym: str) -> bool:
    if target_sym == "*":
        return True
    ev_sym = str(ev.get("symbol") or "*").strip().upper() or "*"
    if ev_sym == "*" or ev_sym == target_sym:
        return True
    target_root = _canonical_symbol_root(target_sym)
    if _canonical_symbol_root(ev_sym) == target_root:
        return True
    meta_syms = ev.get("meta", {}).get("symbols") if isinstance(ev.get("meta"), dict) else None
    ev_syms = ev.get("symbols") if isinstance(ev.get("symbols"), list) else meta_syms
    if isinstance(ev_syms, list):
        for sym in ev_syms:
            s_up = str(sym or "").strip().upper()
            if s_up == target_sym or _canonical_symbol_root(s_up) == target_root:
                return True
    return False


def _merge_duplicate_events(existing: dict[str, Any], candidate: dict[str, Any]) -> dict[str, Any]:
    existing_rank = (
        str(existing.get("event_ts_utc") or ""),
        _IMPACT_RANK.get(str(existing.get("impact") or "low"), 1),
        1 if existing.get("source_url") else 0,
    )
    candidate_rank = (
        str(candidate.get("event_ts_utc") or ""),
        _IMPACT_RANK.get(str(candidate.get("impact") or "low"), 1),
        1 if candidate.get("source_url") else 0,
    )
    winner, other = (candidate, existing) if candidate_rank > existing_rank else (existing, candidate)

    merged_syms: list[str] = []
    for src in (winner, other):
        raw_syms = src.get("symbols")
        if not isinstance(raw_syms, list) and isinstance(src.get("meta"), dict):
            raw_syms = src["meta"].get("symbols")
        if isinstance(raw_syms, list):
            for s in raw_syms:
                s_up = str(s or "").strip().upper()
                if s_up and s_up not in merged_syms:
                    merged_syms.append(s_up)

    if merged_syms:
        out = dict(winner)
        out["symbols"] = merged_syms
        meta = dict(out.get("meta")) if isinstance(out.get("meta"), dict) else {}
        meta["symbols"] = merged_syms
        out["meta"] = meta
        return out
    return winner


def normalize_records(
    raw_items: list[dict[str, Any]],
    query: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Stage 3 (Transform/Normalize): emit canonical TradeLocal events with headline dedup & PIT as_of_ts_utc hygiene."""
    q = query if isinstance(query, dict) else transform_query()
    as_of_ts = _normalize_as_of_ts(q.get("as_of_ts"))
    target_cat = str(q.get("category") or "").strip().lower() or None
    target_sym = str(q.get("symbol") or "*").strip().upper() or "*"
    default_now = _utc_now_iso()

    dedup_by_key: dict[str, dict[str, Any]] = {}

    for item in raw_items or []:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("kind") or "").strip().lower()
        if kind == "error":
            continue

        item_as_of = as_of_ts or _normalize_as_of_ts(item.get("fetched_at_utc")) or default_now
        parsed_events: list[dict[str, Any]] = []

        if kind == "rss_xml":
            payload_bytes = item.get("payload_bytes")
            if isinstance(payload_bytes, str):
                payload_bytes = payload_bytes.encode("utf-8")
            if isinstance(payload_bytes, (bytes, bytearray)):
                try:
                    parsed_events = _parse_rss_or_atom(
                        bytes(payload_bytes),
                        source_name=str(item.get("source_name") or "RSS Feed"),
                        default_category=str(item.get("default_category") or "news"),
                    )
                except Exception:
                    parsed_events = []
        elif kind == "ff_calendar_json":
            payload_bytes = item.get("payload_bytes")
            if isinstance(payload_bytes, (bytes, bytearray)):
                try:
                    rows = json.loads(bytes(payload_bytes).decode("utf-8", errors="replace"))
                except Exception:
                    rows = []
            elif isinstance(payload_bytes, str):
                try:
                    rows = json.loads(payload_bytes)
                except Exception:
                    rows = []
            else:
                rows = []
            if isinstance(rows, list):
                for rec in rows:
                    if not isinstance(rec, dict):
                        continue
                    t_str = _strip_html(str(rec.get("title") or ""), 180)
                    if not t_str:
                        continue
                    ccy = str(rec.get("country") or "").strip().upper()[:6]
                    imp_raw = str(rec.get("impact") or "").strip().lower()
                    if imp_raw == "holiday" and ccy != "USD":
                        continue
                    imp = "high" if imp_raw == "high" else ("medium" if imp_raw == "medium" else "low")
                    ts_u = _parse_feed_ts(str(rec.get("date") or ""))
                    fc = _strip_html(str(rec.get("forecast") or ""), 40)
                    pr = _strip_html(str(rec.get("previous") or ""), 40)
                    ac = _strip_html(str(rec.get("actual") or ""), 40)
                    meta_obj = {k: v for k, v in (("currency", ccy), ("actual", ac), ("forecast", fc), ("prior", pr)) if v}
                    disp = f"{ccy} {t_str}" if (ccy and not t_str.upper().startswith(ccy)) else t_str
                    parsed_events.append(
                        {
                            "id": "ffcal-" + hashlib.sha256(f"{ccy}|{ts_u}|{t_str}".encode("utf-8")).hexdigest()[:14],
                            "symbol": "*",
                            "category": "economic",
                            "impact": imp,
                            "title": disp[:220],
                            "summary": " · ".join(
                                p for p in (f"{ccy} {imp.upper()} Impact" if ccy else "", f"Actual: {ac}" if ac else "", f"Forecast: {fc}" if fc else "", f"Prior: {pr}" if pr else "") if p
                            ) or "Scheduled economic release.",
                            "source_name": str(item.get("source_name") or "Economic Calendar"),
                            "source_url": "https://www.forexfactory.com/calendar",
                            "badge": "!" if imp == "high" else "M",
                            "event_ts_utc": ts_u,
                            "meta": meta_obj,
                        }
                    )
        elif kind == "bluesky_json":
            payload_data = item.get("payload_bytes")
            if payload_data is None:
                payload_data = item.get("payload_json")
            if payload_data is not None:
                try:
                    parsed_events = _parse_bluesky_feed(
                        payload_data,
                        actor=str(item.get("actor") or "bsky.app"),
                        source_name=str(item.get("source_name") or "Bluesky Wire"),
                        now_utc=item.get("fetched_at_utc") or default_now,
                    )
                except Exception:
                    parsed_events = []
        elif kind == "fred_releases_json":
            payload_json = item.get("payload_json")
            if isinstance(payload_json, (bytes, bytearray)):
                try:
                    payload_json = json.loads(bytes(payload_json).decode("utf-8"))
                except Exception:
                    payload_json = None
            elif isinstance(payload_json, str):
                try:
                    payload_json = json.loads(payload_json)
                except Exception:
                    payload_json = None
            if isinstance(payload_json, dict):
                parsed_events = _parse_fred_releases(
                    payload_json,
                    source_name=str(item.get("source_name") or "FRED Economic Releases"),
                )
        elif item.get("title") and item.get("event_ts_utc"):
            parsed_events = [dict(item)]

        for ev in parsed_events:
            ev_ts = _parse_feed_ts(ev.get("event_ts_utc"))
            # Point-in-time (PIT) hygiene: drop any event timestamp strictly after as_of_ts cutoff
            if as_of_ts and ev_ts > as_of_ts:
                continue

            ev_cat = str(ev.get("category") or "news").strip().lower()
            if target_cat:
                if target_cat == "macro":
                    if ev_cat not in {"economic", "macro"}:
                        continue
                elif ev_cat != target_cat:
                    continue

            if not _event_matches_target_symbol(ev, target_sym):
                continue

            ev_sym = str(ev.get("symbol") or "*").strip().upper() or "*"
            meta = dict(ev.get("meta")) if isinstance(ev.get("meta"), dict) else {}
            meta["as_of_ts_utc"] = item_as_of

            normalized = {
                **ev,
                "symbol": ev_sym,
                "category": ev_cat,
                "event_ts_utc": ev_ts,
                "as_of_ts_utc": item_as_of,
                "meta": meta,
            }
            ev_id = str(normalized.get("id") or "")
            if not ev_id:
                ev_id = "ev-" + hashlib.sha256(
                    f"{normalized.get('source_name', '')}|{ev_ts}|{normalized.get('title', '')}".encode("utf-8")
                ).hexdigest()[:14]
                normalized["id"] = ev_id

            dedup_key = _normalize_headline_key(str(normalized.get("title") or "")) or ev_id
            prev = dedup_by_key.get(dedup_key)
            dedup_by_key[dedup_key] = _merge_duplicate_events(prev, normalized) if prev else normalized

    out = list(dedup_by_key.values())
    out.sort(key=lambda e: (str(e.get("event_ts_utc") or ""), str(e.get("id") or "")), reverse=True)
    return out


def register(ctx: Any) -> None:
    def sync_feeds(
        *,
        symbol: str | None = None,
        category: str | None = None,
        feed_filter: list[str] | str | None = None,
        as_of_ts: str | None = None,
        fred_release_ids: list[str] | str | None = None,
    ) -> dict[str, Any]:
        query = transform_query(
            {
                "symbol": symbol,
                "category": category,
                "feed_filter": feed_filter,
                "as_of_ts": as_of_ts,
                "fred_release_ids": fred_release_ids,
            }
        )
        raw_items = extract_raw(query, ctx)
        errors = [
            f"{r.get('source_name', 'Feed')}: {r.get('error', 'fetch failed')}"
            for r in raw_items
            if isinstance(r, dict) and r.get("kind") == "error"
        ]
        events = normalize_records(raw_items, query)
        synced = ctx.upsert_chart_events(events) if events else 0
        return {"synced": synced, "errors": errors, "as_of_ts_utc": query.get("as_of_ts")}

    ctx.register_event_source(
        {
            "id": "news-calendar-rss",
            "name": "News RSS, Bluesky Wire & Economic Calendar",
            "categories": ["news", "economic"],
            "requires_symbol": False,
            "description": (
                "Official Federal Reserve, SEC press releases, Myfxbook Economic Calendar RSS, "
                "CoinDesk headlines, 8 zero-key Bluesky financial newsrooms (Reuters, CNBC, MarketWatch, "
                "WSJ, AP News, TechCrunch, Business Insider, Axios), and optional FRED economic release dates."
            ),
            "sync": sync_feeds,
        }
    )
    ctx.register_api(
        "POST",
        "/sync",
        lambda _q, body: sync_feeds(
            symbol=(body or {}).get("symbol"),
            category=(body or {}).get("category"),
            feed_filter=(body or {}).get("feed_filter"),
            as_of_ts=(body or {}).get("as_of_ts"),
            fred_release_ids=(body or {}).get("fred_release_ids"),
        ),
    )
