import { mkdir, writeFile } from 'node:fs/promises';
import { shell } from './shell.mjs';
import { notices } from './notices.mjs';

// Offline builds retain the deterministic test inputs. The published lab
// opens the same four editions as the gallery, with artist credits intact.
let html = await shell();
if (process.argv.includes('--hedvigian')) {
  const { sampler } = await import('../gallery/sampler.mjs');
  const { default: picks } = await import('../gallery/picks.json', { with: { type: 'json' } });
  const first = picks.sets[0];
  const editions = picks.editions.filter((item) => first.tracks.includes(item.id));
  const set = await sampler({ sets: [first], editions });
  const items = set.sets[0].tracks.map((i) => {
    const item = set.items[i];
    return { ...item, title: item.artist + ' · ' + item.title };
  });
  const json = JSON.stringify({ items }).replaceAll('<', '\\u003c');
  html = html.replace(
    '<main',
    () => '<script type="application/json" id="opening-set">' + json + '</script><main',
  );
}
html = html.replace('</html>', (await notices()) + '</html>');
await mkdir('site', { recursive: true });
await writeFile('site/index.html', html);
