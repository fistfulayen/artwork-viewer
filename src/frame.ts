// Some on-chain documents write settings even when they never read them back.
// In an opaque frame even accessing window.localStorage throws. Keep a real,
// bounded key/value store inside this document only. Never bridge to the host.
const htmlPrefix = 'data:text/html;base64,';
const spring = 'c3488b5e3fc91fbc379a300e7cbc58ace7e384959de763b16c7251576725b037';

// The older Processing runtime in Construction Token and the hash
// history in Moments both touch storage before completing their first draw.
// Only these exact CORS-enabled generator documents qualify.
const artBlocks = new Map([
  [
    'https://generator.artblocks.io/1/0x96a83b48de94e130cf2aa81b28391c28ee33d253/7000079',
    'sha256-iLH75EDyYOiOY1Cx8Td0YDeXQQhvYZXpeFS0Uo9puzI=',
  ],
  [
    'https://generator.artblocks.io/1/0x059edd72cd353df5106d2b9cc5ab83a52287ac3a/2000399',
    'sha256-93V90TTUNW3JfyZljwEE9tege5rRjRLIWpgYTNJN1bQ=',
  ],
]);
const documents = new Map<string, Promise<string>>();

export function needsFrameCheck(uri: string) {
  return artBlocks.has(uri) || (uri.length === 24490 && uri.startsWith(htmlPrefix));
}

// This runs in the artwork's realm. Nothing from the playlist is interpolated.
const storage = `<script>
(() => {
  const values = new Map();
  let size = 0;
  Object.defineProperty(window, 'localStorage', { value: {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index >>> 0] ?? null; },
    getItem(key) { return values.get(String(key)) ?? null; },
    setItem(key, value) {
      key = String(key);
      value = String(value);
      const next = size + value.length + (values.has(key) ? -values.get(key).length : key.length);
      if (next > 524288) throw new DOMException('Frame storage full', 'QuotaExceededError');
      values.set(key, value);
      size = next;
    },
    removeItem(key) {
      key = String(key);
      if (values.has(key)) size -= key.length + values.get(key).length;
      values.delete(key);
    },
    clear() { size = 0; values.clear(); }
  }});
})();
</script>`;

export function withFrameStorage(uri: string) {
  const html = atob(uri.slice(htmlPrefix.length));
  return htmlPrefix + btoa(html.replace('<head>', '<head>' + storage));
}

async function verifiedDocument(uri: string, integrity: string) {
  const response = await fetch(uri, {
    integrity,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || !response.headers.get('content-type')?.toLowerCase().startsWith('text/html'))
    throw Error('Unexpected artwork response');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return withFrameStorage(htmlPrefix + btoa(binary));
}

// Pin the full source, not a title, token ID or user-supplied capability.
// The original scripts and seed stay byte-identical. Unknown versions pass through.
export async function frameSource(uri: string) {
  if (!needsFrameCheck(uri) || !globalThis.crypto?.subtle) return uri;
  const integrity = artBlocks.get(uri);
  if (integrity) {
    // Share only the verified document, never a running frame or storage.
    // Failed checks return to the original URL and can retry on next mount.
    const pending = documents.get(uri);
    if (pending) return pending;
    const source = verifiedDocument(uri, integrity).catch(() => {
      documents.delete(uri);
      return uri;
    });
    documents.set(uri, source);
    return source;
  }
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uri));
  const hash = Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
  return hash === spring ? withFrameStorage(uri) : uri;
}
