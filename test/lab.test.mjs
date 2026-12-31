import { chromium } from 'playwright';
import { shell } from '../lab/shell.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
test('touch diagnostics report omits private data and makes no live claim', async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const page = await b.newPage({
      viewport: { width: 360, height: 720 },
      hasTouch: true,
      isMobile: true,
      offline: true,
    });
    page.setDefaultTimeout(12000);
    await page.setContent(await shell());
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
    await tap('Try six examples');
    await tap('Next');
    await page.getByText('Eccentric circles').waitFor();
  } finally {
    await b.close();
  }
});
