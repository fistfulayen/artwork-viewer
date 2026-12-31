import test from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../lab/runner.mjs';
import { samples } from '../lab/demo.mjs';

const web = (body) => ({
  title: 'private-example',
  type: 'generative',
  source: 'data:text/html,' + encodeURIComponent(body),
});
// Exercise live SVG as well as the rAF canvas in browser.test. Only the
// outer strip changes, so a square center crop misses every comparison.
const edge = web(`<body style="margin:0"><svg width="100%" height="100%">
  <rect width="100%" height="100%"/>
</svg><script>
  const strip = document.querySelector('rect');
  strip.setAttribute(innerWidth > innerHeight ? 'width' : 'height', '6%');
  setInterval(() => strip.setAttribute('fill', 'hsl(' + performance.now() / 20 + ',95%,55%)'), 80);
</script>`);

test('mobile top-edge motion survives a closing frame error on each rotation', async () => {
  const leaving = web(
    '<script>window.onpagehide=()=>{throw Error("private-example")}</script><canvas></canvas>',
  );
  const report = await audit([leaving, edge, samples.items[1], samples.items[3]], {
    mobile: true,
    dpr: 1,
    phases: ['sequence'],
    cycles: 2,
    settle: 900,
    interval: 600,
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

test('desktop left-edge motion survives a startup error on wraparound', async () => {
  const report = await audit([samples.items[3], edge], { cycles: 2, settle: 900, interval: 600 });
  assert.deepEqual(
    report.repeatedMotion,
    [1],
    JSON.stringify({ rows: report.rows, transitions: report.transitions }),
  );
  assert(report.rows.filter((r) => r.index === 0).every((r) => r.issues.includes('runtime-error')));
  assert(!report.transitions.some((t) => t.attribution === 'ambiguous' && t.from === 1));
});

test('loss of the browser retains completed evidence and accounts for every slot', async (t) => {
  const { chromium } = await import('playwright');
  const launch = chromium.launch.bind(chromium);
  let browser;
  t.mock.method(chromium, 'launch', async (options) => {
    browser = await launch(options);
    return browser;
  });
  const report = await audit([samples.items[1], edge], {
    settle: 300,
    cycles: 2,
    onResult(row) {
      if (row.result === 'image-loaded') void browser.close();
    },
  });
  assert.equal(report.failure, 'session-error');
  assert.equal(report.rows.length, 6);
  assert.equal(report.rows[0].result, 'image-loaded');
  assert(
    report.rows.slice(1).every((row) => row.result === 'not-run' && row.issues.includes('session-error')),
  );
  assert.deepEqual(report.repeatedMotion, []);
});
