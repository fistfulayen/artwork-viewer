// Test the actual archive from a temporary, independent React installation.
import { mkdtempSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium, webkit, firefox } from 'playwright';
const cwd = mkdtempSync(join(tmpdir(), 'viewer-consumer-'));
const pack = Object.values(
  JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', cwd], { encoding: 'utf8' })),
)[0];
const latest = readFileSync('CHANGELOG.md', 'utf8').match(/^## (\S+)/m)?.[1];
assert.equal(pack.version, latest, 'Package and first changelog entry must have the same version');
assert(pack.files.every((f) => /^(dist\/|README.md$|src\/viewer.css$|LICENSE$|package.json$)/.test(f.path)));
writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
const run = (bin, args) => execFileSync(bin, args, { cwd, stdio: 'inherit' });
run('npm', [
  'install',
  '--ignore-scripts',
  '--no-fund',
  '--no-audit',
  './' + pack.filename,
  'react@19',
  'react-dom@19',
  '@types/react@19',
  '@types/react-dom@19',
  'typescript@5.9.3',
]);
for (const file of ['Work.tsx', 'Display.tsx', 'page.tsx']) copyFileSync('examples/' + file, join(cwd, file));
writeFileSync(
  join(cwd, 'demo.tsx'),
  `
import {createRoot,hydrateRoot} from 'react-dom/client';
import {OnChainArtworkViewer} from '@hedvigian/artwork-viewer';
import type {PlaybackReport} from '@hedvigian/artwork-viewer';
import {Work} from './Work';
const source='data:text/html,'+encodeURIComponent('<canvas></canvas><script>document.querySelector("canvas").width=529</script>');
const root=document.getElementById('root')!;
const media=JSON.parse(decodeURIComponent(root.dataset.media || 'null'));
if(media) {
 const record=(e:string)=>root.dataset.events=(root.dataset.events||'')+e;
 const transport = root.dataset.handshake ? {frameHandshake:()=>({ready:'paint',request:'check'})} : undefined;
 hydrateRoot(root,<OnChainArtworkViewer media={media} transport={transport} stallTimeoutMs={2500}
   onEvidence={record} onTerminalError={()=>record('failed')}/>,{onRecoverableError:()=>record('mismatch')});
} else createRoot(root).render(<Work direct={source}/>);
`,
);
run('./node_modules/.bin/tsc', [
  '--strict',
  '--target',
  'ES2022',
  '--module',
  'ESNext',
  '--moduleResolution',
  'bundler',
  '--jsx',
  'react-jsx',
  '--noEmit',
  'demo.tsx',
  'page.tsx',
]);
run('node', [
  '--input-type=module',
  '-e',
  `
import {createElement} from 'react';
import {renderToStaticMarkup,renderToString} from 'react-dom/server';
import {writeFileSync} from 'node:fs';
import {OnChainArtworkViewer} from '@hedvigian/artwork-viewer';
const html=renderToStaticMarkup(createElement(OnChainArtworkViewer,{media:{type:'image',uri:'https://demo.invalid/test.png'}}));
if(!html.includes('test.png'))throw Error('SSR failed');
const sources = {
 image:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>'),
 generative:'data:text/html,'+encodeURIComponent('<canvas></canvas>'),
 handshake:'data:text/html,'+encodeURIComponent('<canvas></canvas><script>addEventListener("message",()=>parent.postMessage({type:"paint"},"*"))</script>'),
 video:'data:video/webm;base64,AA==',
};
for (const [type,uri] of Object.entries(sources)) {
 const media={type:type==='handshake'?'generative':type,uri};
 const content=renderToString(createElement(OnChainArtworkViewer,{media,stallTimeoutMs:2500}));
 writeFileSync(type+'.html','<!doctype html><div id="root" '+(type==='handshake'?'data-handshake="true"':'')+' data-media="'+encodeURIComponent(JSON.stringify(media))+'">'+content+'</div>');
}
for(const name of ['source','playlist','ipfs','policy','content-kind'])await import('@hedvigian/artwork-viewer/'+name);
`,
]);
await build({
  absWorkingDir: cwd,
  entryPoints: ['demo.tsx'],
  bundle: true,
  jsx: 'automatic',
  outfile: 'app.js',
});
writeFileSync(
  join(cwd, 'index.html'),
  '<!doctype html><link rel="stylesheet" href="app.css"><div id="root"></div><script src="app.js"></script>',
);
const engine = process.argv[2] ?? 'chromium';
const browser =
  engine === 'chromium'
    ? await chromium.launch({ chromiumSandbox: true, executablePath: process.env.CHROME_BIN })
    : await { webkit, firefox }[engine].launch();
try {
  const page = await browser.newPage();
  const origin = 'https://consumer.invalid/';
  const fixtures = new Set([
    'index.html',
    'app.css',
    'app.js',
    'image.html',
    'generative.html',
    'handshake.html',
    'video.html',
  ]);
  // A synthetic HTTPS origin works across engines, including WebKit where
  // offline mode can reject file navigations. No request goes to the network.
  await page.route('**/*', (route) => {
    const url = route.request().url();
    const name = url.slice(origin.length);
    return url.startsWith(origin) && fixtures.has(name)
      ? route.fulfill({ path: join(cwd, name) })
      : route.abort();
  });
  await page.goto(origin + 'index.html');
  await page.frameLocator('iframe').locator('canvas[width="529"]').waitFor({ timeout: 10000 });
  assert((await page.locator('iframe').boundingBox()).height > 250);
  const signals = [];
  page.on('pageerror', (err) => assert.fail(err.message));
  for (const type of ['image', 'generative', 'handshake', 'video']) {
    await page.goto(origin + type + '.html');
    if (type === 'image')
      assert(await page.locator('img').evaluate((el) => el.complete && el.naturalWidth > 0));
    // Hydrate only after the browser has finished parsing and loading the page.
    await page.addScriptTag({ path: join(cwd, 'app.js') });
    await page.waitForFunction(() => document.querySelector('#root').dataset.events, undefined, {
      timeout: 6000,
    });
    signals.push(await page.locator('#root').getAttribute('data-events'));
    if (type === 'image')
      assert.equal(await page.locator('img').evaluate((el) => getComputedStyle(el).opacity), '1');
    else if (type !== 'video') await page.frameLocator('iframe').locator('canvas').waitFor({ timeout: 3000 });
  }
  assert.deepEqual(signals, ['image-loaded', 'frame-loaded', 'frame-signalled', 'failed']);
  console.log(
    'Verified React installation, types, SSR, delayed hydration, CSS and sandbox execution',
    engine,
    pack.filename,
  );
} finally {
  await browser.close();
}
