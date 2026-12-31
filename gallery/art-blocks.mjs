import { digest } from '../lab/report.mjs';
import { GalleryError } from './collection.mjs';

// The public sampler is a finite set of reviewed documents. Some generators
// rate-limit rapid Next/Previous requests. Package the actual HTML once,
// unchanged, including tokenData. No images, frame capture or code rewriting.
export async function generatorDocument(track, expected, request = fetch) {
  const { chain, contract, tokenId } = track.identity;
  const url = 'https://generator.artblocks.io/1/' + contract + '/' + tokenId;
  const mismatch = new GalleryError('Check the original Art Blocks document for token ' + tokenId + '.');
  if (
    chain !== 'ethereum' ||
    !/^0x[0-9a-f]{40}$/.test(contract) ||
    !/^\d+$/.test(tokenId) ||
    track.source !== url
  )
    throw mismatch;
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/html'))
    throw mismatch;
  let length = 0;
  const parts = [];
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > 1024 * 1024) throw mismatch;
    parts.push(chunk);
  }
  const bytes = Buffer.concat(parts);
  if (digest(bytes) !== expected || !bytes.subarray(0, 1024).includes('"tokenId":"' + tokenId + '"'))
    throw mismatch;
  return 'data:text/html;base64,' + bytes.toString('base64');
}
