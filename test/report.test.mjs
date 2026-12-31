import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { finishGraphics } from '../lab/metal.mjs';
import { checkDestination, saveReport } from '../lab/output.mjs';
import { repeatedMotion } from '../lab/report.mjs';
import { observationPlans } from '../lab/profiles.mjs';
import { studies } from '../lab/demo.mjs';

test('a late writer cannot overwrite a report or destroy a finished audit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'artwork-test-'));
  const path = join(dir, 'private.json');
  let backup;
  try {
    await assert.rejects(checkDestination(join(dir, 'missing', 'report.json')), /directory/);
    await checkDestination(path);
    await writeFile(path, 'first');
    await assert.rejects(saveReport(path, 'second'), (error) => {
      assert(!error.message.includes(path));
      backup = JSON.parse(error.message.slice(error.message.indexOf('"')));
      return true;
    });
    assert.equal(await readFile(path, 'utf8'), 'first');
    assert.equal(await readFile(backup, 'utf8'), 'second');
    if (process.platform !== 'win32') assert.equal((await stat(backup)).mode & 0o077, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
    if (backup) await rm(dirname(backup), { recursive: true, force: true });
  }
});

test('closing graphics checks preserve the probe and invalidate a changed device', async () => {
  const start = { acceleration: 'hardware', renderer: 'A' };
  for (const probe of [
    async () => ({ ...start, renderer: 'B' }),
    async () => {
      throw Error('private probe detail');
    },
  ]) {
    const { graphics, failure } = await finishGraphics(start, true, probe);
    assert.equal(failure, 'hardware-verification-failed');
    assert.equal(graphics.start, start);
    assert.equal(graphics.stableHardware, false);
  }
  assert.equal((await finishGraphics(start, true, async () => start)).failure, undefined);
});

test('every configured rotation must be represented exactly once', () => {
  const record = { index: 0, result: 'motion-observed', advanced: true, detached: true };
  const rows = [
    { ...record, phase: 'cold', cycle: 0 },
    ...[1, 2].map((cycle) => ({ ...record, phase: 'sequence', cycle })),
  ];
  const run = (records, transitions = []) =>
    repeatedMotion(records, [{}], 2, transitions, { stableHardware: false });
  assert.deepEqual(run(rows), [0]);
  assert.deepEqual(run([...rows.slice(0, 2), rows[1]]), []);
  assert.deepEqual(run(rows, [{ attribution: 'ambiguous', to: 0 }]), []);
});

test('the published profile matches the offline touch and clock examples', async () => {
  const profile = JSON.parse(await readFile(new URL('../examples/studies.json', import.meta.url), 'utf8'));
  const plans = observationPlans(studies.length, { profile, mobile: true, allowGestures: true });
  assert.equal(plans[4].gesture.type, 'tap');
  assert(plans[5].interval > 60000);
  assert(plans[5].deadline > plans[5].settle + 2 * plans[5].interval);
});
