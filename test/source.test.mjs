import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveArtworkUrl, artBlocksUrl, sourceCandidates } from '../dist/source.js';
import { resolveContentKind, contradictsCatalogMediaType } from '../dist/content-kind.js';
import { readPlaylist } from '../dist/playlist.js';
import { OnChainArtworkViewer } from '../dist/viewer.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const seed = '/nested/index.html?fxhash=ab+cd%2F&x=3&x=4#seed';
const hash = 'f'.repeat(64),
  cid = 'Qm' + 'a'.repeat(44);
test('resolve native and legacy transport without changing an edition', () => {
  for (const root of ['onchfs://', 'https://onchfs.fxhash2.xyz/'])
    assert.equal(resolveArtworkUrl(root + hash + seed), 'https://onchain.versecontent.com/' + hash + seed);
  const tx = 'a'.repeat(43);
  assert.equal(resolveArtworkUrl('ar://' + tx + seed), 'https://arweave.net/' + tx + seed);
  assert.equal(
    artBlocksUrl(1, '0x' + '0'.repeat(40), '90071992547409931234')
      .split('/')
      .pop(),
    '90071992547409931234',
  );
  assert.throws(() => artBlocksUrl(1, 'invalid', '3'));
});
test('alternate gateways carry the file, query and fragment, or stay off', () => {
  const opts = { ipfsAlternates: ['https://example.com/ipfs/'] };
  const key = cid + seed;
  assert.deepEqual(sourceCandidates('ipfs://ipfs/' + key, opts), [
    'https://ipfs.io/ipfs/' + key,
    'https://example.com/ipfs/' + key,
  ]);
  const signed = 'https://ipfs.io/ipfs/' + cid + '?X-Amz-Signature=test';
  assert.deepEqual(sourceCandidates(signed, opts), [signed]);
  assert.deepEqual(sourceCandidates('https://example.net/ipfs/' + key, opts), [
    'https://example.net/ipfs/' + key,
  ]);
  assert.deepEqual(sourceCandidates('javascript:alert(1)'), []);
  assert.deepEqual(sourceCandidates('//outside.example/x'), []);
  assert.deepEqual(sourceCandidates('https://name:secret@example.com'), []);
  assert.deepEqual(sourceCandidates('/local/token?seed=9', opts, true, true), ['/local/token?seed=9']);
});
test('SSR defers live code until hydration and keeps image URLs exact', () => {
  const props = {
    media: {
      type: 'generative',
      uri: 'https://example.org' + seed,
      sandbox: { allowSameOrigin: true },
      poster: 'https://thumbnail.invalid',
    },
  };
  const frame = renderToStaticMarkup(React.createElement(OnChainArtworkViewer, props));
  assert.doesNotMatch(frame, /<iframe|example.org|allow-same-origin/);
  const html = renderToStaticMarkup(
    React.createElement(OnChainArtworkViewer, { ...props, media: { ...props.media, type: 'image' } }),
  );
  assert.doesNotMatch(html, /_cb=|thumbnail.invalid|allow-same-origin/);
  assert.match(html, /fxhash=ab\+cd%2F&amp;x=3&amp;x=4#seed/);
});
test('content evidence beats labels and unsupported items require a decision', () => {
  assert.equal(
    resolveContentKind({ prefix: new TextEncoder().encode('<!doctype html>'), contentType: 'video/mp4' }),
    'html',
  );
  assert.throws(() => readPlaylist({ source: 'https://example.org/unknown' }));
  const item = {
    type: 'generative',
    source: 'https://example.org/generator' + seed,
    provenance: { contract: { chain: 'evm', address: '0x123', tokenId: '9007199254740993' } },
  };
  const [track] = readPlaylist({ dpVersion: '1.1.0', items: [item] });
  assert.equal(track.identity.tokenId, item.provenance.contract.tokenId);
  assert.equal(track.source, item.source);
});

test('untrusted gateway addresses stay off image relays and fallback hosts', () => {
  let calls = 0;
  const transport = {
    imageProxy() {
      calls++;
      return '/image';
    },
    ipfsAlternates: ['https://mirror.example/ipfs/'],
  };
  for (const uri of [
    'https://other.example/ipfs/' + cid,
    'https://ipfs.io/ipfs/' + cid + '?access_token=secret',
    'https://ipfs.io/ipfs/' + cid + '#private',
  ])
    assert.deepEqual(sourceCandidates(uri, transport, true), [uri]);
  assert.equal(calls, 0);
});

test('native addresses cannot leave their content root', () => {
  for (const uri of [
    'ipfs://invalid',
    'ipfs://' + cid + '/../file',
    'ar://' + 'a'.repeat(43) + '/%2e%2e/file',
    'ar://abc',
    'ar://' + 'a'.repeat(43) + '/%252e%252e/file',
    'onchfs://' + hash + '/%2fother',
    'https://onchfs.fxhash2.xyz/' + hash + '/%252fother',
  ]) {
    assert.deepEqual(sourceCandidates(uri), []);
    assert.throws(() => readPlaylist({ source: uri, type: 'generative' }));
  }
});

test('only trusted hosts can opt a playlist into local resources', () => {
  for (const source of [
    '/account',
    'https://localhost/private',
    'http://127.0.0.1:8000/image',
    'https://[::1]/image',
    'https://[::7f00:1]/image',
    'https://[64:ff9b::7f00:1]/image',
    'https://100.64.0.1/image',
    'https://10.2.3.4/image',
    'https://172.31.0.4/image',
    'https://192.168.3.4/image',
    'https://169.254.1.1/image',
    'https://[fd01::1]/image',
    'https://[fe80::1]/image',
  ]) {
    const item = { source, type: 'image' };
    assert.throws(() => readPlaylist(item));
    assert.equal(readPlaylist(item, { allowLocal: true })[0].source, source);
  }
  for (const ipfsGateway of ['https://gateway.invalid', 'https://gateway.invalid/?path=/']) {
    assert.deepEqual(sourceCandidates('ipfs://' + cid, { ipfsGateway }), []);
  }
});

test('opening markup distinguishes live SVG, scripts and ambiguous headers', () => {
  for (const [body, contentType, expected] of [
    ['BM is the start of this sentence', 'text/plain', 'binary'],
    ['const template = "<canvas></canvas>"', 'application/javascript', 'script'],
    ['{"template":"<body>"}', 'application/json', 'json'],
    ['<?xml version="1.0"?><!-- file --><svg><script/></svg>', 'text/plain', 'svg'],
    ['<html><svg/></html>', 'text/html', 'html'],
  ])
    assert.equal(resolveContentKind({ prefix: Buffer.from(body), contentType }), expected);
  const bmp = Buffer.alloc(18);
  bmp.write('BM');
  bmp.writeUInt32LE(58, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  assert.equal(resolveContentKind({ prefix: bmp }), 'image');
  for (const medium of ['image', 'generative'])
    assert.equal(contradictsCatalogMediaType(medium, 'svg'), false);
  assert.equal(contradictsCatalogMediaType('video', 'svg'), true);
});

test('ISO media brands distinguish still images and audio from movies', () => {
  for (const [brand, expected] of [
    ['avif', 'image'],
    ['avis', 'image'],
    ['heic', 'image'],
    ['heix', 'image'],
    ['mif1', 'image'],
    ['msf1', 'image'],
    ['M4A ', 'audio'],
    ['mp42', 'video'],
    ['isom', 'video'],
    ['iso5', 'video'],
    ['dash', 'video'],
    ['3gp4', 'video'],
    ['cmfv', 'video'],
    ['M4B ', 'audio'],
    ['hevx', 'image'],
    ['qt  ', 'video'],
    ['????', 'binary'],
  ]) {
    const prefix = Buffer.from('....ftyp' + brand);
    prefix.writeUInt32BE(24);
    assert.equal(resolveContentKind({ prefix, contentType: 'application/octet-stream' }), expected, brand);
  }
  assert.equal(resolveContentKind({ prefix: Buffer.from('....ftyp'), contentType: 'image/avif' }), 'image');
});

test('seeded IPFS roots do not depend on a directory redirect keeping the query', () => {
  const query = '?fxhash=ooExample+%2F&fxiteration=5&fxminter=tz1artist#edition';
  const base = 'https://ipfs.io/ipfs/' + cid;
  for (const root of [base, 'ipfs://' + cid]) {
    assert.equal(resolveArtworkUrl(root + query), base + '/' + query);
    assert.equal(resolveArtworkUrl(root + '/' + query), base + '/' + query);
    assert.equal(resolveArtworkUrl(root + '/file.html' + query), base + '/file.html' + query);
  }
  for (const direct of [
    base + '?fxhash=foo&sig=hidden',
    base + '?fxhash=foo&token=secret',
    base.replace('ipfs.io', 'unknown.test') + query,
  ]) {
    assert.equal(resolveArtworkUrl(direct), direct);
  }
  assert.deepEqual(sourceCandidates(base + query, {}, false, true), [base + query]);
});
