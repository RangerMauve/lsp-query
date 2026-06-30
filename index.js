#!/usr/bin/env node
// ponytail: thin LSP client — delegates framing to vscode-jsonrpc, we just route requests
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { StreamMessageReader, StreamMessageWriter, createMessageConnection } from 'vscode-jsonrpc/node';

const args = process.argv.slice(2);
if (args.length < 2 || args[0] === '-h' || args[0] === '--help') {
  console.error(`Usage: lsp-query <server-command> <method> [root] [args...]

server-command  LSP server binary (e.g. typescript-language-server)
method          LSP method (e.g. workspace/symbol, textDocument/definition)
root            Project root directory (default: cwd)
args...         Params as key=value pairs or --raw '{json}'

Examples:
  lsp-query typescript-language-server workspace/symbol /path/to/project query=Blob
  lsp-query typescript-language-server workspace/symbol /path/to/project file=src/types.ts
  lsp-query typescript-language-server textDocument/hover /path/to/project file=src/types.ts line=10 character=5
`);
  process.exit(1);
}

const [serverCmd, method, rootDir = process.cwd(), ...rest] = args;
const root = resolve(rootDir);

// Parse args into params
/** @type {{ query?: string, file?: string, textDocument?: { uri: string }, line?: number, character?: number, [key: string]: unknown }} */
let params = {};
for (const arg of rest) {
  if (arg.startsWith('--raw ')) {
    params = JSON.parse(arg.slice(6));
  } else if (arg.includes('=')) {
    const [key, val] = arg.split('=', 2);
    params[key] = Number.isNaN(Number(val)) ? val : Number(val);
  }
}

// Spawn server
const server = spawn(serverCmd, ['--stdio']);
server.stderr.on('data', c => process.stderr.write(c));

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
    textDocument: { uri, languageId: 'typescript', version: 1, text: readFileSync(absPath, 'utf8') },
  });
  await new Promise(r => setTimeout(r, 1500));
  if (!params.textDocument) params.textDocument = { uri };
}

// Send the request
const result = await connection.sendRequest(method, params);

// Format output
if (Array.isArray(result)) {
  for (const item of result.slice(0, 50)) {
    if (item?.location?.uri && item?.name !== undefined) {
      const uri = item.location.uri.replace('file://', '').replace(root + '/', '');
      const line = item.location.range?.start?.line ?? 0;
      console.log(`${String(item.kind ?? '?').padEnd(4)} ${String(item.name).padEnd(40)} ${uri}:${line + 1}`);
    } else if (item?.uri && item?.range) {
      const uri = item.uri.replace('file://', '').replace(root + '/', '');
      console.log(`${uri}:${item.range.start.line + 1}`);
    } else {
      console.log(JSON.stringify(item).slice(0, 200));
    }
  }
  if (result.length > 50) console.log(`\n… +${result.length - 50} more`);
} else if (typeof result === 'object' && result !== null) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(String(result));
}

connection.end();
server.kill();
