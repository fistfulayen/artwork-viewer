import { setTimeout as wait } from 'node:timers/promises';
import { edition, GalleryError } from './collection.mjs';

const size = 50;
export function query({ chain, address }, cursor, key) {
  if (chain === 'tezos') {
    const url = new URL('https://api.tzkt.io/v1/tokens/balances');
    url.search = new URLSearchParams({
      account: address,
      'balance.gt': '0',
      'token.standard': 'fa2',
      limit: String(size),
      offset: String(cursor ?? 0),
    }).toString();
    return url;
  }
  if (!key || !/^[a-zA-Z0-9_-]+$/.test(key))
    throw new GalleryError(
      'Set ALCHEMY_API_KEY in the local environment for Ethereum or Base, or import a playlist.',
    );
  const network = chain === 'base' ? 'base' : 'eth';
  const url = new URL('https://' + network + '-mainnet.g.alchemy.com/nft/v3/' + key + '/getNFTsForOwner');
  url.search = new URLSearchParams({
    owner: address,
    withMetadata: 'true',
    pageSize: String(size),
  }).toString();
  if (cursor) url.searchParams.set('pageKey', cursor);
  return url;
}

// Only the fixed public indexers are contacted here. Never follow metadata URLs
// in the agent process, or log request errors that might contain credentials.
export async function page(url, request = fetch, pause = wait) {
  for (let n = 0; n < 3; n++) {
    const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(30000) }).catch(
      () => null,
    );
    if (response?.ok && response.body) {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.byteLength;
        if (bytes > 32 * 1024 * 1024) throw new GalleryError('Indexer page exceeds 32 MiB.');
        chunks.push(chunk);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
    await response?.body?.cancel();
    if (response && response.status < 500 && response.status !== 429)
      throw new GalleryError(
        'Index request failed (HTTP ' + response.status + '). Check address and plan access.',
      );
    if (n < 2) await pause(1000 * 2 ** n);
  }
  throw new GalleryError('Indexer unavailable after three attempts. Try again later.');
}

export async function collect(wallet, key, result, get = page, pause = wait) {
  const cursors = new Set();
  let cursor;
  for (let n = 0; n < 200; n++) {
    const data = await get(query(wallet, cursor, key));
    const tezos = wallet.chain === 'tezos';
    const rows = tezos ? data : data?.ownedNfts;
    if (!Array.isArray(rows) || rows.length > size) throw new GalleryError('Unexpected index response.');
    for (const row of rows) {
      if (tezos && row?.account?.address !== wallet.address)
        throw new GalleryError('Indexer returned an unexpected owner.');
      result.add(edition(wallet.chain, row));
    }
    cursor = tezos ? (rows.length === size ? (n + 1) * size : null) : data.pageKey;
    if (cursor == null) return;
    if (!rows.length || (!tezos && (typeof cursor !== 'string' || !cursor)) || cursors.has(cursor))
      throw new GalleryError('Indexer pagination stalled.');
    cursors.add(cursor);
    await pause(250);
  }
  throw new GalleryError('Reached the per-wallet page limit. Use a smaller playlist.');
}
