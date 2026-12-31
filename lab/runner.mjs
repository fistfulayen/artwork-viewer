import { chromium, webkit } from 'playwright';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { shell } from './shell.mjs';

const digest = (value) => createHash('sha256').update(value).digest('hex');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// A direct image or video belongs to the lab's main frame. Only navigations
// away from the trusted shell need to be confined to child frames.
export function allowedRequest(request, mainFrame, allowed) {
  const url = new URL(request.url());
  return (
    url.protocol === 'https:' &&
    allowed.has(url.origin) &&
    (!request.isNavigationRequest() || request.frame() !== mainFrame)
  );
}
// A canvas may simply be drawing numbered bitmaps. Keep only a boolean in
// the report. A sprite or texture collection also warrants a human check.
export function sequenceDetector() {
  const groups = new Map();
  return (url) => {
    const { origin, pathname } = new URL(url);
    if (pathname.length > 2048) return false;
    const match = /^(.*?\D)(\d{2,12})\.(webp|jpe?g|png|avif)$/i.exec(pathname);
    if (!match) return false;
    const [, stem, number, ext] = match;
    const key = origin + stem + '.' + ext.toLowerCase();
    if (!groups.has(key)) {
      if (groups.size >= 64) return false;
      groups.set(key, new Set());
    }
    const ids = groups.get(key);
    if (ids.size >= 512) return false;
    const n = Number(number);
    if (!Number.isSafeInteger(n)) return false;
    ids.add(n);
    for (let start = n - 5; start <= n; start++) {
      if (Array.from({ length: 6 }, (_, i) => start + i).every((id) => ids.has(id))) return true;
    }
    return false;
  };
}
const fatal = new Set([
  'runtime-error',
  'context-lost',
  'shader-error',
  'http-error',
  'navigation-failed',
  'deadline',
  'viewer-error',
  'transport-stuck',
  'wrong-source',
  'crash',
  'framing-denied',
]);
export function outcome(row) {
  if (row.issues.some((x) => fatal.has(x))) return 'failed';
  if (row.issues.length) return 'inconclusive';
  if (row.numberedImages) return 'inspect-image-sequence';
  if (row.recorded) return row.type === 'video' ? 'recorded-media' : 'inspect-embedded-media';
  if (row.type === 'image') return 'image-loaded';
  if (!row.surface || row.changes.length !== 2) return 'inconclusive';
  if (row.changes.every((n) => n > 150)) return 'motion-observed';
  return 'inspect-still-or-interactive';
}

// Run precisely the same React player as the interactive lab. Measure the media
// box only, excluding page transitions, transport controls and status labels.
export async function audit(tracks, options = {}) {
  const {
    origin = 'https://viewer.invalid/',
    mobile = false,
    dpr = mobile ? 2.625 : 1,
    engine = 'chromium',
    origins = [],
    settle = 2300,
    interval = 1800,
    deadline = 35000,
    phases = ['cold', 'sequence'],
    onResult = () => {},
  } = options;
  if (!Number.isFinite(dpr) || dpr < 1 || dpr > 4) throw Error('Expected a device pixel ratio from 1 to 4');
  const html = await shell();
  const viewport = mobile ? { width: 384, height: 800 } : { width: 1160, height: 820 };
  const allowed = new Set(origins);
  const browser = await { chromium, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.CHROME_BIN,
          args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
        }
      : {},
  );
  const rows = [];
  async function session(batch, phase, offset) {
    const ctx = await browser.newContext({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: dpr,
      acceptDownloads: false,
      permissions: [],
      ...(mobile && engine === 'chromium'
        ? {
            userAgent:
              'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
          }
        : {}),
    });
    // The top page is ours, and each untrusted document has an opaque origin.
    // Playwright's serviceWorkers=block injects an init script that itself
    // throws in an opaque HTTPS frame. Use a fresh context and the browser's
    // sandbox, with network policy enforced outside the document.
    const page = await ctx.newPage();
    page.setDefaultTimeout(deadline);
    let current = null;
    const requests = new WeakMap();
    const sequences = new WeakMap();
    const queue = batch.map((track, i) => ({
      index: offset + i,
      phase,
      type: track.type,
      sourceHash: digest(track.source),
      issues: [],
      changes: [],
      recorded: track.type === 'video' || /^data:image\/(?:gif|apng)[;,]/i.test(track.source),
    }));
    const note = (issue, row = current) => {
      if (row && !row.issues.includes(issue)) row.issues.push(issue);
    };
    page.on('crash', () => note('crash'));
    page.on('pageerror', () => note('runtime-error'));
    page.on('console', (message) => {
      const text = message.text();
      if (/context lost|CONTEXT_LOST_WEBGL/i.test(text)) note('context-lost');
      if (/shader.*(fail|error)|no valid shader program|failed to compile/i.test(text)) note('shader-error');
      if (/refused to (frame|display)|frame-ancestors|x-frame-options/i.test(text)) note('framing-denied');
      if (/webgpu.*(unavailable|not available|not supported)/i.test(text)) note('webgpu-unavailable');
    });
    page.on('request', (req) => requests.set(req, current));
    page.on('requestfailed', (req) => {
      const row = requests.get(req);
      if (!row || row !== current || req.failure()?.errorText === 'net::ERR_ABORTED') return;
      note(req.isNavigationRequest() ? 'navigation-failed' : 'resource-failed', row);
    });
    page.on('response', (resp) => {
      const req = resp.request(),
        row = requests.get(req);
      if (!row || current !== row) return;
      if (req.resourceType() === 'image' && resp.ok()) {
        if (!sequences.has(row)) sequences.set(row, sequenceDetector());
        if (sequences.get(row)(req.url())) row.numberedImages = true;
      }
      if (req.isNavigationRequest()) row.http = resp.status();
      if (resp.status() >= 400) note(req.isNavigationRequest() ? 'http-error' : 'resource-failed', row);
      const mime = resp.headers()['content-type'] || '';
      if (/^video\/|^image\/(?:gif|apng)/i.test(mime)) row.recorded = true;
    });
    await ctx.routeWebSocket('**/*', (ws) => {
      note('websocket-blocked');
      ws.close();
    });
    await ctx.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (u.href === origin && route.request().frame() === page.mainFrame())
        return route.fulfill({ contentType: 'text/html', body: html });
      if (allowedRequest(route.request(), page.mainFrame(), allowed)) return route.continue();
      note('origin-blocked');
      return route.abort('blockedbyclient');
    });
    try {
      await page.goto(origin);
      // WebKit needs the intercepted shell navigation to finish first.
      // Request routing is already active. No user source has been mounted.
      if (!allowed.size) await ctx.setOffline(true);
      await page.waitForFunction(() => typeof window.loadPlaylist === 'function');
      await page.evaluate(() => (document.querySelector('.stage').style.cursor = 'none'));
      const stage = page.locator('.stage');
      const initialEpoch = Number(await stage.getAttribute('data-epoch'));
      for (let i = 0; i < batch.length; i++) {
        const track = batch[i],
          start = Date.now();
        const epoch = initialEpoch + i + 1;
        const row = queue[i];
        current = row;
        let timer,
          expired = false,
          advanced = false;
        const watchdog = new Promise((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(Error('deadline'));
          }, deadline);
        });
        let step = 'load';
        async function inspect() {
          if (i === 0)
            await page.evaluate(({ items, budget }) => window.loadPlaylist({ items }, budget), {
              items: batch,
              budget: deadline,
            });
          await page.waitForFunction(
            ({ i, epoch }) => {
              const s = document.querySelector('.stage');
              return (
                Number(s.dataset.index) === i &&
                Number(s.dataset.epoch) === epoch &&
                s.dataset.status !== 'loading'
              );
            },
            { i, epoch },
          );
          step = 'inspect';
          row.loadMs = Date.now() - start;
          row.signal = await stage.getAttribute('data-status');
          if (row.signal === 'failed') {
            note('viewer-error');
            return;
          }
          const media = stage
            .locator({ generative: 'iframe', image: 'img', video: 'video' }[track.type])
            .first();
          const src = await media.getAttribute('src');
          row.transportHash = digest(src);
          const expected = await page.evaluate((source) => window.resolveArtworkUrl(source), track.source);
          if (src !== expected) note('wrong-source');
          await wait(settle);
          if (track.type === 'generative') {
            const frame = await (await media.elementHandle()).contentFrame();
            if (!frame || frame.url().startsWith('chrome-error:')) {
              note('navigation-failed');
              return;
            }
            const info = await frame.evaluate(() => ({
              surface: document.querySelectorAll('canvas,svg').length,
              recorded:
                !!document.querySelector('video') ||
                [...document.querySelectorAll('image,img,source')].some((el) =>
                  /^(?:data:(?:image\/(?:gif|apng)|video\/))|\.(gif|apng|mp4|webm)([?#]|$)/i.test(
                    el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('xlink:href') || '',
                  ),
                ),
            }));
            row.surface = info.surface;
            row.recorded ||= info.recorded;
          }
          if (track.type === 'image' || row.recorded) return;
          const box = await media.boundingBox();
          if (!box || !box.width || !box.height) {
            note('no-surface');
            return;
          }
          step = 'sample';
          let last;
          for (let j = 0; j < 3; j++) {
            const raw = await sharp(await page.screenshot({ clip: box, scale: 'css' }))
              .resize(144, 144)
              .removeAlpha()
              .raw()
              .toBuffer();
            if (last) row.changes.push(raw.reduce((n, x, k) => n + Number(Math.abs(x - last[k]) > 5), 0));
            last = raw;
            if (j < 2) await wait(interval);
          }
        }
        try {
          await Promise.race([inspect(), watchdog]);
        } catch (error) {
          row.interruptedAt = step;
          note(expired || error?.name === 'TimeoutError' ? 'deadline' : 'inspection-error');
        } finally {
          clearTimeout(timer);
        }
        current = null;
        if (phase === 'sequence') {
          try {
            if (i + 1 < batch.length) current = queue[i + 1];
            const next = page.getByRole('button', { name: 'Next', exact: true });
            if (mobile) await next.tap({ timeout: 8000 });
            else await next.click({ timeout: 8000 });
            await page.waitForFunction(
              (old) => Number(document.querySelector('.stage').dataset.epoch) > old,
              epoch,
              { timeout: 6000 },
            );
            advanced = true;
          } catch {
            note('transport-stuck', row);
          }
          row.advanced = advanced;
        }
        row.durationMs = Date.now() - start;
        row.result = outcome(row);
        rows.push(row);
        onResult(row);
        if (expired || (phase === 'sequence' && !advanced)) {
          for (let k = i + 1; k < batch.length; k++) {
            const skipped = { phase, index: offset + k, result: 'not-run', issues: ['sequence-interrupted'] };
            rows.push(skipped);
            onResult(skipped);
          }
          break;
        }
      }
    } finally {
      await ctx.close().catch(() => {});
    }
  }
  try {
    if (phases.includes('cold'))
      for (let i = 0; i < tracks.length; i++) await session([tracks[i]], 'cold', i);
    if (phases.includes('sequence')) await session(tracks, 'sequence', 0);
    return {
      engine,
      version: browser.version(),
      viewport,
      dpr,
      mobile,
      checkedAt: new Date().toISOString(),
      rows,
      repeatedMotion: tracks.flatMap((_, i) => {
        const records = rows.filter((r) => r.index === i);
        return records.length === 2 &&
          records.every((r) => r.result === 'motion-observed') &&
          records[1].advanced
          ? [i]
          : [];
      }),
    };
  } finally {
    await browser.close();
  }
}
