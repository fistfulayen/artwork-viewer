import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { frameSource, withFrameStorage } from '../dist/frame.js';

const prefix = 'data:text/html;base64,';
const uri = (html) => prefix + Buffer.from(html).toString('base64');

test('an unrecognized inline document never receives an adapter, even at the exact edition length', async () => {
  const input = uri('<html><head></head>'.padEnd(18351));
  assert.equal(input.length, 24490);
  for (const source of [input, uri('<head>'), 'https://example.org/'])
    assert.equal(await frameSource(source), source);
});

test('frame storage preserves original code, supports a pagehide write and is private to one mount', async (t) => {
  const browser = await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN });
  t.after(() => browser.close());
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await p.goto('https://host.test/');
  await p.evaluate(() => localStorage.setItem('test', 'parent'));
  const original = '<script>addEventListener("pagehide",()=>localStorage.setItem("grid","saved"))</script>';
  const adapted = withFrameStorage(uri('<html><head>' + original + '</head></html>'));
  assert(Buffer.from(adapted.slice(prefix.length), 'base64').toString().includes(original));
  for (let n = 0; n < 2; n++) {
    await p.evaluate((src) => {
      const f = document.createElement('iframe');
      f.sandbox = 'allow-scripts';
      f.src = src;
      document.body.appendChild(f);
    }, adapted);
    const el = await p.locator('iframe').elementHandle();
    const f = await el.contentFrame();
    await f.waitForURL(adapted);
    assert.deepEqual(
      await f.evaluate(() => {
        let denied = false;
        try {
          parent.localStorage.getItem('test');
        } catch {
          denied = true;
        }
        const initial = localStorage.length;
        localStorage.setItem('test', 7);
        const value = localStorage.getItem('test');
        localStorage.removeItem('test');
        dispatchEvent(new PageTransitionEvent('pagehide'));
        let quota;
        try {
          localStorage.setItem('overflow', 'x'.repeat(524289));
        } catch (e) {
          quota = e.name;
        }
        return [
          denied,
          initial,
          value,
          localStorage.key(0),
          localStorage.getItem('grid'),
          quota,
          localStorage.length,
        ];
      }),
      [true, 0, '7', 'grid', 'saved', 'QuotaExceededError', 1],
    );
    await el.evaluate((el) => el.remove());
  }
  assert.equal(await p.evaluate(() => localStorage.getItem('test')), 'parent');
  assert.deepEqual(errors, []);
});

test('only pinned Art Blocks endpoints request a credential-free, integrity-checked program', async (t) => {
  const source = 'https://generator.artblocks.io/1/0x059edd72cd353df5106d2b9cc5ab83a52287ac3a/2000399';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (uri, options) => {
    requests.push({ uri, options });
    throw new TypeError('integrity mismatch');
  });
  for (const uri of [source + '?foo', source + '#title', source.replace('399', '398')])
    assert.equal(await frameSource(uri), uri);
  assert.equal(requests.length, 0);
  assert.deepEqual(await Promise.all([frameSource(source), frameSource(source)]), [source, source]);
  assert.equal(requests.length, 1);
  const [{ uri, options }] = requests;
  assert.equal(uri, source);
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.match(options.integrity, /^sha256-[a-zA-Z0-9+/]{43}=$/);
  assert.equal(await frameSource(source), source);
  assert.equal(requests.length, 2);
});
