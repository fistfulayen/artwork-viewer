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

test('nested teardown errors retain their queue boundary over two rotations', async () => {
  const nested = (script) =>
    web(
      '<canvas></canvas><iframe srcdoc="' +
        ('<script>' + script + '</script>').replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
        '"></iframe>',
    );
  const leaving = nested('addEventListener("pagehide",()=>{throw Error("nested-teardown-fixture")})');
  const failing = nested('throw Error("nested-startup-fixture")');
  const report = await audit([leaving, samples.items[0], failing], {
    mobile: true,
    dpr: 1,
    phases: ['sequence'],
    cycles: 2,
    settle: 600,
    interval: 400,
    deadline: 17000,
  });

  assert.deepEqual(
    report.rows.map(({ index, cycle }) => [index, cycle]),
    [[0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]],
  );
  assert(report.rows.every((row) => row.advanced && row.detached), JSON.stringify(report.rows));
  for (const cycle of [1, 2]) {
    const [departing, moving, control] = report.rows.filter((row) => row.cycle === cycle);
    assert(
      report.transitions.some(
        (transition) =>
          transition.issue === 'runtime-error' &&
          transition.from === departing.index &&
          transition.to === moving.index &&
          transition.cycle === cycle &&
          ['outgoing', 'ambiguous'].includes(transition.attribution),
      ),
      JSON.stringify(report.transitions),
    );
    assert.equal(moving.result, 'motion-observed', JSON.stringify(moving));
    assert.equal(moving.evidence, 'motion-observed');
    assert.deepEqual(moving.issues, []);
    assert.equal(control.result, 'failed', JSON.stringify(control));
    assert(control.issues.includes('runtime-error'));
  }
  assert(
    !/nested-teardown-fixture|nested-startup-fixture|private-example|data:text|Phase drift/.test(
      JSON.stringify(report),
    ),
  );
});
