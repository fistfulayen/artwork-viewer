import test from 'node:test';
import assert from 'node:assert/strict';
import { samples } from '../lab/demo.mjs';
import { audit, allowedRequest, outcome, sequenceDetector } from '../lab/runner.mjs';
test('allowlisted media can load directly while top-level navigation stays blocked', () => {
  const origins = new Set(['https://host.example']);
  const req = (navigation, frame, url = 'https://host.example/video.mp4') => ({
    url: () => url,
    frame: () => frame,
    isNavigationRequest: () => navigation,
  });
  assert.equal(allowedRequest(req(false, 1), 1, origins), true);
  assert.equal(allowedRequest(req(true, 1), 1, origins), false);
  assert.equal(allowedRequest(req(true, 2), 1, origins), true);
  assert.equal(allowedRequest(req(false, 1, 'https://other.example/image.png'), 1, origins), false);
});
test('cold and mobile queue evidence separates motion, stills, errors, embedded recordings and network policy', async () => {
  const secret = 'very-private-fixture-title';
  const items = [
    ...samples.items,
    {
      title: secret,
      type: 'generative',
      source:
        'data:image/svg+xml,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="/></svg>',
        ),
    },
    { title: secret, type: 'generative', source: 'https://blocked.invalid/' + secret },
  ];
  const report = await audit(items, { mobile: true, settle: 700, interval: 400, deadline: 17000 });
  assert.equal(report.rows.length, 12);
  assert(!JSON.stringify(report).includes(secret));
  assert.deepEqual(report.repeatedMotion, [0], JSON.stringify(report.rows));
  for (const phase of ['cold', 'sequence']) {
    const rows = report.rows.filter((r) => r.phase === phase);
    assert.deepEqual(
      rows.slice(0, 5).map((r) => r.result),
      ['motion-observed', 'image-loaded', 'inconclusive', 'failed', 'inspect-embedded-media'],
      JSON.stringify(rows),
    );
    assert(rows[5].issues.includes('origin-blocked'));
    if (phase === 'sequence') assert(rows.every((r) => r.advanced));
  }
});

test('numbered bitmaps require review even when the canvas keeps changing', () => {
  const detect = sequenceDetector();
  const url = (i) => 'https://art.example/edition_1/part_' + String(i).padStart(3, '0') + '.WEBP?x=5';
  for (const i of [1, 3, 2, 6, 6, 5]) assert.equal(detect(url(i)), false);
  assert.equal(detect(url(4).replace('edition_1', 'edition_2')), false);
  assert.equal(detect(url(4).replace('art.example', 'another.example')), false);
  assert.equal(detect(url(4)), true);
  assert.equal(
    outcome({ issues: [], numberedImages: true, surface: 1, changes: [900, 950] }),
    'inspect-image-sequence',
  );
});
test('a time-limited sample explains where it stopped and preserves the queue boundary', async () => {
  await assert.rejects(audit([], { dpr: 0 }), /pixel ratio/);
  const report = await audit(samples.items.slice(0, 2), {
    phases: ['sequence'],
    mobile: true,
    dpr: 1,
    settle: 7000,
    deadline: 4000,
  });
  assert.equal(report.dpr, 1);
  assert.equal(report.rows[0].result, 'failed');
  assert(report.rows[0].issues.includes('deadline'));
  assert.equal(report.rows[0].interruptedAt, 'inspect');
  assert.equal(report.rows[1].result, 'not-run');
  assert.deepEqual(report.repeatedMotion, []);
});

test('interactive canvas waits for a deliberate tap and releases the frame on Next', async () => {
  const { chromium } = await import('playwright');
  const { shell } = await import('../lab/shell.mjs');
  const source =
    'data:text/html,' +
    encodeURIComponent(`<body style="margin:0"><canvas style="width:100%;height:100%"></canvas><script>
 const canvas=document.querySelector('canvas'),g=canvas.getContext('2d');
 function fill(color){g.fillStyle=color;g.fillRect(0,0,canvas.width,canvas.height)}
 fill('navy');canvas.addEventListener('pointerdown',()=>{fill('orange');canvas.dataset.tapped='true'});
 </script></body>`);
  const item = { type: 'generative', title: 'Tap to change', source };
  const report = await audit([item], { mobile: true, dpr: 1, settle: 900, interval: 350, deadline: 17000 });
  assert.deepEqual(report.repeatedMotion, []);
  assert(report.rows.every((row) => row.result === 'inspect-still-or-interactive'));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 384, height: 800 },
      offline: true,
    });
    await page.setContent(await shell());
    await page.evaluate((items) => window.loadPlaylist({ items }), [item, samples.items[1]]);
    const canvas = page.frameLocator('iframe[title="Tap to change"]').locator('canvas');
    const pixel = () => canvas.evaluate((c) => Array.from(c.getContext('2d').getImageData(0, 0, 1, 1).data));
    assert.deepEqual(await pixel(), [0, 0, 128, 255]);
    await canvas.tap();
    // A mobile tap can return before the child frame dispatches pointerdown.
    await page.frameLocator('iframe[title="Tap to change"]').locator('canvas[data-tapped]').waitFor({
      timeout: 3000,
    });
    assert.deepEqual(await pixel(), [255, 165, 0, 255]);
    await page.getByRole('button', { name: 'Next', exact: true }).tap();
    await page.locator('.stage[data-status="image-loaded"] img').waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
  } finally {
    await browser.close();
  }
});
