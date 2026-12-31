import { access, constants, lstat, mkdtemp, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { SetupError } from './errors.mjs';

// Fail before launching if a path is occupied. Exclusive creation also
// protects against another writer claiming the name while a run is in flight.
export async function checkDestination(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') {
      await access(dirname(path), constants.W_OK | constants.X_OK).catch(() => {
        throw new SetupError('Report directory is missing or inaccessible.');
      });
      return;
    }
    throw new SetupError('Cannot access the report destination.');
  }
  throw new SetupError('Report already exists. Choose a new path.');
}

export async function saveReport(path, json) {
  const options = { flag: 'wx', mode: 0o600 };
  try {
    await writeFile(path, json, options);
  } catch {
    // A long audit is expensive. Preserve the result privately and fail
    // explicitly so automation cannot mistake an older file for this run.
    const directory = await mkdtemp(join(tmpdir(), 'artwork-report-'));
    const backup = join(directory, 'report.json');
    await writeFile(backup, json, options);
    throw new SetupError(
      'Could not write the requested report. Private recovery copy at ' + JSON.stringify(backup),
    );
  }
}

export function summary(report) {
  const lines = [`${report.engine} · ${report.display} · ${report.graphics.start.acceleration} graphics`];
  for (const row of report.rows) {
    const pass = row.phase === 'cold' ? 'cold' : 'rotation ' + row.cycle;
    const details = [row.interruptedAt, ...row.issues].filter(Boolean).join(', ');
    lines.push(`[${row.index}] ${pass}  ${row.result}` + (details ? ' (' + details + ')' : ''));
  }
  const ambiguous = report.transitions.filter((t) => t.attribution === 'ambiguous').length;
  if (ambiguous) lines.push('Ambiguous transitions: ' + ambiguous);
  lines.push('Repeated motion observed at indices: ' + (report.repeatedMotion.join(', ') || 'none'));
  return lines.join('\n');
}
