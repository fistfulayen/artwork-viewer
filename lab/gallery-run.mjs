import { randomUUID } from 'node:crypto';
import { link, unlink, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gallery, resolveEdition } from './hedvigian.mjs';
import { audit } from './runner.mjs';
import { SetupError } from './errors.mjs';
import { saveReport } from './output.mjs';
import { digest } from './report.mjs';

export async function inspectBatch(entries, options, get, inspect = audit) {
  const tracks = [],
    slots = [];
  const allowed = new Set(options.origins);
  for (const entry of entries) {
    const { track, issue, originalHash } = await resolveEdition(entry, get, options.origins);
    if (!track) {
      slots.push({ index: entry.index, issue });
      continue;
    }
    if (!track.source.startsWith('data:')) allowed.add(new URL(track.source).origin);
    slots.push({ index: entry.index, local: tracks.length, chain: track.identity.chain, originalHash });
    tracks.push(track);
  }
  // Some Art Blocks editions import their drawing library from cdnjs.
  if (allowed.has('https://generator.artblocks.io')) allowed.add('https://cdnjs.cloudflare.com');
  // The trusted parent is served in memory inside a fresh, unauthenticated context.
  const report = tracks.length
    ? await inspect(tracks, {
        ...options,
        origin: gallery + '/browser-test',
        origins: [...allowed],
      })
    : null;
  return { slots, report };
}

function reviewItems({ slots, report }, batch) {
  return slots.flatMap((slot, i) => {
    const entry = batch[i];
    if (slot.index !== entry.index) throw new SetupError('Incompatible placement checkpoint.');
    const reasons = new Set();
    if (slot.issue) reasons.add(slot.issue);
    else {
      if (!report || !Number.isInteger(slot.local)) throw new SetupError('Missing batch evidence.');
      const rows = report.rows.filter((row) => row.index === slot.local);
      if (rows.length !== report.cycles + 1) reasons.add('incomplete');
      for (const row of rows) {
        if (!['image-loaded', 'recorded-media', 'motion-observed'].includes(row.result))
          reasons.add(row.result);
        for (const issue of row.issues) reasons.add(issue);
        for (const detail of row.diagnostics ?? []) reasons.add(detail.category);
        if (row.http >= 400) reasons.add('http-' + row.http);
        if (row.phase === 'sequence' && row.result !== 'not-run' && (!row.advanced || !row.detached))
          reasons.add('navigation');
      }
      for (const event of report.transitions) {
        if (event.from === slot.local || (event.attribution === 'ambiguous' && event.to === slot.local))
          reasons.add(event.attribution + '-' + event.issue);
      }
    }
    return reasons.size
      ? [{ ...entry, url: gallery + '/a/' + entry.slug + '?show=' + entry.show, reasons: [...reasons] }]
      : [];
  });
}

async function read(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new SetupError('Cannot read checkpoint. Keep the directory and start a fresh run.');
  }
}

// A hard link makes a complete file visible in one step and never replaces
// another process's result. An interrupted write leaves only a scratch file.
async function checkpoint(file, record) {
  const temp = file + '.' + randomUUID() + '.partial';
  await saveReport(temp, JSON.stringify(record, null, 2) + '\n');
  try {
    await link(temp, file);
  } catch {
    throw new SetupError(
      'Cannot commit checkpoint. Check directory access, hard link support and concurrent runs.',
    );
  } finally {
    await unlink(temp);
  }
}

// A checkpoint represents a particular ordered selection and playback plan.
// Never silently combine different placement lists, queue sizes or CLI options.
export async function runGallery(
  { entries, options, batchSize, directory, resume },
  inspect = inspectBatch,
  log = console.error,
) {
  const plan = { schema: 2, entries, options, batchSize };
  const key = digest(JSON.stringify(plan));
  const manifest = join(directory, 'inventory.json');
  if (resume) {
    const saved = await read(manifest);
    if (!saved)
      throw new SetupError('Missing inventory.json. Check the --out directory or start a fresh run.');
    if (saved.key !== key) throw new SetupError('Gallery or settings changed. Use a new output directory.');
  } else {
    await mkdir(directory, { mode: 0o700 }).catch(() => {
      throw new SetupError('Choose a new directory under an existing parent, or use --resume.');
    });
    await checkpoint(manifest, { ...plan, key });
  }
  const flagged = [];
  for (let offset = 0; offset < entries.length; offset += batchSize) {
    const batch = entries.slice(offset, offset + batchSize);
    const file = join(directory, 'batch-' + String(offset).padStart(6, '0') + '.json');
    let record = resume ? await read(file) : null;
    if (record) {
      if (
        record.report?.failure ||
        record.key !== key ||
        record.offset !== offset ||
        record.slots?.length !== batch.length
      )
        throw new SetupError('Incompatible batch checkpoint.');
    } else {
      const result = await inspect(batch, options);
      record = { key, offset, ...result };
      if (result.report?.failure) {
        const name = 'interrupted-' + offset + '-' + randomUUID() + '.json';
        await checkpoint(join(directory, name), record);
        log(
          'Browser or hardware check failed. Measurements saved in ' + name + '. Resume to retry this batch.',
        );
        return 2;
      }
      await checkpoint(file, record);
    }
    const findings = reviewItems(record, batch);
    flagged.push(...findings);
    log(`${offset + batch.length}/${entries.length} · batch ${offset} · ${findings.length} to review`);
  }
  const summary = join(directory, 'review.json');
  const review = { key, total: entries.length, flagged };
  const previous = await read(summary);
  if (!previous) await checkpoint(summary, review);
  else if (JSON.stringify(previous) !== JSON.stringify(review))
    throw new SetupError('Existing summary does not match the batch reports.');
  log(
    `${entries.length} placements · ${flagged.length} to review. Motion alone cannot establish live generation.`,
  );
  return flagged.length ? 1 : 0;
}
