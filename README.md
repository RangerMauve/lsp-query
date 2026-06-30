# lsp-query

Talk to any LSP server from the command line. Outputs raw JSON for piping.

Auto-detects the LSP server based on project files. Override with `--lsp-command`.

Uses `vscode-jsonrpc` for proper JSON-RPC framing.

```
npm install -g lsp-query
```

## Usage

```
lsp-query <method> [root] [--lsp-command <cmd>] [args...]
```

Pass params as `key=value` pairs or `--raw '{json}'`.

## Supported project types

| Marker file | LSP server |
|---|---|
| `tsconfig.json`, `package.json` | `typescript-language-server` |
| `pyproject.toml`, `setup.py` | `basedpyright-langserver` |
| `Cargo.toml` | `rust-analyzer` |
| `go.mod` | `gopls` |
| `pom.xml`, `build.gradle` | `jdtls` |
| `Gemfile` | `solargraph` |
| `compile_commands.json`, `CMakeLists.txt` | `clangd` |
| `composer.json` | `phpactor` |
| `mix.exs` | `elixir-ls` |
| `build.zig` | `zls` |

## Examples

```bash
# auto-detect LSP, list symbols
lsp-query workspace/symbol ../project file=src/types.ts

# search symbols, pipe to jq
lsp-query workspace/symbol ../comapeo-core file=src/types.ts query=Blob \
  | jq '.[].name'

# hover info
lsp-query textDocument/hover . file=index.js line=7 character=14 \
  | jq '.contents'

# override LSP server
lsp-query workspace/symbol --lsp-command rust-analyzer ../rust-project

# count symbols
lsp-query workspace/symbol . file=index.js | jq length

# filter by kind (13 = constant, 12 = function)
lsp-query workspace/symbol . file=index.js \
  | jq '[.[] | select(.kind == 12)]'
```
