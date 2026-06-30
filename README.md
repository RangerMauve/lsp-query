# lsp-query

Talk to any LSP server from the command line. Uses `vscode-jsonrpc` for proper JSON-RPC framing.

```bash
npm install
node index.mjs <server> <method> <root> [args...]
```

**Examples:**

```bash
# List all workspace symbols
node index.mjs typescript-language-server workspace/symbol ../comapeo-core file=src/types.ts

# Search symbols
node index.mjs typescript-language-server workspace/symbol ../comapeo-core file=src/types.ts query=Blob

# Hover info
node index.mjs typescript-language-server textDocument/hover ../comapeo-core file=src/types.ts line=10 character=5
```

Pass params as `key=value` pairs or `--raw '{json}'`.
