import { generatorDocument } from './art-blocks.mjs';
import { gallery, publicJson, resolveEdition } from '../lab/hedvigian.mjs';
import { GalleryError } from './collection.mjs';

// Resolve only the hand-picked editions. The same work in two sets shares
// one player entry, one heart and one copy in an exported mix.
export async function sampler({ editions, sets }, get = publicJson, request = fetch) {
  const index = new Map(editions.map(({ id }, i) => [id, i]));
  const ids = new Set();
  const playlists = sets.map(({ id, title, note, tracks }) => {
    if (
      !/^[a-z0-9-]+$/.test(id) ||
      ids.has(id) ||
      !tracks.length ||
      new Set(tracks).size !== tracks.length ||
      tracks.some((k) => !index.has(k))
    )
      throw new GalleryError('Invalid sampler playlist.');
    ids.add(id);
    return { id, title, note, tracks: tracks.map((k) => index.get(k)) };
  });
  const used = new Set(playlists.flatMap((s) => s.tracks));
  if (!playlists.length || index.size !== editions.length || used.size !== editions.length)
    throw new GalleryError('Sampler editions and playlists disagree.');

  const groups = await get('/api/groups?public=1');
  const items = [];
  for (const entry of editions) {
    const { slug, show, artist, title, sha256, type, chain, format } = entry;
    const group = groups.find((g) => g.slug === show);
    const mismatch = new GalleryError(
      'Public edition changed or unavailable. Check ' + entry.id + ' before rebuilding.',
    );
    if (!group?.holdingIds.includes(slug.replace('-', ':').toLowerCase())) throw mismatch;
    const { track, originalHash } = await resolveEdition(entry, get);
    // The same URL can be reclassified as a preview. Pin the medium as well
    // as the source, including for opaque CDN addresses without extensions.
    if (
      !track?.identity ||
      track.identity.chain !== chain ||
      track.type !== type ||
      originalHash !== sha256 ||
      (entry.documentHash && type !== 'generative')
    )
      throw mismatch;
    const { contract: address, tokenId } = track.identity;
    const source = entry.documentHash
      ? await generatorDocument(track, entry.documentHash, request)
      : track.source;
    items.push({
      title,
      artist,
      type,
      format,
      source,
      ...(entry.documentHash ? { original: track.source } : {}),
      provenance: { contract: { chain, address, tokenId } },
      hedvigian: gallery + '/a/' + slug + '?show=' + show,
    });
  }
  return { title: playlists[0].title, items, sets: playlists, issues: {} };
}
