# Plugin SDK Security & Compliance Guide

Every plugin submitted to or built with **TradeLocal Plugin SDK (`tradelocal-sdk`)** must obey these rules:

1. **Read-Only AI (`ai_execution: false`):** Plugins must keep `"ai_execution": false` so local AI workflows remain strictly read-only.
2. **Exact Network Allowlists:** Plugins setting `"network": true` must list exact hostnames in `"allowed_hosts"` (no `*` wildcards, schemes, or path segments) and route all outbound HTTP calls through `ctx.http_get()`, which enforces Airplane Mode inside TradeLocal.ai.
3. **Zero Obfuscation:** Avoid dynamic code execution helpers, hidden dynamic imports, or large encoded binary blobs. Source code must stay human-readable.
4. **Honest Trust Boundary:** Tier A declarative JSON plugins execute zero arbitrary code. Tier B Python/JS plugins share local OS user privileges inside TradeLocal.ai and are **not** cryptographically sandboxed — only enable Tier B plugins whose source you trust.
5. **No Secrets in Source:** Never hardcode API keys, tokens, or account identifiers inside plugin folders.

Report security concerns to `TradeLocal.ai <hello@tradelocal.ai>` (subject prefix: `[SECURITY]`).
