#!/usr/bin/env node
// ponytail: thin LSP client — delegates framing to vscode-jsonrpc, we just route requests
import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  StreamMessageReader,
  StreamMessageWriter,
  createMessageConnection,
} from 'vscode-jsonrpc/node';

/** @type {{ [marker: string]: string }} */
const LSP_MAP = {
  'tsconfig.json': 'typescript-language-server',
  'package.json': 'typescript-language-server',
  'pyproject.toml': 'basedpyright-langserver',
  'setup.py': 'basedpyright-langserver',
  'Cargo.toml': 'rust-analyzer',
  'go.mod': 'gopls',
  'pom.xml': 'jdtls',
  'build.gradle': 'jdtls',
  Gemfile: 'solargraph',
  'compile_commands.json': 'clangd',
  'CMakeLists.txt': 'clangd',
  'composer.json': 'phpactor',
  'mix.exs': 'elixir-ls',
  'build.zig': 'zls',
};

/**
 * @param {string} root
 * @param {string | undefined} override
 * @returns {Promise<string>}
 */
async function detectLsp(root, override) {
  if (override) return override;
  const checks = Object.keys(LSP_MAP).map((name) =>
    access(resolve(root, name)).then(
      () => LSP_MAP[name],
      () => null
    )
  );
  const found = (await Promise.all(checks)).filter(Boolean);
  if (!found.length) {
    console.error('Error: no recognized project files found in', root);
    process.exit(1);
  }
  return found[0];
}

const args = process.argv.slice(2);
if (args.length < 1 || args[0] === '-h' || args[0] === '--help') {
  console.error(`Usage: lsp-query <method> [file] [--project-root <path>] [--lsp-command <cmd>] [args...]

method            LSP method (e.g. workspace/symbol, textDocument/definition)
file              Source file to open (positional or file=<path>)
--project-root    Project root directory (default: cwd)
--lsp-command     Override auto-detected LSP server
args...           Params as key=value pairs, dot-notation for nested (position.line=7),
                  or --raw '{json}'

Examples:
  lsp-query workspace/symbol src/types.ts
  lsp-query workspace/symbol src/types.ts query=Blob
  lsp-query textDocument/hover index.js position.line=7 position.character=14
  lsp-query workspace/symbol --project-root ../project
  lsp-query workspace/symbol --lsp-command rust-analyzer
`);
  process.exit(1);
}

const [method, ...rest] = args;
let projectRoot = process.cwd();
let lspCommand = undefined;
let positionalFile = undefined;

/** @type {{ query?: string, file?: string, textDocument?: { uri: string }, line?: number, character?: number, [key: string]: unknown }} */
let params = {};
for (let i = 0; i < rest.length; i++) {
  const arg = rest[i];
  if (arg === '--project-root' && rest[i + 1]) {
    projectRoot = rest[++i];
  } else if (arg === '--lsp-command' && rest[i + 1]) {
    lspCommand = rest[++i];
  } else if (arg.startsWith('--raw ')) {
    params = JSON.parse(arg.slice(6));
  } else if (arg.includes('=') && !arg.startsWith('--')) {
    const [key, val] = arg.split('=', 2);
    const num = Number.isNaN(Number(val)) ? val : Number(val);
    if (key.includes('.')) {
      const parts = key.split('.');
      /** @type {{ [key: string]: unknown }} */
      let target = params;
      for (let j = 0; j < parts.length - 1; j++) {
        if (!target[parts[j]]) target[parts[j]] = {};
        target = /** @type {{ [key: string]: unknown }} */ (target[parts[j]]);
      }
      target[parts[parts.length - 1]] = num;
    } else {
      params[key] = num;
    }
  } else if (!arg.startsWith('--') && positionalFile === undefined) {
    positionalFile = arg;
  }
}
if (positionalFile) params.file = positionalFile;
const root = resolve(projectRoot);

// Auto-detect LSP server
const serverCmd = await detectLsp(root, lspCommand);
console.error(`LSP: ${serverCmd}`);

// Spawn server
const server = spawn(serverCmd, ['--stdio']);
server.stderr.on('data', (c) => process.stderr.write(c));

const connection = createMessageConnection(
  new StreamMessageReader(server.stdout),
  new StreamMessageWriter(server.stdin)
);
connection.listen();

// Initialize
const initResult = await connection.sendRequest('initialize', {
  processId: process.pid,
  rootUri: `file://${root}`,
  capabilities: {},
});
if (initResult.serverInfo) {
  const { name, version } = initResult.serverInfo;
  console.error(`Server: ${name}${version ? ` ${version}` : ''}`);
}
connection.sendNotification('initialized');

// Defaults for tsserver quirks
if (method === 'workspace/symbol' && params.query === undefined) params.query = '';

// Open file if specified (needed by tsserver before queries work)
if (params.file) {
  const absPath = resolve(root, params.file);
  const uri = `file://${absPath}`;
  connection.sendNotification('textDocument/didOpen', {
    textDocument: {
      uri,
      languageId: 'typescript',
      version: 1,
      text: await readFile(absPath, 'utf8'),
    },
  });
  await new Promise((r) => setTimeout(r, 1500));
  if (!params.textDocument) params.textDocument = { uri };
}

// Send the request
const result = await connection.sendRequest(method, params);
console.log(JSON.stringify(result));

connection.end();
server.kill();
