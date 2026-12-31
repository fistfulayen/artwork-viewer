import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampler } from '../gallery/sampler.mjs';
import picks from '../gallery/picks.json' with { type: 'json' };
import { digest } from '../lab/report.mjs';
import { samples } from '../lab/demo.mjs';

const contract = '0x' + 'b'.repeat(40);
const tokenId = '9007199254740993';
const slug = contract + '-9007199254740993';
const token = { contract, chain: 'ethereum', tokenId: '9007199254740993' };
const source = samples.items[0].source;
const entry = { id: 'a', show: 'first', slug, title: 'Study', artist: 'Studio', sha256: digest(source) };
const edition = {
  slug,
  label: { token: { ...token, wallet: 'never-export' } },
  media: { type: 'generative', uri: source },
};
const groups = [{ slug: 'first', holdingIds: [slug.replace('-', ':')] }];
const sets = ['opening', 'another'].map((id) => ({ id, title: id, tracks: ['a'] }));
const spec = { editions: [entry], sets };

test('sets share an exact edition and export only public fields', async () => {
  const paths = [];
  const data = await sampler(spec, async (path) => {
    paths.push(path);
    return path.startsWith('/api/groups') ? groups : edition;
  });
  assert.deepEqual(paths, ['/api/groups?public=1', '/api/artworks/' + slug + '?show=first']);
  assert.equal(data.items.length, 1);
  assert.deepEqual(
    data.sets.map((s) => s.tracks),
    [[0], [0]],
  );
  assert.equal(data.items[0].source, source);
  assert.equal(data.items[0].provenance.contract.tokenId, token.tokenId);
  assert(!JSON.stringify(data).includes('never-export'));
});

test('missing membership, a different source or a changed token stop a rebuild', async () => {
  for (const data of [
    null,
    { ...edition, slug: 'wrong' },
    { ...edition, media: { ...edition.media, uri: source + '#another' } },
    { ...edition, media: { type: 'image', uri: source } },
  ]) {
    await assert.rejects(
      sampler(spec, async (path) => (path.startsWith('/api/groups') ? groups : data)),
      /changed or unavailable/,
    );
  }
  await assert.rejects(
    sampler(spec, async () => []),
    /changed or unavailable/,
  );
  await assert.rejects(sampler({ ...spec, sets: [sets[0], sets[0]] }), /Invalid sampler/);
  await assert.rejects(sampler({ ...spec, sets: [{ ...sets[0], tracks: ['missing'] }] }), /Invalid sampler/);
});

test('the public program is six short sets of four, with no dangling or duplicate editions', () => {
  const { sets, editions } = picks;
  assert.equal(sets.length, 6);
  assert.equal(new Set(editions.map((e) => e.slug)).size, editions.length);
  assert.deepEqual(new Set(sets.flatMap((s) => s.tracks)), new Set(editions.map((e) => e.id)));
  for (const s of sets) assert.equal(new Set(s.tracks).size, 4);
  for (const e of editions) {
    assert.match(e.sha256, /^[a-f0-9]{64}$/);
    assert(e.artist && e.title && !e.source);
  }
});

test('the original Art Blocks document keeps its bytes, edition and public URI', async () => {
  const bytes = Buffer.from('<html><script>let tokenData = {"tokenId":"' + tokenId + '"};</script>\n</html>');
  const uri = 'https://generator.artblocks.io/1/' + contract + '/' + tokenId;
  const input = { sets, editions: [{ ...entry, sha256: digest(uri), documentHash: digest(bytes) }] };
  const get = async (path) =>
    path.startsWith('/api/groups') ? groups : { ...edition, media: { type: 'generative', uri } };
  const response = (body) => new Response(body, { headers: { 'content-type': 'text/html' } });
  const data = await sampler(input, get, async (url, options) => {
    assert.equal(url, uri);
    assert.equal(options.redirect, 'error');
    return response(bytes);
  });
  assert.equal(data.items[0].original, uri);
  assert.deepEqual(Buffer.from(data.items[0].source.split(',')[1], 'base64'), bytes);
  await assert.rejects(
    sampler(input, get, async () => response('unexpected')),
    /original Art Blocks/,
  );
  await assert.rejects(
    sampler(input, get, async () => new Response(null, { status: 429 })),
    /original Art Blocks/,
  );
});
