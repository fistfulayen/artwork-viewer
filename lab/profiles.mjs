import { SetupError } from './errors.mjs';
const presets = {
  standard: { settle: 2300, interval: 1800, deadline: 35000, samples: 3 },
  slow: { settle: 6000, interval: 61000, deadline: 165000 },
  interactive: {},
  audio: {},
  gpu: { settle: 6000, interval: 4000, deadline: 80000 },
  sequence: { settle: 10000, deadline: 180000 },
};
function check(ok) {
  if (!ok) throw new SetupError('Invalid audit settings. Check the profile, timing and gesture permissions.');
}
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export function observationPlans(count, options = {}) {
  const { profile = {}, cycles = 1 } = options;
  check(Number.isInteger(cycles) && cycles >= 1 && cycles <= 10);
  check(object(profile) && Object.keys(profile).every((k) => k === 'default' || k === 'items'));
  const items = profile.items === undefined ? {} : profile.items;
  check(object(items) && Object.keys(items).every((k) => /^(0|[1-9]\d*)$/.test(k) && Number(k) < count));
  function parse(v) {
    if (v === undefined) return {};
    check(
      object(v) &&
        Object.keys(v).every((k) =>
          ['mode', 'settle', 'interval', 'deadline', 'samples', 'gesture', 'webgpu'].includes(k),
        ),
    );
    if ('mode' in v) check(typeof v.mode === 'string' && Object.hasOwn(presets, v.mode));
    if ('webgpu' in v) check(typeof v.webgpu === 'boolean');
    if ('gesture' in v) {
      const g = v.gesture;
      check(
        object(g) &&
          Object.keys(g).every((k) => ['type', 'x', 'y', 'targetId'].includes(k)) &&
          ['click', 'tap', 'move'].includes(g.type),
      );
      if ('targetId' in g)
        check(
          typeof g.targetId === 'string' &&
            /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(g.targetId) &&
            !('x' in g || 'y' in g),
        );
      else check([g.x, g.y].every((n) => Number.isFinite(n) && n > 0 && n < 1));
    }
    for (const key of ['settle', 'interval', 'deadline', 'samples'])
      if (key in v) {
        const n = v[key];
        check(Number.isInteger(n) && (key === 'samples' ? n >= 3 && n <= 12 : n >= 100 && n <= 600000));
      }
    return v;
  }
  const global = parse(
    Object.fromEntries(
      ['interval', 'settle', 'deadline'].filter((k) => options[k] !== undefined).map((k) => [k, options[k]]),
    ),
  );
  const defaults = parse(profile.default);
  return Array.from({ length: count }, (_, i) => {
    const override = parse(items[i]),
      mode = override.mode ?? defaults.mode ?? 'standard';
    const plan = { ...presets.standard, ...presets[mode], ...global, ...defaults, ...override, mode };
    const minimum = plan.settle + (plan.samples - 1) * plan.interval;
    if (minimum >= plan.deadline)
      throw new SetupError(
        'Invalid audit settings. Deadline must exceed settle time plus all sampling intervals for item ' +
          (i + 1) +
          '.',
      );
    if (plan.gesture) {
      check(['interactive', 'audio'].includes(mode) && options.allowGestures === true);
      check(mode !== 'audio' || options.allowAudio === true);
      check(plan.gesture.type !== 'tap' || options.mobile === true);
    }
    return plan;
  });
}
