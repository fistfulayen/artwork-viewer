// Playwright errors have a script location but can arrive after a frame
// is gone. Requests keep their frame owner. A boundary without a unique
// source is reported separately, never charged to the next work by default.
export function observe(page, ctx, transitions, note) {
  const owners = new WeakMap(),
    sources = new Map(),
    roots = new WeakMap();
  let active = null,
    leaving = null,
    incoming = null;
  function bind(url, row) {
    if (!url || !row) return;
    const key = url.split('#')[0];
    if (!sources.has(key)) sources.set(key, new Set());
    sources.get(key).add(row);
  }
  function owner(frame) {
    return frame === page.mainFrame() ? active : owners.get(frame);
  }
  page.on('frameattached', (frame) => {
    const parent = frame.parentFrame();
    const row = parent === page.mainFrame() ? active : owner(parent);
    if (row) {
      owners.set(frame, row);
      if (parent === page.mainFrame()) roots.set(row, frame);
    }
  });
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) bind(frame.url(), owner(frame));
  });
  function issue(code, location = {}, detail) {
    const url = location.url?.split('#')[0],
      candidates = sources.get(url);
    // Chromium reports empty locations for inline scripts. React replaces the
    // keyed frame, so we can also use its actual attach/detach interval.
    const entered = incoming && roots.has(incoming) && !roots.get(incoming).isDetached();
    const retiring = leaving && roots.has(leaving) && !roots.get(leaving).isDetached();
    let row = candidates?.size === 1 ? [...candidates][0] : null;
    if (!row && leaving) {
      if (entered && !retiring && (!candidates || candidates.has(incoming))) row = incoming;
      if (retiring && !entered && (!candidates || candidates.has(leaving))) row = leaving;
    }
    if ((leaving && (!row || row !== incoming)) || (row && row !== active) || !active) {
      if (transitions.length < 1000)
        transitions.push({
          issue: code,
          from: (leaving || row)?.index,
          to: incoming?.index,
          cycle: (leaving || row)?.cycle,
          attribution: row ? 'outgoing' : 'ambiguous',
        });
      return;
    }
    note(code, active);
    if (detail && active.diagnostics.length < 8)
      active.diagnostics.push({ ...detail, line: location.line, column: location.column });
  }
  ctx.on('weberror', (e) => {
    if (e.page() !== page) return;
    const msg = e.error().message || '';
    const category =
      [
        [/webgpu.*(unavailable|not available|not supported)/i, 'webgpu-unavailable'],
        [/requestAdapter|GPUAdapter/i, 'adapter'],
        [/requestDevice|GPUDevice/i, 'device'],
        [/shader|pipeline/i, 'shader'],
        [/storage|opaque origin|sandbox/i, 'sandbox'],
        [/context.*lost/i, 'context-lost'],
        [/memory|allocation/i, 'memory'],
        [/fetch|network/i, 'network'],
        [/audio|worklet/i, 'audio'],
      ].find(([re]) => re.test(msg))?.[1] || 'other';
    const name = [
      'TypeError',
      'RangeError',
      'ReferenceError',
      'SyntaxError',
      'SecurityError',
      'NotSupportedError',
      'OperationError',
    ].includes(e.error().name)
      ? e.error().name
      : 'Error';
    issue('runtime-error', e.location(), { category, name });
  });
  page.on('console', (message) => {
    const text = message.text();
    if (message.type() === 'debug' && text === 'CONTEXT_LOST_WEBGL') {
      issue('context-lost', message.location());
      return;
    }
    if (!['warning', 'error'].includes(message.type())) return;
    for (const [re, code] of [
      [/context lost|CONTEXT_LOST_WEBGL/i, 'context-lost'],
      [/shader.*(fail|error)|no valid shader program|failed to compile/i, 'shader-error'],
      [/refused to (frame|display)|frame-ancestors|x-frame-options/i, 'framing-denied'],
      [/webgpu.*(unavailable|not available|not supported)/i, 'webgpu-unavailable'],
    ])
      if (re.test(text)) issue(code, message.location());
  });
  return {
    request(req) {
      let frame;
      try {
        frame = req.frame();
      } catch {
        return null;
      }
      const row = owner(frame);
      if (req.isNavigationRequest() || req.resourceType() === 'script') bind(req.url(), row);
      return row;
    },
    begin(row) {
      leaving = incoming = null;
      active = row;
    },
    advance(row, next) {
      leaving = row;
      incoming = active = next;
    },
  };
}

export function evidence(row) {
  if (row.result === 'not-run') return 'not-run';
  if (
    row.issues.includes('webgpu-unavailable') ||
    row.diagnostics?.some((x) => x.category === 'webgpu-unavailable')
  )
    return 'hardware-requirement';
  if (row.result === 'failed') return 'failure';
  if (row.issues.length) return 'inconclusive';
  if (row.numberedImages) return 'inspect-sequence';
  if (row.recorded) return 'recorded-media-hint';
  if (row.type === 'image') return 'image-loaded';
  if (row.result === 'motion-observed')
    return row.observedMs >= 30000 ? 'sustained-motion-observed' : 'motion-observed';
  if (['interactive', 'audio'].includes(row.profile) && !row.gesture) return 'interaction-required';
  if (row.surface && row.nonuniform) return 'rendered-surface';
  return 'inconclusive';
}
