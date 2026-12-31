import { browserSource, resolveArtworkUrl, type Medium } from './source.ts';

export interface Track {
  title: string;
  type: Medium;
  source: string;
  identity?: { chain: string; contract: string; tokenId: string };
}

export class PlaylistError extends Error {}

function medium(value: unknown, source: string, item: number): Medium {
  if (value === 'generative' || value === 'image' || value === 'video') return value;
  if (value !== undefined) throw new PlaylistError('Unsupported media type at item ' + item);
  const path = source.split(/[?#]/, 1)[0];
  if (/^data:image\/(?!svg)|\.(png|jpe?g|gif|webp|avif)$/i.test(path)) return 'image';
  if (/^data:video\/|\.(mp4|webm|mov|m4v)$/i.test(path)) return 'video';
  if (/^data:(text\/html|image\/svg\+xml)|^onchfs:\/\/|\.(html?|svg)$/i.test(path)) return 'generative';
  throw new PlaylistError('Choose a medium for the ambiguous source at item ' + item);
}

// Playlists cross a different boundary from trusted host component props.
// This filters literal local addresses. It cannot police DNS or redirects.
function localAddress(source: string, relayOrigin?: string) {
  if (source.startsWith('/')) return true;
  if (/^data:/i.test(source)) return false;
  const url = new URL(source);
  const host = url.hostname.replace(/\.$/, '');
  return (
    (typeof location !== 'undefined' && url.origin === location.origin && url.origin !== relayOrigin) ||
    /(?:^|\.)localhost$/.test(host) ||
    /^(?:0|127|10|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+(?:\.\d+){1,2}$/.test(
      host,
    ) ||
    /^\[(?:::.*|64:ff9b:.*|f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*)\]$/.test(host)
  );
}

// Extract the direct-source subset only. The caller handles DP-1 validation,
// signature checks, rights and scheduling before handing items to the viewer.
export function readPlaylist(
  value: unknown,
  options: {
    /** Trusted hosts only. Permits relative and private addresses. */
    allowLocal?: boolean;
    /** Explicit HTTPS host approval for an absolute same-origin rendering route. */
    relayOrigin?: string;
  } = {},
): Track[] {
  if (!value || typeof value !== 'object') throw new PlaylistError('Expected a playlist');
  const list = 'items' in value ? value.items : [value];
  if (!Array.isArray(list) || !list.length) throw new PlaylistError('Empty playlist');
  if (list.length > 10000) throw new PlaylistError('Playlist exceeds 10000 items');
  return list.map((item, index) => {
    const source = item?.source;
    const resolved = typeof source === 'string' ? resolveArtworkUrl(source) : '';
    if (!browserSource(resolved))
      throw new PlaylistError('Expected a direct browser source at item ' + (index + 1));
    if (
      !options.allowLocal &&
      localAddress(resolved, options.relayOrigin?.startsWith('https://') ? options.relayOrigin : undefined)
    )
      throw new PlaylistError(
        'Expected a direct browser source at item ' +
          (index + 1) +
          '. Local addresses require trusted host approval.',
      );
    const ref = item.provenance?.contract;
    const identity =
      typeof ref?.address === 'string' && typeof ref?.chain === 'string' && typeof ref?.tokenId === 'string'
        ? { chain: ref.chain, contract: ref.address, tokenId: ref.tokenId }
        : undefined;
    return {
      title: typeof item.title === 'string' ? item.title : 'Artwork ' + (index + 1),
      type: medium(item.type, source, index + 1),
      source,
      identity,
    };
  });
}
