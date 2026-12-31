import { readFile } from 'node:fs/promises';
export async function notices() {
  // Keep license notices in the standalone file even when saved offline.
  const notices = [await readFile('LICENSE', 'utf8')];
  for (const name of ['react', 'react-dom', 'scheduler']) {
    const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8');
    notices.push(name + '\n' + license);
  }
  const text = notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return '<template id="software-licenses">' + text + '</template>';
}
