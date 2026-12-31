import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, webkit } from 'playwright';
import { createHash } from 'node:crypto';
import { inspectGraphics, webgpuIssue } from './metal.mjs';
import { observationPlans } from './profiles.mjs';
import { observe, evidence } from './observations.mjs';
import { sampleArtwork } from './sampling.mjs';
import { shell } from './shell.mjs';

const digest = (value) => createHash('sha256').update(value).digest('hex');

// The CLI executes third-party code. If a browser cannot start sandboxed,
// report setup failure instead of retrying with weakened launch options.
export function launchOptions(engine, { hardware = false, headed = false } = {}) {
  if (engine === 'webkit') return { headless: !headed };
  if (engine !== 'chromium') throw Error('Unsupported browser');
  return {
    executablePath: process.env.CHROME_BIN,
    headless: !(hardware || headed),
    chromiumSandbox: true,
    args: hardware ? ['--disable-software-rasterizer'] : ['--disable-dev-shm-usage'],
  };
}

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
// Browser routing does not intercept every redirect. Flag an unreviewed
// destination even when the network layer has already followed it.
export function unapprovedRedirect(request, allowed) {
  if (!request.redirectedFrom()) return false;
  const url = new URL(request.url());
  return url.protocol !== 'https:' || !allowed.has(url.origin);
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
  if (!row.surface || row.changes.length !== (row.samples ?? 3) - 1) return 'inconclusive';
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
    requireMetal = false,
    requireHardware = false,
    headed = false,
    cycles = 1,
    phases = ['cold', 'sequence'],
    onResult = () => {},
  } = options;
  if (!Number.isFinite(dpr) || dpr < 1 || dpr > 4) throw Error('Expected a device pixel ratio from 1 to 4');
  const hardware = requireHardware || requireMetal;
  if (requireMetal && (process.platform !== 'darwin' || engine !== 'chromium' || mobile))
    throw Error('Metal verification requires desktop Chromium on macOS.');
  if (hardware && (engine !== 'chromium' || mobile))
    throw Error('Hardware verification requires desktop Chromium.');
  if (!tracks.length) throw Error('Empty playlist');
  const plans = observationPlans(tracks.length, options);
  const started = Date.now(),
    transitions = [];
  let graphicsBefore;
  const html = await shell({ automation: true });
  const viewport = mobile ? { width: 384, height: 800 } : { width: 1160, height: 820 };
  const allowed = new Set(origins);
  const browser = await (engine === 'chromium' ? chromium : webkit).launch(
    launchOptions(engine, { hardware, headed }),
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
              'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' +
              browser.version() +
              ' Mobile Safari/537.36',
          }
        : {}),
    });
    // The top page is ours, and each untrusted document has an opaque origin.
    // Playwright's serviceWorkers=block injects an init script that itself
    // throws in an opaque HTTPS frame. Use a fresh context and the browser's
    // sandbox, with network policy enforced outside the document.
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      if (window !== window.top)
        document.addEventListener('webglcontextlost', () => console.debug('CONTEXT_LOST_WEBGL'), true);
    });
    page.setDefaultTimeout(Math.max(...plans.map((p) => p.deadline)));
    const repeats = phase === 'sequence' ? cycles : 1;
    let current = null;
    const requests = new WeakMap();
    const audioContexts = new Map();
    if (engine === 'chromium' && options.allowAudio) {
      const session = await ctx.newCDPSession(page);
      session.on('WebAudio.contextCreated', ({ context }) =>
        audioContexts.set(context.contextId, { owner: current, state: context.contextState }),
      );
      session.on('WebAudio.contextChanged', ({ context }) => {
        const entry = audioContexts.get(context.contextId);
        if (entry) entry.state = context.contextState;
      });
      session.on('WebAudio.contextWillBeDestroyed', ({ contextId }) => audioContexts.delete(contextId));
      await session.send('WebAudio.enable').catch(() => {});
    }
    const sequences = new WeakMap();
    const queue = Array.from({ length: batch.length * repeats }, (_, slot) => {
      const i = slot % batch.length,
        track = batch[i],
        plan = plans[offset + i];
      return {
        cycle: phase === 'cold' ? 0 : Math.floor(slot / batch.length) + 1,
        profile: plan.mode,
        samples: plan.samples,
        diagnostics: [],
        timing: { settle: plan.settle, interval: plan.interval, deadline: plan.deadline },
        index: offset + i,
        phase,
        type: track.type,
        sourceHash: digest(track.source),
        issues: [],
        changes: [],
        recorded: track.type === 'video' || /^data:image\/(?:gif|apng)[;,]/i.test(track.source),
      };
    });
    const note = (issue, row = current) => {
      if (row && !row.issues.includes(issue)) row.issues.push(issue);
    };
    page.on('crash', () => note('crash'));
    const attribution = observe(page, ctx, transitions, note);
    page.on('request', (req) => requests.set(req, attribution.request(req)));
    page.on('requestfailed', (req) => {
      const row = requests.get(req);
      if (!row || row !== current || req.failure()?.errorText === 'net::ERR_ABORTED') return;
      note(req.isNavigationRequest() ? 'navigation-failed' : 'resource-failed', row);
    });
    page.on('response', (resp) => {
      const req = resp.request(),
        row = requests.get(req);
      if (!row || current !== row) return;
      if (unapprovedRedirect(req, allowed)) note('redirect-unapproved', row);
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
      note('origin-blocked', requests.get(route.request()) || current);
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
      const budget = Math.max(...plans.map((p) => p.deadline));
      const initialEpoch = Number(await stage.getAttribute('data-epoch'));
      for (let slot = 0; slot < queue.length; slot++) {
        const i = slot % batch.length,
          plan = plans[offset + i],
          { settle, interval, deadline, samples } = plan;
        const track = batch[i],
          itemStarted = Date.now();
        const epoch = initialEpoch + slot + 1;
        const row = queue[slot];
        attribution.begin(row);
        let outgoing, frame;
        current = row;
        let timer,
          expired = false,
          advanced = false;
        const controller = new AbortController();
        const delay = (ms) => sleep(ms, undefined, { signal: controller.signal });
        const watchdog = new Promise((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(Error('deadline'));
          }, deadline);
        });
        let step = 'load';
        async function inspect() {
          if (slot === 0)
            await page.evaluate(({ items, budget }) => window.loadPlaylist({ items }, budget), {
              items: batch,
              budget,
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
          row.loadMs = Date.now() - itemStarted;
          row.signal = await stage.getAttribute('data-status');
          if (row.signal === 'failed') {
            note('viewer-error');
            return;
          }
          const media = stage
            .locator({ generative: 'iframe', image: 'img', video: 'video' }[track.type])
            .first();
          outgoing = await media.elementHandle();
          const src = await media.getAttribute('src');
          row.transportHash = digest(src);
          const expected = await page.evaluate((source) => window.resolveArtworkUrl(source), track.source);
          if (src !== expected) note('wrong-source');
          await delay(settle);
          if (track.type === 'generative') {
            frame = await outgoing.contentFrame();
            if (!frame || frame.url().startsWith('chrome-error:')) {
              note('navigation-failed');
              return;
            }
            if (plan.gesture) {
              step = 'gesture';
              const { type, x, y, targetId } = plan.gesture;
              const target = targetId ? frame.locator('#' + targetId) : media;
              const bounds = await media.boundingBox();
              if (!bounds || expired) throw Error('No gesture surface');
              const position = targetId ? undefined : { x: bounds.width * x, y: bounds.height * y };
              if (type === 'tap') await target.tap({ position, timeout: 4000 });
              else if (type === 'move') await target.hover({ position, timeout: 4000 });
              else await target.click({ position, timeout: 4000 });
              row.gesture = type;
              await delay(plan.mode === 'audio' ? 2000 : 350);
              if (plan.mode === 'audio')
                row.audio = (await frame.evaluate(() =>
                  [...document.querySelectorAll('audio,video')].some(
                    (m) => !m.paused && !m.muted && m.currentTime > 0,
                  ),
                ))
                  ? 'media-playing'
                  : 'gesture-sent';
            }
            if (
              plan.mode === 'audio' &&
              plan.gesture &&
              [...audioContexts.values()].some((e) => e.owner === row && e.state === 'running')
            )
              row.audio = 'context-running';
            const info = await frame.evaluate(() => ({
              webgpuExposed: !!navigator.gpu,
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
            row.webgpuExposed = info.webgpuExposed;
            if (plan.webgpu) {
              const issue = webgpuIssue(info.webgpuExposed, graphicsBefore);
              if (issue) note(issue, row);
            }
            row.recorded ||= info.recorded;
          }
          if (track.type === 'image' || row.recorded) return;
          const box = await media.boundingBox();
          if (!box || !box.width || !box.height) {
            note('no-surface');
            return;
          }
          step = 'sample';
          await sampleArtwork(page, box, frame, row, { samples, interval, signal: controller.signal });
        }
        try {
          await Promise.race([inspect(), watchdog]);
        } catch (error) {
          row.interruptedAt = step;
          note(expired || error?.name === 'TimeoutError' ? 'deadline' : 'inspection-error');
        } finally {
          clearTimeout(timer);
          controller.abort();
        }
        current = null;
        if (phase === 'sequence' && !expired) {
          try {
            // Final Next mounts the first work again. Give that unmeasured
            // mount its own owner so startup errors cannot taint the last row.
            current = queue[slot + 1] ?? { index: offset, cycle: repeats + 1, issues: [], diagnostics: [] };
            attribution.advance(row, current);
            const next = page.getByRole('button', { name: 'Next', exact: true });
            if (mobile) await next.tap({ timeout: 8000 });
            else await next.click({ timeout: 8000 });
            await page.waitForFunction(
              ({ old, expected }) => {
                const s = document.querySelector('.stage');
                return Number(s.dataset.epoch) === old + 1 && Number(s.dataset.index) === expected;
              },
              { old: epoch, expected: (i + 1) % batch.length },
              { timeout: 6000 },
            );
            advanced = true;
            row.detached =
              (!outgoing || (await outgoing.evaluate((el) => !el.isConnected))) &&
              (!frame || frame.isDetached());
            if (!row.detached) note('cleanup-failed', row);
          } catch {
            note('transport-stuck', row);
          }
          row.advanced = advanced;
        }
        row.durationMs = Date.now() - itemStarted;
        row.result = outcome(row);
        row.evidence = evidence(row);
        // A timed-out browser operation may settle during teardown. Publish a
        // snapshot so those late events cannot rewrite a completed observation.
        const result = structuredClone(row);
        rows.push(result);
        onResult(result);
        if (expired || (phase === 'sequence' && !advanced)) {
          for (let k = slot + 1; k < queue.length; k++) {
            const skipped = {
              phase,
              index: queue[k].index,
              cycle: queue[k].cycle,
              evidence: 'not-run',
              result: 'not-run',
              issues: ['sequence-interrupted'],
            };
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
    graphicsBefore = await inspectGraphics(browser, engine, requireMetal);
    if (hardware && graphicsBefore.acceleration !== 'hardware')
      throw Error('Could not verify accelerated hardware.');
    if (phases.includes('cold'))
      for (let i = 0; i < tracks.length; i++) await session([tracks[i]], 'cold', i);
    if (phases.includes('sequence')) await session(tracks, 'sequence', 0);
    const end = await inspectGraphics(browser, engine, requireMetal);
    const stable =
      graphicsBefore.acceleration === 'hardware' &&
      end.acceleration === 'hardware' &&
      graphicsBefore.renderer === end.renderer;
    if (hardware && !stable) throw Error('GPU changed or hardware verification failed.');
    return {
      schema: 2,
      os: process.platform,
      cycles,
      durationMs: Date.now() - started,
      transitions,
      display: mobile ? 'emulated-mobile' : hardware || headed ? 'headed-desktop' : 'headless-desktop',
      graphics: { start: graphicsBefore, end, stableHardware: stable },
      ...(requireMetal ? { metal: { start: graphicsBefore, end } } : {}),
      engine,
      version: browser.version(),
      viewport,
      dpr,
      mobile,
      checkedAt: new Date().toISOString(),
      rows,
      repeatedMotion: tracks.flatMap((_, i) => {
        const records = rows.filter((r) => r.index === i);
        if (plans[i].webgpu && (!stable || !graphicsBefore.hardwareAdapter || !end.hardwareAdapter))
          return [];
        if (transitions.some((t) => t.attribution === 'ambiguous' && (t.from === i || t.to === i))) return [];
        return records.length === 1 + cycles &&
          records[0].phase === 'cold' &&
          records.every((r) => r.result === 'motion-observed') &&
          records.slice(1).every((r) => r.advanced && r.detached)
          ? [i]
          : [];
      }),
    };
  } finally {
    await browser.close();
  }
}
