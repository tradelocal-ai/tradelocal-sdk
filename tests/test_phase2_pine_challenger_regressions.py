"""Gate 2 Challenger regression tests for Pine Script converter in tradelocal-sdk."""

from __future__ import annotations

import re

from tradelocal_sdk.pine_converter import convert_pine_to_tradelocal_js

FORBIDDEN_WORDS_RE = re.compile(
    r"\b(import|importScripts|fetch|XMLHttpRequest|WebSocket|EventSource|WebTransport|sendBeacon|"
    r"Worker|SharedWorker|BroadcastChannel|eval|Function|document|window|localStorage|"
    r"sessionStorage|indexedDB|caches|require|process|Reflect|Proxy|constructor)\b"
)


def test_pine_converter_escapes_forbidden_words_in_titles_and_plot_names() -> None:
    """Generated JS must never contain raw sandbox-forbidden words in string literals or metadata."""
    pine = """//@version=5
indicator("window fetch document study", overlay=true)
window = input.int(20, "Window")
document = input.float(1.5, "Doc Mult")
fetch = ta.ema(close, window)
Reflect = ta.sma(close, 10)
plot(fetch, "fetch")
plot(Reflect, "Reflect")
plot(close, "document window")
"""
    res = convert_pine_to_tradelocal_js(pine)
    assert res["ok"] is True
    code = res["indicator_js"]
    # Strip // and /* */ comments just like plugin_runtime.js validateIndicatorSourceStatic does
    stripped = re.sub(r"//[^\n]*", "", re.sub(r"/\*[\s\S]*?\*/", "", code))
    hits = FORBIDDEN_WORDS_RE.findall(stripped)
    assert hits == [], f"Generated indicator.js triggers sandbox forbidden rules: {hits}"
