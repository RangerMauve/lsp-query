import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const FIXTURES = resolve(import.meta.dirname, 'fixtures');
const CLI = resolve(import.meta.dirname, '..', 'index.js');

function lspQuery(...args) {
  return execFileAsync('node', [CLI, ...args], { timeout: 20000 });
}

describe('cli', () => {
  it('lists workspace symbols', async () => {
    const { stdout } = await lspQuery('workspace/symbol', '--project-root', FIXTURES, 'index.ts');
    const symbols = JSON.parse(stdout);
    assert.ok(Array.isArray(symbols));
    const names = symbols.map((s) => s.name);
    assert.ok(names.includes('ANSWER'));
    assert.ok(names.includes('greet'));
    assert.ok(names.includes('Calculator'));
  });

  it('filters symbols by query', async () => {
    const { stdout } = await lspQuery(
      'workspace/symbol',
      '--project-root',
      FIXTURES,
      'index.ts',
      'query=greet'
    );
    const symbols = JSON.parse(stdout);
    assert.ok(Array.isArray(symbols));
    for (const s of symbols) {
      assert.ok(s.name.includes('greet'), `symbol ${s.name} should include 'greet'`);
    }
  });

  it('returns hover info', async () => {
    const { stdout } = await lspQuery(
      'textDocument/hover',
      '--project-root',
      FIXTURES,
      'index.ts',
      'position.line=1',
      'position.character=13'
    );
    const result = JSON.parse(stdout);
    assert.ok(result.contents, 'hover has contents');
  });
});
