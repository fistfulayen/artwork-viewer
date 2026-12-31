import { setTimeout as sleep } from 'node:timers/promises';
import { webgpuIssue } from './metal.mjs';
import { note } from './observations.mjs';
import { digest } from './report.mjs';
import { sampleArtwork } from './sampling.mjs';

// Chromium's audio events belong to the work that created the context.
export async function watchAudio(page, attribution) {
  const contexts = new Map();
  const cdp = await page.context().newCDPSession(page);
  cdp.on('WebAudio.contextCreated', ({ context }) => {
    contexts.set(context.contextId, { owner: attribution.active, state: context.contextState });
  });
  cdp.on('WebAudio.contextChanged', ({ context }) => {
    const entry = contexts.get(context.contextId);
    if (entry) entry.state = context.contextState;
  });
  cdp.on('WebAudio.contextWillBeDestroyed', ({ contextId }) => contexts.delete(contextId));
  await cdp.send('WebAudio.enable').catch(() => {});
  return (row) => [...contexts.values()].some((e) => e.owner === row && e.state === 'running');
}

async function interact(media, frame, row, plan, signal, audioRunning) {
  const { type, x, y, targetId } = plan.gesture;
  const target = targetId ? frame.locator('#' + targetId) : media;
  const bounds = await media.boundingBox();
  if (!bounds) throw Error('No gesture surface');
  signal.throwIfAborted();
  const position = targetId ? undefined : { x: bounds.width * x, y: bounds.height * y };
  const action = type === 'move' ? 'hover' : type;
  try {
    await target[action]({ position, timeout: 4000 });
  } catch (error) {
    // A missing control can exhaust the action's own timeout while plenty
    // of the work's observation window remains. Only the latter retires a queue.
    if (signal.aborted || error?.name !== 'TimeoutError') throw error;
    return note('gesture-undelivered', row);
  }
  row.gesture = type;
  await sleep(plan.mode === 'audio' ? 2000 : 350, undefined, { signal });
  if (plan.mode !== 'audio') return;
  const playing = await frame.evaluate(() =>
    [...document.querySelectorAll('audio,video')].some(
      (m) => m instanceof HTMLMediaElement && !m.paused && !m.muted && m.currentTime > 0,
    ),
  );
  row.audio = audioRunning?.(row) ? 'context-running' : playing ? 'media-playing' : 'gesture-sent';
}

// Playwright serializes this function into the untrusted document. Return
// only bounded measurements, never text or source URLs from the page.
function frameFacts() {
  return {
    webgpuExposed: !!navigator.gpu,
    surface: document.querySelectorAll('canvas,svg').length,
    recorded:
      !!document.querySelector('video') ||
      [...document.querySelectorAll('image,img,source')].some((el) =>
        /^(?:data:(?:image\/(?:gif|apng)|video\/))|\.(gif|apng|mp4|webm)([?#]|$)/i.test(
          el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('xlink:href') || '',
        ),
      ),
  };
}

async function inspectFrame(media, visit, env, signal) {
  const { row, plan, frame } = visit;
  if (!frame || frame.url().startsWith('chrome-error:')) {
    note('navigation-failed', row);
    return;
  }
  if (plan.gesture) {
    visit.step = 'gesture';
    await interact(media, frame, row, plan, signal, env.audioRunning);
  }
  visit.step = 'inspect';
  const info = await frame.evaluate(frameFacts);
  if (
    !Number.isSafeInteger(info.surface) ||
    info.surface < 0 ||
    typeof info.webgpuExposed !== 'boolean' ||
    typeof info.recorded !== 'boolean'
  )
    throw Error('Invalid frame observations');
  row.surface = info.surface;
  row.webgpuExposed = info.webgpuExposed;
  row.recorded ||= info.recorded;
  if (plan.webgpu) {
    const issue = webgpuIssue(info.webgpuExposed, env.graphics);
    if (issue) note(issue, row);
  }
}

async function measure(visit, env, signal) {
  const { page, stage, tracks, budget } = env;
  const { index, epoch, plan, row, started } = visit;
  if (visit.slot === 0) {
    await page.evaluate(
      ({ items, budget, relayOrigin }) => window.loadPlaylist({ items }, budget, relayOrigin),
      {
        items: tracks,
        relayOrigin: env.relayOrigin,
        budget,
      },
    );
  }
  await page.waitForFunction(
    ({ index, epoch }) => {
      const { dataset } = /** @type {HTMLElement} */ (document.querySelector('.stage'));
      return (
        Number(dataset.index) === index && Number(dataset.epoch) === epoch && dataset.status !== 'loading'
      );
    },
    { index, epoch },
  );
  visit.step = 'inspect';
  row.loadMs = Date.now() - started;
  row.signal = await stage.getAttribute('data-status');
  if (row.signal === 'failed') return note('viewer-error', row);
  const media = stage.locator({ generative: 'iframe', image: 'img', video: 'video' }[row.type]).first();
  visit.outgoing = await media.elementHandle();
  const src = await media.getAttribute('src');
  row.transportHash = digest(src);
  const expected = await page.evaluate((source) => window.resolveArtworkUrl(source), tracks[index].source);
  if (src !== expected) return note('wrong-source', row);
  await sleep(plan.settle, undefined, { signal });
  if (row.type !== 'generative') return;
  visit.frame = await visit.outgoing.contentFrame();
  await inspectFrame(media, visit, env, signal);
  if (row.recorded || row.issues.includes('navigation-failed')) return;
  const box = await media.boundingBox();
  if (!box?.width || !box.height) return note('no-surface', row);
  visit.step = 'sample';
  await sampleArtwork(page, box, visit.frame, row, {
    samples: plan.samples,
    interval: plan.interval,
    signal,
  });
}

// A deadline retires the whole session. Do not send further input to a page
// that may still have an outstanding Playwright operation.
export async function inspect(visit, env) {
  const controller = new AbortController();
  const { row, plan } = visit;
  const timer = setTimeout(() => controller.abort(), plan.deadline);
  const deadline = new Promise((_, reject) =>
    controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true }),
  );
  try {
    await Promise.race([measure(visit, env, controller.signal), deadline]);
  } catch (error) {
    row.interruptedAt = visit.step;
    note(controller.signal.aborted || error?.name === 'TimeoutError' ? 'deadline' : 'inspection-error', row);
  } finally {
    clearTimeout(timer);
  }
}
