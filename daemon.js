#!/usr/bin/env node
// ponytail: LSP server daemon — one server per project, clients connect via Unix socket
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  StreamMessageReader,
  StreamMessageWriter,
  createMessageConnection,
} from 'vscode-jsonrpc/node';

const args = process.argv.slice(2);
if (args.length < 3 || args[0] === '-h' || args[0] === '--help') {
  console.error(`Usage: daemon.js --project-root <path> --lsp-command <cmd> [--socket <path>]

--project-root    Project root directory
--lsp-command     LSP server binary (e.g. typescript-language-server)
--socket          Unix domain socket path (default: ~/.cache/lsp-query/daemons/<hash>/sock)
`);
  process.exit(1);
}

let projectRoot;
let lspCommand;
let socketPath;
let verbose = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--project-root' && args[i + 1]) projectRoot = args[++i];
  if (args[i] === '--lsp-command' && args[i + 1]) lspCommand = args[++i];
  if (args[i] === '--socket' && args[i + 1]) socketPath = args[++i];
  if (args[i] === '--verbose') verbose = true;
}

if (!projectRoot || !lspCommand) {
  console.error('Error: --project-root and --lsp-command are required');
  process.exit(1);
}

if (!socketPath) {
  const crypto = await import('node:crypto');
  const hash = crypto.createHash('md5').update(projectRoot).digest('hex').slice(0, 16);
  const cacheDir = join(process.env.HOME || '/tmp', '.cache', 'lsp-query', 'daemons', hash);
  await mkdir(cacheDir, { recursive: true });
  socketPath = join(cacheDir, 'sock');
}

// Spawn LSP server
const server = spawn(lspCommand, ['--stdio']);
server.stderr.on('data', (c) => process.stderr.write(c));

// Connection to LSP server
const serverReader = new StreamMessageReader(server.stdout);
const serverWriter = new StreamMessageWriter(server.stdin);
const serverConn = createMessageConnection(serverReader, serverWriter);
serverConn.listen();

// Initialize the server
try {
  const initResult = await serverConn.sendRequest('initialize', {
    processId: process.pid,
    rootUri: `file://${projectRoot}`,
    capabilities: {},
  });
  if (initResult.serverInfo) {
    const { name, version } = initResult.serverInfo;
    console.error(`Server: ${name}${version ? ` ${version}` : ''}`);
  }
  serverConn.sendNotification('initialized');
} catch (e) {
  console.error('Failed to initialize LSP server:', e.message);
  process.exit(1);
}

// Listen for clients
const server_ = createServer((socket) => {
  const clientReader = new StreamMessageReader(socket);
  const clientWriter = new StreamMessageWriter(socket);
  const clientConn = createMessageConnection(clientReader, clientWriter);

  // Intercept requests: forward to server, relay response
  clientConn.onRequest(async (method, params, token) => {
    return serverConn.sendRequest(method, params, token);
  });

  // Forward notifications to server
  clientConn.onNotification((method, params) => {
    serverConn.sendNotification(method, params);
  });

  clientConn.listen();

  socket.on('close', () => {
    if (verbose) console.error('Client disconnected');
  });
});

server_.listen(socketPath, () => {
  console.log('READY');
  if (verbose) console.error(`Daemon listening on ${socketPath}`);
});

// Graceful shutdown
process.on('SIGTERM', () => shutdown());
process.on('SIGINT', () => shutdown());

function shutdown() {
  serverConn.sendRequest('shutdown').then(() => {
    serverConn.sendNotification('exit');
    serverConn.end();
    server_.close();
    server.kill();
    process.exit(0);
  });
}
