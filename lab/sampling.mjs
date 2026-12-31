import sharp from 'sharp';
import { setTimeout as sleep } from 'node:timers/promises';

// Compare consecutive samples from the artwork rectangle. Retain the
// measurements only. Images never leave the browser process and this call.
export async function sampleArtwork(page, box, frame, row, { samples, interval, signal }) {
  let last;
  const sampling = Date.now();
  for (let j = 0; j < samples; j++) {
    if (signal.aborted) return;
    const raw = await sharp(await page.screenshot({ clip: box, scale: 'css' }))
      .resize(144, 144, { fit: 'fill' }) // Measure the edges too. Sharp defaults to a center crop.
      .removeAlpha()
      .raw()
      .toBuffer();
    if (last) row.changes.push(raw.reduce((n, x, k) => n + Number(Math.abs(x - last[k]) > 5), 0));
    row.nonuniform ||= raw.some((v, k) => Math.abs(v - raw[k % 3]) > 5);
    last = raw;
    row.observedMs = Date.now() - sampling;
    if (frame) row.recorded ||= await frame.evaluate(() => !!document.querySelector('video'));
    if (j + 1 < samples) await sleep(interval, undefined, { signal });
  }
}
