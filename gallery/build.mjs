import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { notices } from '../lab/notices.mjs';

const ui = await build({ entryPoints: ['gallery/app.jsx'], bundle: true, write: false, minify: true });
const css = await Promise.all(['src/viewer.css', 'gallery/style.css'].map((p) => readFile(p, 'utf8')));
const shell = { css: css.join('\n'), script: ui.outputFiles[0].text, licenses: await notices() };

// One self-contained CLI for agents. The generated HTML contains just the
// viewer and the selected records. Provider code and credentials stay outside.
await mkdir('site/gallery', { recursive: true });
await build({
  entryPoints: ['gallery/cli.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  define: { __SHELL__: JSON.stringify(shell) },
  outfile: 'site/gallery.mjs',
});
