const IPFS_CID_PATTERN = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,120})$/;

/** Validate the CID forms this application accepts at its public IPFS routes. */
export function isValidIpfsCid(value: string): boolean {
  return IPFS_CID_PATTERN.test(value);
}

export interface IpfsRenderSource {
  cid: string;
  path: string[];
  search: string;
  hash: string;
}

const MAX_PATH_SEGMENTS = 64;
const MAX_PATH_BYTES = 2_048;

function decodePathSegment(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function isSafeIpfsPath(path: readonly string[]): boolean {
  if (path.length > MAX_PATH_SEGMENTS) return false;

  let pathBytes = 0;
  for (const segment of path) {
    // Route params may have been decoded once. Decode once more only for
    // validation so double-encoded traversal and delimiters cannot sneak into
    // an upstream URL when the segment is encoded again below.
    const decodedAgain = decodePathSegment(segment);
    if (!segment || decodedAgain === null) return false;
    if (segment === '.' || segment === '..' || decodedAgain === '.' || decodedAgain === '..') {
      return false;
    }
    if (/[\\/\u0000-\u001f\u007f]/.test(segment) || /[\\/\u0000-\u001f\u007f]/.test(decodedAgain)) {
      return false;
    }

    pathBytes += new TextEncoder().encode(segment).byteLength;
    if (pathBytes > MAX_PATH_BYTES) return false;
  }

  return true;
}

export function parseGatewayPath(rawPath: string | undefined): string[] | null {
  if (!rawPath) return [];

  const path: string[] = [];
  for (const rawSegment of rawPath.split('/')) {
    if (!rawSegment) continue;
    const segment = decodePathSegment(rawSegment);
    if (segment === null) return null;
    path.push(segment);
  }

  return isSafeIpfsPath(path) ? path : null;
}

/** Extract only an IPFS CID and a safe relative path; the supplied host is never trusted. */
export function parseIpfsRenderSource(uri: string): IpfsRenderSource | null {
  const value = uri.trim();
  let cid: string | undefined;
  let rawPath: string | undefined;
  let search = '';
  let hash = '';

  if (value.startsWith('ipfs://')) {
    const hashAt = value.indexOf('#');
    const withoutHash = hashAt >= 0 ? value.slice(0, hashAt) : value;
    hash = hashAt >= 0 ? value.slice(hashAt) : '';
    const queryAt = withoutHash.indexOf('?');
    const withoutQuery = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash;
    search = queryAt >= 0 ? withoutHash.slice(queryAt) : '';
    const ipfsPath = withoutQuery.slice('ipfs://'.length).replace(/^ipfs\//i, '');
    const parts = ipfsPath.split('/');
    cid = parts.shift();
    rawPath = parts.join('/');
  } else {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

    const pathMatch = url.pathname.match(/(?:^|\/)ipfs\/([^/]+)(?:\/(.*))?$/i);
    if (pathMatch) {
      cid = decodePathSegment(pathMatch[1]) ?? undefined;
      rawPath = pathMatch[2];
    } else {
      const subdomainMatch = url.hostname.match(/^([a-z0-9]+)\.ipfs\./i);
      if (!subdomainMatch) return null;
      cid = subdomainMatch[1];
      rawPath = url.pathname.replace(/^\//, '');
    }
    search = url.search;
    hash = url.hash;
  }

  if (!cid || !isValidIpfsCid(cid)) return null;
  const path = parseGatewayPath(rawPath);
  if (!path) return null;

  return { cid, path, search, hash };
}
