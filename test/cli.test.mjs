import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { samples } from '../lab/demo.mjs';

test('CLI validates before launch, preserves existing reports, and enforces motion', () => {
  const dir = mkdtempSync(join(tmpdir(), 'artwork-cli-'));
  try {
    const input = join(dir, 'private.json');
    const report = join(dir, 'report.json');
    const run = (args, env = {}) =>
      spawnSync(
        process.execPath,
        ['lab/audit.mjs', input, '--report', report, '--settle', '350', '--interval', '200', ...args],
        { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 45000 },
      );
    writeFileSync(input, JSON.stringify({ source: '/secret.png' }));
    const invalid = run([]);
    assert.equal(invalid.status, 2);
    assert.match(invalid.stderr, /item 1/);
    assert(!invalid.stderr.includes('secret'));
    writeFileSync(input, JSON.stringify(samples.items[1]));
    const profile = join(dir, 'profile.json');
    writeFileSync(profile, JSON.stringify({ default: { mode: 'invalid' } }));
    assert.equal(run(['--profile', profile]).status, 2);
    assert.throws(() => statSync(report), { code: 'ENOENT' });
    const first = run([]);
    assert.equal(first.status, 0, first.stderr);
    const json = readFileSync(report, 'utf8');
    assert.equal(JSON.parse(json).rows[0].result, 'image-loaded');
    if (process.platform !== 'win32') assert.equal(statSync(report).mode & 0o077, 0);
    const existing = run([], { CHROME_BIN: 'invalid' });
    assert.equal(existing.status, 2);
    assert.match(existing.stderr, /already exists/);
    assert.equal(readFileSync(report, 'utf8'), json);
    rmSync(report);
    assert.equal(run(['--require-motion']).status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
