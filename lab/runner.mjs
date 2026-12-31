import { SetupError } from './errors.mjs';
import { chromium, webkit } from 'playwright';
import { finishGraphics, inspectGraphics } from './metal.mjs';
import { observationPlans } from './profiles.mjs';
import { note, observe } from './observations.mjs';
import { watchNetwork } from './network.mjs';
import { inspect, watchAudio } from './inspect.mjs';
import { observation, outcome, evidence, repeatedMotion } from './report.mjs';
import { shell } from './shell.mjs';

export { allowedRequest, unapprovedRedirect, sequenceDetector } from './network.mjs';
export { outcome } from './report.mjs';

// The CLI executes third-party code. If a browser cannot start sandboxed,
// report setup failure instead of retrying with weakened launch options.
export function launchOptions(engine, { hardware = false, headed = false } = {}) {
  if (engine === 'webkit') return { headless: !headed };
  if (engine !== 'chromium') throw new SetupError('Unsupported browser');
  return {
    executablePath: process.env.CHROME_BIN,
    headless: !(hardware || headed),
    chromiumSandbox: true,
    args: hardware ? ['--disable-software-rasterizer'] : ['--disable-dev-shm-usage'],
  };
}

function contextOptions({ viewport, mobile, dpr, engine, browser }) {
  return {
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
  };
}

async function setup(ctx, run) {
  const page = await ctx.newPage();
  // Playwright's serviceWorkers=block init script throws in opaque frames.
  // Each session instead gets a fresh context and a trusted top-level page.
  await page.addInitScript(() => {
    if (window !== window.top)
      document.addEventListener('webglcontextlost', () => console.debug('CONTEXT_LOST_WEBGL'), true);
  });
  const attribution = observe(page, run.transitions);
  const audioRunning =
    run.engine === 'chromium' && run.allowAudio ? await watchAudio(page, attribution) : undefined;
  await watchNetwork(page, attribution, run);
  await page.goto(run.origin);
  // WebKit needs the intercepted lab navigation to finish before offline mode.
  if (!run.allowed.size) await ctx.setOffline(true);
  await page.waitForFunction(() => typeof window.loadPlaylist === 'function');
  const stage = page.locator('.stage');
  const epoch = await stage.evaluate((element) => {
    element.style.cursor = 'none';
    return Number(element.dataset.epoch);
  });
  page.setDefaultTimeout(run.budget);
  return { page, stage, epoch, attribution, audioRunning };
}

async function advance(visit, next, env) {
  const { page, attribution, mobile, tracks } = env;
  const { row, epoch, outgoing, frame, index } = visit;
  // The last Next remounts work zero. Give that unmeasured frame its own
  // owner for startup diagnostics, even though no further samples are taken.
  attribution.advance(row, next ?? { index: 0, cycle: row.cycle + 1, issues: [], diagnostics: [] });
  row.advanced = false;
  try {
    const button = page.getByRole('button', { name: 'Next', exact: true });
    if (mobile) await button.tap({ timeout: 8000 });
    else await button.click({ timeout: 8000 });
    await page.waitForFunction(
      ({ epoch, index }) => {
        const { dataset } = /** @type {HTMLElement} */ (document.querySelector('.stage'));
        return Number(dataset.epoch) === epoch && Number(dataset.index) === index;
      },
      { epoch: epoch + 1, index: (index + 1) % tracks.length },
      { timeout: 6000 },
    );
    row.advanced = true;
    row.detached =
      (!outgoing || (await outgoing.evaluate((el) => !el.isConnected))) && (!frame || frame.isDetached());
    if (!row.detached) note('cleanup-failed', row);
  } catch {
    note('transport-stuck', row);
  }
}

async function playQueue(queue, env) {
  const { tracks, plans, attribution, publish } = env;
  for (const [slot, row] of queue.entries()) {
    const visit = {
      slot,
      row,
      index: slot % tracks.length,
      plan: plans[row.index],
      started: Date.now(),
      epoch: env.epoch + slot + 1,
      step: 'load',
    };
    attribution.begin(row);
    await inspect(visit, env);
    const expired = row.issues.includes('deadline');
    if (row.phase === 'sequence' && !expired) await advance(visit, queue[slot + 1], env);
    row.durationMs = Date.now() - visit.started;
    row.result = outcome(row);
    row.evidence = evidence(row);
    // Late browser events cannot rewrite a result after it leaves this session.
    publish(structuredClone(row));
    if (expired || row.issues.includes('transport-stuck')) {
      skip(queue.slice(slot + 1), publish, 'sequence-interrupted');
      return;
    }
  }
}

function skip(queue, publish, reason) {
  for (const { phase, index, cycle } of queue)
    publish({ phase, index, cycle, result: 'not-run', evidence: 'not-run', issues: [reason] });
}

// Keep infrastructure errors separate from failures of individual artworks.
// Once a context cannot start, retain the previous measurements and account
// for the rest of the requested slots without launching more contexts.
async function session(run, tracks, queue) {
  if (run.interrupted) return skip(queue, run.publish, 'session-error');
  let ctx, controls;
  try {
    ctx = await run.browser.newContext(contextOptions(run));
    controls = await setup(ctx, run);
  } catch {
    await ctx?.close().catch(() => {});
    run.interrupted = true;
    return skip(queue, run.publish, 'session-error');
  }
  try {
    await playQueue(queue, {
      ...controls,
      tracks,
      plans: run.plans,
      graphics: run.graphics,
      mobile: run.mobile,
      budget: run.budget,
      relayOrigin: run.allowed.has(new URL(run.origin).origin) ? new URL(run.origin).origin : undefined,
      publish: run.publish,
    });
  } finally {
    await ctx.close().catch(() => {});
  }
}

function validateDisplay(engine, mobile, dpr, hardware, requireMetal) {
  if (!Number.isFinite(dpr) || dpr < 1 || dpr > 4)
    throw new SetupError('Expected a device pixel ratio from 1 to 4');

  if (requireMetal && (process.platform !== 'darwin' || engine !== 'chromium' || mobile))
    throw new SetupError('Metal verification requires desktop Chromium on macOS.');
  if (hardware && (engine !== 'chromium' || mobile))
    throw new SetupError('Hardware verification requires desktop Chromium.');
}

// Cold loads each get a fresh context. Rotations use the real Next button
// on one page, with the same React player as the interactive lab.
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

  const hardware = requireHardware || requireMetal;
  validateDisplay(engine, mobile, dpr, hardware, requireMetal);
  if (!tracks.length) throw new SetupError('Empty playlist');
  const plans = observationPlans(tracks.length, options);
  const budget = Math.max(...plans.map((p) => p.deadline));
  const started = Date.now();
  const viewport = mobile ? { width: 384, height: 800 } : { width: 1160, height: 820 };
  const html = await shell({ automation: true });
  const rows = [];
  const transitions = [];
  function publish(row) {
    rows.push(row);
    onResult(structuredClone(row));
  }
  const browser = await (engine === 'chromium' ? chromium : webkit).launch(
    launchOptions(engine, { hardware, headed }),
  );
  try {
    const start = await inspectGraphics(browser, engine, requireMetal);
    if (hardware && start.acceleration !== 'hardware')
      throw new SetupError('Could not verify accelerated hardware.');
    const run = {
      browser,
      interrupted: false,
      viewport,
      mobile,
      dpr,
      engine,
      origin,
      html,
      allowed: new Set(origins),
      plans,
      budget,
      transitions,
      publish,
      graphics: start,
      allowAudio: options.allowAudio,
    };
    if (phases.includes('cold')) {
      for (const [index, track] of tracks.entries()) {
        await session(run, [track], [observation(track, plans[index], index, 0)]);
      }
    }
    if (phases.includes('sequence')) {
      const queue = [];
      for (let cycle = 1; cycle <= cycles; cycle++) {
        for (const [index, track] of tracks.entries())
          queue.push(observation(track, plans[index], index, cycle));
      }
      await session(run, tracks, queue);
    }
    const { graphics, failure: graphicsFailure } = await finishGraphics(start, hardware, () =>
      inspectGraphics(browser, engine, requireMetal),
    );
    const failure = run.interrupted || !browser.isConnected() ? 'session-error' : graphicsFailure;
    return {
      schema: 2,
      ...(failure ? { failure } : {}),
      os: process.platform,
      cycles,
      durationMs: Date.now() - started,
      transitions,
      display: mobile ? 'emulated-mobile' : hardware || headed ? 'headed-desktop' : 'headless-desktop',
      graphics,
      ...(requireMetal ? { metal: { start, end: graphics.end } } : {}),
      engine,
      version: browser.version(),
      viewport,
      dpr,
      mobile,
      checkedAt: new Date().toISOString(),
      rows,
      repeatedMotion: failure ? [] : repeatedMotion(rows, plans, cycles, transitions, graphics),
    };
  } finally {
    await browser.close().catch(() => {});
  }
}
