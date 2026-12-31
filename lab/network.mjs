import { note } from './observations.mjs';

// A direct image or video belongs to the lab's main frame. Only navigations
// away from the trusted shell need to be confined to child frames.
export function allowedRequest(request, mainFrame, allowed) {
  const url = new URL(request.url());
  return (
    url.protocol === 'https:' &&
    allowed.has(url.origin) &&
    (!request.isNavigationRequest() || request.frame() !== mainFrame)
  );
}
// Browser routing does not intercept every redirect. Flag an unreviewed
// destination even when the network layer has already followed it.
export function unapprovedRedirect(request, allowed) {
  if (!request.redirectedFrom()) return false;
  const url = new URL(request.url());
  return url.protocol !== 'https:' || !allowed.has(url.origin);
}

// A canvas may simply be drawing numbered bitmaps. Keep only a boolean in
// the report. A sprite or texture collection also warrants a human check.
export function sequenceDetector() {
  const groups = new Map();
  return (url) => {
    const { origin, pathname } = new URL(url);
    if (pathname.length > 2048) return false;
    const match = /^(.*?\D)(\d{2,12})\.(webp|jpe?g|png|avif)$/i.exec(pathname);
    if (!match) return false;
    const [, stem, number, ext] = match;
    const key = origin + stem + '.' + ext.toLowerCase();
    if (!groups.has(key)) {
      if (groups.size >= 64) return false;
      groups.set(key, new Set());
    }
    const ids = groups.get(key);
    if (ids.size >= 512) return false;
    const n = Number(number);
    if (!Number.isSafeInteger(n)) return false;
    ids.add(n);
    for (let start = n - 5; start <= n; start++) {
      if (Array.from({ length: 6 }, (_, i) => start + i).every((id) => ids.has(id))) return true;
    }
    return false;
  };
}

// Each request keeps the row that owned its frame at request time.
// A delayed response must never change the next work's evidence.
export async function watchNetwork(page, attribution, { origin, html, allowed }) {
  const ctx = page.context();
  const requests = new WeakMap();
  const sequences = new WeakMap();
  page.on('request', (req) => requests.set(req, attribution.request(req)));
  page.on('requestfailed', (req) => {
    const row = requests.get(req);
    if (!row || row !== attribution.active || req.failure()?.errorText === 'net::ERR_ABORTED') return;
    note(req.isNavigationRequest() ? 'navigation-failed' : 'resource-failed', row);
  });
  page.on('response', (resp) => {
    const req = resp.request(),
      row = requests.get(req);
    if (!row || attribution.active !== row) return;
    if (unapprovedRedirect(req, allowed)) note('redirect-unapproved', row);
    if (req.resourceType() === 'image' && resp.ok()) {
      if (!sequences.has(row)) sequences.set(row, sequenceDetector());
      if (sequences.get(row)(req.url())) row.numberedImages = true;
    }
    if (req.isNavigationRequest()) row.http = resp.status();
    if (resp.status() >= 400) note(req.isNavigationRequest() ? 'http-error' : 'resource-failed', row);
    const mime = resp.headers()['content-type'] || '';
    if (/^video\/|^image\/(?:gif|apng)/i.test(mime)) row.recorded = true;
  });
  await ctx.routeWebSocket('**/*', (ws) => {
    note('websocket-blocked', attribution.active);
    ws.close();
  });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (
      u.href === origin &&
      route.request().isNavigationRequest() &&
      route.request().frame() === page.mainFrame()
    )
      return route.fulfill({ contentType: 'text/html', body: html });
    if (allowedRequest(route.request(), page.mainFrame(), allowed)) return route.continue();
    note('origin-blocked', requests.get(route.request()) || attribution.active);
    return route.abort('blockedbyclient');
  });
}
