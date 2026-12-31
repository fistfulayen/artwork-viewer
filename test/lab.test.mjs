import { chromium } from 'playwright';
import { shell } from '../lab/shell.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
test('touch diagnostics report omits private data and makes no live claim', async () => {
  const b = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await b.newPage({
      viewport: { width: 360, height: 720 },
      hasTouch: true,
      isMobile: true,
      offline: true,
    });
    page.setDefaultTimeout(12000);
    await page.setContent(await shell({ automation: true }));
    await page.evaluate(() =>
      window.loadPlaylist({
        source: 'data:text/html,<canvas></canvas>',
        type: 'generative',
        title: 'private-example',
      }),
    );
    await page.getByText('Frame only', { exact: true }).waitFor();
    const tap = (name) => page.getByRole('button', { name, exact: true }).tap();
    await tap('Diagnostics');
    const dialog = page.getByRole('dialog');
    assert(await dialog.isVisible());
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download diagnostics/ }).tap(),
    ]);
    const { readFile } = await import('node:fs/promises');
    const raw = await readFile(await download.path(), 'utf8');
    assert(!/private-example|data:text|canvas>|https:/.test(raw));
    assert.equal(JSON.parse(raw).status, 'frame-loaded');
    await tap('Close');
    await tap('Open artwork +');
    await tap('Run six test cases');
    await tap('Next');
    await page.getByText('Eccentric circles').waitFor();
  } finally {
    await b.close();
  }
});

test('public lab excludes automation globals and plays both originals', async () => {
  const b = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await b.newPage({ offline: true });
    page.setDefaultTimeout(7500);
    await page.setContent(await shell());
    await page.frameLocator('iframe').locator('canvas').waitFor();
    assert(await page.evaluate(() => !('loadPlaylist' in window || 'resolveArtworkUrl' in window)));
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.locator('.stage[data-status="image-loaded"] img').waitFor();
    await page.keyboard.press('ArrowLeft');
    await page.frameLocator('iframe').locator('canvas').waitFor();
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await page.locator('.stage').getAttribute('data-index'), '0');
    await page.keyboard.press('ArrowRight');
    await page.locator('.stage[data-status="image-loaded"] img').waitFor();
    await page.keyboard.press('ArrowLeft');
    await page.frameLocator('iframe').locator('canvas').waitFor();
  } finally {
    await b.close();
  }
});

test('only an explicitly approved shell origin can host its own relay', async () => {
  const b = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  try {
    const page = await b.newPage();
    const origin = 'https://gallery.invalid';
    const html = await shell({ automation: true });
    const item = { type: 'generative', source: origin + '/render/1' };
    await page.route('**/*', (route) => {
      const url = route.request().url();
      if (url === origin + '/lab') return route.fulfill({ contentType: 'text/html', body: html });
      if (url === item.source) return route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' });
      return route.abort();
    });
    await page.goto(origin + '/lab');
    await page.waitForFunction(() => typeof window.loadPlaylist === 'function');
    const load = (input, approved) =>
      page.evaluate(({ input, approved }) => window.loadPlaylist(input, 3000, approved), { input, approved });
    await assert.rejects(load(item), /Local addresses/);
    await assert.rejects(load(item, 'https://different.invalid'), /Local addresses/);
    await assert.rejects(load({ ...item, source: 'https://127.0.0.1/image' }, origin), /Local addresses/);
    await load(item, origin);
    const frame = page.locator('iframe[src="' + item.source + '"]');
    await frame.contentFrame().locator('canvas').waitFor({ timeout: 4000 });
    assert.equal(await frame.getAttribute('sandbox'), 'allow-scripts allow-pointer-lock');
  } finally {
    await b.close();
  }
});
