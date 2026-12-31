import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { readPlaylist } from '../dist/playlist.js';
import { samples } from '../lab/demo.mjs';

test('standalone gallery and agent CLI work outside the checkout on desktop and touch', async (t) => {
  execFileSync(process.execPath, ['gallery/build.mjs']);
  const dir = await mkdtemp(join(tmpdir(), 'wallet-gallery-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cli = join(process.cwd(), 'site/gallery.mjs');
  const run = (args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ALCHEMY_API_KEY: 'synthetic-secret' },
    });
  await writeFile(join(dir, 'examples.json'), JSON.stringify(samples));
  const args = ['--playlist', 'examples.json', '--out', 'set.html'];
  assert.equal(run(args).status, 0);
  assert.equal(run(args).status, 2);
  if (process.platform !== 'win32') assert.equal((await stat(join(dir, 'set.html'))).mode & 0o077, 0);
  const title = 'A </script> & $& <b> B';
  await writeFile(join(dir, 'mix.json'), JSON.stringify({ ...samples.items[0], title, artist: 'Artist' }));
  assert.equal(run(['--playlist', 'mix.json', '--title', title, '--out', 'solo.html']).status, 0);
  assert(!(await readFile(join(dir, 'solo.html'), 'utf8')).includes('synthetic-secret'));
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  t.after(() => browser.close());
  for (const mobile of [false, true]) {
    const p = await browser.newPage({
      viewport: mobile ? { width: 360, height: 740 } : { width: 1280, height: 800 },
      isMobile: mobile,
      hasTouch: mobile,
    });
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', () => errors.push('browser'));
    await p.route(/^https?:/, (r) => {
      errors.push('network');
      return r.abort();
    });
    const press = (label) => p.getByRole('button', { name: label, exact: true })[mobile ? 'tap' : 'click']();
    await p.goto(pathToFileURL(join(dir, 'set.html')).href);
    await p.getByText('Phase drift').waitFor();
    assert.equal(await p.locator('iframe,img,video').count(), 0);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.getByRole('searchbox').fill('eccentric');
    assert.equal(await p.locator('.row').count(), 1);
    await press('Add to mix: Eccentric circles');
    await p.getByRole('searchbox').fill('');
    await press('Add to mix: Phase drift');
    await press('My mix · 2');
    const downloaded = p.waitForEvent('download');
    await press('Playback Lab playlist ↓');
    const json = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
    assert.deepEqual(
      readPlaylist(json).map((t) => t.title),
      ['Eccentric circles', 'Phase drift'],
    );
    const saved = p.waitForEvent('download');
    await press('Save gallery ↓');
    const destination = join(dir, 'saved-' + mobile + '.html');
    await (await saved).saveAs(destination);
    const copy = await browser.newPage();
    await copy.goto(pathToFileURL(destination).href);
    await copy.getByText('Eccentric circles').waitFor({ timeout: 4000 });
    assert.deepEqual(await copy.locator('.row strong').allInnerTexts(), ['Eccentric circles', 'Phase drift']);
    assert(!(await readFile(destination, 'utf8')).includes('Minute hand'));
    await copy.close();
    await press('▶ Play 2');
    await p.locator('img').waitFor();
    await press('Next');
    const frame = p.locator('iframe');
    await frame.contentFrame().locator('canvas').waitFor();
    assert(!(await frame.getAttribute('sandbox')).includes('allow-same-origin'));
    await p.keyboard.press('ArrowLeft');
    await p.locator('img').waitFor();
    assert.equal(await frame.count(), 0);
    await press('← List');
    await press('Shuffle');
    await p.getByRole('button', { name: 'Next' }).waitFor();
    await p.goto(pathToFileURL(join(dir, 'solo.html')).href);
    assert.equal(await p.locator('h1').innerText(), title);
    assert.equal(await p.locator('.row strong').innerText(), title);
    await press('▶ Play 1');
    await p.locator('footer small').filter({ hasText: 'Frame only' }).waitFor();
    await p.keyboard.press('ArrowRight');
    assert.match(await p.locator('footer small').innerText(), /Frame only/);
    assert.deepEqual(errors, []);
    await p.close();
  }
});
