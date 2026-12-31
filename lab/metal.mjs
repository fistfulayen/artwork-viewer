import { SetupError } from './errors.mjs';
// Runs in a clean secure context, never in the artwork. Keep self-contained
// because Playwright serializes this function.
export async function graphicsProbe() {
  function open(type, strict = false) {
    try {
      return document.createElement('canvas').getContext(type, { failIfMajorPerformanceCaveat: strict });
    } catch {
      return null;
    }
  }
  const gl = open('webgl'),
    gl2 = open('webgl2'),
    fast = open('webgl2', true);
  try {
    const ext = gl2?.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl2.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    let adapter = null;
    try {
      adapter = await Promise.race([
        navigator.gpu?.requestAdapter(),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
    } catch {}
    return {
      webgl1: !!gl && !gl.isContextLost(),
      webgl2: !!gl2 && !gl2.isContextLost(),
      fast: !!fast && !fast.isContextLost(),
      renderer,
      webgpuAvailable: !!adapter,
      adapter: !!adapter && (adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter) === false,
    };
  } finally {
    for (const c of [gl, gl2, fast]) c?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
export function graphicsEvidence(gpu, probe) {
  const device = gpu?.auxAttributes?.glRenderer || '';
  const renderer = (device || probe.renderer || '').slice(0, 256);
  const webgl = gpu?.featureStatus?.webgl || 'unknown',
    webgpu = gpu?.featureStatus?.webgpu || 'unknown';
  const enabled = (s) => /^enabled(?:_|$)/.test(s);
  const software = /swiftshader|llvmpipe|softpipe|software|lavapipe|basic render|warp\b/i.test(
    [device, probe.renderer, webgl].join(' '),
  );
  const model = device.match(/\bApple M\d+\b/i)?.[0];
  const confirmed =
    !!device &&
    enabled(webgl) &&
    probe.webgl2 &&
    probe.fast &&
    /\b(Apple M\d+|NVIDIA|Intel|AMD|Radeon|GeForce|Adreno)\b/i.test(device);
  return {
    model,
    renderer,
    webgl,
    webgl1: probe.webgl1,
    webgl2: probe.webgl2,
    webgpu,
    webgpuAvailable: probe.webgpuAvailable,
    hardwareAdapter: probe.adapter && enabled(webgpu) && !software,
    acceleration: software ? 'software' : confirmed ? 'hardware' : 'unknown',
  };
}
export function metalEvidence(gpu, probe) {
  const evidence = graphicsEvidence(gpu, probe);
  if (!evidence.model || !/\bMetal\b/i.test(evidence.renderer) || evidence.acceleration !== 'hardware')
    throw new SetupError('Could not verify accelerated Apple Silicon Metal and WebGL 2. No hardware pass.');
  return evidence;
}
export async function inspectGraphics(browser, engine, metal) {
  const context = await browser.newContext({ acceptDownloads: false, permissions: [] });
  try {
    const page = await context.newPage(),
      url = 'https://gpu-probe.invalid/';
    await page.route(url, (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(url, { timeout: 12000 });
    const probe = await page.evaluate(graphicsProbe);
    let gpu;
    if (engine === 'chromium') {
      const session = await browser.newBrowserCDPSession();
      try {
        gpu = (await session.send('SystemInfo.getInfo')).gpu;
      } finally {
        await session.detach();
      }
    }
    return metal ? metalEvidence(gpu, probe) : graphicsEvidence(gpu, probe);
  } catch (e) {
    if (metal) throw e;
    return { acceleration: 'unknown', probeFailed: true };
  } finally {
    await context.close();
  }
}

// A clean context can establish capability, never execution inside the work.
export function webgpuIssue(exposed, graphics) {
  if (!exposed || graphics.webgpuAvailable === false) return 'webgpu-unavailable';
  if (!graphics.hardwareAdapter) return 'webgpu-unconfirmed';
}

export async function finishGraphics(start, required, probe) {
  let end;
  try {
    end = await probe();
  } catch {
    end = { acceleration: 'unknown', probeFailed: true };
  }
  const stableHardware =
    start.acceleration === 'hardware' && end.acceleration === 'hardware' && start.renderer === end.renderer;
  return {
    graphics: { start, end, stableHardware },
    failure: required && !stableHardware ? 'hardware-verification-failed' : undefined,
  };
}
