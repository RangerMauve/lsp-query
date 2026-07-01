import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  StreamMessageReader,
  StreamMessageWriter,
  createMessageConnection,
} from 'vscode-jsonrpc/node';

const FIXTURES = resolve(import.meta.dirname, 'fixtures');
const DAEMON = resolve(import.meta.dirname, '..', 'daemon.js');

/**
 * Connect to the daemon and return a message connection.
 * @param {string} socketPath
 * @returns {Promise<import('vscode-jsonrpc').MessageConnection>}
 */
async function connectDaemon(socketPath) {
  const socket = await new Promise((res, rej) => {
    const s = connect(socketPath, () => res(s));
    s.on('error', rej);
  });
  const reader = new StreamMessageReader(socket);
  const writer = new StreamMessageWriter(socket);
  const conn = createMessageConnection(reader, writer);
  conn.listen();
  return conn;
}

describe('daemon', () => {
  /** @type {string} */
  let tmpDir;
  /** @type {string} */
  let socketPath;
  /** @type {import('node:child_process').ChildProcess} */
  let daemon;

  before(async () => {
    tmpDir = await mkdtemp(join(tmpdir(), 'lsp-query-test-'));
    socketPath = join(tmpDir, 'server.sock');
    daemon = spawn(
      'node',
      [
        DAEMON,
        '--project-root',
        FIXTURES,
        '--lsp-command',
        'typescript-language-server',
        '--socket',
        socketPath,
      ],
      {
        stdio: ['inherit', 'pipe', 'pipe'],
      }
    );
    // Wait for daemon to be ready (it prints "READY" to stdout)
    await new Promise((res, rej) => {
      const timeout = setTimeout(() => rej(new Error('daemon startup timeout')), 15000);
      daemon.stdout?.on('data', (d) => {
        if (d.toString().includes('READY')) {
          clearTimeout(timeout);
          res();
        }
      });
      daemon.stderr?.on('data', (d) => process.stderr.write(d));
    });
  });

  after(() => {
    daemon.kill();
    void rm(tmpDir, { recursive: true, force: true });
  });

  it('serves workspace/symbol', async () => {
    const conn = await connectDaemon(socketPath);
    // tsserver needs a file opened before workspace queries work
    const text = await readFile(resolve(FIXTURES, 'index.ts'), 'utf8');
    const uri = `file://${resolve(FIXTURES, 'index.ts')}`;
    conn.sendNotification('textDocument/didOpen', {
      textDocument: { uri, languageId: 'typescript', version: 1, text },
    });
    await new Promise((r) => setTimeout(r, 2000));

    const result = await conn.sendRequest('workspace/symbol', { query: '' });
    conn.end();

    assert.ok(Array.isArray(result), 'result is array');
    const names = result.map((s) => s.name);
    assert.ok(names.includes('ANSWER'), 'has ANSWER');
    assert.ok(names.includes('User'), 'has User');
    assert.ok(names.includes('greet'), 'has greet');
    assert.ok(names.includes('Calculator'), 'has Calculator');
  });

  it('serves textDocument/hover', async () => {
    const conn = await connectDaemon(socketPath);
    const text = await readFile(resolve(FIXTURES, 'index.ts'), 'utf8');
    const uri = `file://${resolve(FIXTURES, 'index.ts')}`;

    // Open the file
    conn.sendNotification('textDocument/didOpen', {
      textDocument: { uri, languageId: 'typescript', version: 1, text },
    });
    await new Promise((r) => setTimeout(r, 2000));

    // Hover over "ANSWER" at line 1, character 13
    const result = await conn.sendRequest('textDocument/hover', {
      textDocument: { uri },
      position: { line: 1, character: 13 },
    });
    conn.end();

    assert.ok(result.contents, 'hover has contents');
  });

  it('serves two concurrent clients with different requests', async () => {
    const uri = `file://${resolve(FIXTURES, 'index.ts')}`;

    const [symbols, hover] = await Promise.all([
      // Client A: workspace/symbol
      (async () => {
        const conn = await connectDaemon(socketPath);
        const result = await conn.sendRequest('workspace/symbol', { query: 'greet' });
        conn.end();
        return result;
      })(),
      // Client B: textDocument/hover (file already open from earlier tests)
      (async () => {
        const conn = await connectDaemon(socketPath);
        const result = await conn.sendRequest('textDocument/hover', {
          textDocument: { uri },
          position: { line: 1, character: 13 },
        });
        conn.end();
        return result;
      })(),
    ]);

    assert.ok(Array.isArray(symbols), 'symbols is array');
    assert.ok(symbols.some((s) => s.name.includes('greet')));
    assert.ok(hover.contents, 'hover has contents');
  });
});
