import { createHash } from 'node:crypto';

export const digest = (value) => createHash('sha256').update(value).digest('hex');

export function observation(track, plan, index, cycle) {
  const { mode, samples, settle, interval, deadline } = plan;
  return {
    index,
    cycle,
    phase: cycle === 0 ? 'cold' : 'sequence',
    type: track.type,
    sourceHash: digest(track.source),
    profile: mode,
    samples,
    timing: { settle, interval, deadline },
    issues: [],
    diagnostics: [],
    changes: [],
    recorded: track.type === 'video' || /^data:image\/(?:gif|apng)[;,]/i.test(track.source),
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

// Require independent cold evidence and a clean, complete sequence. A motion
// result by itself is insufficient if transport failed on another rotation.
export function repeatedMotion(rows, plans, cycles, transitions, graphics) {
  const groups = Array.from({ length: plans.length }, () => []);
  for (const row of rows) groups[row.index].push(row);
  const uncertain = new Set(
    transitions.filter((t) => t.attribution === 'ambiguous').flatMap((t) => [t.from, t.to]),
  );
  const verifiedGPU =
    graphics.stableHardware && graphics.start.hardwareAdapter && graphics.end.hardwareAdapter;
  return groups.flatMap((records, index) => {
    if (uncertain.has(index) || (plans[index].webgpu && !verifiedGPU)) return [];
    if (records.length !== cycles + 1) return [];
    const [cold, ...rotations] = records;
    if (cold.phase !== 'cold' || cold.result !== 'motion-observed') return [];
    return rotations.every(
      (r, i) =>
        r.phase === 'sequence' &&
        r.cycle === i + 1 &&
        r.result === 'motion-observed' &&
        r.advanced &&
        r.detached,
    )
      ? [index]
      : [];
  });
}
