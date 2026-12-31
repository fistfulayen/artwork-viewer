import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { readPlaylist } from '../dist/playlist.js';
import { audit } from './runner.mjs';
import { samples } from './demo.mjs';
try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mobile: { type: 'boolean' },
      dpr: { type: 'string' },
      webkit: { type: 'boolean' },
      origin: { type: 'string', multiple: true },
      settle: { type: 'string' },
      interval: { type: 'string' },
      deadline: { type: 'string' },
      'require-motion': { type: 'boolean' },
    },
  });
  if (positionals.length > 1) throw Error();
  const input = positionals.length
    ? JSON.parse(await readFile(positionals[0], 'utf8'))
    : { items: samples.items.slice(0, 2) };
  const origins = values.origin || [];
  if (origins.some((o) => new URL(o).origin !== o || !o.startsWith('https://'))) throw Error();
  const timing = {};
  for (const name of ['settle', 'interval', 'deadline'])
    if (values[name]) {
      const ms = Number(values[name]);
      if (!Number.isInteger(ms) || ms < 100 || ms > 600000) throw Error();
      timing[name] = ms;
    }
  const list = readPlaylist(input);
  const report = await audit(list, {
    origins,
    mobile: !!values.mobile,
    dpr: values.dpr === undefined ? undefined : Number(values.dpr),
    engine: values.webkit ? 'webkit' : 'chromium',
    ...timing,
  });
  console.log(JSON.stringify(report, null, 2));
  if (
    report.rows.some((r) => ['failed', 'inconclusive', 'not-run'].includes(r.result)) ||
    (values['require-motion'] && report.repeatedMotion.length !== list.length)
  )
    process.exitCode = 1;
} catch (e) {
  console.error(
    'Audit could not run. Check the build, Playwright browser, playlist format, HTTPS origins and timing options.',
  );
  process.exitCode = 2;
}
