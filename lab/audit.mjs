import { readFile, lstat, writeFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readPlaylist } from '../dist/playlist.js';
import { audit } from './runner.mjs';
import { samples } from './demo.mjs';

const flags = [
  'mobile',
  'webkit',
  'headed',
  'require-motion',
  'require-metal',
  'require-hardware',
  'allow-gestures',
  'allow-audio',
];
const strings = ['profile', 'report', 'cycles', 'dpr', 'settle', 'interval', 'deadline'];
// Fail fast for an existing path. Exclusive creation at write time also
// protects against a competing writer without leaving empty reservations.
async function checkDestination(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw Object.assign(Error('Report already exists'), { code: 'EEXIST' });
}
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(flags.map((k) => [k, { type: 'boolean' }])),
      ...Object.fromEntries(strings.map((k) => [k, { type: 'string' }])),
      origin: { type: 'string', multiple: true },
    },
  });
  if (positionals.length > 1) throw Error();
  const read = async (path) => {
    const file = await stat(path);
    if (!file.isFile() || file.size > 64 * 1024 * 1024) throw Error('Expected a file of at most 64 MiB.');
    return JSON.parse(await readFile(path, 'utf8'));
  };
  const input = positionals.length ? await read(positionals[0]) : { items: samples.items.slice(0, 2) };
  const origins = values.origin || [];
  if (origins.some((o) => new URL(o).origin !== o || !o.startsWith('https://'))) throw Error();
  const timing = Object.fromEntries(
    ['settle', 'interval', 'deadline', 'dpr', 'cycles']
      .filter((k) => k in values)
      .map((k) => [k, Number(values[k])]),
  );
  const list = readPlaylist(input);
  const profile = 'profile' in values ? await read(values.profile) : undefined;
  if ('report' in values) await checkDestination(values.report);
  const report = await audit(list, {
    origins,
    mobile: !!values.mobile,
    headed: !!values.headed,
    engine: values.webkit ? 'webkit' : 'chromium',
    requireMetal: !!values['require-metal'],
    requireHardware: !!values['require-hardware'],
    allowGestures: !!values['allow-gestures'],
    allowAudio: !!values['allow-audio'],
    profile,
    ...timing,
  });
  const json = JSON.stringify(report, null, 2) + '\n';
  if ('report' in values) await writeFile(values.report, json, { flag: 'wx', mode: 0o600 });
  else process.stdout.write(json);
  if (
    report.rows.some((r) => ['failed', 'inconclusive', 'not-run'].includes(r.result)) ||
    report.transitions.some((t) => t.attribution === 'ambiguous') ||
    (values['require-motion'] && report.repeatedMotion.length !== list.length)
  )
    process.exitCode = 1;
} catch (e) {
  if (e.code === 'EEXIST') console.error('Report already exists. Choose a new path.');
  else if (
    /^(Metal verification requires|Hardware verification requires|Could not verify accelerated|GPU changed|Invalid audit settings|Expected a direct browser source at item|Expected a playlist|Empty playlist|Unsupported media type|Playlist exceeds|Expected a file of at most|Choose a medium|Expected a device pixel ratio)/.test(
      e.message,
    )
  )
    console.error(e.message);
  else if (/sandbox|browserType.launch/i.test(e.message))
    console.error('Browser launch failed. Check the browser installation and OS sandbox support.');
  else
    console.error(
      'Audit could not run. Check the build, Playwright browser, input files, HTTPS origins and timing options.',
    );
  process.exitCode = 2;
}
