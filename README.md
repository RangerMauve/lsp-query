# lsp-query

Talk to any LSP server from the command line. Outputs raw JSON for piping.

Uses `vscode-jsonrpc` for proper JSON-RPC framing.

```
npm install -g lsp-query
```

## Usage

```
lsp-query <server> <method> <root> [args...]
```

Pass params as `key=value` pairs or `--raw '{json}'`.

## Examples

### Workspace symbols

```bash
# raw JSON
lsp-query typescript-language-server workspace/symbol . file=index.js

# formatted with jq
lsp-query typescript-language-server workspace/symbol . file=index.js \
  | jq -r '.[] | "\(.kind) \(.name) \(.location.range.start.line)"' | column -t
```

### Symbol search

```bash
lsp-query typescript-language-server workspace/symbol ../comapeo-core file=src/types.ts query=Blob \
  | jq '.[].name'
```

### Hover info

```bash
lsp-query typescript-language-server textDocument/hover . file=index.js line=7 character=14 \
  | jq '.contents'
```

### Pipe into any formatter

```bash
# count symbols
lsp-query typescript-language-server workspace/symbol . file=index.js | jq length

# filter by kind (13 = constant, 12 = function)
lsp-query typescript-language-server workspace/symbol ../project file=src/index.ts \
  | jq '[.[] | select(.kind == 12)]'
```
