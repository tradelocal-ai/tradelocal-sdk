"""Validation tests for Official MCP Registry (`server.json`) and client (`mcp.json`) manifests."""

from __future__ import annotations

import json
from pathlib import Path
import re

SDK_ROOT = Path(__file__).resolve().parents[1]
SERVER_JSON = SDK_ROOT / "server.json"
MCP_JSON = SDK_ROOT / "mcp.json"

_SERVER_NAME_RE = re.compile(r"^[a-zA-Z0-9.-]+/[a-zA-Z0-9._-]+$")
_FORBIDDEN_LEAK_RE = re.compile(r"/Users/[A-Za-z0-9._-]+/|/home/[A-Za-z0-9._-]+/|C:\\\\Users\\\\|127\.0\.0\.1|localhost", re.IGNORECASE)


def test_server_json_conforms_to_official_mcp_registry_schema() -> None:
    assert SERVER_JSON.is_file(), "Missing server.json at SDK root"
    raw_text = SERVER_JSON.read_text(encoding="utf-8")
    assert not _FORBIDDEN_LEAK_RE.search(raw_text), "Unexpected private/core reference in server.json"

    data = json.loads(raw_text)
    assert data.get("$schema") == "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json"
    assert isinstance(data.get("name"), str) and _SERVER_NAME_RE.match(data["name"])
    assert data["name"].startswith("io.github.tradelocal-ai/")

    title = data.get("title", "")
    assert isinstance(title, str) and 1 <= len(title) <= 100

    desc = data.get("description", "")
    assert isinstance(desc, str) and 1 <= len(desc) <= 100, f"server.json description length {len(desc)} exceeds 100"
    assert "ai_execution: false" in desc

    assert data.get("websiteUrl") == "https://tradelocal.ai"
    assert isinstance(data.get("version"), str) and 1 <= len(data["version"]) <= 255

    repo = data.get("repository")
    assert isinstance(repo, dict)
    assert repo.get("url") == "https://github.com/tradelocal-ai/tradelocal-sdk"
    assert repo.get("source") == "github"

    remotes = data.get("remotes")
    assert isinstance(remotes, list) and len(remotes) >= 2
    remote_urls = {r.get("url") for r in remotes if isinstance(r, dict)}
    assert "https://tradelocal.ai/api/mcp" in remote_urls
    assert "https://tradelocal.ai/api/mcp/public" in remote_urls
    for remote in remotes:
        assert remote.get("type") == "streamable-http"
        assert isinstance(remote.get("url"), str) and remote["url"].startswith("https://")


def test_mcp_json_contains_remote_public_and_local_sdk_servers() -> None:
    assert MCP_JSON.is_file(), "Missing mcp.json at SDK root"
    raw_text = MCP_JSON.read_text(encoding="utf-8")
    assert not _FORBIDDEN_LEAK_RE.search(raw_text), "Unexpected private/core reference in mcp.json"

    data = json.loads(raw_text)
    servers = data.get("mcpServers")
    assert isinstance(servers, dict)
    assert set(servers.keys()) >= {"tradelocal-remote", "tradelocal-public", "tradelocal-sdk"}

    assert servers["tradelocal-remote"].get("url") == "https://tradelocal.ai/api/mcp"
    assert servers["tradelocal-public"].get("url") == "https://tradelocal.ai/api/mcp/public"
    local_srv = servers["tradelocal-sdk"]
    assert local_srv.get("command") == "python3"
    assert local_srv.get("args") == ["-m", "tradelocal_sdk", "mcp"]
