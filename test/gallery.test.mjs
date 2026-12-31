import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gallery, inventory, resolveEdition, publicJson } from '../lab/hedvigian.mjs';
import { inspectBatch, runGallery } from '../lab/gallery-run.mjs';
import { observation } from '../lab/report.mjs';

const evm = '0x' + 'b'.repeat(40);
const tezos = 'KT1' + 'AcB'.repeat(11);
const cid = 'Qm' + 'a'.repeat(44);
const item = (index) => ({ index, slug: evm + '-' + index, show: 'one' });
function documentFor(i, uri, type = 'generative') {
  return {
    slug: item(i).slug,
    label: { token: { contract: evm, chain: 'base', tokenId: String(i), wallet: 'private-wallet' } },
    media: { type, uri, poster: 'https://example.net/poster' },
  };
}

test('published membership includes entries past 1,000, repeats, and case-sensitive paginated Tezos IDs', async () => {
  const ids = Array.from({ length: 1001 }, (_, i) => evm + ':' + i);
  const groups = [
    { slug: 'one', holdingIds: ids, holdingsCount: ids.length },
    { slug: 'two', holdingIds: [ids[0]], holdingsCount: 1 },
    {
      slug: 'three',
      holdingIds: [tezos.toLowerCase() + ':9007199254740993', tezos.toLowerCase() + ':2', ids[0]],
      holdingsCount: 3,
    },
  ];
  const paths = [];
  const entries = await inventory(async (path) => {
    paths.push(path);
    if (path === '/api/groups?public=1') return groups;
    assert(path.startsWith('/api/sequence?show=three&'));
    return {
      artworks: [
        {
          slug: path.endsWith('offset=2')
            ? evm.toUpperCase() + '-0'
            : tezos + '-' + (path.endsWith('offset=0') ? '2' : '9007199254740993'),
        },
      ],
      total: 3,
    };
  });
  assert.equal(entries.length, 1005);
  assert.equal(entries[0].slug, entries[1001].slug);
  assert.equal(entries[1002].slug, tezos + '-9007199254740993');
  assert.equal(entries[1004].slug, entries[0].slug);
  assert.equal(paths.length, 4);
  assert.deepEqual(await inventory(async () => groups, 'two'), [{ ...item(0), show: 'two' }]);
  await assert.rejects(
    inventory(async (path) => (path.startsWith('/api/groups') ? groups : { artworks: [], total: 2 })),
    /Incomplete/,
  );
  await assert.rejects(
    inventory(async () => [{ ...groups[1], holdingsCount: 2 }]),
    /Incomplete/,
  );
});

test('direct original only, exact seed, transport policy, identity checks and allowed origins', async () => {
  const seed = '?fxhash=ab+C%2Fd&n=2&n=3#edition';
  const source = 'https://ipfs.io/ipfs/' + cid + '/dir/index.html' + seed;
  const get = async (path) => {
    assert.equal(path, '/api/artworks/' + item(7).slug + '?show=one');
    return documentFor(7, source);
  };
  const { track } = await resolveEdition(item(7), get);
  assert.equal(track.source, gallery + '/api/render/ipfs/' + cid + '/dir/index.html' + seed);
  assert.equal(track.identity.chain, 'base');
  assert.equal(
    (await resolveEdition(item(7), async () => documentFor(7, 'ipfs://' + cid + seed))).track.source,
    gallery + '/api/render/ipfs/' + cid + seed,
  );
  const signed = source + '-private';
  const resolve = (uri) => resolveEdition(item(7), async () => documentFor(7, uri));
  assert.equal(
    (await resolve(signed.replace('fxhash=', 'token='))).track.source,
    signed.replace('fxhash=', 'token='),
  );
  assert.equal(
    (await resolve('https://arweave.net/test.html' + seed)).track.source,
    'https://arweave.net/test.html' + seed.replace('#', '&cd=12#'),
  );
  assert.equal((await resolve('https://other.invalid/token')).issue, 'origin-not-allowed');
  assert.equal((await resolve('https://127.0.0.1/token')).issue, 'unsupported-source');
  assert.equal((await resolve('/artwork-previews/t.jpg')).issue, 'preview-only');
  assert.equal((await resolve(gallery + '/artwork-previews/t.jpg')).issue, 'preview-only');
  assert.equal((await resolve('')).issue, 'missing-media');
  assert.equal(
    (await resolveEdition(item(7), async () => documentFor(8, source))).issue,
    'identity-mismatch',
  );
  assert.equal(
    (
      await resolveEdition(item(7), (path) =>
        publicJson(path, async () => new Response(null, { status: 404 })),
      )
    ).issue,
    'lookup-failed',
  );
});

test('a failed lookup retains its slot and cannot shift evidence or leak metadata', async () => {
  const entries = [item(4), item(5), item(6)];
  const result = await inspectBatch(
    entries,
    { origins: [] },
    async (path) => {
      const i = Number(path.split('-')[1].split('?')[0]);
      return documentFor(i, i === 5 ? '' : 'https://generator.artblocks.io/work?key=private-source');
    },
    async (tracks, opts) => {
      assert.deepEqual(
        tracks.map((t) => t.identity.tokenId),
        ['4', '6'],
      );
      assert.deepEqual(opts.origins, ['https://generator.artblocks.io', 'https://cdnjs.cloudflare.com']);
      assert.equal(opts.origin, gallery + '/browser-test');
      return {
        rows: tracks.map((track, index) => observation(track, { mode: 'standard', samples: 3 }, index, 0)),
      };
    },
  );
  assert.equal(result.report.rows.length, 2);
  assert.deepEqual(
    result.slots.map((s) => s.local),
    [0, undefined, 1],
  );
  assert.equal(result.slots[1].issue, 'missing-media');
  assert.doesNotMatch(JSON.stringify(result), /wallet|private-source|poster/);
});

test('checkpoint recovery keeps prior evidence, flags outgoing errors and refuses changed runs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gallery-'));
  try {
    const directory = join(dir, 'run');
    const config = {
      directory,
      entries: [item(8), item(9), item(10)],
      batchSize: 2,
      options: { cycles: 1 },
      resume: false,
    };
    const log = () => {};
    const calls = [];
    const inspect = async (batch) => {
      calls.push(batch[0].index);
      if (calls.length === 2) throw Error('stopped');
      return {
        slots: batch.map((e, local) => ({ index: e.index, local })),
        report: {
          cycles: 1,
          rows: batch.flatMap((e, index) =>
            ['cold', 'sequence'].map((phase) => ({
              phase,
              index,
              issues: [],
              result: 'motion-observed',
              advanced: true,
              detached: true,
            })),
          ),
          transitions:
            batch.length === 2 ? [{ from: 0, to: 1, attribution: 'outgoing', issue: 'runtime-error' }] : [],
        },
      };
    };
    await assert.rejects(runGallery(config, inspect, log), /stopped/);
    await assert.rejects(runGallery(config, inspect, log), /new directory/);
    config.resume = true;
    assert.equal(await runGallery(config, inspect, log), 1);
    assert.equal(await runGallery(config, inspect, log), 1);
    assert.deepEqual(calls, [8, 10, 10]);
    const summary = join(directory, 'review.json');
    const { flagged, total } = JSON.parse(await readFile(summary, 'utf8'));
    assert.equal(total, 3);
    assert.deepEqual(
      flagged.map((x) => [x.index, x.reasons]),
      [[8, ['outgoing-runtime-error']]],
    );
    if (process.platform !== 'win32') assert.equal((await stat(summary)).mode & 0o077, 0);
    await assert.rejects(runGallery({ ...config, entries: [item(3)] }, inspect, log), /changed/);
    await assert.rejects(runGallery({ ...config, batchSize: 1 }, inspect, log), /changed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a batch with no original media still accounts for every slot and requests no browser', async () => {
  const entries = [item(0), item(1)];
  const result = await inspectBatch(
    entries,
    { origins: [] },
    async (path) => (path.includes('-0?') ? documentFor(0, '/artwork-previews/t.jpg', 'image') : null),
    async () => assert.fail('No originals'),
  );
  assert.equal(result.report, null);
  assert.deepEqual(result.slots, [
    { index: 0, issue: 'preview-only' },
    { index: 1, issue: 'lookup-failed' },
  ]);
});

test('gallery metadata stays on the public API, bounds bodies and retries only transient failures', async () => {
  const path = '/api/groups?public=1';
  const waits = [];
  const codes = [429, 503, 200];
  const request = async (url, options) => {
    assert.equal(url.href, gallery + path);
    assert.equal(options.redirect, 'error');
    return new Response('[]', { status: codes.shift() });
  };
  for (const invalid of [
    'https://outside.invalid/api/groups',
    '//outside.invalid/api/groups',
    '/api/../login',
    '/admin',
    'https://user@www.hedvigian.com/api/groups',
  ])
    await assert.rejects(publicJson(invalid, request), /Invalid API/);
  assert.equal(codes.length, 3);
  assert.deepEqual(await publicJson(path, request, async (ms) => waits.push(ms)), []);
  assert.deepEqual(waits, [1000, 2000]);
  let calls = 0;
  const missing = async () => {
    calls++;
    return new Response('', { status: 404 });
  };
  await assert.rejects(publicJson(path, missing), /request failed/);
  assert.equal(calls, 1);
  await assert.rejects(
    publicJson(path, async () => new Response('[]', { headers: { 'content-length': '20000000' } })),
    /Invalid gallery/,
  );
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16 * 1024 * 1024));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await assert.rejects(
    publicJson(path, async () => new Response(stream)),
    /too large/,
  );
});

test('session loss stops immediately and resume retries the interrupted batch with its original index', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gallery-'));
  try {
    const directory = join(dir, 'run');
    const config = {
      directory,
      entries: [item(10), item(11), item(12)],
      batchSize: 1,
      options: { cycles: 1 },
      resume: true,
    };
    const calls = [];
    const inspect = async ([entry]) => {
      const { index } = entry;
      calls.push(index);
      const row = { index: 0, issues: [], result: 'image-loaded' };
      const rows = [
        { ...row, phase: 'cold' },
        { ...row, phase: 'sequence', advanced: true, detached: true },
      ];
      const report = { cycles: 1, rows, transitions: [] };
      if (calls.length === 2) report.failure = 'session-error';
      if (index === 11)
        rows[1] = { ...row, phase: 'sequence', result: 'not-run', issues: ['sequence-interrupted'] };
      if (index === 12) {
        rows.shift();
        Object.assign(rows[0], { http: 502, advanced: false, result: 'failed', issues: ['http-error'] });
      }
      return { slots: [{ index, local: 0 }], report };
    };
    const run = () => runGallery(config, inspect, () => {});
    await assert.rejects(run(), /Missing inventory/);
    config.resume = false;
    assert.equal(await run(), 2);
    assert.deepEqual(calls, [10, 11]);
    const files = await readdir(directory);
    assert(!files.includes('batch-000001.json'));
    assert(!files.includes('review.json'));
    const partial = files.find((name) => name.startsWith('interrupted-'));
    assert.equal(
      JSON.parse(await readFile(join(directory, partial), 'utf8')).report.failure,
      'session-error',
    );
    config.resume = true;
    assert.equal(await run(), 1);
    assert.deepEqual(calls, [10, 11, 11, 12]);
    const { flagged } = JSON.parse(await readFile(join(directory, 'review.json'), 'utf8'));
    assert.deepEqual(flagged[0].reasons, ['not-run', 'sequence-interrupted']);
    assert.deepEqual(flagged[1].reasons, ['incomplete', 'failed', 'http-error', 'http-502', 'navigation']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a gallery outage pauses the run without checkpointing missing editions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gallery-'));
  try {
    const directory = join(dir, 'run');
    const config = { directory, entries: [item(0), item(1)], batchSize: 1, options: { origins: [] } };
    let requests = 0;
    const offline = (path) =>
      publicJson(
        path,
        async () => {
          requests++;
          throw new Error('offline');
        },
        async () => {},
      );
    const inspect = (batch, options) =>
      inspectBatch(batch, options, offline, async () => assert.fail('No originals'));
    await assert.rejects(
      runGallery(config, inspect, () => {}),
      /request failed/,
    );
    assert.equal(requests, 3);
    assert.deepEqual(await readdir(directory), ['inventory.json']);
    const restored = (batch, options) =>
      inspectBatch(batch, options, async () => documentFor(batch[0].index, ''));
    assert.equal(await runGallery({ ...config, resume: true }, restored, () => {}), 1);
    const review = JSON.parse(await readFile(join(directory, 'review.json'), 'utf8'));
    assert.deepEqual(
      review.flagged.map((x) => x.reasons),
      [['missing-media'], ['missing-media']],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('IPFS movies keep their full path on a range-capable gateway, never transfer URL credentials', async () => {
  const source = 'https://ipfs.io/ipfs/' + cid + '/dir/movie.mp4';
  const resolve = async (uri) =>
    (await resolveEdition(item(5), async () => documentFor(5, uri, 'video'))).track.source;
  assert.equal(await resolve(source), source.replace('ipfs.io', 'ipfs.filebase.io'));
  for (const suffix of ['?key=private', '#private', '?X-Amz-Signature=private'])
    assert.equal(await resolve(source + suffix), source + suffix);
});
