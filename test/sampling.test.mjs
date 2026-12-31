import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { sampleArtwork } from '../lab/sampling.mjs';

// Test the measurement independent of browser timing. Only pixels outside
// the centered square change. A repeated last sample must still yield zero.
test('full-frame measurements keep each outer edge and detect a stopped surface', async () => {
  for (const gravity of ['north', 'south', 'west', 'east']) {
    const portrait = gravity === 'north' || gravity === 'south';
    const box = { width: portrait ? 384 : 800, height: portrait ? 800 : 384 };
    const canvas = sharp({ create: { ...box, channels: 3, background: 'black' } });
    const stripe = {
      width: portrait ? 384 : 32,
      height: portrait ? 32 : 384,
      channels: 3,
      background: 'white',
    };
    const dark = await canvas.clone().png().toBuffer();
    const lit = await canvas
      .composite([{ input: { create: stripe }, gravity }])
      .png()
      .toBuffer();
    const frames = [dark, lit, lit];
    const page = { screenshot: async () => frames.shift() };
    const row = { changes: [] };
    await sampleArtwork(page, box, null, row, {
      samples: 3,
      interval: 0,
      signal: new AbortController().signal,
    });
    assert(row.nonuniform);
    assert(row.changes[0] > 150, gravity);
    assert.equal(row.changes[1], 0, gravity);
  }
});
