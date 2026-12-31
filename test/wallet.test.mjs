import test from 'node:test';
import assert from 'node:assert/strict';
import { wallets, edition, collection } from '../gallery/collection.mjs';
import { collect, page, query } from '../gallery/indexers.mjs';

const address = '0x' + 'b'.repeat(40);
const tz = 'tz1' + 'a'.repeat(33);
const kt = 'KT1' + 'b'.repeat(33);
const [eth, base, tezos] = wallets([address, 'base:' + address, tz]);
const source = 'https://artist.example/view?seed=1%2B2+a&x=3&x=4#edition';
const metadata = {
  name: 'One',
  artist: 'Test',
  generator_url: source,
  image: 'https://artist.example/preview.png',
};
const tokenId = '900719925474099312345';
const evm = { contract: { address }, tokenType: 'ERC721', balance: '1', tokenId, raw: { metadata } };
const uri = 'ipfs://Qm' + 'b'.repeat(44) + '/?fxhash=ab%2Bc&x=2&x=3#work';
const token = { contract: { address: kt }, standard: 'fa2', tokenId, metadata: { artifactUri: uri } };
const fa2 = { account: { address: tz }, token, balance: '2' };

test('wallet selection validates all input, preserves Tezos case and separates chains', () => {
  assert.deepEqual(wallets([address, 'ethereum:' + address.toUpperCase(), 'base:' + address, tz, tz]), [
    eth,
    base,
    tezos,
  ]);
  for (const s of [
    '0x' + 'a'.repeat(64),
    address + '?more',
    'ethereum:' + tz,
    'base:' + address + ':other',
    '',
    'tz1abc',
  ])
    assert.throws(() => wallets([s]), /public/);
  assert.throws(() => query(eth, null, undefined), /ALCHEMY/);
  assert.equal(query(base, null, 'test').hostname, 'base-mainnet.g.alchemy.com');
  assert.equal(query(tezos, 50).searchParams.get('offset'), '50');
});
test('exact editions, no substitutes, metadata minimization and chain-aware deduplication', () => {
  const result = collection();
  for (const chain of ['ethereum', 'base', 'ethereum']) result.add(edition(chain, evm));
  result.add(edition('tezos', fa2));
  result.add(edition('ethereum', { ...evm, balance: '0' }));
  result.add(edition('ethereum', { ...evm, tokenId: 123 }));
  result.add(edition('ethereum', { ...evm, contract: { address, isSpam: true } }));
  result.add(
    edition('ethereum', {
      ...evm,
      raw: { metadata: { ...metadata, generator_url: 'http://localhost:3000/' } },
    }),
  );
  result.add(edition('tezos', { ...fa2, token: { ...token, metadata: { displayUri: source } } }));
  assert.deepEqual(result.issues, {
    duplicate: 1,
    'invalid-holding': 2,
    flagged: 1,
    'unsupported-source': 1,
    'no-original': 1,
  });
  assert.deepEqual(
    result.items.map((x) => x.source),
    [source, source, uri],
  );
  assert.deepEqual(result.items[2].provenance.contract, { address: kt, chain: 'tezos', tokenId });
  assert(!JSON.stringify(result.items).includes(tz));
  const file = edition('tezos', {
    ...fa2,
    token: { ...token, metadata: { artifactUri: uri, formats: [{ uri, mimeType: 'video/mp4' }] } },
  });
  assert.equal(file.type, 'video');
});
test('indexers page independently, encode opaque cursors and fail closed on partial responses', async () => {
  const result = collection(),
    urls = [];
  const get = async (u) => {
    urls.push(u);
    return urls.length === 1
      ? { ownedNfts: [evm], pageKey: 'a/b+c#d' }
      : { ownedNfts: [{ ...evm, tokenId: '2' }] };
  };
  const skip = async () => {};
  await collect(eth, 'test', result, get, skip);
  assert.equal(urls[1].searchParams.get('pageKey'), 'a/b+c#d');
  assert.equal(result.items.length, 2);
  await collect(
    tezos,
    '',
    result,
    async (u) => (u.searchParams.get('offset') === '0' ? Array(50).fill(fa2) : []),
    skip,
  );
  assert.equal(result.items.length, 3);
  assert.equal(result.issues.duplicate, 49);
  await assert.rejects(
    collect(tezos, '', result, async () => [{ ...fa2, account: {} }]),
    /owner/,
  );
  await assert.rejects(
    collect(eth, 'test', result, async () => ({ ownedNfts: [evm], pageKey: 'again' }), skip),
    /stalled/,
  );
  await assert.rejects(
    collect(eth, 'test', result, async () => ({})),
    /response/,
  );
});
test('no redirects, bounded retries and no credential-bearing error output', async () => {
  let tries = 0;
  const fail = async (url, o) => {
    assert.equal(o.redirect, 'error');
    tries++;
    throw Error('private-key');
  };
  await assert.rejects(
    page(query(eth, null, 'secret'), fail, async () => {}),
    /unavailable after three/,
  );
  assert.equal(tries, 3);
  await assert.rejects(
    page(query(eth, null, 'secret'), async () => new Response('private-key', { status: 401 })),
    /HTTP 401/,
  );
});

test('a curated playlist keeps its repeats and rejects malformed identity labels', () => {
  const list = collection({ deduplicate: false });
  const work = edition('ethereum', evm);
  list.add(work);
  list.add(work);
  list.add({ ...work, provenance: { contract: { chain: 'ethereum', address, tokenId: '1\u202e2' } } });
  assert.equal(list.items.length, 2);
  assert.equal(list.issues['invalid-identity'], 1);
});
test('a rate limit recovers without changing destination', async () => {
  const url = query(tezos);
  const waits = [];
  const values = [429, 200];
  const result = await page(
    url,
    async (input) => {
      assert.equal(input, url);
      return new Response('[]', { status: values.shift() });
    },
    async (ms) => waits.push(ms),
  );
  assert.deepEqual(result, []);
  assert.deepEqual(waits, [1000]);
});
