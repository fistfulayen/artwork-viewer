/** Classify a resource using its bytes first, then its MIME type and path. */
export type MediaContentKind =
  | 'html'
  | 'svg'
  | 'image'
  | 'video'
  | 'audio'
  | 'script'
  | 'style'
  | 'json'
  | 'font'
  | 'wasm'
  | 'text'
  | 'binary';

/** Byte prefixes that identify a container without trusting any header. */
const MAGIC_SIGNATURES: Array<{ kind: MediaContentKind; bytes: number[]; offset?: number }> = [
  { kind: 'image', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }, // PNG
  { kind: 'image', bytes: [0xff, 0xd8, 0xff] }, // JPEG
  { kind: 'image', bytes: [0x47, 0x49, 0x46, 0x38] }, // GIF8
  { kind: 'image', bytes: [0x42, 0x4d] }, // BMP
  { kind: 'image', bytes: [0x00, 0x00, 0x01, 0x00] }, // ICO
  { kind: 'video', bytes: [0x1a, 0x45, 0xdf, 0xa3] }, // Matroska / WebM
  { kind: 'video', bytes: [0x66, 0x74, 0x79, 0x70], offset: 4 }, // ISO-BMFF (mp4/mov/m4v)
  { kind: 'audio', bytes: [0x49, 0x44, 0x33] }, // ID3 (mp3)
  { kind: 'audio', bytes: [0x4f, 0x67, 0x67, 0x53] }, // Ogg
  { kind: 'audio', bytes: [0x66, 0x4c, 0x61, 0x43] }, // FLAC
  { kind: 'wasm', bytes: [0x00, 0x61, 0x73, 0x6d] },
  { kind: 'font', bytes: [0x77, 0x4f, 0x46, 0x46] }, // wOFF
  { kind: 'font', bytes: [0x77, 0x4f, 0x46, 0x32] }, // wOF2
  { kind: 'binary', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
];

const EXTENSION_KINDS: Record<string, MediaContentKind> = {
  html: 'html',
  htm: 'html',
  xhtml: 'html',
  svg: 'svg',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  avif: 'image',
  bmp: 'image',
  ico: 'image',
  apng: 'image',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  m4v: 'video',
  ogv: 'video',
  mp3: 'audio',
  wav: 'audio',
  ogg: 'audio',
  flac: 'audio',
  m4a: 'audio',
  js: 'script',
  mjs: 'script',
  cjs: 'script',
  css: 'style',
  json: 'json',
  map: 'json',
  woff: 'font',
  woff2: 'font',
  ttf: 'font',
  otf: 'font',
  wasm: 'wasm',
  txt: 'text',
  md: 'text',
  glsl: 'text',
  frag: 'text',
  vert: 'text',
};

const MIME_KINDS: Array<{ test: RegExp; kind: MediaContentKind }> = [
  { test: /^image\/svg\+xml$/, kind: 'svg' },
  { test: /^(?:text\/html|application\/xhtml\+xml)$/, kind: 'html' },
  { test: /^image\//, kind: 'image' },
  { test: /^video\//, kind: 'video' },
  { test: /^audio\//, kind: 'audio' },
  { test: /^(?:text|application)\/(?:x-)?(?:java|ecma)script$/, kind: 'script' },
  { test: /^application\/(?:json|ld\+json|manifest\+json)$/, kind: 'json' },
  { test: /^text\/css$/, kind: 'style' },
  { test: /^font\/|^application\/(?:font-woff2?|vnd\.ms-fontobject)$/, kind: 'font' },
  { test: /^application\/wasm$/, kind: 'wasm' },
  { test: /^text\//, kind: 'text' },
];

const HTML_TEXT_PATTERN =
  /<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>]|<script[\s>]|<canvas[\s>]|<meta[\s>]|<frameset[\s>]/i;
const SVG_TEXT_PATTERN = /<svg[\s>]/i;

/** MIME values gateways hand back when they simply do not know. */
const UNINFORMATIVE_MIME = new Set([
  '',
  'application/octet-stream',
  'binary/octet-stream',
  'text/plain',
  'application/unknown',
]);

export function pathExtension(pathname: string): string | null {
  const lastSegment = pathname.split('/').pop() || '';
  const match = lastSegment.match(/\.([a-z0-9]{1,8})$/i);
  return match ? match[1].toLowerCase() : null;
}

export function kindFromMimeType(contentType: string | null | undefined): MediaContentKind | null {
  const mime = contentType?.split(';', 1)[0].trim().toLowerCase() ?? '';
  if (UNINFORMATIVE_MIME.has(mime)) return null;
  return MIME_KINDS.find((entry) => entry.test.test(mime))?.kind ?? null;
}

export function kindFromExtension(pathname: string): MediaContentKind | null {
  const extension = pathExtension(pathname);
  return extension ? (EXTENSION_KINDS[extension] ?? null) : null;
}

function matchesSignature(prefix: Uint8Array, bytes: number[], offset = 0): boolean {
  if (prefix.byteLength < offset + bytes.length) return false;
  return bytes.every((byte, index) => prefix[offset + index] === byte);
}

export function kindFromBytes(prefix: Uint8Array): MediaContentKind | null {
  if (prefix.byteLength === 0) return null;

  for (const signature of MAGIC_SIGNATURES) {
    if (matchesSignature(prefix, signature.bytes, signature.offset)) return signature.kind;
  }

  if (matchesSignature(prefix, [0x52, 0x49, 0x46, 0x46])) {
    const form = new TextDecoder('latin1').decode(prefix.subarray(8, 12));
    if (form === 'WEBP') return 'image';
    if (form === 'WAVE') return 'audio';
    if (form === 'AVI ') return 'video';
  }

  // Text formats are recognised from their opening markup rather than a magic
  // number. Only the first few kilobytes are inspected, which is where a real
  // document declares itself and where a mislabelled binary would not.
  const text = new TextDecoder('utf-8', { fatal: false }).decode(prefix.subarray(0, 4_096));
  const leading = text.replace(/^﻿/, '').trimStart();
  if (SVG_TEXT_PATTERN.test(leading.slice(0, 1_024)) && !HTML_TEXT_PATTERN.test(leading.slice(0, 1_024))) {
    return 'svg';
  }
  if (HTML_TEXT_PATTERN.test(leading.slice(0, 2_048))) return 'html';
  if (leading.startsWith('<?xml') && SVG_TEXT_PATTERN.test(leading.slice(0, 2_048))) return 'svg';

  return null;
}

/**
 * Resolve what a resource is, preferring evidence over labels: sniffed bytes
 * first, then a MIME type the gateway actually committed to, then the path
 * extension. Anything else is reported as opaque binary rather than guessed.
 */
export function resolveContentKind({
  prefix,
  contentType,
  pathname,
}: {
  prefix?: Uint8Array | null;
  contentType?: string | null;
  pathname?: string | null;
}): MediaContentKind {
  const sniffed = prefix ? kindFromBytes(prefix) : null;
  if (sniffed) return sniffed;

  const declared = kindFromMimeType(contentType);
  if (declared) return declared;

  const fromPath = pathname ? kindFromExtension(pathname) : null;
  if (fromPath) return fromPath;

  return 'binary';
}

/** The media_type value the catalog should carry for a sniffed resource. */
export function catalogMediaTypeForKind(kind: MediaContentKind): 'image' | 'video' | 'generative' | null {
  if (kind === 'html') return 'generative';
  if (kind === 'video') return 'video';
  if (kind === 'image' || kind === 'svg') return 'image';
  return null;
}

/**
 * Whether a stored `media_type` is contradicted by what the bytes turned out
 * to be. Kinds that carry no catalog meaning (scripts, fonts, opaque binary)
 * never contradict anything, because a subresource is not the artwork.
 */
export function contradictsCatalogMediaType(
  mediaType: string | null | undefined,
  kind: MediaContentKind,
): boolean {
  const expected = catalogMediaTypeForKind(kind);
  if (!expected || !mediaType) return false;
  return expected !== mediaType;
}
