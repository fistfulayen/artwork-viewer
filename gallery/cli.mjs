import { galleryDocument } from './document.mjs';
import { parseArgs } from 'node:util';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { collection, GalleryError, wallets } from './collection.mjs';
import { collect } from './indexers.mjs';
import { checkDestination } from '../lab/output.mjs';
import { SetupError } from '../lab/errors.mjs';
import { readPlaylist, PlaylistError } from '../dist/playlist.js';
import { sampler } from './sampler.mjs';
import picks from './picks.json' with { type: 'json' };

const help = `Artwork Viewer · Make a gallery
  node gallery.mjs --wallet 0x… --wallet tz1… --out collection.html
  node gallery.mjs --wallet base:0x… --title "After Hours" --out base.html
  node gallery.mjs --playlist works.json --out mix.html
  node gallery.mjs --demo --out demo.html   (online Hedvigian playlists)

Repeat --wallet for each public address. Ethereum (0x…) and Base (base:0x…)
use a local ALCHEMY_API_KEY. Tezos uses TzKT. No signing or wallet connection.
Choose a fresh private file. Review first. Unsolicited tokens can link your IP
to the queried wallet when opened, including via Shuffle or auto advance.`;

async function make() {
  const { values: v } = parseArgs({
    options: {
      wallet: { type: 'string', multiple: true },
      playlist: { type: 'string' },
      demo: { type: 'boolean' },
      out: { type: 'string' },
      title: { type: 'string' },
      help: { type: 'boolean' },
    },
  });
  if (v.help || process.argv.length === 2) {
    console.log(help);
    return;
  }
  if ([v.wallet, v.playlist, v.demo].filter(Boolean).length !== 1 || !v.out?.endsWith('.html'))
    throw new GalleryError('Choose wallets, a playlist or --demo and a new --out file ending in .html.');
  await checkDestination(v.out);
  const payload = v.demo ? await sampler(picks) : await personalGallery(v);
  const html = galleryDocument(__SHELL__, payload);
  await writeFile(v.out, html, { mode: 0o600, flag: 'wx' });
  console.error('Open the HTML file locally. Playing art can contact external hosts.');
}

async function personalGallery(v) {
  const result = collection({ deduplicate: !v.playlist });
  if (v.playlist) {
    if ((await stat(v.playlist)).size > 64 * 1024 * 1024) throw new GalleryError('Playlist exceeds 64 MiB.');
    const data = JSON.parse(await readFile(v.playlist, 'utf8'));
    readPlaylist(data);
    for (const item of data.items ?? [data]) result.add(item);
  } else {
    const key = process.env.ALCHEMY_API_KEY || process.env.ALCHEMY_ETH_MAINNET_API_KEY;
    const accounts = wallets(v.wallet);
    for (const [index, account] of accounts.entries()) {
      console.error('Reading ' + account.chain + ' · ' + (index + 1) + '/' + accounts.length);
      const before = result.items.length;
      await collect(account, key, result);
      console.error('Added ' + (result.items.length - before) + ' editions.');
    }
  }
  const { items, issues } = result;
  console.error(items.length + ' works ready to review.');
  for (const [code, n] of Object.entries(issues)) console.error(code + ' · ' + n);
  if (!items.length) throw new GalleryError('No supported originals found. No gallery written.');
  return { title: v.title?.trim().slice(0, 100) || 'Side A', items, issues };
}

try {
  await make();
} catch (e) {
  console.error(
    e instanceof GalleryError || e instanceof SetupError || e instanceof PlaylistError
      ? e.message
      : e.code === 'EEXIST'
        ? 'File exists. Use a new --out path.'
        : 'Gallery creation failed. Check --help, input, network and output permissions.',
  );
  process.exitCode = 2;
}
