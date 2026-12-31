// Some on-chain documents write settings even when they never read them back.
// In an opaque frame even accessing window.localStorage throws. Keep a real,
// bounded key/value store inside this document only. Never bridge to the host.
const htmlPrefix = 'data:text/html;base64,';
const spring = 'c3488b5e3fc91fbc379a300e7cbc58ace7e384959de763b16c7251576725b037';

export function needsFrameCheck(uri: string) {
  return uri.length === 24490 && uri.startsWith(htmlPrefix);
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

// Pin the full source, not a title, token ID or user-supplied capability.
// The original scripts and seed stay byte-identical. Unknown versions pass through.
export async function frameSource(uri: string) {
  if (!needsFrameCheck(uri) || !globalThis.crypto?.subtle) return uri;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(uri));
  const hash = Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
  return hash === spring ? withFrameStorage(uri) : uri;
}
