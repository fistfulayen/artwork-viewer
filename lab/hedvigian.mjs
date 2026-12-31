// Public gallery adapter. No wallet access, database client or login.
import origins from '../examples/hedvigian-origins.json' with { type: 'json' };
import { setTimeout as sleep } from 'node:timers/promises';
import { parseIpfsRenderSource } from '../dist/ipfs.js';
import { readPlaylist } from '../dist/playlist.js';
import { resolveArtworkUrl } from '../dist/source.js';
import { SetupError } from './errors.mjs';
import { digest } from './report.mjs';

export const gallery = 'https://www.hedvigian.com';
const allowedOrigins = new Set(origins);
const token = /^(0x[0-9a-f]{40}|kt1[a-z0-9]{33}):(\d+)$/i;

export async function publicJson(path, request = fetch, wait = sleep) {
  const url = new URL(path, gallery);
  if (url.origin !== gallery || url.username || url.password || !url.pathname.startsWith('/api/'))
    throw new SetupError('Invalid API path.');
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await request(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    }).catch(() => null);
    if (response?.ok) {
      // An API error page or an oversized response is not a playlist.
      const max = 16 * 1024 * 1024;
      if (!response.body || Number(response.headers.get('content-length')) > max)
        throw new SetupError('Invalid gallery response.');
      const chunks = [];
      let length = 0;
      for await (const chunk of response.body) {
        length += chunk.byteLength;
        if (length > max) throw new SetupError('Gallery response too large.');
        chunks.push(chunk);
      }
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
    await response?.body?.cancel();
    // A withdrawn edition is a finding. A gallery outage must not turn
    // every remaining edition into a permanent failed checkpoint.
    if (response?.status === 404 && url.pathname.startsWith('/api/artworks/')) return null;
    if (response && response.status < 500 && response.status !== 429) break;
    if (attempt < 2) await wait(1000 * 2 ** attempt);
  }
  throw new SetupError(
    'Gallery request failed. Check connectivity and resume an existing run after service recovers.',
  );
}

function verify(ok) {
  if (!ok) throw new SetupError('Incomplete gallery inventory. Check the published shows before retrying.');
}

// The global sequence is capped upstream. The groups endpoint retains every
// published placement but lowercases IDs, including case-sensitive Tezos IDs.
async function members(group, get) {
  const ids = group.holdingIds;
  verify(
    Array.isArray(ids) &&
      ids.length === group.holdingsCount &&
      ids.every((id) => typeof id === 'string' && token.test(id)),
  );
  verify(new Set(ids.map((id) => id.toLowerCase())).size === ids.length);
  const slugs = new Map();
  if (ids.some((id) => /^kt1/i.test(id))) {
    const path = '/api/sequence?show=' + encodeURIComponent(group.slug) + '&limit=100&offset=';
    for (let offset = 0; offset < ids.length; ) {
      const page = await get(path + offset);
      verify(
        page.total === ids.length &&
          Array.isArray(page.artworks) &&
          page.artworks.length > 0 &&
          page.artworks.length <= ids.length - offset,
      );
      for (const { slug } of page.artworks) {
        verify(typeof slug === 'string' && token.test(slug.replace('-', ':')));
        const key = slug.replace('-', ':').toLowerCase();
        verify(!slugs.has(key));
        slugs.set(key, /^0x/i.test(slug) ? slug.toLowerCase() : slug);
      }
      offset += page.artworks.length;
    }
  }
  return ids.map((id) => {
    const slug = slugs.size ? slugs.get(id.toLowerCase()) : id.toLowerCase().replace(':', '-');
    verify(slug);
    return { show: group.slug, slug };
  });
}

export async function inventory(get = publicJson, show) {
  const groups = await get('/api/groups?public=1');
  verify(Array.isArray(groups) && groups.length);
  const seen = new Set(),
    entries = [];
  for (const group of groups) {
    verify(typeof group.slug === 'string' && /^[a-z0-9_-]+$/i.test(group.slug) && !seen.has(group.slug));
    seen.add(group.slug);
    if (!show || group.slug === show) entries.push(...(await members(group, get)));
  }
  if (!entries.length) throw new SetupError('No published works found for this selection.');
  return entries.map((entry, index) => ({ ...entry, index }));
}

function transport(uri, type) {
  // Retain original queries and fragments. The gallery relay supplies the
  // document's base directory and serves each dependency under the same CID.
  const url = URL.parse(uri);
  if (url?.protocol === 'https:' && (!allowedOrigins.has(url.origin) || url.username || url.password))
    return uri;
  // Do not move potentially signed query strings to another origin.
  if (
    url?.protocol === 'https:' &&
    [...url.searchParams.keys()].some((k) => /^(?:x-amz-|x-goog-|token$|signature$|expires$)/i.test(k))
  )
    return uri;
  if (
    type === 'generative' &&
    url?.protocol === 'https:' &&
    /(^|\.)arweave\.net$/.test(url.hostname) &&
    /\.html?$/i.test(url.pathname) &&
    !url.searchParams.has('cd')
  ) {
    const root = uri.split('#', 1)[0];
    return root + (root.includes('?') ? '&' : '?') + 'cd=12' + uri.slice(root.length);
  }
  const ipfs = parseIpfsRenderSource(uri);
  // The document relay buffers whole objects and cannot seek. Public
  // videos need Range. Keep credentialed URLs on their original host.
  if (ipfs && type === 'video' && !ipfs.search && !ipfs.hash) {
    const source = resolveArtworkUrl(uri);
    const base = 'https://ipfs.io/ipfs/';
    if (source.startsWith(base + ipfs.cid))
      return 'https://ipfs.filebase.io/ipfs/' + source.slice(base.length);
  }
  if (ipfs && (type === 'generative' || type === 'image')) {
    const parts = [ipfs.cid, ...ipfs.path].map(encodeURIComponent).join('/');
    return gallery + '/api/render/ipfs/' + parts + ipfs.search + ipfs.hash;
  }
  return resolveArtworkUrl(uri);
}

export async function resolveEdition(entry, get = publicJson, origins = []) {
  const { slug, show } = entry;
  const path = '/api/artworks/' + encodeURIComponent(slug) + '?show=' + encodeURIComponent(show);
  const data = await get(path);
  if (!data) return { issue: 'lookup-failed' };
  const ref = data?.label?.token;
  if (
    !ref ||
    typeof ref.tokenId !== 'string' ||
    typeof ref.contract !== 'string' ||
    typeof ref.chain !== 'string' ||
    !['ethereum', 'base', 'tezos'].includes(ref.chain) ||
    (ref.chain === 'tezos') !== /^kt1/i.test(slug) ||
    ref.contract + '-' + ref.tokenId !== slug ||
    data.slug !== slug
  )
    return { issue: 'identity-mismatch' };
  const { type, uri } = data.media ?? {};
  if (!['generative', 'image', 'video'].includes(type) || typeof uri !== 'string' || !uri)
    return { issue: 'missing-media' };
  const publicUrl = URL.parse(uri, gallery);
  if (publicUrl?.origin === gallery && publicUrl.pathname.startsWith('/artwork-previews/'))
    return { issue: 'preview-only' };
  try {
    readPlaylist({ source: uri, type });
    const source = transport(uri, type);
    const origin = new URL(source).origin;
    if (!source.startsWith('data:') && !allowedOrigins.has(origin) && !origins.includes(origin))
      return { issue: 'origin-not-allowed' };
    const [track] = readPlaylist({
      source,
      type,
      provenance: { contract: { chain: ref.chain, address: ref.contract, tokenId: ref.tokenId } },
    });
    return { track, originalHash: digest(uri) };
  } catch {
    return { issue: 'unsupported-source' };
  }
}
