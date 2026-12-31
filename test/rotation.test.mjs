import test from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../lab/runner.mjs';
import { samples } from '../lab/demo.mjs';

const web = (body) => ({
  title: 'private-example',
  type: 'generative',
  source: 'data:text/html,' + encodeURIComponent(body),
});
test('a closing frame cannot fail its successor, even on a later rotation', async () => {
  const leaving = web(
    '<script>window.onpagehide=()=>{throw Error("private-example")}</script><canvas></canvas>',
  );
  const report = await audit([leaving, samples.items[0], samples.items[1], samples.items[3]], {
    mobile: true,
    dpr: 1,
    phases: ['sequence'],
    cycles: 2,
    settle: 600,
    interval: 400,
    deadline: 17000,
  });
  const moving = report.rows.filter((r) => r.index === 1);
  assert(
    moving.every((r) => r.result === 'motion-observed'),
    JSON.stringify(moving),
  );
  assert.deepEqual(
    moving.map((r) => r.cycle),
    [1, 2],
  );
  assert(report.rows.filter((r) => r.index === 3).every((r) => r.issues.includes('runtime-error')));
  assert(report.rows.every((r) => r.advanced && r.detached));
  assert(report.transitions.some((t) => t.issue === 'runtime-error' && t.from === 0));
  assert(!/private-example|data:text|Phase drift/.test(JSON.stringify(report)));
});

test('a startup error on wraparound belongs to the first work', async () => {
  const report = await audit([samples.items[3], samples.items[0]], { cycles: 2, settle: 600, interval: 400 });
  assert.deepEqual(report.repeatedMotion, [1], JSON.stringify(report.transitions));
  assert(report.rows.filter((r) => r.index === 0).every((r) => r.issues.includes('runtime-error')));
  assert(!report.transitions.some((t) => t.attribution === 'ambiguous' && t.from === 1));
});
