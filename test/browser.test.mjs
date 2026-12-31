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
    settle: 300,
    interval: 300,
    deadline: 3000,
    allowGestures: true,
    profile: { items: { 0: { mode: 'interactive', gesture: { type: 'tap', targetId: 'missing' } } } },
  });
  assert.equal(report.dpr, 1);
  assert.equal(report.rows[0].result, 'failed');
  assert(report.rows[0].issues.includes('deadline'));
  assert.equal(report.rows[0].interruptedAt, 'gesture');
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
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 384, height: 800 },
      offline: true,
    });
    await page.setContent(await shell({ automation: true }));
    await page.evaluate((items) => window.loadPlaylist({ items }), [item, samples.items[1]]);
    const canvas = page.frameLocator('iframe[title="Tap to change"]').locator('canvas');
    const pixel = () => canvas.evaluate((c) => Array.from(c.getContext('2d').getImageData(0, 0, 1, 1).data));
    assert.deepEqual(await pixel(), [0, 0, 128, 255]);
    // Reading the backing buffer can succeed before Chromium has swapped
    // the previous iframe out of its touch hit-test tree. Wait for a paint
    // of the new surface before sending the single real tap.
    await page.locator('.stage[data-status="frame-loaded"] iframe[title="Tap to change"]').waitFor();
    const { default: sharp } = await import('sharp');
    const painted = await sharp(await canvas.screenshot())
      .resize(1, 1)
      .removeAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual([...painted], [0, 0, 128]);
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

test('the Chromium sandbox is mandatory in every audit mode', async () => {
  const { launchOptions } = await import('../lab/runner.mjs');
  for (const hardware of [true, false])
    for (const headed of [true, false]) {
      const options = launchOptions('chromium', { hardware, headed });
      assert.equal(options.chromiumSandbox, true);
      assert(!options.args.includes('--no-sandbox'));
      assert(!options.args.includes('--enable-unsafe-swiftshader'));
    }
});

test('a poster never qualifies as the original or stops its deadline', async () => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
      import {createRoot} from 'react-dom/client';
      import {OnChainArtworkViewer} from './src/viewer';
      const root = createRoot(document.querySelector('main'));
      window.show = (name, policy) => {
        window.signals = [];
        root.render(<OnChainArtworkViewer
          media={{type:'image',uri:'https://demo.invalid/'+name,poster:'https://demo.invalid/preview'}}
          progressiveImagePoster posterPolicy={policy} stallTimeoutMs={1500}
          onEvidence={e=>signals.push(e)} onReady={()=>signals.push('ready')}
          onTerminalError={()=>signals.push('failed')}/>);
      }
    `,
    },
    bundle: true,
    write: false,
    jsx: 'automatic',
  });
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(7500);
    const requests = [];
    let release;
    const delayed = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/*', async (route) => {
      const path = new URL(route.request().url()).pathname;
      requests.push(path);
      if (path === '/stall') return;
      if (path === '/delayed') await delayed;
      await route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>',
      });
    });
    await page.setContent('<main></main>');
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.evaluate(() => show('direct'));
    await page.waitForFunction(() => signals.includes('ready'));
    assert.deepEqual(requests, ['/direct']);
    await page.evaluate(() => show('delayed', 'allow'));
    await page.waitForFunction(() => signals.includes('poster-loaded'));
    assert.deepEqual(await page.evaluate(() => signals), ['poster-loaded']);
    release();
    await page.waitForFunction(() => signals.includes('ready'));
    assert.deepEqual(await page.evaluate(() => signals), ['poster-loaded', 'image-loaded', 'ready']);
    await page.evaluate(() => show('stall', 'allow'));
    await page.waitForFunction(() => signals.includes('failed'));
    assert.deepEqual(await page.evaluate(() => signals), ['poster-loaded', 'failed']);
    assert(await page.getByRole('button', { name: 'Retry original' }).isVisible());
    assert.equal(await page.locator('img').count(), 0);
  } finally {
    await browser.close();
  }
});

test('only the current opaque frame can signal readiness', async () => {
  const { chromium } = await import('playwright');
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: 'tsx',
      contents: `
      import {createRoot} from 'react-dom/client';
      import {OnChainArtworkViewer} from './src/viewer';
      const root = createRoot(document.querySelector('main'));
      window.signals = [];
      window.show = (tokenId) => root.render(<OnChainArtworkViewer
        media={{type:'generative',uri:'data:text/html,<canvas></canvas>'}}
        identity={{tokenId}}
        transport={{frameHandshake:()=>({ready:'paint',request:'check'})}}
        onEvidence={e=>signals.push(e)} onReady={()=>signals.push('ready')}/>);
    `,
    },
    bundle: true,
    write: false,
    jsx: 'automatic',
  });
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(7500);
    await page.setContent('<main></main>');
    await page.addScriptTag({ content: outputFiles[0].text });
    await page.evaluate(() => show('1'));
    const canvas = page.frameLocator('iframe').locator('canvas');
    await canvas.waitFor();
    await page.evaluate(() => {
      window.oldFrame = document.querySelector('iframe').contentWindow;
      show('2');
    });
    await page.locator('[data-token-id="2"] iframe').waitFor();
    assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts allow-pointer-lock');
    await canvas.waitFor();
    await page.evaluate(() => {
      const current = document.querySelector('iframe').contentWindow;
      for (const [source, origin] of [
        [window.oldFrame, 'null'],
        [window, 'null'],
        [current, 'https://other.invalid'],
      ]) {
        dispatchEvent(new MessageEvent('message', { source, origin, data: { type: 'paint' } }));
      }
    });
    assert.deepEqual(await page.evaluate(() => signals), []);
    await canvas.evaluate(() => {
      parent.postMessage({ type: 'paint' }, '*');
      parent.postMessage({ type: 'paint' }, '*');
    });
    await page.waitForFunction(() => signals.includes('ready'));
    assert.deepEqual(await page.evaluate(() => signals), ['frame-signalled', 'ready']);
  } finally {
    await browser.close();
  }
});

test('audit distinguishes off-list redirects from approved transports', async () => {
  const { unapprovedRedirect } = await import('../lab/runner.mjs');
  const allowed = new Set(['https://art.example']);
  const check = (url, redirected = true) =>
    unapprovedRedirect({ url: () => url, redirectedFrom: () => redirected }, allowed);
  assert(!check('https://art.example/edition'));
  assert(!check('https://other.example/edition', false));
  assert(check('https://other.example/edition'));
  assert(check('http://art.example/edition'));
});

test('a missing gesture target leaves enough time to inspect the next work', async () => {
  const report = await audit(samples.items.slice(0, 2), {
    phases: ['sequence'],
    settle: 300,
    interval: 300,
    deadline: 17000,
    allowGestures: true,
    profile: { items: { 0: { mode: 'interactive', gesture: { type: 'click', targetId: 'missing' } } } },
  });
  const [unresponsive, next] = report.rows;
  assert.equal(unresponsive.result, 'inconclusive');
  assert.deepEqual(unresponsive.issues, ['gesture-undelivered']);
  assert.equal(unresponsive.gesture, undefined);
  assert.equal(unresponsive.advanced, true);
  assert.equal(next.result, 'image-loaded');
});
