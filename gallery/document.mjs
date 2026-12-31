// The shell comes entirely from the build. Only JSON can contain artwork data.
// Escaping '<' keeps script delimiters and comment openers inert.
export function galleryDocument({ css, script, licenses }, payload) {
  const data = JSON.stringify(payload).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Artwork Viewer · Gallery</title>
<style>${css}</style><main id="root"></main>${licenses}
<script type="application/json" id="collection">${data}</script>
<script>${script}</script></html>`;
}
