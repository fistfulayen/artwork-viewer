// The intentional startup failure should produce an exit code of 1.
// Check the evidence too, since an unrelated failure has the same exit code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assert.equal(report.rows.length, 12);
for (const phase of ['cold', 'sequence']) {
  const rows = report.rows.filter((row) => row.phase === phase);
  assert.equal(rows[0].result, 'motion-observed', JSON.stringify(rows[0]));
  assert.equal(rows[1].result, 'image-loaded');
  assert.equal(rows[2].result, 'inconclusive');
  assert(rows[3].issues.includes('runtime-error'));
  assert.equal(rows[4].gesture, 'tap');
  assert.equal(rows[5].evidence, 'motion-across-interval', JSON.stringify(rows[5]));
  if (phase === 'sequence') assert(rows.every((r) => r.advanced && r.detached));
}
