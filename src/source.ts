import { parseGatewayPath, parseIpfsRenderSource } from './ipfs.ts';

export type Medium = 'generative' | 'image' | 'video';
export interface Gateways {
  ipfsGateway?: string;
  onchfsGateway?: string;
  arweaveGateway?: string;
}

function safePath(value: string) {
  const path = value.split(/[?#]/, 1)[0];
  return parseGatewayPath(path) !== null;
}

const ONCHFS_ROOT =
  /^(?:onchfs:\/\/|https:\/\/(?:onchfs\.fxhash2\.xyz|onchain\.versecontent\.com)\/)[a-f0-9]{64}(?:[/?#]|$)/i;

export function isOnchfsSource(value: string) {
  return ONCHFS_ROOT.test(value) && safePath(value);
}

// Never reconstruct search parameters. Some generators read the raw query,
// including ordering, repeated keys, plus signs and percent escapes.
function gateway(base: string, suffix: string): string {
  if (!base.endsWith('/') || /[?#\\]/.test(base) || !browserSource(base)) return '';
  if (!base.startsWith('/') && !/^https?:\/\//i.test(base)) return '';
  return base + suffix;
}

export function resolveArtworkUrl(value: string, gateways: Gateways = {}) {
  const ipfs = gateways.ipfsGateway || 'https://ipfs.io/ipfs/';
  const ar = gateways.arweaveGateway || 'https://arweave.net/';
  const onchain = gateways.onchfsGateway || 'https://onchain.versecontent.com/';
  if (ONCHFS_ROOT.test(value)) {
    if (!safePath(value)) return '';
    const suffix = value.replace(/^(?:onchfs:\/\/|https:\/\/onchfs\.fxhash2\.xyz\/)/i, '');
    return suffix === value ? value : gateway(onchain, suffix);
  }
  if (value.startsWith('ipfs://')) {
    if (!parseIpfsRenderSource(value)) return '';
    return gateway(ipfs, value.slice(7).replace(/^ipfs\//i, ''));
  }
  if (value.startsWith('ar://')) {
    if (!safePath(value) || !/^ar:\/\/[a-zA-Z0-9_-]{43}(?:[/?#]|$)/.test(value)) return '';
    return gateway(ar, value.slice(5));
  }
  return value;
}

export function browserSource(value: string): boolean {
  if (!value || value !== value.trim() || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (/^data:(?:text\/html|image\/[\w.+-]+|video\/[\w.+-]+)[;,]/i.test(value)) return true;
  if (/^\/(?![\\/])/.test(value)) return true;
  try {
    const url = new URL(value);
    return (
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    );
  } catch {
    return false;
  }
}

export interface Transport extends Gateways {
  // Only hosts with a validated, bounded image route should supply this.
  imageProxy?: (uri: string) => string | null;
  frameHandshake?: (uri: string) => { ready: string; request: string } | undefined;
  ipfsAlternates?: readonly string[];
}

export function sourceCandidates(uri: string, options: Transport = {}, proxyFirst = false, exact = false) {
  const primary = exact ? uri : resolveArtworkUrl(uri, options);
  if (!browserSource(primary)) return [];
  if (exact || primary.startsWith('/') || primary.startsWith('data:')) return [primary];
  // A direct HTTPS URL may carry opaque credentials in any query or fragment.
  // Never send those to a second host, even one configured as an alternate.
  if (!uri.startsWith('ipfs://') && /[?#]/.test(uri)) return [primary];
  const parsed = parseIpfsRenderSource(uri);
  if (!parsed) return [primary];
  // Only replicate sources from native IPFS or explicitly configured gateways.
  // Never send arbitrary hosts' signed URLs to a list of public gateways.
  const allowed = [options.ipfsGateway || 'https://ipfs.io/ipfs/', ...(options.ipfsAlternates || [])];
  const base = allowed.find((prefix) => prefix.endsWith('/') && primary.startsWith(prefix));
  if (!base || !primary.slice(base.length).startsWith(parsed.cid)) return [primary];
  const signed = /[?&](?:X-Amz-|X-Goog-|signature=|token=|expires=)/i.test(primary);
  const proxy = proxyFirst && !signed && options.imageProxy?.(uri);
  const alternatives = signed ? [] : allowed.map((prefix) => gateway(prefix, primary.slice(base.length)));
  return [...new Set([...(proxy ? [proxy] : []), primary, ...alternatives].filter(browserSource))];
}

export function artBlocksUrl(chainId: number, contract: string, tokenId: string) {
  if (
    !Number.isSafeInteger(chainId) ||
    chainId < 1 ||
    !/^0x[\da-f]{40}$/i.test(contract) ||
    !/^\d+$/.test(tokenId)
  )
    throw new TypeError('Expected chain ID, EVM contract and decimal token ID');
  return ['https://generator.artblocks.io', chainId, contract, tokenId].join('/');
}
