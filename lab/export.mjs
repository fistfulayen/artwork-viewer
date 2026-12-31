import { mkdir, writeFile } from 'node:fs/promises';
import { shell } from './shell.mjs';

import { notices } from './notices.mjs';
const html = (await shell()).replace('</html>', (await notices()) + '</html>');
await mkdir('site', { recursive: true });
await writeFile('site/index.html', html);
