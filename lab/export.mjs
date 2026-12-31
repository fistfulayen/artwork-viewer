import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { shell } from './shell.mjs';

// Keep license notices in the standalone file even when saved offline.
const notices = [await readFile('LICENSE', 'utf8')];
for (const name of ['react', 'react-dom', 'scheduler']) {
  const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8');
  notices.push(name + '\n' + license);
}
const text = notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const html = (await shell()).replace(
  '</html>',
  '<template id="software-licenses">' + text + '</template></html>',
);
await mkdir('site', { recursive: true });
await writeFile('site/index.html', html);
