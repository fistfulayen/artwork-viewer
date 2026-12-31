import { parseArgs } from 'node:util';
import { inventory } from '../lab/hedvigian.mjs';
import { runGallery } from '../lab/gallery-run.mjs';
import { SetupError } from '../lab/errors.mjs';

const help = `Playback Lab · the public Hedvigian collection
  npm run hedvigian -- --list
  npm run hedvigian -- --show andreas-gysin --limit 2 --out /tmp/first-two
  npm run hedvigian -- --all --out /tmp/gallery

--list                 Inventory only. Add --show SLUG for exact edition indices.
--all | --show SLUG    Execute original works from every show or one exhibition
--out DIR              New private directory under an existing parent
--resume               Reuse completed batches in --out with identical options
--start N --limit N    Zero-based start and maximum placements within selection
--batch N              Originals per fresh queue (default 8, max 32)
--cycles N             Rotations after cold loads (default 1, max 10)
--mobile               Emulated touch viewport
--headed               Show Chromium
--require-metal        Require a physical Apple Silicon Metal probe
--origin HTTPS         Approve another reviewed HTTPS dependency (repeatable)

Online, opt-in. Use an isolated machine. See docs/hedvigian.md for network policy and reports.`;

function number(value, fallback, min, max) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < min || n > max)
    throw new SetupError('Invalid range. See --help.');
  return n;
}
async function main() {
  const flag = { type: 'boolean' },
    text = { type: 'string' };
  const { values: v } = parseArgs({
    options: {
      help: flag,
      list: flag,
      all: flag,
      show: text,
      out: text,
      resume: flag,
      start: text,
      limit: text,
      batch: text,
      cycles: text,
      mobile: flag,
      headed: flag,
      'require-metal': flag,
      origin: { ...text, multiple: true },
    },
  });
  if (v.help || !process.argv.slice(2).length) {
    console.log(help);
    return 0;
  }
  if (
    (v.all && v.show !== undefined) ||
    v.show === '' ||
    (!v.list && (!v.out || (!v.show && !v.all))) ||
    (v.mobile && v['require-metal'])
  )
    throw new SetupError('Select --list, --all or one --show. Playback needs --out. Metal requires desktop.');
  const options = {
    mobile: Boolean(v.mobile),
    headed: Boolean(v.headed),
    requireMetal: Boolean(v['require-metal']),
    cycles: number(v.cycles, 1, 1, 10),
    origins: v.origin ?? [],
  };
  for (const origin of options.origins) {
    const url = URL.parse(origin);
    if (url?.protocol !== 'https:' || url.origin !== origin)
      throw new SetupError('Expected an HTTPS origin without a trailing slash.');
  }
  const batchSize = number(v.batch, 8, 1, 32),
    start = number(v.start, 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = number(v.limit, Infinity, 1, Number.MAX_SAFE_INTEGER);
  const entries = (await inventory(undefined, v.show)).slice(start, start + limit);
  if (!entries.length) throw new SetupError('Range starts after the last work.');
  const shows = new Map();
  for (const e of entries) shows.set(e.show, 1 + (shows.get(e.show) ?? 0));
  const distinct = new Set(entries.map((entry) => entry.slug)).size;
  console.error(`Shows ${shows.size} · Placements ${entries.length} · Distinct slugs ${distinct}`);
  if (v.list) {
    if (v.show) for (const e of entries) console.log(e.index, e.slug);
    else for (const [name, count] of shows) console.log(name, count);
    return 0;
  }
  return runGallery({ entries, options, batchSize, directory: v.out, resume: v.resume });
}
try {
  process.exitCode = await main();
} catch (error) {
  console.error(
    error instanceof SetupError
      ? error.message
      : 'Gallery check could not run. Check --help, the network and browser setup.',
  );
  process.exitCode = 2;
}
