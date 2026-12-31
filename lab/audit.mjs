import { readFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { audit } from './runner.mjs';
import { samples } from './demo.mjs';
import { SetupError } from './errors.mjs';
import { checkDestination, saveReport, summary } from './output.mjs';

const help = `Playback Lab — cold loads and repeat rotations of the original works
Usage: node lab/audit.mjs [playlist.json] [options]

With no playlist, run the two offline examples. JSON goes to stdout by default.
  --report FILE       Write a new private report instead
  --summary           Show results by index on stderr, without titles or URLs
  --mobile            Emulate a touch display · --dpr 1..4 adjusts pixel density
  --webkit            Reviewed works only. No Chromium sandbox guarantee.
  --headed            Show the browser window
  --origin HTTPS      Allow a reviewed HTTPS origin (repeatable, offline by default)
  --profile FILE      Load trusted per-item settings
  --cycles 1..10      Sequence rotations after cold loads
  --settle MS         Wait before sampling
  --interval MS       Time between samples
  --deadline MS       Per-work inspection deadline
  --allow-gestures    Permit gestures from the profile
  --allow-audio       Also permit audio gestures
  --require-motion    Require motion and clean navigation across every pass
  --require-hardware  Require verified desktop acceleration
  --require-metal     Require Apple Silicon Metal and WebGL 2
  --help              Show this guide

Exit 0: checks completed. Exit 1: unresolved evidence. Exit 2: setup or output failure.
A motion result cannot establish continuous generation. See docs/testing.md.`;

function parse() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        summary: { type: 'boolean' },
        mobile: { type: 'boolean' },
        webkit: { type: 'boolean' },
        headed: { type: 'boolean' },
        'require-motion': { type: 'boolean' },
        'require-metal': { type: 'boolean' },
        'require-hardware': { type: 'boolean' },
        'allow-gestures': { type: 'boolean' },
        'allow-audio': { type: 'boolean' },
        profile: { type: 'string' },
        report: { type: 'string' },
        cycles: { type: 'string' },
        dpr: { type: 'string' },
        settle: { type: 'string' },
        interval: { type: 'string' },
        deadline: { type: 'string' },
        origin: { type: 'string', multiple: true },
      },
    });
  } catch {
    throw new SetupError('Unknown or incomplete option. Run with --help.');
  }
}

async function read(path, kind) {
  const file = await stat(path).catch(() => null);
  if (!file?.isFile() || file.size > 64 * 1024 * 1024)
    throw new SetupError('Expected a readable ' + kind + ' file of at most 64 MiB.');
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch {
    throw new SetupError('Cannot read ' + kind + ' as JSON.');
  }
}

function validOrigin(value) {
  const url = URL.parse(value);
  return url?.protocol === 'https:' && url.origin === value;
}

async function main() {
  const { values, positionals } = parse();
  if (values.help) {
    console.log(help);
    return 0;
  }
  if (positionals.length > 1) throw new SetupError('Supply a single playlist. Run with --help.');
  const input = positionals.length
    ? await read(positionals[0], 'playlist')
    : { items: samples.items.slice(0, 2) };
  const origins = values.origin || [];
  if (!origins.every(validOrigin))
    throw new SetupError('Each --origin must be an HTTPS origin without a path or trailing slash.');
  const timing = Object.fromEntries(
    ['settle', 'interval', 'deadline', 'dpr', 'cycles']
      .filter((k) => k in values)
      .map((k) => [k, Number(values[k])]),
  );
  const { readPlaylist, PlaylistError } = await import('../dist/playlist.js').catch(() => {
    throw new SetupError('Cannot load the playlist reader. Run npm run build first.');
  });
  let list;
  try {
    list = readPlaylist(input);
  } catch (error) {
    if (error instanceof PlaylistError) throw new SetupError(error.message);
    throw error;
  }
  const profile = values.profile !== undefined ? await read(values.profile, 'profile') : undefined;
  if (values.report !== undefined) await checkDestination(values.report);
  const report = await audit(list, {
    origins,
    mobile: values.mobile,
    headed: values.headed,
    engine: values.webkit ? 'webkit' : 'chromium',
    requireMetal: values['require-metal'],
    requireHardware: values['require-hardware'],
    allowGestures: values['allow-gestures'],
    allowAudio: values['allow-audio'],
    profile,
    ...timing,
  });
  if (values.summary) console.error(summary(report));
  const json = JSON.stringify(report, null, 2) + '\n';
  if (values.report !== undefined) await saveReport(values.report, json);
  else process.stdout.write(json);
  if (report.failure === 'session-error')
    throw new SetupError(
      'Browser session interrupted. Completed measurements retained. Remaining slots marked not-run.',
    );
  if (report.failure)
    throw new SetupError('Could not verify stable hardware. Measurements retained, hardware pass withheld.');
  const unresolved =
    report.rows.some((r) => ['failed', 'inconclusive', 'not-run'].includes(r.result)) ||
    report.transitions.some((t) => t.attribution === 'ambiguous') ||
    (values['require-motion'] && report.repeatedMotion.length !== list.length);
  return unresolved ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(
    error instanceof SetupError
      ? error.message
      : 'Audit could not run. Check browser installation, OS sandbox support and the report destination.',
  );
  process.exitCode = 2;
}
