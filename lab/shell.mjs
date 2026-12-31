import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export async function shell({ automation = false } = {}) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('./app.jsx', import.meta.url))],
    bundle: true,
    write: false,
    minify: true,
    jsx: 'automatic',
    format: 'iife',
    define: { __AUTOMATION__: String(automation), 'process.env.NODE_ENV': '"production"' },
  });
  const style = await Promise.all(
    ['../src/viewer.css', './lab.css'].map((p) => readFile(new URL(p, import.meta.url), 'utf8')),
  );
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>Artwork Viewer · Playback Lab</title><style>' +
    style.join('\n') +
    '</style><main id="root"></main><script>' +
    outputFiles[0].text.replaceAll('</script', '<\\/script') +
    '</script></html>'
  );
}
