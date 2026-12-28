#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Deterministic offline Pine Script v4/v5 -> TradeLocal Universal JS converter.

Pure Python standard library implementation with zero LLM or network dependencies.
Targets the TradeLocal Plugin SDK v1.1 `indicator` socket (`runs_on: "web_desktop"`,
`ai_execution: false`, `network: false`).
"""

from __future__ import annotations

from dataclasses import dataclass, field
import json
import re
from typing import Any


PLUGIN_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,62}$")

_SANDBOX_FORBIDDEN_WORDS: tuple[str, ...] = (
    "import",
    "importScripts",
    "fetch",
    "XMLHttpRequest",
    "WebSocket",
    "EventSource",
    "WebTransport",
    "sendBeacon",
    "Worker",
    "SharedWorker",
    "BroadcastChannel",
    "eval",
    "Function",
    "document",
    "window",
    "globalThis",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "caches",
    "require",
    "process",
    "Reflect",
    "Proxy",
    "constructor",
)
_SANDBOX_FORBIDDEN_WORD_RE = re.compile(
    r"\b(" + "|".join(_SANDBOX_FORBIDDEN_WORDS) + r")\b"
)


def sanitize_string_for_sandbox(text: Any) -> str:
    """Escape sandbox-forbidden words inside generated JS strings using \\u00XX on the 2nd char."""
    raw = str("" if text is None else text)

    def _repl(match: re.Match[str]) -> str:
        word = match.group(0)
        if len(word) < 2:
            return word
        return f"{word[0]}\\u{ord(word[1]):04x}{word[2:]}"

    return _SANDBOX_FORBIDDEN_WORD_RE.sub(_repl, raw)


def _js_str_literal(text: Any) -> str:
    return sanitize_string_for_sandbox(json.dumps(str("" if text is None else text)))

_NAMED_COLORS: dict[str, str] = {
    "color.red": "#EF4444",
    "color.green": "#22C55E",
    "color.blue": "#3B82F6",
    "color.yellow": "#EAB308",
    "color.orange": "#F97316",
    "color.purple": "#A855F7",
    "color.aqua": "#06B6D4",
    "color.lime": "#84CC16",
    "color.teal": "#14B8A6",
    "color.navy": "#1E3A8A",
    "color.maroon": "#991B1B",
    "color.olive": "#808000",
    "color.fuchsia": "#D946EF",
    "color.silver": "#CBD5E1",
    "color.gray": "#94A3B8",
    "color.grey": "#94A3B8",
    "color.white": "#F8FAFC",
    "color.black": "#0F172A",
    # Pine v4 unprefixed color constants (resolved in color contexts or color.new)
    "red": "#EF4444",
    "green": "#22C55E",
    "blue": "#3B82F6",
    "yellow": "#EAB308",
    "orange": "#F97316",
    "purple": "#A855F7",
    "aqua": "#06B6D4",
    "lime": "#84CC16",
    "teal": "#14B8A6",
    "navy": "#1E3A8A",
    "maroon": "#991B1B",
    "olive": "#808000",
    "fuchsia": "#D946EF",
    "silver": "#CBD5E1",
    "gray": "#94A3B8",
    "grey": "#94A3B8",
    "white": "#F8FAFC",
    "black": "#0F172A",
}

_PLOT_COLORS: tuple[str, ...] = (
    "#E5C983",
    "#38BDF8",
    "#A78BFA",
    "#6AB070",
    "#F97316",
    "#EC4899",
)

_BUILTIN_SERIES: dict[str, str] = {
    "open": "_s_open",
    "high": "_s_high",
    "low": "_s_low",
    "close": "_s_close",
    "volume": "_s_volume",
    "time": "_s_time",
    "hl2": "_s_hl2",
    "hlc3": "_s_hlc3",
    "ohlc4": "_s_ohlc4",
    "hlcc4": "_s_hlcc4",
    "tr": "_s_tr",
    "ta.tr": "_s_tr",
}

_TA_SERIES_FUNCS: frozenset[str] = frozenset(
    {
        "ta.sma",
        "sma",
        "ta.ema",
        "ema",
        "ta.rma",
        "rma",
        "ta.rsi",
        "rsi",
        "ta.atr",
        "atr",
        "ta.vwap",
        "vwap",
        "ta.stdev",
        "stdev",
        "ta.highest",
        "highest",
        "ta.lowest",
        "lowest",
        "ta.crossover",
        "crossover",
        "ta.crossunder",
        "crossunder",
        "ta.change",
        "change",
        "ta.cross",
        "cross",
        "ta.cum",
        "cum",
    }
)

_TA_TUPLE_FUNCS: frozenset[str] = frozenset(
    {
        "ta.macd",
        "macd",
        "ta.bb",
        "bb",
        "ta.supertrend",
        "supertrend",
    }
)

_MATH_FUNCS: dict[str, str] = {
    "math.abs": "Math.abs",
    "abs": "Math.abs",
    "math.max": "Math.max",
    "max": "Math.max",
    "math.min": "Math.min",
    "min": "Math.min",
    "math.round": "Math.round",
    "round": "Math.round",
    "math.sqrt": "Math.sqrt",
    "sqrt": "Math.sqrt",
    "math.log": "Math.log",
    "log": "Math.log",
    "math.pow": "Math.pow",
    "pow": "Math.pow",
    "math.floor": "Math.floor",
    "floor": "Math.floor",
    "math.ceil": "Math.ceil",
    "ceil": "Math.ceil",
    "math.sign": "Math.sign",
    "sign": "Math.sign",
    "math.exp": "Math.exp",
    "exp": "Math.exp",
}

_UNSUPPORTED_PREFIXES: tuple[str, ...] = (
    "request.",
    "strategy.",
    "table.",
    "array.",
    "matrix.",
    "map.",
    "line.",
    "label.",
    "box.",
    "polyline.",
    "linefill.",
)

_UNSUPPORTED_NAMES: frozenset[str] = frozenset(
    {
        "security",
        "financial",
        "quandl",
        "earnings",
        "dividends",
        "splits",
        "alertcondition",
        "alert",
        "barcolor",
        "plotbar",
        "plotcandle",
    }
)

_PINE_TYPES: frozenset[str] = frozenset({"int", "float", "bool", "string", "color", "series", "simple", "const"})


def _slugify_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(raw or "").strip().lower()).strip("-")
    if len(cleaned) < 2:
        cleaned = "pine-indicator"
    if len(cleaned) > 56:
        cleaned = cleaned[:56].rstrip("-")
    if not PLUGIN_ID_RE.match(cleaned):
        cleaned = "pine-indicator"
    return cleaned


def _sanitize_var_name(name: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9_]", "_", str(name or "").strip())
    if not clean or clean[0].isdigit():
        clean = f"v_{clean}"
    return f"_p_{clean}"


def _hex_to_rgba(hex_str: str, transp: float) -> str:
    raw = hex_str.lstrip("#")
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    if len(raw) < 6:
        raw = "E5C983"
    r = int(raw[0:2], 16)
    g = int(raw[2:4], 16)
    b = int(raw[4:6], 16)
    alpha = max(0.0, min(1.0, 1.0 - (transp / 100.0)))
    return f"rgba({r}, {g}, {b}, {alpha:.2f})"


# ---------------------------------------------------------------------------
# Lexer & Logical Lines
# ---------------------------------------------------------------------------


@dataclass
class LogicalLine:
    line: int
    indent: int
    text: str


def _strip_line_comment(raw: str) -> str:
    out: list[str] = []
    i = 0
    n = len(raw)
    in_str: str | None = None
    while i < n:
        ch = raw[i]
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(raw[i + 1])
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_str = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < n and raw[i + 1] == "/":
            break
        out.append(ch)
        i += 1
    return "".join(out).rstrip()


def _paren_delta(text: str) -> int:
    delta = 0
    i = 0
    n = len(text)
    in_str: str | None = None
    while i < n:
        ch = text[i]
        if in_str:
            if ch == "\\" and i + 1 < n:
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'"):
            in_str = ch
        elif ch in "([":
            delta += 1
        elif ch in ")]":
            delta -= 1
        i += 1
    return delta


def _split_logical_lines(source: str) -> tuple[int, list[LogicalLine]]:
    pine_version = 5
    for line_txt in source.splitlines()[:15]:
        m = re.match(r"^\s*//@version=(\d+)", line_txt)
        if m:
            pine_version = int(m.group(1))
            break
    if pine_version == 5 and re.search(r"^\s*study\s*\(", source, re.MULTILINE):
        pine_version = 4

    logical: list[LogicalLine] = []
    buf: list[str] = []
    buf_line = 1
    buf_indent = 0
    depth = 0

    raw_lines = source.splitlines()
    for idx, raw in enumerate(raw_lines, start=1):
        cleaned = _strip_line_comment(raw)
        if not cleaned.strip():
            if depth <= 0 and buf:
                logical.append(LogicalLine(line=buf_line, indent=buf_indent, text=" ".join(buf)))
                buf = []
                depth = 0
            continue

        expanded = cleaned.replace("\t", "    ")
        indent = len(expanded) - len(expanded.lstrip(" "))
        stripped = expanded.strip()

        is_cont_indent = bool(buf) and (depth > 0 or (indent % 4 != 0) or stripped.startswith(("?", ":", "+", "-", "*", "/", "and ", "or ")))
        if is_cont_indent:
            buf.append(stripped)
            depth += _paren_delta(stripped)
        else:
            if buf:
                logical.append(LogicalLine(line=buf_line, indent=buf_indent, text=" ".join(buf)))
            buf = [stripped]
            buf_line = idx
            buf_indent = indent
            depth = _paren_delta(stripped)

        if depth <= 0 and buf and not buf[-1].endswith((",", "+", "-", "*", "/", "?", ":")):
            # Look ahead: if next non-empty line starts with continuation token or non-multiple-of-4 indent, keep buffering
            peek_cont = False
            for nxt_raw in raw_lines[idx:]:
                nxt_c = _strip_line_comment(nxt_raw)
                if not nxt_c.strip():
                    continue
                nxt_exp = nxt_c.replace("\t", "    ")
                nxt_ind = len(nxt_exp) - len(nxt_exp.lstrip(" "))
                nxt_s = nxt_exp.strip()
                if (nxt_ind > buf_indent and nxt_ind % 4 != 0) or nxt_s.startswith(("?", ":", "and ", "or ", "+", "*", "/")):
                    peek_cont = True
                break
            if not peek_cont:
                logical.append(LogicalLine(line=buf_line, indent=buf_indent, text=" ".join(buf)))
                buf = []
                depth = 0

    if buf:
        logical.append(LogicalLine(line=buf_line, indent=buf_indent, text=" ".join(buf)))

    return pine_version, logical


# ---------------------------------------------------------------------------
# Expression Tokenizer & Recursive-Descent Parser
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Tok:
    kind: str  # NUM, STR, HEX, ID, OP, PUNCT, EOF
    val: str
    col: int


_TOK_RE = re.compile(
    r"""
    (?P<WS>\s+)
    |(?P<HEX>\#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?\b)
    |(?P<NUM>(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?)
    |(?P<STR>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')
    |(?P<OP>:=|==|!=|<=|>=|\+=|-=|\*=|/=|[+\-*/%<>?:=])
    |(?P<PUNCT>[()\[\],.])
    |(?P<ID>[A-Za-z_][A-Za-z0-9_]*)
    """,
    re.VERBOSE,
)


def _tokenize_expr(text: str) -> list[Tok]:
    toks: list[Tok] = []
    pos = 0
    n = len(text)
    while pos < n:
        m = _TOK_RE.match(text, pos)
        if not m:
            toks.append(Tok("OP", text[pos], pos + 1))
            pos += 1
            continue
        kind = m.lastgroup or "OP"
        val = m.group(0)
        if kind != "WS":
            if kind == "ID" and val in {"and", "or", "not"}:
                toks.append(Tok("OP", val, pos + 1))
            else:
                toks.append(Tok(kind, val, pos + 1))
        pos = m.end()
    toks.append(Tok("EOF", "", n + 1))
    return toks


@dataclass
class Expr:
    pass


@dataclass
class NumLit(Expr):
    value: float
    is_int: bool


@dataclass
class StrLit(Expr):
    value: str


@dataclass
class BoolLit(Expr):
    value: bool


@dataclass
class NaLit(Expr):
    pass


@dataclass
class ColorLit(Expr):
    value: str


@dataclass
class Ident(Expr):
    name: str
    col: int = 1


@dataclass
class SeriesRef(Expr):
    js_name: str


@dataclass
class UnaryOp(Expr):
    op: str
    operand: Expr


@dataclass
class BinOp(Expr):
    op: str
    left: Expr
    right: Expr


@dataclass
class TernaryOp(Expr):
    cond: Expr
    if_true: Expr
    if_false: Expr


@dataclass
class Subscript(Expr):
    target: Expr
    index: Expr


@dataclass
class CallArg:
    name: str | None
    value: Expr


@dataclass
class Call(Expr):
    callee: str
    args: list[CallArg]
    col: int = 1


class _ExprParser:
    def __init__(self, toks: list[Tok]) -> None:
        self.toks = toks
        self.pos = 0

    def peek(self, offset: int = 0) -> Tok:
        idx = self.pos + offset
        if 0 <= idx < len(self.toks):
            return self.toks[idx]
        return self.toks[-1]

    def advance(self) -> Tok:
        tok = self.peek()
        if self.pos < len(self.toks) - 1:
            self.pos += 1
        return tok

    def match(self, kind: str, val: str | None = None) -> bool:
        t = self.peek()
        if t.kind != kind:
            return False
        if val is not None and t.val != val:
            return False
        self.advance()
        return True

    def parse(self) -> Expr:
        return self.parse_ternary()

    def parse_ternary(self) -> Expr:
        cond = self.parse_or()
        if self.match("OP", "?"):
            t_branch = self.parse_ternary()
            if self.match("OP", ":"):
                f_branch = self.parse_ternary()
            else:
                f_branch = NaLit()
            return TernaryOp(cond, t_branch, f_branch)
        return cond

    def parse_or(self) -> Expr:
        left = self.parse_and()
        while self.match("OP", "or"):
            right = self.parse_and()
            left = BinOp("or", left, right)
        return left

    def parse_and(self) -> Expr:
        left = self.parse_eq()
        while self.match("OP", "and"):
            right = self.parse_eq()
            left = BinOp("and", left, right)
        return left

    def parse_eq(self) -> Expr:
        left = self.parse_cmp()
        while self.peek().kind == "OP" and self.peek().val in {"==", "!="}:
            op = self.advance().val
            right = self.parse_cmp()
            left = BinOp(op, left, right)
        return left

    def parse_cmp(self) -> Expr:
        left = self.parse_add()
        while self.peek().kind == "OP" and self.peek().val in {"<", "<=", ">", ">="}:
            op = self.advance().val
            right = self.parse_add()
            left = BinOp(op, left, right)
        return left

    def parse_add(self) -> Expr:
        left = self.parse_mul()
        while self.peek().kind == "OP" and self.peek().val in {"+", "-"}:
            op = self.advance().val
            right = self.parse_mul()
            left = BinOp(op, left, right)
        return left

    def parse_mul(self) -> Expr:
        left = self.parse_unary()
        while self.peek().kind == "OP" and self.peek().val in {"*", "/", "%"}:
            op = self.advance().val
            right = self.parse_unary()
            left = BinOp(op, left, right)
        return left

    def parse_unary(self) -> Expr:
        t = self.peek()
        if t.kind == "OP" and t.val in {"-", "+", "not"}:
            op = self.advance().val
            return UnaryOp(op, self.parse_unary())
        return self.parse_postfix()

    def parse_postfix(self) -> Expr:
        expr = self.parse_primary()
        while True:
            if self.match("PUNCT", "."):
                nxt = self.peek()
                if nxt.kind == "ID":
                    self.advance()
                    if isinstance(expr, Ident):
                        expr = Ident(f"{expr.name}.{nxt.val}", expr.col)
                    else:
                        expr = Ident(nxt.val, nxt.col)
                else:
                    break
            elif self.match("PUNCT", "("):
                args: list[CallArg] = []
                if not self.match("PUNCT", ")"):
                    while True:
                        arg_name: str | None = None
                        if self.peek().kind == "ID" and self.peek(1).kind == "OP" and self.peek(1).val == "=":
                            arg_name = self.advance().val
                            self.advance()  # '='
                        val = self.parse_ternary()
                        args.append(CallArg(arg_name, val))
                        if self.match("PUNCT", ","):
                            if self.peek().kind == "PUNCT" and self.peek().val == ")":
                                self.advance()
                                break
                            continue
                        self.match("PUNCT", ")")
                        break
                callee = expr.name if isinstance(expr, Ident) else "__expr__"
                col = expr.col if isinstance(expr, Ident) else 1
                expr = Call(callee, args, col)
            elif self.match("PUNCT", "["):
                idx_expr = self.parse_ternary()
                self.match("PUNCT", "]")
                expr = Subscript(expr, idx_expr)
            else:
                break
        return expr

    def parse_primary(self) -> Expr:
        t = self.peek()
        if t.kind == "NUM":
            self.advance()
            is_int = "." not in t.val and "e" not in t.val.lower()
            return NumLit(float(t.val), is_int)
        if t.kind == "STR":
            self.advance()
            quote = t.val[0]
            inner = t.val[1:-1].replace(f"\\{quote}", quote).replace("\\\\", "\\")
            return StrLit(inner)
        if t.kind == "HEX":
            self.advance()
            if len(t.val) == 9:
                # #RRGGBBAA -> rgba(...)
                r = int(t.val[1:3], 16)
                g = int(t.val[3:5], 16)
                b = int(t.val[5:7], 16)
                a = int(t.val[7:9], 16) / 255.0
                return ColorLit(f"rgba({r}, {g}, {b}, {a:.2f})")
            return ColorLit(t.val.upper())
        if t.kind == "ID":
            self.advance()
            if t.val == "true":
                return BoolLit(True)
            if t.val == "false":
                return BoolLit(False)
            if t.val == "na":
                if self.peek().kind == "PUNCT" and self.peek().val == "(":
                    return Ident("na", t.col)
                return NaLit()
            return Ident(t.val, t.col)
        if self.match("PUNCT", "("):
            inner = self.parse_ternary()
            self.match("PUNCT", ")")
            return inner
        # Recover gracefully on unexpected token
        self.advance()
        return NaLit()


def _parse_expr(text: str) -> Expr:
    return _ExprParser(_tokenize_expr(text)).parse()


# ---------------------------------------------------------------------------
# Statement AST & Block Parser
# ---------------------------------------------------------------------------


@dataclass
class Stmt:
    line: int


@dataclass
class HeaderStmt(Stmt):
    fn_name: str
    args: list[CallArg]


@dataclass
class AssignStmt(Stmt):
    target: str
    op: str  # "=" | ":="
    value: Expr
    is_var: bool = False
    type_hint: str | None = None


@dataclass
class TupleAssignStmt(Stmt):
    targets: list[str]
    value: Expr


@dataclass
class ExprStmt(Stmt):
    expr: Expr


@dataclass
class IfStmt(Stmt):
    cond: Expr
    body: list[Stmt]
    elifs: list[tuple[Expr, list[Stmt]]] = field(default_factory=list)
    else_body: list[Stmt] | None = None


@dataclass
class UnsupportedStmt(Stmt):
    keyword: str
    text: str


_ASSIGN_RE = re.compile(
    r"^(?:(?P<var>varip|var)\s+)?"
    r"(?:(?P<type>int|float|bool|string|color)\s+)?"
    r"(?P<name>[A-Za-z_][A-Za-z0-9_]*)\s*"
    r"(?P<op>:=|=|\+=|-=|\*=|/=)\s*"
    r"(?P<rhs>.+)$"
)
_TUPLE_ASSIGN_RE = re.compile(r"^\[(?P<names>[^\]]+)\]\s*(?::=|=)\s*(?P<rhs>.+)$")
_IF_RE = re.compile(r"^if\s+(.+)$")
_ELSE_IF_RE = re.compile(r"^else\s+if\s+(.+)$")
_ELSE_RE = re.compile(r"^else\s*(.*)$")


def _parse_block(lines: list[LogicalLine], start_idx: int, min_indent: int) -> tuple[list[Stmt], int]:
    stmts: list[Stmt] = []
    idx = start_idx
    n = len(lines)
    while idx < n:
        cur = lines[idx]
        if cur.indent < min_indent:
            break

        text = cur.text.strip()
        if text.startswith("//@"):
            idx += 1
            continue

        # Header check
        m_hdr = re.match(r"^(indicator|study|strategy)\s*\((.*)\)\s*$", text)
        if m_hdr:
            expr = _parse_expr(text)
            args = expr.args if isinstance(expr, Call) else []
            stmts.append(HeaderStmt(line=cur.line, fn_name=m_hdr.group(1), args=args))
            idx += 1
            continue

        # Tuple unpack: [a, b, c] = expr
        m_tup = _TUPLE_ASSIGN_RE.match(text)
        if m_tup:
            names = [p.strip() for p in m_tup.group("names").split(",") if p.strip()]
            stmts.append(TupleAssignStmt(line=cur.line, targets=names, value=_parse_expr(m_tup.group("rhs"))))
            idx += 1
            continue

        # If / else if / else statement
        m_if = _IF_RE.match(text)
        if m_if:
            cond = _parse_expr(m_if.group(1))
            idx += 1
            body: list[Stmt] = []
            if idx < n and lines[idx].indent > cur.indent:
                body, idx = _parse_block(lines, idx, lines[idx].indent)
            elifs: list[tuple[Expr, list[Stmt]]] = []
            else_body: list[Stmt] | None = None
            while idx < n and lines[idx].indent == cur.indent:
                nxt_t = lines[idx].text.strip()
                m_elif = _ELSE_IF_RE.match(nxt_t)
                if m_elif:
                    e_cond = _parse_expr(m_elif.group(1))
                    idx += 1
                    e_body: list[Stmt] = []
                    if idx < n and lines[idx].indent > cur.indent:
                        e_body, idx = _parse_block(lines, idx, lines[idx].indent)
                    elifs.append((e_cond, e_body))
                    continue
                m_else = _ELSE_RE.match(nxt_t)
                if m_else:
                    idx += 1
                    if m_else.group(1).strip():
                        # single-line else stmt
                        sub_line = LogicalLine(lines[idx - 1].line, cur.indent + 4, m_else.group(1).strip())
                        else_body, _ = _parse_block([sub_line], 0, sub_line.indent)
                    elif idx < n and lines[idx].indent > cur.indent:
                        else_body, idx = _parse_block(lines, idx, lines[idx].indent)
                    else:
                        else_body = []
                    break
                break
            stmts.append(IfStmt(line=cur.line, cond=cond, body=body, elifs=elifs, else_body=else_body))
            continue

        # Unsupported loop / switch / user-defined function
        if re.match(r"^(for|while|switch|type|method|import|export)\b", text) or re.match(
            r"^[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)\s*=>", text
        ):
            kw = text.split()[0].split("(")[0]
            stmts.append(UnsupportedStmt(line=cur.line, keyword=kw, text=text))
            idx += 1
            while idx < n and lines[idx].indent > cur.indent:
                idx += 1
            continue

        # Assignment / Reassignment
        m_asg = _ASSIGN_RE.match(text)
        if m_asg and m_asg.group("name") not in {"else", "if", "for", "while"}:
            op = m_asg.group("op")
            name = m_asg.group("name")
            rhs_txt = m_asg.group("rhs").strip()
            # Handle compound +=, -=, *=, /=
            if op in {"+=", "-=", "*=", "/="}:
                rhs_expr: Expr = BinOp(op[0], Ident(name, 1), _parse_expr(rhs_txt))
                op_norm = ":="
            else:
                # Handle `x = if cond \n a \n else \n b`
                m_rhs_if = _IF_RE.match(rhs_txt)
                if m_rhs_if and idx + 1 < n and lines[idx + 1].indent > cur.indent:
                    cond_expr = _parse_expr(m_rhs_if.group(1))
                    idx += 1
                    t_lines, idx = _parse_block(lines, idx, lines[idx].indent)
                    # Convert expression-if into IfStmt assigning target
                    def _assign_tail(sub: list[Stmt], assign_op: str) -> list[Stmt]:
                        if not sub:
                            return []
                        last = sub[-1]
                        if isinstance(last, ExprStmt):
                            return [*sub[:-1], AssignStmt(line=last.line, target=name, op=assign_op, value=last.expr)]
                        return sub

                    else_stmts: list[Stmt] | None = None
                    if idx < n and lines[idx].indent == cur.indent and _ELSE_RE.match(lines[idx].text.strip()):
                        idx += 1
                        if idx < n and lines[idx].indent > cur.indent:
                            e_sub, idx = _parse_block(lines, idx, lines[idx].indent)
                            else_stmts = _assign_tail(e_sub, ":=")
                    stmts.append(
                        AssignStmt(
                            line=cur.line,
                            target=name,
                            op="=",
                            value=NaLit(),
                            is_var=bool(m_asg.group("var")),
                            type_hint=m_asg.group("type"),
                        )
                    )
                    stmts.append(
                        IfStmt(
                            line=cur.line,
                            cond=cond_expr,
                            body=_assign_tail(t_lines, ":="),
                            else_body=else_stmts,
                        )
                    )
                    continue
                rhs_expr = _parse_expr(rhs_txt)
                op_norm = op
            stmts.append(
                AssignStmt(
                    line=cur.line,
                    target=name,
                    op=op_norm,
                    value=rhs_expr,
                    is_var=bool(m_asg.group("var")),
                    type_hint=m_asg.group("type"),
                )
            )
            idx += 1
            continue

        # Generic expression statement (plot, hline, bgcolor, fill, etc.)
        stmts.append(ExprStmt(line=cur.line, expr=_parse_expr(text)))
        idx += 1

    return stmts, idx


# ---------------------------------------------------------------------------
# Compiler (Pine AST -> Universal JS)
# ---------------------------------------------------------------------------


@dataclass
class VarInfo:
    name: str
    mangle: str
    kind: str  # "scalar" | "series" | "var_series" | "plot" | "hline"
    meta: dict[str, Any] = field(default_factory=dict)


class _PineCompiler:
    def __init__(self, pine_version: int, options: dict[str, Any] | None = None) -> None:
        self.pine_version = pine_version
        self.options = dict(options or {})
        self.diagnostics: list[dict[str, Any]] = []
        self.unsupported_features: list[str] = []
        self.vars: dict[str, VarInfo] = {}
        self.params: dict[str, Any] = {}
        self.top_decls: list[str] = []
        self.loop_lines: list[str] = []
        self.post_lines: list[str] = []
        self.plots: list[dict[str, Any]] = []
        self.lines: list[dict[str, Any]] = []
        self.markers_emitted = False
        self.temp_counter = 0

        self.title = str(self.options.get("name") or "Custom Pine Indicator").strip() or "Custom Pine Indicator"
        self.short_title = str(self.options.get("shortTitle") or self.options.get("shorttitle") or "").strip()
        self.overlay: bool = bool(self.options.get("overlay", False))

    def _next_tmp(self, prefix: str) -> str:
        name = f"_{prefix}_{self.temp_counter}"
        self.temp_counter += 1
        return name

    def _add_diag(
        self,
        *,
        line: int,
        col: int = 1,
        severity: str,
        code: str,
        message: str,
        suggestion: str = "",
        feature: str | None = None,
    ) -> None:
        self.diagnostics.append(
            {
                "line": int(line),
                "column": int(col),
                "severity": severity,
                "code": code,
                "message": message,
                "suggestion": suggestion,
            }
        )
        if feature and feature not in self.unsupported_features:
            self.unsupported_features.append(feature)

    def _flush_loop(self) -> None:
        if not self.loop_lines:
            return
        self.top_decls.append("  for (let i = 0; i < _n; i++) {")
        for ln in self.loop_lines:
            self.top_decls.append(f"  {ln}")
        self.top_decls.append("  }")
        self.loop_lines = []

    def _resolve_color_expr(self, expr: Expr | None, fallback: str = "#E5C983") -> tuple[str, bool]:
        """Return (js_expr_or_literal_string, is_dynamic_bar_expr)."""
        if expr is None:
            return json.dumps(fallback), False
        if isinstance(expr, ColorLit):
            return json.dumps(expr.value), False
        if isinstance(expr, StrLit):
            return _js_str_literal(expr.value), False
        if isinstance(expr, NaLit):
            return "null", False
        if isinstance(expr, Ident):
            if expr.name in _NAMED_COLORS:
                return json.dumps(_NAMED_COLORS[expr.name]), False
            if expr.name in self.vars:
                v = self.vars[expr.name]
                if v.kind == "scalar":
                    return v.mangle, False
                if v.kind in {"series", "var_series"}:
                    return f"{v.mangle}[i]", True
        if isinstance(expr, Call):
            if expr.callee == "color.new" and len(expr.args) >= 1:
                base_expr = expr.args[0].value
                transp_expr = expr.args[1].value if len(expr.args) >= 2 else NumLit(0.0, True)
                base_js, base_dyn = self._resolve_color_expr(base_expr, fallback)
                if base_js == "null":
                    return "null", False
                if not base_dyn and isinstance(transp_expr, NumLit) and base_js.startswith('"#') and base_js.endswith('"'):
                    return json.dumps(_hex_to_rgba(json.loads(base_js), transp_expr.value)), False
                t_js = self._lower_bar_expr(transp_expr, 0, "i")
                return f"_colorNew({base_js}, {t_js})", base_dyn or self._expr_uses_series(transp_expr)
            if expr.callee == "color.rgb" and len(expr.args) >= 3:
                r_js = self._lower_bar_expr(expr.args[0].value, 0, "i")
                g_js = self._lower_bar_expr(expr.args[1].value, 0, "i")
                b_js = self._lower_bar_expr(expr.args[2].value, 0, "i")
                t_js = self._lower_bar_expr(expr.args[3].value, 0, "i") if len(expr.args) >= 4 else "0"
                return f"_colorRgb({r_js}, {g_js}, {b_js}, {t_js})", True
        if isinstance(expr, TernaryOp):
            cond_js = self._lower_bar_expr(expr.cond, 0, "i")
            t_js, _ = self._resolve_color_expr(expr.if_true, fallback)
            f_js, _ = self._resolve_color_expr(expr.if_false, fallback)
            return f"({cond_js} ? {t_js} : {f_js})", True
        return json.dumps(fallback), False

    def _static_color_fallback(self, expr: Expr | None, fallback: str) -> str:
        if expr is None:
            return fallback
        if isinstance(expr, ColorLit):
            return expr.value
        if isinstance(expr, Ident) and expr.name in _NAMED_COLORS:
            return _NAMED_COLORS[expr.name]
        if isinstance(expr, Call) and expr.callee == "color.new" and expr.args:
            base = self._static_color_fallback(expr.args[0].value, fallback)
            if len(expr.args) >= 2 and isinstance(expr.args[1].value, NumLit) and base.startswith("#"):
                return _hex_to_rgba(base, expr.args[1].value.value)
            return base
        if isinstance(expr, TernaryOp):
            return self._static_color_fallback(expr.if_true, fallback)
        return fallback

    def _expr_uses_series(self, expr: Expr) -> bool:
        if isinstance(expr, Ident):
            if expr.name in _BUILTIN_SERIES or expr.name in {"bar_index", "barstate.islast", "barstate.isfirst"}:
                return True
            if expr.name in self.vars and self.vars[expr.name].kind in {"series", "var_series"}:
                return True
            return False
        if isinstance(expr, SeriesRef):
            return True
        if isinstance(expr, UnaryOp):
            return self._expr_uses_series(expr.operand)
        if isinstance(expr, BinOp):
            return self._expr_uses_series(expr.left) or self._expr_uses_series(expr.right)
        if isinstance(expr, TernaryOp):
            return self._expr_uses_series(expr.cond) or self._expr_uses_series(expr.if_true) or self._expr_uses_series(expr.if_false)
        if isinstance(expr, Subscript):
            return True
        if isinstance(expr, Call):
            return any(self._expr_uses_series(a.value) for a in expr.args)
        return False

    def _extract_args(self, args: list[CallArg], pos_names: list[str]) -> dict[str, Expr]:
        out: dict[str, Expr] = {}
        pos_idx = 0
        for arg in args:
            if arg.name:
                out[arg.name] = arg.value
            else:
                while pos_idx < len(pos_names) and pos_names[pos_idx] in out:
                    pos_idx += 1
                if pos_idx < len(pos_names):
                    out[pos_names[pos_idx]] = arg.value
                    pos_idx += 1
        return out

    def _literal_string(self, expr: Expr | None, default: str = "") -> str:
        if isinstance(expr, StrLit):
            return expr.value
        return default

    def _literal_bool(self, expr: Expr | None, default: bool = False) -> bool:
        if isinstance(expr, BoolLit):
            return expr.value
        return default

    def _literal_number(self, expr: Expr | None, default: float = 0.0) -> float:
        if isinstance(expr, NumLit):
            return expr.value
        if isinstance(expr, UnaryOp) and expr.op == "-" and isinstance(expr.operand, NumLit):
            return -expr.operand.value
        return default

    def _is_unsupported_callee(self, callee: str) -> bool:
        return callee.startswith(_UNSUPPORTED_PREFIXES) or callee in _UNSUPPORTED_NAMES

    def _lower_series_arg(self, expr: Expr, line: int) -> str:
        """Lower an expression expected as a whole-series array (for ta.* functions)."""
        expr = self._hoist_ta_calls(expr, line)
        if isinstance(expr, SeriesRef):
            return expr.js_name
        if isinstance(expr, Ident):
            if expr.name in _BUILTIN_SERIES:
                return _BUILTIN_SERIES[expr.name]
            if expr.name in self.vars:
                v = self.vars[expr.name]
                if v.kind in {"series", "var_series"}:
                    return v.mangle
                if v.kind == "scalar":
                    return f"new Array(_n).fill({v.mangle})"
        # Materialize arbitrary expression into a series array via bar loop
        self._flush_loop()
        tmp = self._next_tmp("ser")
        self.top_decls.append(f"  const {tmp} = new Array(_n).fill(null);")
        expr_js = self._lower_bar_expr(expr, line, "i")
        self.top_decls.append(f"  for (let i = 0; i < _n; i++) {{ {tmp}[i] = {expr_js}; }}")
        return tmp

    def _lower_scalar_arg(self, expr: Expr, line: int) -> str:
        if isinstance(expr, NumLit):
            return str(int(expr.value)) if expr.is_int else repr(expr.value)
        if isinstance(expr, BoolLit):
            return "true" if expr.value else "false"
        if isinstance(expr, StrLit):
            return json.dumps(expr.value)
        if isinstance(expr, Ident) and expr.name in self.vars and self.vars[expr.name].kind == "scalar":
            return self.vars[expr.name].mangle
        return self._lower_bar_expr(expr, line, "0")

    def _hoist_ta_calls(self, expr: Expr, line: int) -> Expr:
        """Recursively hoist ta.* series calls out into top-level const arrays."""
        if isinstance(expr, UnaryOp):
            return UnaryOp(expr.op, self._hoist_ta_calls(expr.operand, line))
        if isinstance(expr, BinOp):
            return BinOp(expr.op, self._hoist_ta_calls(expr.left, line), self._hoist_ta_calls(expr.right, line))
        if isinstance(expr, TernaryOp):
            return TernaryOp(
                self._hoist_ta_calls(expr.cond, line),
                self._hoist_ta_calls(expr.if_true, line),
                self._hoist_ta_calls(expr.if_false, line),
            )
        if isinstance(expr, Subscript):
            return Subscript(self._hoist_ta_calls(expr.target, line), self._hoist_ta_calls(expr.index, line))
        if isinstance(expr, Ident) and expr.name in {"ta.vwap", "vwap"}:
            self._flush_loop()
            tmp = self._next_tmp("ta")
            self.top_decls.append(f"  const {tmp} = ta.vwap(bars);")
            return SeriesRef(tmp)
        if not isinstance(expr, Call):
            return expr

        callee = expr.callee
        if self._is_unsupported_callee(callee):
            self._add_diag(
                line=line,
                col=expr.col,
                severity="warning",
                code="unsupported_pine_call",
                message=f"Unsupported Pine call '{callee}()' replaced with null series fallback.",
                suggestion="Refine in AI (⌘J) or replace with supported local bar / ta.* calculations.",
                feature=callee,
            )
            self._flush_loop()
            tmp = self._next_tmp("unsup")
            self.top_decls.append(f"  const {tmp} = new Array(_n).fill(null);")
            return SeriesRef(tmp)

        # Recursively hoist nested ta.* calls in arguments first
        hoisted_args = [CallArg(a.name, self._hoist_ta_calls(a.value, line)) for a in expr.args]

        if callee in _TA_SERIES_FUNCS:
            self._flush_loop()
            tmp = self._next_tmp("ta")
            norm = callee.removeprefix("ta.")
            if norm in {"sma", "ema", "rma", "rsi", "stdev"}:
                kw = self._extract_args(hoisted_args, ["source", "length"])
                src_js = self._lower_series_arg(kw.get("source", Ident("close")), line)
                len_js = self._lower_scalar_arg(kw.get("length", NumLit(14.0, True)), line)
                self.top_decls.append(f"  const {tmp} = ta.{norm}({src_js}, {len_js});")
                return SeriesRef(tmp)
            if norm == "atr":
                kw = self._extract_args(hoisted_args, ["length"])
                len_js = self._lower_scalar_arg(kw.get("length", NumLit(14.0, True)), line)
                self.top_decls.append(f"  const {tmp} = ta.atr(bars, {len_js});")
                return SeriesRef(tmp)
            if norm == "vwap":
                self.top_decls.append(f"  const {tmp} = ta.vwap(bars);")
                return SeriesRef(tmp)
            if norm in {"highest", "lowest"}:
                if len(hoisted_args) == 1:
                    src_js = "_s_high" if norm == "highest" else "_s_low"
                    len_js = self._lower_scalar_arg(hoisted_args[0].value, line)
                else:
                    kw = self._extract_args(hoisted_args, ["source", "length"])
                    default_src = Ident("high") if norm == "highest" else Ident("low")
                    src_js = self._lower_series_arg(kw.get("source", default_src), line)
                    len_js = self._lower_scalar_arg(kw.get("length", NumLit(14.0, True)), line)
                self.top_decls.append(f"  const {tmp} = ta.{norm}({src_js}, {len_js});")
                return SeriesRef(tmp)
            if norm in {"crossover", "crossunder"}:
                kw = self._extract_args(hoisted_args, ["source1", "source2"])
                a_expr = kw.get("source1", NaLit())
                b_expr = kw.get("source2", NaLit())
                a_js = self._lower_series_arg(a_expr, line) if self._expr_uses_series(a_expr) else self._lower_scalar_arg(a_expr, line)
                b_js = self._lower_series_arg(b_expr, line) if self._expr_uses_series(b_expr) else self._lower_scalar_arg(b_expr, line)
                self.top_decls.append(f"  const {tmp} = ta.{norm}({a_js}, {b_js});")
                return SeriesRef(tmp)
            if norm == "cross":
                kw = self._extract_args(hoisted_args, ["source1", "source2"])
                a_expr = kw.get("source1", NaLit())
                b_expr = kw.get("source2", NaLit())
                a_js = self._lower_series_arg(a_expr, line) if self._expr_uses_series(a_expr) else self._lower_scalar_arg(a_expr, line)
                b_js = self._lower_series_arg(b_expr, line) if self._expr_uses_series(b_expr) else self._lower_scalar_arg(b_expr, line)
                self.top_decls.append(
                    f"  const {tmp} = (() => {{ const _co = ta.crossover({a_js}, {b_js}); const _cu = ta.crossunder({a_js}, {b_js}); return _co.map((v, k) => Boolean(v || _cu[k])); }})();"
                )
                return SeriesRef(tmp)
            if norm == "change":
                kw = self._extract_args(hoisted_args, ["source", "length"])
                src_js = self._lower_series_arg(kw.get("source", Ident("close")), line)
                len_js = self._lower_scalar_arg(kw.get("length", NumLit(1.0, True)), line)
                self.top_decls.append(f"  const {tmp} = _taChange({src_js}, {len_js});")
                return SeriesRef(tmp)
            if norm == "cum":
                kw = self._extract_args(hoisted_args, ["source"])
                src_js = self._lower_series_arg(kw.get("source", Ident("close")), line)
                self.top_decls.append(f"  const {tmp} = _taCum({src_js});")
                return SeriesRef(tmp)

        return Call(callee, hoisted_args, expr.col)

    def _lower_bar_expr(self, expr: Expr, line: int, idx_expr: str = "i") -> str:
        if isinstance(expr, NumLit):
            return str(int(expr.value)) if expr.is_int else repr(expr.value)
        if isinstance(expr, StrLit):
            return _js_str_literal(expr.value)
        if isinstance(expr, BoolLit):
            return "true" if expr.value else "false"
        if isinstance(expr, NaLit):
            return "null"
        if isinstance(expr, ColorLit):
            return json.dumps(expr.value)
        if isinstance(expr, SeriesRef):
            return f"{expr.js_name}[{idx_expr}]"
        if isinstance(expr, Ident):
            name = expr.name
            if name in _BUILTIN_SERIES:
                return f"{_BUILTIN_SERIES[name]}[{idx_expr}]"
            if name == "bar_index":
                return idx_expr
            if name == "barstate.islast":
                return f"({idx_expr} === _n - 1)"
            if name == "barstate.isfirst":
                return f"({idx_expr} === 0)"
            if name in _NAMED_COLORS:
                return json.dumps(_NAMED_COLORS[name])
            if name in self.vars:
                v = self.vars[name]
                if v.kind == "scalar":
                    return v.mangle
                if v.kind in {"series", "var_series"}:
                    return f"{v.mangle}[{idx_expr}]"
            if name.startswith(("syminfo.", "timeframe.")):
                return _js_str_literal("")
            # Undeclared identifier fallback
            return "null"

        if isinstance(expr, UnaryOp):
            inner = self._lower_bar_expr(expr.operand, line, idx_expr)
            if expr.op == "not":
                return f"(!{inner})"
            if expr.op == "-":
                return f"_neg({inner})"
            return inner

        if isinstance(expr, BinOp):
            l_js = self._lower_bar_expr(expr.left, line, idx_expr)
            r_js = self._lower_bar_expr(expr.right, line, idx_expr)
            op_map = {
                "+": "_add",
                "-": "_sub",
                "*": "_mul",
                "/": "_div",
                "%": "_mod",
                ">": "_gt",
                ">=": "_gte",
                "<": "_lt",
                "<=": "_lte",
                "==": "_eq",
                "!=": "_neq",
            }
            if expr.op in op_map:
                return f"{op_map[expr.op]}({l_js}, {r_js})"
            if expr.op == "and":
                return f"(Boolean({l_js}) && Boolean({r_js}))"
            if expr.op == "or":
                return f"(Boolean({l_js}) || Boolean({r_js}))"
            return f"({l_js} {expr.op} {r_js})"

        if isinstance(expr, TernaryOp):
            c_js = self._lower_bar_expr(expr.cond, line, idx_expr)
            t_js = self._lower_bar_expr(expr.if_true, line, idx_expr)
            f_js = self._lower_bar_expr(expr.if_false, line, idx_expr)
            return f"({c_js} ? {t_js} : {f_js})"

        if isinstance(expr, Subscript):
            shift_js = self._lower_bar_expr(expr.index, line, idx_expr)
            if isinstance(expr.index, NumLit):
                shift_val = max(0, int(expr.index.value))
                shifted_idx = f"({idx_expr} - {shift_val})"
                guard = f"({idx_expr} - {shift_val} >= 0 && {idx_expr} - {shift_val} < _n)"
                if isinstance(expr.target, SeriesRef):
                    return f"({guard} ? {expr.target.js_name}[{shifted_idx}] : null)"
                if isinstance(expr.target, Ident):
                    if expr.target.name in _BUILTIN_SERIES:
                        return f"({guard} ? {_BUILTIN_SERIES[expr.target.name]}[{shifted_idx}] : null)"
                    if expr.target.name in self.vars and self.vars[expr.target.name].kind in {"series", "var_series"}:
                        return f"({guard} ? {self.vars[expr.target.name].mangle}[{shifted_idx}] : null)"
                inner = self._lower_bar_expr(expr.target, line, shifted_idx)
                return f"({guard} ? {inner} : null)"
            # Dynamic shift
            tmp_idx = f"({idx_expr} - Math.max(0, Math.floor(Number({shift_js}) || 0)))"
            inner = self._lower_bar_expr(expr.target, line, "_k")
            return f"((_k) => (_k >= 0 && _k < _n ? {inner} : null))({tmp_idx})"

        if isinstance(expr, Call):
            callee = expr.callee
            if callee == "nz":
                x_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr) if expr.args else "null"
                y_js = self._lower_bar_expr(expr.args[1].value, line, idx_expr) if len(expr.args) >= 2 else "0"
                return f"_nz({x_js}, {y_js})"
            if callee == "na":
                x_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr) if expr.args else "null"
                return f"_na({x_js})"
            if callee == "iff" and len(expr.args) >= 3:
                c_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr)
                t_js = self._lower_bar_expr(expr.args[1].value, line, idx_expr)
                f_js = self._lower_bar_expr(expr.args[2].value, line, idx_expr)
                return f"({c_js} ? {t_js} : {f_js})"
            if callee in _MATH_FUNCS:
                js_math = _MATH_FUNCS[callee]
                arg_strs = [self._lower_bar_expr(a.value, line, idx_expr) for a in expr.args]
                if len(arg_strs) == 1:
                    return f"((_v) => (_isNum(_v) ? {js_math}(_v) : null))({arg_strs[0]})"
                return f"((..._a) => (_a.every(_isNum) ? {js_math}(..._a) : null))({', '.join(arg_strs)})"
            if callee in {"math.avg", "avg"}:
                arg_strs = [self._lower_bar_expr(a.value, line, idx_expr) for a in expr.args]
                return f"_mathAvg({', '.join(arg_strs)})"
            if callee in {"color.new", "color.rgb"}:
                c_js, _ = self._resolve_color_expr(expr)
                return c_js
            if callee == "str.tostring" or callee == "tostring":
                val_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr) if expr.args else '""'
                return f"String({val_js} ?? '')"
            if callee in {"int", "float"} and expr.args:
                val_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr)
                return f"(_isNum(Number({val_js})) ? {'Math.trunc(Number(' + val_js + '))' if callee == 'int' else 'Number(' + val_js + ')'} : null)"
            if callee == "bool" and expr.args:
                val_js = self._lower_bar_expr(expr.args[0].value, line, idx_expr)
                return f"Boolean({val_js})"

            self._add_diag(
                line=line,
                col=expr.col,
                severity="warning",
                code="unsupported_pine_call",
                message=f"Unsupported Pine call '{callee}()' replaced with null.",
                suggestion="Refine in AI (⌘J) or rewrite using supported ta.* / math.* primitives.",
                feature=callee,
            )
            return "null"

        return "null"

    def _compile_input(self, stmt: AssignStmt) -> bool:
        if not isinstance(stmt.value, Call):
            return False
        callee = stmt.value.callee
        if not (callee == "input" or callee.startswith("input.")):
            return False

        kw = self._extract_args(stmt.value.args, ["defval", "title", "type", "minval", "maxval", "step", "options"])
        defval_expr = kw.get("defval", NumLit(14.0, True))
        mangle = _sanitize_var_name(stmt.target)

        # Detect input type (v5 input.int / input.float / ... or v4 input(defval, ...))
        kind = callee.removeprefix("input.") if callee.startswith("input.") else ""
        if not kind:
            type_expr = kw.get("type")
            if isinstance(type_expr, Ident):
                tname = type_expr.name.removeprefix("input.")
                if tname in {"integer", "int"}:
                    kind = "int"
                elif tname in {"float", "bool", "string", "source", "color"}:
                    kind = tname
            if not kind:
                if isinstance(defval_expr, Ident) and defval_expr.name in _BUILTIN_SERIES:
                    kind = "source"
                elif isinstance(defval_expr, BoolLit):
                    kind = "bool"
                elif isinstance(defval_expr, StrLit):
                    kind = "string"
                elif isinstance(defval_expr, ColorLit) or (isinstance(defval_expr, Ident) and defval_expr.name in _NAMED_COLORS):
                    kind = "color"
                elif isinstance(defval_expr, NumLit) and defval_expr.is_int:
                    kind = "int"
                else:
                    kind = "float"

        if kind == "source":
            src_name = defval_expr.name if isinstance(defval_expr, Ident) else "close"
            if src_name not in _BUILTIN_SERIES:
                src_name = "close"
            self.params[mangle] = src_name
            self.top_decls.append(f"  const {mangle} = _resolveSource(bars, params?.{mangle} ?? meta.params.{mangle});")
            self.vars[stmt.target] = VarInfo(stmt.target, mangle, "series")
            return True

        if kind in {"int", "integer"}:
            default_val = int(round(self._literal_number(defval_expr, 14.0)))
            self.params[mangle] = default_val
            self.top_decls.append(f"  const {mangle} = Math.trunc(Number(params?.{mangle} ?? meta.params.{mangle}));")
        elif kind == "float":
            default_val = float(self._literal_number(defval_expr, 1.0))
            self.params[mangle] = default_val
            self.top_decls.append(f"  const {mangle} = Number(params?.{mangle} ?? meta.params.{mangle});")
        elif kind == "bool":
            default_val = self._literal_bool(defval_expr, True)
            self.params[mangle] = default_val
            self.top_decls.append(f"  const {mangle} = Boolean(params?.{mangle} ?? meta.params.{mangle});")
        elif kind == "color":
            default_val = self._static_color_fallback(defval_expr, "#E5C983")
            self.params[mangle] = default_val
            self.top_decls.append(f"  const {mangle} = String(params?.{mangle} ?? meta.params.{mangle});")
        else:
            default_val = self._literal_string(defval_expr, "")
            self.params[mangle] = default_val
            self.top_decls.append(f"  const {mangle} = String(params?.{mangle} ?? meta.params.{mangle});")

        self.vars[stmt.target] = VarInfo(stmt.target, mangle, "scalar")
        return True

    def _compile_tuple_assign(self, stmt: TupleAssignStmt) -> None:
        if not isinstance(stmt.value, Call):
            self._add_diag(
                line=stmt.line,
                severity="warning",
                code="unsupported_pine_call",
                message="Tuple assignment requires a supported multi-output function such as ta.macd, ta.bb, or ta.supertrend.",
                suggestion="Use supported tuple calls or split into individual statements.",
                feature="tuple_assign",
            )
            return
        callee = stmt.value.callee
        if callee not in _TA_TUPLE_FUNCS:
            self._add_diag(
                line=stmt.line,
                col=stmt.value.col,
                severity="warning",
                code="unsupported_pine_call",
                message=f"Unsupported tuple call '{callee}()' initialized to null series.",
                suggestion="Refine in AI (⌘J) or replace with ta.macd / ta.bb / ta.supertrend.",
                feature=callee,
            )
            self._flush_loop()
            for t in stmt.targets:
                mangle = _sanitize_var_name(t)
                self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                self.vars[t] = VarInfo(t, mangle, "series")
            return

        self._flush_loop()
        norm = callee.removeprefix("ta.")
        hoisted_args = [CallArg(a.name, self._hoist_ta_calls(a.value, stmt.line)) for a in stmt.value.args]

        if norm == "macd":
            kw = self._extract_args(hoisted_args, ["source", "fastlen", "slowlen", "siglen"])
            src_js = self._lower_series_arg(kw.get("source", Ident("close")), stmt.line)
            fast_js = self._lower_scalar_arg(kw.get("fastlen", NumLit(12.0, True)), stmt.line)
            slow_js = self._lower_scalar_arg(kw.get("slowlen", NumLit(26.0, True)), stmt.line)
            sig_js = self._lower_scalar_arg(kw.get("siglen", NumLit(9.0, True)), stmt.line)
            res_var = self._next_tmp("macdRes")
            self.top_decls.append(f"  const {res_var} = ta.macd({src_js}, {fast_js}, {slow_js}, {sig_js});")
            fields = ("macd", "signal", "histogram")
            for idx_t, t in enumerate(stmt.targets[:3]):
                mangle = _sanitize_var_name(t)
                self.top_decls.append(f"  const {mangle} = {res_var}.{fields[idx_t]};")
                self.vars[t] = VarInfo(t, mangle, "series")
        elif norm == "bb":
            kw = self._extract_args(hoisted_args, ["series", "length", "mult"])
            src_js = self._lower_series_arg(kw.get("series", Ident("close")), stmt.line)
            len_js = self._lower_scalar_arg(kw.get("length", NumLit(20.0, True)), stmt.line)
            mult_js = self._lower_scalar_arg(kw.get("mult", NumLit(2.0, False)), stmt.line)
            res_var = self._next_tmp("bbRes")
            self.top_decls.append(f"  const {res_var} = ta.bollinger({src_js}, {len_js}, {mult_js});")
            # Pine ta.bb returns [middle, upper, lower]
            fields = ("middle", "upper", "lower")
            for idx_t, t in enumerate(stmt.targets[:3]):
                mangle = _sanitize_var_name(t)
                self.top_decls.append(f"  const {mangle} = {res_var}.{fields[idx_t]};")
                self.vars[t] = VarInfo(t, mangle, "series")
        elif norm == "supertrend":
            kw = self._extract_args(hoisted_args, ["factor", "atrPeriod"])
            factor_js = self._lower_scalar_arg(kw.get("factor", NumLit(3.0, False)), stmt.line)
            atr_js = self._lower_scalar_arg(kw.get("atrPeriod", NumLit(10.0, True)), stmt.line)
            res_var = self._next_tmp("stRes")
            # Swap Pine (factor, atrPeriod) -> ta.supertrend(bars, atrPeriod, factor)
            self.top_decls.append(f"  const {res_var} = ta.supertrend(bars, {atr_js}, {factor_js});")
            fields = ("line", "trend")
            for idx_t, t in enumerate(stmt.targets[:2]):
                mangle = _sanitize_var_name(t)
                self.top_decls.append(f"  const {mangle} = {res_var}.{fields[idx_t]};")
                self.vars[t] = VarInfo(t, mangle, "series")

    def _compile_visual_call(self, call: Call, line: int, assign_target: str | None = None) -> bool:
        callee = call.callee
        if callee == "plot":
            kw = self._extract_args(call.args, ["series", "title", "color", "linewidth", "style"])
            series_expr = kw.get("series", Ident("close"))
            title = self._literal_string(kw.get("title"), f"Plot {len(self.plots) + 1}")
            fallback_color = _PLOT_COLORS[len(self.plots) % len(_PLOT_COLORS)]
            color_str = self._static_color_fallback(kw.get("color"), fallback_color)
            lw = max(1.0, min(4.0, self._literal_number(kw.get("linewidth"), 1.6)))
            style_expr = kw.get("style")
            line_style = "solid"
            if isinstance(style_expr, Ident) and any(k in style_expr.name for k in ("circles", "cross")):
                line_style = "dotted"

            series_var = self._lower_series_arg(series_expr, line)
            plot_id = f"plot_{len(self.plots)}"
            self.plots.append({"id": plot_id, "name": title, "color": color_str, "series_var": series_var})
            self.post_lines.append(
                f"  series.push({{ id: {_js_str_literal(plot_id)}, name: {_js_str_literal(title)}, color: {_js_str_literal(color_str)}, "
                f"lineWidth: {lw:.1f}, lineStyle: {_js_str_literal(line_style)}, values: {series_var} }});"
            )
            if assign_target:
                self.vars[assign_target] = VarInfo(
                    assign_target,
                    series_var,
                    "plot",
                    {"series_var": series_var, "color": color_str, "title": title},
                )
            return True

        if callee == "hline":
            kw = self._extract_args(call.args, ["price", "title", "color", "linestyle", "linewidth"])
            price_expr = kw.get("price", NumLit(0.0, True))
            title = self._literal_string(kw.get("title"), f"Level {len(self.lines) + 1}")
            color_str = self._static_color_fallback(kw.get("color"), "#94A3B8")
            lw = max(1.0, min(3.0, self._literal_number(kw.get("linewidth"), 1.0)))
            ls_expr = kw.get("linestyle")
            line_style = "dashed"
            if isinstance(ls_expr, Ident):
                if "solid" in ls_expr.name:
                    line_style = "solid"
                elif "dotted" in ls_expr.name:
                    line_style = "dotted"
            price_js = self._lower_scalar_arg(price_expr, line)
            self.lines.append({"price_js": price_js, "title": title, "color": color_str})
            self.post_lines.append(
                f"  if (_isNum(Number({price_js}))) lines.push({{ price: Number({price_js}), color: {_js_str_literal(color_str)}, "
                f"label: {_js_str_literal(title)}, lineStyle: {_js_str_literal(line_style)}, lineWidth: {lw:.1f}, "
                f"fromTime: _n ? bars[0].time : null }});"
            )
            if assign_target:
                self.vars[assign_target] = VarInfo(
                    assign_target,
                    price_js,
                    "hline",
                    {"price_js": price_js, "color": color_str, "title": title},
                )
            return True

        if callee == "bgcolor":
            kw = self._extract_args(call.args, ["color", "offset", "editable", "show_last", "title", "transp"])
            color_expr = self._hoist_ta_calls(kw.get("color", NaLit()), line)
            title = self._literal_string(kw.get("title"), "")
            transp_expr = kw.get("transp")
            self._flush_loop()
            bg_arr = self._next_tmp("bg")
            c_js, _ = self._resolve_color_expr(color_expr, "rgba(229, 201, 131, 0.10)")
            if transp_expr is not None:
                t_js = self._lower_bar_expr(transp_expr, line, "i")
                c_js = f"_colorNew({c_js}, {t_js})"
            self.top_decls.append(f"  const {bg_arr} = new Array(_n).fill(null);")
            self.top_decls.append(f"  for (let i = 0; i < _n; i++) {{ {bg_arr}[i] = {c_js}; }}")
            self.post_lines.append(f"  _emitBgZones(zones, bars, {bg_arr}, {_js_str_literal(title)});")
            return True

        if callee == "fill":
            kw = self._extract_args(call.args, ["plot1", "plot2", "color", "title", "transp"])
            p1_expr = kw.get("plot1")
            p2_expr = kw.get("plot2")
            title = self._literal_string(kw.get("title"), "")
            color_expr = kw.get("color")
            transp_expr = kw.get("transp")
            static_col = self._static_color_fallback(color_expr, "rgba(56, 189, 248, 0.12)")
            if transp_expr is not None and isinstance(transp_expr, NumLit) and static_col.startswith("#"):
                static_col = _hex_to_rgba(static_col, transp_expr.value)

            p1_info = self.vars.get(p1_expr.name) if isinstance(p1_expr, Ident) else None
            p2_info = self.vars.get(p2_expr.name) if isinstance(p2_expr, Ident) else None

            if p1_info and p2_info and p1_info.kind == "hline" and p2_info.kind == "hline":
                self.post_lines.append(
                    f"  _emitHlineFillZone(zones, bars, {p1_info.meta['price_js']}, {p2_info.meta['price_js']}, "
                    f"{_js_str_literal(static_col)}, {_js_str_literal(title)});"
                )
                return True

            # Dynamic series fill -> chunk into <= 24 envelope zones & emit info diagnostic
            self._add_diag(
                line=line,
                col=call.col,
                severity="info",
                code="fill_chunked_24",
                message="Dynamic fill() series is coalesced into <= 24 envelope zones to fit TradeLocal's 24-zone runtime cap.",
                suggestion="Use hline() pairs for single full-range bands when static bounds are preferred.",
            )
            s1_js = (
                p1_info.meta["series_var"]
                if p1_info and p1_info.kind == "plot"
                else self._lower_series_arg(p1_expr or Ident("close"), line)
            )
            s2_js = (
                p2_info.meta["series_var"]
                if p2_info and p2_info.kind == "plot"
                else self._lower_series_arg(p2_expr or Ident("close"), line)
            )
            self.post_lines.append(
                f"  _emitDynamicFillZones(zones, bars, {s1_js}, {s2_js}, {_js_str_literal(static_col)}, {_js_str_literal(title)}, 24);"
            )
            return True

        if callee in {"plotshape", "plotchar"}:
            kw = self._extract_args(call.args, ["series", "title", "style", "location", "color", "offset", "text"])
            cond_expr = self._hoist_ta_calls(kw.get("series", BoolLit(False)), line)
            title = self._literal_string(kw.get("text") or kw.get("title"), "")
            color_str = self._static_color_fallback(kw.get("color"), "#6AB070")
            loc_expr = kw.get("location")
            above = isinstance(loc_expr, Ident) and "abovebar" in loc_expr.name.lower()
            pos_str = "aboveBar" if above else "belowBar"
            price_arr = "_s_high" if above else "_s_low"
            self._flush_loop()
            cond_arr = self._next_tmp("mk")
            cond_js = self._lower_bar_expr(cond_expr, line, "i")
            self.top_decls.append(f"  const {cond_arr} = new Array(_n).fill(false);")
            self.top_decls.append(f"  for (let i = 0; i < _n; i++) {{ {cond_arr}[i] = Boolean({cond_js}); }}")
            self.post_lines.append(
                f"  for (let i = 0; i < _n; i++) {{ if ({cond_arr}[i] && _isNum({price_arr}[i])) "
                f"markers.push({{ time: bars[i].time, price: {price_arr}[i], position: {_js_str_literal(pos_str)}, "
                f"color: {_js_str_literal(color_str)}, text: {_js_str_literal(title[:18])} }}); }}"
            )
            self.markers_emitted = True
            return True

        return False

    def _compile_if_in_loop(self, stmt: IfStmt, indent_pad: str) -> list[str]:
        out: list[str] = []
        cond_js = self._lower_bar_expr(stmt.cond, stmt.line, "i")
        out.append(f"{indent_pad}if ({cond_js}) {{")
        for sub in stmt.body:
            out.extend(self._compile_stmt_in_loop(sub, indent_pad + "  "))
        for e_cond, e_body in stmt.elifs:
            ec_js = self._lower_bar_expr(e_cond, stmt.line, "i")
            out.append(f"{indent_pad}}} else if ({ec_js}) {{")
            for sub in e_body:
                out.extend(self._compile_stmt_in_loop(sub, indent_pad + "  "))
        if stmt.else_body is not None:
            out.append(f"{indent_pad}}} else {{")
            for sub in stmt.else_body:
                out.extend(self._compile_stmt_in_loop(sub, indent_pad + "  "))
        out.append(f"{indent_pad}}}")
        return out

    def _compile_stmt_in_loop(self, stmt: Stmt, indent_pad: str) -> list[str]:
        if isinstance(stmt, IfStmt):
            return self._compile_if_in_loop(stmt, indent_pad)
        if isinstance(stmt, AssignStmt):
            v = self.vars.get(stmt.target)
            if v is None:
                mangle = _sanitize_var_name(stmt.target)
                self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                v = VarInfo(stmt.target, mangle, "series")
                self.vars[stmt.target] = v
            val_js = self._lower_bar_expr(stmt.value, stmt.line, "i")
            if v.kind == "var_series":
                cur_var = v.meta["cur_var"]
                return [f"{indent_pad}{cur_var} = {val_js};", f"{indent_pad}{v.mangle}[i] = {cur_var};"]
            return [f"{indent_pad}{v.mangle}[i] = {val_js};"]
        if isinstance(stmt, ExprStmt):
            if isinstance(stmt.expr, Call) and self._is_unsupported_callee(stmt.expr.callee):
                self._add_diag(
                    line=stmt.line,
                    col=stmt.expr.col,
                    severity="warning",
                    code="unsupported_pine_call",
                    message=f"Unsupported Pine call '{stmt.expr.callee}()' skipped inside conditional block.",
                    suggestion="Refine in AI (⌘J) or remove unsupported drawing/strategy call.",
                    feature=stmt.expr.callee,
                )
            return []
        return []

    def _hoist_if_stmt(self, stmt: IfStmt) -> IfStmt:
        new_cond = self._hoist_ta_calls(stmt.cond, stmt.line)
        new_body = [self._hoist_stmt(s) for s in stmt.body]
        new_elifs = [(self._hoist_ta_calls(c, stmt.line), [self._hoist_stmt(s) for s in b]) for c, b in stmt.elifs]
        new_else = [self._hoist_stmt(s) for s in stmt.else_body] if stmt.else_body is not None else None
        return IfStmt(line=stmt.line, cond=new_cond, body=new_body, elifs=new_elifs, else_body=new_else)

    def _hoist_stmt(self, stmt: Stmt) -> Stmt:
        if isinstance(stmt, AssignStmt):
            # Ensure target array exists before hoisting if needed
            if stmt.target not in self.vars:
                mangle = _sanitize_var_name(stmt.target)
                self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                self.vars[stmt.target] = VarInfo(stmt.target, mangle, "series")
            return AssignStmt(
                line=stmt.line,
                target=stmt.target,
                op=stmt.op,
                value=self._hoist_ta_calls(stmt.value, stmt.line),
                is_var=stmt.is_var,
                type_hint=stmt.type_hint,
            )
        if isinstance(stmt, IfStmt):
            return self._hoist_if_stmt(stmt)
        if isinstance(stmt, ExprStmt):
            return ExprStmt(line=stmt.line, expr=self._hoist_ta_calls(stmt.expr, stmt.line))
        return stmt

    def compile(self, stmts: list[Stmt]) -> dict[str, Any]:
        for stmt in stmts:
            if isinstance(stmt, HeaderStmt):
                kw = self._extract_args(stmt.args, ["title", "shorttitle", "overlay"])
                if "title" in kw and not self.options.get("name"):
                    self.title = self._literal_string(kw["title"], self.title) or self.title
                if "shorttitle" in kw and not self.options.get("shortTitle"):
                    self.short_title = self._literal_string(kw["shorttitle"], self.short_title)
                if "overlay" in kw and "overlay" not in self.options:
                    self.overlay = self._literal_bool(kw["overlay"], False)
                if stmt.fn_name == "strategy":
                    self._add_diag(
                        line=stmt.line,
                        severity="warning",
                        code="unsupported_pine_call",
                        message="Pine strategy() header converted as a non-executing indicator (ai_execution=false).",
                        suggestion="Order execution calls (strategy.entry/exit) are skipped safely.",
                        feature="strategy",
                    )
                continue

            if isinstance(stmt, UnsupportedStmt):
                self._add_diag(
                    line=stmt.line,
                    severity="warning",
                    code="unsupported_pine_call",
                    message=f"Unsupported Pine construct '{stmt.keyword}' skipped safely.",
                    suggestion="Refine in AI (⌘J) or rewrite using bar-level series expressions.",
                    feature=stmt.keyword,
                )
                continue

            if isinstance(stmt, TupleAssignStmt):
                self._compile_tuple_assign(stmt)
                continue

            if isinstance(stmt, AssignStmt):
                if self._compile_input(stmt):
                    continue
                if isinstance(stmt.value, Call) and self._compile_visual_call(stmt.value, stmt.line, assign_target=stmt.target):
                    continue

                if stmt.is_var:
                    mangle = _sanitize_var_name(stmt.target)
                    cur_var = self._next_tmp("var")
                    init_expr = self._hoist_ta_calls(stmt.value, stmt.line)
                    if self._expr_uses_series(init_expr):
                        init_js = self._lower_bar_expr(init_expr, stmt.line, "0")
                        self.top_decls.append(f"  let {cur_var} = _n > 0 ? {init_js} : null;")
                    else:
                        init_js = self._lower_scalar_arg(init_expr, stmt.line)
                        self.top_decls.append(f"  let {cur_var} = {init_js};")
                    self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                    self.vars[stmt.target] = VarInfo(stmt.target, mangle, "var_series", {"cur_var": cur_var})
                    self.loop_lines.append(f"  {mangle}[i] = {cur_var};")
                    continue

                # Regular assignment
                if stmt.op == ":=":
                    # Reassignment inside top-level (rare) or series update
                    hoisted = self._hoist_ta_calls(stmt.value, stmt.line)
                    if stmt.target not in self.vars:
                        mangle = _sanitize_var_name(stmt.target)
                        self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                        self.vars[stmt.target] = VarInfo(stmt.target, mangle, "series")
                    v = self.vars[stmt.target]
                    val_js = self._lower_bar_expr(hoisted, stmt.line, "i")
                    if v.kind == "var_series":
                        cur_var = v.meta["cur_var"]
                        self.loop_lines.append(f"  {cur_var} = {val_js};")
                        self.loop_lines.append(f"  {v.mangle}[i] = {cur_var};")
                    else:
                        self.loop_lines.append(f"  {v.mangle}[i] = {val_js};")
                    continue

                hoisted = self._hoist_ta_calls(stmt.value, stmt.line)
                if isinstance(hoisted, SeriesRef):
                    # Direct binding to precomputed series array (no extra loop needed)
                    self._flush_loop()
                    mangle = _sanitize_var_name(stmt.target)
                    self.top_decls.append(f"  const {mangle} = {hoisted.js_name};")
                    self.vars[stmt.target] = VarInfo(stmt.target, mangle, "series")
                    continue

                mangle = _sanitize_var_name(stmt.target)
                self.top_decls.append(f"  const {mangle} = new Array(_n).fill(null);")
                self.vars[stmt.target] = VarInfo(stmt.target, mangle, "series")
                val_js = self._lower_bar_expr(hoisted, stmt.line, "i")
                self.loop_lines.append(f"  {mangle}[i] = {val_js};")
                continue

            if isinstance(stmt, IfStmt):
                hoisted_if = self._hoist_if_stmt(stmt)
                self.loop_lines.extend(self._compile_if_in_loop(hoisted_if, "  "))
                continue

            if isinstance(stmt, ExprStmt):
                if isinstance(stmt.expr, Call):
                    if self._compile_visual_call(stmt.expr, stmt.line):
                        continue
                    if self._is_unsupported_callee(stmt.expr.callee):
                        self._add_diag(
                            line=stmt.line,
                            col=stmt.expr.col,
                            severity="warning",
                            code="unsupported_pine_call",
                            message=f"Unsupported Pine call '{stmt.expr.callee}()' skipped safely.",
                            suggestion="Refine in AI (⌘J) or replace with plot / hline / fill / bgcolor.",
                            feature=stmt.expr.callee,
                        )
                        continue
                self._hoist_ta_calls(stmt.expr, stmt.line)

        self._flush_loop()

        if not self.plots and not self.lines and not self.markers_emitted and not any(
            "zones" in ln for ln in self.post_lines
        ):
            self._add_diag(
                line=1,
                severity="warning",
                code="no_plottable_outputs",
                message="Pine script produced no plot(), hline(), fill(), bgcolor(), or plotshape() outputs.",
                suggestion="Add at least one plot(...) or hline(...) statement.",
            )

        plugin_id = _slugify_id(self.options.get("id") or self.short_title or self.title)
        placement = "overlay" if self.overlay else "oscillator"
        short_title = self.short_title or self.title[:24]

        manifest = {
            "id": plugin_id,
            "name": self.title[:80],
            "version": str(self.options.get("version") or "1.0.0"),
            "min_app_version": "1.0.0",
            "sdk_version": "1.1",
            "author": str(self.options.get("author") or "Local Owner"),
            "license": "MIT",
            "kind": "plugin",
            "tier": "code",
            "runtime": "js",
            "runs_on": "web_desktop",
            "slots": ["indicator"],
            "entrypoint_indicator": str(self.options.get("entrypoint_indicator") or "indicator.js"),
            "permissions": ["read:chart_bars"],
            "network": False,
            "allowed_hosts": [],
            "ai_execution": False,
        }

        indicator_js = self._render_js(plugin_id=plugin_id, short_title=short_title, placement=placement)
        needs_ai = any(d["severity"] in {"warning", "error"} for d in self.diagnostics)
        return {
            "ok": not any(d["severity"] == "error" for d in self.diagnostics),
            "plugin_id": plugin_id,
            "name": manifest["name"],
            "shortTitle": short_title,
            "placement": placement,
            "pineVersion": self.pine_version,
            "manifest": manifest,
            "indicator_js": indicator_js,
            "code": indicator_js,
            "files": {
                "manifest.json": json.dumps(manifest, indent=2) + "\n",
                manifest["entrypoint_indicator"]: indicator_js,
            },
            "params": dict(self.params),
            "diagnostics": list(self.diagnostics),
            "unsupportedFeatures": list(self.unsupported_features),
            "needsAiRefinement": needs_ai,
        }

    def _render_js(self, *, plugin_id: str, short_title: str, placement: str) -> str:
        meta_obj = {
            "id": plugin_id,
            "name": self.title[:80],
            "shortTitle": short_title,
            "placement": placement,
            "params": self.params,
        }
        meta_json = sanitize_string_for_sandbox(json.dumps(meta_obj, indent=2))

        body_decls = "\n".join(self.top_decls)
        post_decls = "\n".join(self.post_lines)

        return (
            "/**\n"
            f" * TradeLocal Universal JS Indicator (converted offline from Pine Script v{self.pine_version}).\n"
            " * Runs deterministically in Web Workers and Desktop sandboxes (network=false, ai_execution=false).\n"
            " */\n\n"
            f"export const meta = {meta_json};\n\n"
            "function _isNum(v) {\n"
            "  return typeof v === 'number' && Number.isFinite(v);\n"
            "}\n"
            "function _neg(v) { return _isNum(v) ? -v : null; }\n"
            "function _add(a, b) {\n"
            "  if (typeof a === 'string' || typeof b === 'string') return String(a ?? '') + String(b ?? '');\n"
            "  return _isNum(a) && _isNum(b) ? a + b : null;\n"
            "}\n"
            "function _sub(a, b) { return _isNum(a) && _isNum(b) ? a - b : null; }\n"
            "function _mul(a, b) { return _isNum(a) && _isNum(b) ? a * b : null; }\n"
            "function _div(a, b) { return _isNum(a) && _isNum(b) && b !== 0 ? a / b : null; }\n"
            "function _mod(a, b) { return _isNum(a) && _isNum(b) && b !== 0 ? a % b : null; }\n"
            "function _gt(a, b) { return _isNum(a) && _isNum(b) ? a > b : false; }\n"
            "function _gte(a, b) { return _isNum(a) && _isNum(b) ? a >= b : false; }\n"
            "function _lt(a, b) { return _isNum(a) && _isNum(b) ? a < b : false; }\n"
            "function _lte(a, b) { return _isNum(a) && _isNum(b) ? a <= b : false; }\n"
            "function _eq(a, b) { return a === b; }\n"
            "function _neq(a, b) { return a !== b; }\n"
            "function _nz(v, rep = 0) { return _isNum(v) ? v : (_isNum(rep) ? rep : 0); }\n"
            "function _na(v) { return v == null || (typeof v === 'number' && !Number.isFinite(v)); }\n"
            "function _mathAvg(...vals) {\n"
            "  if (!vals.length || !vals.every(_isNum)) return null;\n"
            "  return vals.reduce((acc, v) => acc + v, 0) / vals.length;\n"
            "}\n"
            "function _taChange(src, len = 1) {\n"
            "  const n = Array.isArray(src) ? src.length : 0;\n"
            "  const p = Math.max(1, Math.floor(Number(len) || 1));\n"
            "  const out = new Array(n).fill(null);\n"
            "  for (let i = p; i < n; i++) {\n"
            "    if (_isNum(src[i]) && _isNum(src[i - p])) out[i] = src[i] - src[i - p];\n"
            "  }\n"
            "  return out;\n"
            "}\n"
            "function _taCum(src) {\n"
            "  const n = Array.isArray(src) ? src.length : 0;\n"
            "  const out = new Array(n).fill(null);\n"
            "  let acc = 0;\n"
            "  for (let i = 0; i < n; i++) {\n"
            "    if (_isNum(src[i])) acc += src[i];\n"
            "    out[i] = acc;\n"
            "  }\n"
            "  return out;\n"
            "}\n"
            "function _colorNew(baseColor, transp = 0) {\n"
            "  if (!baseColor || typeof baseColor !== 'string') return null;\n"
            "  const t = _isNum(Number(transp)) ? Number(transp) : 0;\n"
            "  const alpha = Math.max(0, Math.min(1, 1 - t / 100));\n"
            "  const hex = baseColor.trim();\n"
            "  if (hex.startsWith('#') && (hex.length === 7 || hex.length === 4)) {\n"
            "    const h = hex.length === 4 ? hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3] : hex.slice(1);\n"
            "    const r = parseInt(h.slice(0, 2), 16);\n"
            "    const g = parseInt(h.slice(2, 4), 16);\n"
            "    const b = parseInt(h.slice(4, 6), 16);\n"
            "    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;\n"
            "  }\n"
            "  const m = hex.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/i);\n"
            "  if (m) return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${alpha.toFixed(2)})`;\n"
            "  return baseColor;\n"
            "}\n"
            "function _colorRgb(r, g, b, transp = 0) {\n"
            "  const alpha = Math.max(0, Math.min(1, 1 - (Number(transp) || 0) / 100));\n"
            "  return `rgba(${Math.round(Number(r) || 0)}, ${Math.round(Number(g) || 0)}, ${Math.round(Number(b) || 0)}, ${alpha.toFixed(2)})`;\n"
            "}\n"
            "function _resolveSource(bars, key) {\n"
            "  if (Array.isArray(key)) return key;\n"
            "  const k = String(key || 'close').toLowerCase();\n"
            "  return bars.map((b) => {\n"
            "    const o = Number(b?.open), h = Number(b?.high), l = Number(b?.low), c = Number(b?.close), v = Number(b?.volume);\n"
            "    if (k === 'open') return Number.isFinite(o) ? o : null;\n"
            "    if (k === 'high') return Number.isFinite(h) ? h : null;\n"
            "    if (k === 'low') return Number.isFinite(l) ? l : null;\n"
            "    if (k === 'volume') return Number.isFinite(v) ? v : null;\n"
            "    if (k === 'hl2') return Number.isFinite(h) && Number.isFinite(l) ? (h + l) / 2 : null;\n"
            "    if (k === 'hlc3') return Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c) ? (h + l + c) / 3 : null;\n"
            "    if (k === 'ohlc4') return Number.isFinite(o) && Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c) ? (o + h + l + c) / 4 : null;\n"
            "    if (k === 'hlcc4') return Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c) ? (h + l + 2 * c) / 4 : null;\n"
            "    return Number.isFinite(c) ? c : null;\n"
            "  });\n"
            "}\n"
            "function _emitBgZones(zones, bars, bgColors, label) {\n"
            "  const n = bars.length;\n"
            "  if (!n) return;\n"
            "  let maxH = -Infinity, minL = Infinity;\n"
            "  for (let i = 0; i < n; i++) {\n"
            "    const h = Number(bars[i]?.high), l = Number(bars[i]?.low);\n"
            "    if (Number.isFinite(h) && h > maxH) maxH = h;\n"
            "    if (Number.isFinite(l) && l < minL) minL = l;\n"
            "  }\n"
            "  if (!Number.isFinite(maxH) || !Number.isFinite(minL)) return;\n"
            "  const spans = [];\n"
            "  let s = -1, cur = null;\n"
            "  for (let i = 0; i < n; i++) {\n"
            "    const col = bgColors[i];\n"
            "    if (col && typeof col === 'string') {\n"
            "      if (cur === null) { s = i; cur = col; }\n"
            "      else if (col !== cur) {\n"
            "        spans.push({ fromTime: bars[s].time, toTime: bars[i - 1].time, high: maxH, low: minL, color: cur, borderColor: 'transparent', label });\n"
            "        s = i; cur = col;\n"
            "      }\n"
            "    } else if (cur !== null) {\n"
            "      spans.push({ fromTime: bars[s].time, toTime: bars[i - 1].time, high: maxH, low: minL, color: cur, borderColor: 'transparent', label });\n"
            "      s = -1; cur = null;\n"
            "    }\n"
            "  }\n"
            "  if (cur !== null && s >= 0) {\n"
            "    spans.push({ fromTime: bars[s].time, toTime: bars[n - 1].time, high: maxH, low: minL, color: cur, borderColor: 'transparent', label });\n"
            "  }\n"
            "  for (const z of spans.slice(-24)) zones.push(z);\n"
            "}\n"
            "function _emitHlineFillZone(zones, bars, v1, v2, color, label) {\n"
            "  if (!bars.length) return;\n"
            "  const a = Number(v1), b = Number(v2);\n"
            "  if (!Number.isFinite(a) || !Number.isFinite(b)) return;\n"
            "  zones.push({ fromTime: bars[0].time, toTime: bars[bars.length - 1].time, high: Math.max(a, b), low: Math.min(a, b), color, borderColor: 'transparent', label });\n"
            "}\n"
            "function _emitDynamicFillZones(zones, bars, s1, s2, color, label, maxZones = 24) {\n"
            "  const validIdx = [];\n"
            "  for (let i = 0; i < bars.length; i++) {\n"
            "    if (_isNum(s1[i]) && _isNum(s2[i])) validIdx.push(i);\n"
            "  }\n"
            "  if (!validIdx.length) return;\n"
            "  const segs = Math.min(Math.max(1, maxZones), validIdx.length);\n"
            "  const chunkSize = Math.ceil(validIdx.length / segs);\n"
            "  for (let k = 0; k < validIdx.length; k += chunkSize) {\n"
            "    const slice = validIdx.slice(k, k + chunkSize);\n"
            "    let hi = -Infinity, lo = Infinity;\n"
            "    for (const idx of slice) {\n"
            "      hi = Math.max(hi, s1[idx], s2[idx]);\n"
            "      lo = Math.min(lo, s1[idx], s2[idx]);\n"
            "    }\n"
            "    zones.push({\n"
            "      fromTime: bars[slice[0]].time,\n"
            "      toTime: bars[slice[slice.length - 1]].time,\n"
            "      high: hi,\n"
            "      low: lo,\n"
            "      color,\n"
            "      borderColor: 'transparent',\n"
            "      label,\n"
            "    });\n"
            "  }\n"
            "}\n\n"
            "export function compute(bars, params = {}, ctx = {}) {\n"
            "  const ta = ctx?.ta || globalThis.ta;\n"
            "  if (!Array.isArray(bars) || !bars.length) {\n"
            "    return { series: [], lines: [], zones: [], markers: [], summary: [] };\n"
            "  }\n"
            "  const _n = bars.length;\n"
            "  const _s_open = bars.map((b) => (Number.isFinite(Number(b?.open)) ? Number(b.open) : null));\n"
            "  const _s_high = bars.map((b) => (Number.isFinite(Number(b?.high)) ? Number(b.high) : null));\n"
            "  const _s_low = bars.map((b) => (Number.isFinite(Number(b?.low)) ? Number(b.low) : null));\n"
            "  const _s_close = bars.map((b) => (Number.isFinite(Number(b?.close)) ? Number(b.close) : null));\n"
            "  const _s_volume = bars.map((b) => (Number.isFinite(Number(b?.volume)) ? Number(b.volume) : 0));\n"
            "  const _s_time = bars.map((b) => (Number.isFinite(Number(b?.time)) ? Number(b.time) : 0));\n"
            "  const _s_hl2 = bars.map((_, i) => (_isNum(_s_high[i]) && _isNum(_s_low[i]) ? (_s_high[i] + _s_low[i]) / 2 : null));\n"
            "  const _s_hlc3 = bars.map((_, i) => (_isNum(_s_high[i]) && _isNum(_s_low[i]) && _isNum(_s_close[i]) ? (_s_high[i] + _s_low[i] + _s_close[i]) / 3 : null));\n"
            "  const _s_ohlc4 = bars.map((_, i) => (_isNum(_s_open[i]) && _isNum(_s_high[i]) && _isNum(_s_low[i]) && _isNum(_s_close[i]) ? (_s_open[i] + _s_high[i] + _s_low[i] + _s_close[i]) / 4 : null));\n"
            "  const _s_hlcc4 = bars.map((_, i) => (_isNum(_s_high[i]) && _isNum(_s_low[i]) && _isNum(_s_close[i]) ? (_s_high[i] + _s_low[i] + 2 * _s_close[i]) / 4 : null));\n"
            "  const _s_tr = bars.map((_, i) => {\n"
            "    if (!_isNum(_s_high[i]) || !_isNum(_s_low[i])) return null;\n"
            "    const hl = Math.abs(_s_high[i] - _s_low[i]);\n"
            "    if (i === 0 || !_isNum(_s_close[i - 1])) return hl;\n"
            "    return Math.max(hl, Math.abs(_s_high[i] - _s_close[i - 1]), Math.abs(_s_low[i] - _s_close[i - 1]));\n"
            "  });\n\n"
            f"{body_decls}\n\n"
            "  const series = [];\n"
            "  const lines = [];\n"
            "  const zones = [];\n"
            "  const markers = [];\n"
            "  const summary = [];\n"
            f"{post_decls}\n\n"
            "  const _cappedZones = zones.slice(-24);\n"
            "  const _cappedMarkers = markers.slice(-60);\n"
            "  for (const s of series.slice(0, 4)) {\n"
            "    const lastV = s.values[_n - 1];\n"
            "    if (_isNum(lastV)) summary.push({ label: s.name.slice(0, 18), value: lastV.toFixed(2), color: s.color });\n"
            "  }\n"
            "  return { series, lines, zones: _cappedZones, markers: _cappedMarkers, summary };\n"
            "}\n"
        )


def convert_pine_to_tradelocal_js(pine_source: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
    """Deterministically compile Pine Script v4/v5 source into a TradeLocal Universal JS indicator bundle."""
    source = str(pine_source or "")
    if not source.strip():
        return {
            "ok": False,
            "plugin_id": "pine-indicator",
            "name": "Custom Pine Indicator",
            "shortTitle": "Pine",
            "placement": "oscillator",
            "pineVersion": 5,
            "manifest": {},
            "indicator_js": "",
            "code": "",
            "files": {},
            "params": {},
            "diagnostics": [
                {
                    "line": 1,
                    "column": 1,
                    "severity": "error",
                    "code": "empty_pine_source",
                    "message": "Pine Script source is empty.",
                    "suggestion": "Paste a Pine Script v4 or v5 indicator.",
                }
            ],
            "unsupportedFeatures": [],
            "needsAiRefinement": True,
        }

    pine_version, logical = _split_logical_lines(source)
    stmts, _ = _parse_block(logical, 0, 0)
    compiler = _PineCompiler(pine_version=pine_version, options=options)
    return compiler.compile(stmts)


def main(argv: list[str] | None = None) -> int:
    import argparse
    from pathlib import Path

    parser = argparse.ArgumentParser(
        prog="tradelocal_sdk pine",
        description="Convert Pine Script v4/v5 indicator source into a TradeLocal Universal JS plugin.",
    )
    parser.add_argument("pine_file", help="Path to the input .pine script file.")
    parser.add_argument("--out", default="", help="Optional output directory to write manifest.json and indicator.js.")
    parser.add_argument("--id", default="", help="Optional plugin id override (lowercase kebab-case).")
    parser.add_argument("--name", default="", help="Optional plugin name override.")
    parser.add_argument("--json", action="store_true", help="Emit clean JSON output to stdout.")
    args = parser.parse_args(argv)

    src_path = Path(args.pine_file).resolve()
    if not src_path.is_file():
        err_payload = {"ok": False, "error": f"Pine file not found: {src_path}"}
        if args.json:
            print(json.dumps(err_payload, indent=2))
        else:
            print(err_payload["error"])
        return 1

    pine_source = src_path.read_text(encoding="utf-8")
    opts: dict[str, Any] = {}
    if args.id:
        opts["id"] = args.id
    if args.name:
        opts["name"] = args.name

    result = convert_pine_to_tradelocal_js(pine_source, options=opts)
    out_dir_str = ""
    if args.out:
        out_dir = Path(args.out).resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        for fname, content in result.get("files", {}).items():
            (out_dir / fname).write_text(content, encoding="utf-8")
        out_dir_str = str(out_dir)

    payload = {
        **result,
        **({"out_dir": out_dir_str} if out_dir_str else {}),
    }
    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        status = "OK" if result["ok"] else "FAILED"
        print(
            f"Pine v{result['pineVersion']} -> Universal JS {status}: "
            f"id={result['plugin_id']} placement={result['placement']} "
            f"diagnostics={len(result['diagnostics'])} needsAiRefinement={result['needsAiRefinement']}"
        )
        if out_dir_str:
            print(f"Wrote manifest.json and {result['manifest'].get('entrypoint_indicator', 'indicator.js')} to {out_dir_str}")
    return 0 if result["ok"] else 1

