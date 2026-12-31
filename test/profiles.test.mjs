import test from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../lab/runner.mjs';
import { observationPlans } from '../lab/profiles.mjs';
import { evidence } from '../lab/report.mjs';
import { graphicsEvidence } from '../lab/metal.mjs';
import { samples } from '../lab/demo.mjs';

test('plans constrain duration, counts, targets and consent', () => {
  const audio = { mode: 'audio', gesture: { type: 'click', targetId: 'play' } };
  for (const options of [
    { interval: 61000 },
    { settle: 400, interval: 300, deadline: 1000 },
    { cycles: 11 },
    { cycles: 0 },
    { profile: { items: { 1: audio } } },
    { profile: { default: { script: 'x' } } },
    { profile: { default: audio } },
    { allowGestures: true, profile: { default: audio } },
    {
      allowGestures: true,
      allowAudio: true,
      profile: { default: { ...audio, gesture: { type: 'click', targetId: 'body iframe' } } },
    },
  ])
    assert.throws(() => observationPlans(1, options));
  assert.equal(observationPlans(2, { profile: { items: { 1: { mode: 'slow' } } } })[1].interval, 61000);
  assert.equal(
    evidence({ result: 'motion-observed', issues: [], observedMs: 70000 }),
    'motion-across-interval',
  );
  assert.equal(
    graphicsEvidence(
      { auxAttributes: { glRenderer: 'ANGLE (NVIDIA, GeForce)' }, featureStatus: { webgl: 'enabled' } },
      { fast: true, webgl2: true },
    ).acceleration,
    'hardware',
  );
  assert.equal(graphicsEvidence({}, {}).acceleration, 'unknown');
});
test('failed transitions, context loss and WebGPU setup have separate evidence', async () => {
  const doc = (body) => ({
    type: 'generative',
    source: 'data:text/html,' + encodeURIComponent('<canvas></canvas><script>' + body + '</script>'),
  });
  const report = await audit(
    [
      doc("document.querySelector('canvas').dispatchEvent(new Event('webglcontextlost'))"),
      doc("throw new TypeError('GPUDevice requestDevice private-string')"),
      doc(
        "console.log('shader compiled without error');document.querySelector('canvas').getContext('2d').fillRect(0,0,50,30)",
      ),
      samples.items[2],
    ],
    { phases: ['cold'], settle: 450, interval: 250 },
  );
  assert(report.rows[0].issues.includes('context-lost'));
  assert.equal(report.rows[1].diagnostics[0].category, 'device');
  assert(!JSON.stringify(report).includes('private-string'));
  assert.equal(report.rows[2].result, 'inspect-still-or-interactive');
  assert.equal(report.rows[3].evidence, 'inconclusive');
});
test('explicit gestures start a moving canvas and exercise silent audio activation', async () => {
  const source =
    'data:text/html,' +
    encodeURIComponent(`<body style="margin:0"><canvas id="start" style="width:100vw;height:100vh"></canvas><script>
 const c=document.querySelector('canvas'),g=c.getContext('2d');
 c.onclick=()=>{const a=new AudioContext();a.resume();requestAnimationFrame(function tick(t){g.fillStyle='hsl('+t/8+',90%,50%)';g.fillRect(0,0,300,150);requestAnimationFrame(tick)})};
 </script>`);
  const item = { type: 'generative', source };
  const r = await audit([item, item, item], {
    phases: ['cold'],
    mobile: true,
    dpr: 1,
    settle: 600,
    interval: 350,
    allowGestures: true,
    allowAudio: true,
    profile: {
      items: {
        0: { mode: 'interactive' },
        1: { mode: 'interactive', gesture: { type: 'tap', x: 0.5, y: 0.5 } },
        2: { mode: 'audio', gesture: { type: 'click', targetId: 'start' } },
      },
    },
  });
  assert.equal(r.rows[0].evidence, 'interaction-untested');
  assert.equal(r.rows[1].result, 'motion-observed');
  assert.equal(r.rows[2].gesture, 'click');
  assert.equal(r.rows[2].result, 'motion-observed');
  assert(['gesture-sent', 'context-running'].includes(r.rows[2].audio));
  assert(!JSON.stringify(r).includes('AudioContext'));
});
