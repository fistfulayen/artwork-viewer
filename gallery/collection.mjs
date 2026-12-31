import { readPlaylist } from '../dist/playlist.js';

const evm = /^0x[\da-f]{40}$/i;
const tz = /^(tz[1-4]|KT1)[1-9A-HJ-NP-Za-km-z]{33}$/;
const decimal = /^\d+$/;
export class GalleryError extends Error {}

export function wallets(values) {
  const unique = new Map();
  for (const value of values) {
    const [chain, raw, extra] = value.includes(':')
      ? value.split(':')
      : [tz.test(value) ? 'tezos' : 'ethereum', value];
    if (extra !== undefined || !valid(chain, raw))
      throw new GalleryError('Expected a public 0x or Tezos address. Use base:0x… for Base.');
    const address = chain === 'tezos' ? raw : raw.toLowerCase();
    unique.set(chain + ':' + address, { chain, address });
  }
  return [...unique.values()];
}

function valid(chain, address) {
  if (typeof address !== 'string') return false;
  return chain === 'tezos' ? tz.test(address) : ['ethereum', 'base'].includes(chain) && evm.test(address);
}

function text(value) {
  return typeof value === 'string'
    ? value
        .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
        .slice(0, 160)
    : '';
}

function kind(source, mime, role) {
  if (typeof source !== 'string') return;
  if (typeof mime === 'string') {
    if (/^application\/x-directory/i.test(mime)) return 'generative';
    if (/^(text\/html|image\/svg\+xml)/i.test(mime)) return 'generative';
    if (/^image\//i.test(mime)) return 'image';
    if (/^video\//i.test(mime)) return 'video';
    if (/^(audio|model)\//i.test(mime)) return 'unsupported';
  }
  // Prefer an unambiguous extension/data type to the role of a metadata field.
  try {
    return readPlaylist({ source })[0].type;
  } catch {
    if (/\.(mp3|wav|ogg|flac|glb|gltf|zip|pdf)([?#]|$)/i.test(source)) return 'unsupported';
    if (
      role === 'artifactUri' &&
      source.startsWith('ipfs://') &&
      URL.parse(source)?.searchParams.get('fxhash')
    )
      return 'generative';
    if (role === 'image') return 'image';
    if (role === 'generator_url' || role === 'animation_url') return 'generative';
  }
}

// Only edition metadata can supply the original. Never fall through to an
// image because the declared generator or moving source was invalid.
export function edition(chain, row) {
  const tezos = chain === 'tezos';
  const token = tezos ? row?.token : row;
  const meta = tezos ? token?.metadata : token?.raw?.metadata;
  const contract = token?.contract;
  const { tokenId } = token ?? {};
  if (contract?.isSpam || row?.isSpam) return { issue: 'flagged' };
  if (
    !valid(chain, contract?.address) ||
    (tezos && !contract.address.startsWith('KT1')) ||
    typeof tokenId !== 'string' ||
    !decimal.test(tokenId) ||
    (tezos ? token.standard !== 'fa2' : !['ERC721', 'ERC1155'].includes(token.tokenType)) ||
    typeof row.balance !== 'string' ||
    !/^[1-9]\d*$/.test(row.balance)
  )
    return { issue: 'invalid-holding' };
  const roles = tezos ? ['artifactUri'] : ['generator_url', 'animation_url', 'image'];
  const role = roles.find((k) => meta?.[k] != null && meta[k] !== '');
  if (!role) return { issue: 'no-original' };
  const source = meta[role];
  const format = Array.isArray(meta.formats) ? meta.formats.find((f) => f?.uri === source) : null;
  const type = kind(
    source,
    format?.mimeType ?? (role === 'image' ? token.image?.contentType : undefined),
    role,
  );
  return {
    source,
    type,
    title: text(meta.name) || text(token.name) || '#' + tokenId,
    artist: text(meta.artist) || text(meta.artist_name),
    collection:
      text(meta.collection_name) ||
      text(token.collection?.name) ||
      text(contract.name) ||
      text(contract.alias),
    provenance: {
      contract: { chain, address: tezos ? contract.address : contract.address.toLowerCase(), tokenId },
    },
  };
}

export function collection({ deduplicate = true } = {}) {
  const items = [],
    issues = {},
    seen = new Set();
  let bytes = 0;
  function skip(reason) {
    issues[reason] = (issues[reason] ?? 0) + 1;
  }
  function add(value) {
    if (value?.issue && !value.source && ['flagged', 'invalid-holding', 'no-original'].includes(value.issue))
      return skip(value.issue);
    if (typeof value?.source !== 'string') return skip('unsupported-source');
    let track;
    try {
      [track] = readPlaylist({
        source: value.source,
        title: value.title,
        type: value.type,
        provenance: value.provenance,
      });
    } catch {
      return skip('unsupported-source');
    }
    const { source, type, identity } = track;
    const item = {
      title: text(track.title) || 'Untitled',
      source,
      type,
      artist: text(value.artist),
      collection: text(value.collection),
    };
    if (identity) {
      if (Object.values(identity).some((x) => !x || text(x) !== x)) return skip('invalid-identity');
      const { chain, tokenId } = identity;
      const contract = evm.test(identity.contract) ? identity.contract.toLowerCase() : identity.contract;
      item.provenance = { contract: { chain, address: contract, tokenId } };
      const key = JSON.stringify([chain, contract, tokenId]);
      if (deduplicate && seen.has(key)) return skip('duplicate');
      seen.add(key);
    }
    bytes += Buffer.byteLength(JSON.stringify(item)) + 1;
    if (items.length >= 10000 || bytes > 60 * 1024 * 1024)
      throw new GalleryError('Collection too large. Split into smaller galleries.');
    items.push(item);
  }
  return { items, issues, add };
}
