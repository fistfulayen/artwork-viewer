# Artwork Viewer

Run the original digital artwork in a browser. Use the same React player for a single edition, a gallery wall and a repeatable playback test. [Why we built this](docs/design.md) · [Contributing](CONTRIBUTING.md) · [Agent skill](skills/inspect-digital-art/SKILL.md)

**[Try the browser demo](https://fistfulayen.github.io/artwork-viewer/)** · [Download the lab, React package or skill](https://github.com/fistfulayen/artwork-viewer/releases/tag/v0.2.0-rc.2) · [Report a playback case](https://github.com/fistfulayen/artwork-viewer/issues/new/choose)

[![Playback Lab showing the included moving canvas example](docs/playback-lab.png)](https://fistfulayen.github.io/artwork-viewer/)

## Start here

| I want to… | First step |
| --- | --- |
| See a work in a browser | [Open Playback Lab](https://fistfulayen.github.io/artwork-viewer/) and choose **Open artwork +**. |
| Find out why a piece stops after Next | Run the [offline check](#first-audit) and compare cold loads with two rotations. |
| Embed the player | [Use the React component](#use-from-react). React and React DOM are its only runtime dependencies. |
| Contribute a case | [Reduce it to a synthetic example](CONTRIBUTING.md) and add a failing test. |

**This checkout targets 0.2.0-rc.2.** Use the versioned download above for a matching viewer, offline demo and skill. The hosted demo tracks the latest preview. The CLI requires Chromium’s OS sandbox by default. Use optional WebKit only for reviewed works. Physical graphics verification is pending.

[What we learned testing 110 artworks](docs/110-artworks.md) · [Testing guide](docs/testing.md) · [Changes since RC1](CHANGELOG.md)

## First audit

From the repository root, with Node 22.12 or later and npm installed, run the following. The two artworks are bundled. The audit runs offline by default.

```sh
npm ci
npx playwright install chromium
npm run build
node lab/audit.mjs --mobile --cycles 2 --summary --report local-check.json
```

Expect six observations. Index 0 is **Phase drift**, a moving canvas. Index 1 is **Eccentric circles**, an original still. Both should load cold and survive two rotations. The last line should read `Repeated motion observed at indices: 0`. Keep the JSON private and choose a new report name on the next run.

For a visual check, run `npm start` and open [the local lab](http://127.0.0.1:4173). Navigate with the arrows or use **Open artwork + → Try six examples**. One deliberately throws at startup. The browser may still report **Frame only** because the document loaded. The [six-work tutorial](docs/testing.md#try-it-offline) shows how the CLI catches the error.

Run `npm run build:lab` for a single HTML file at `site/index.html`. The interactive lab allows the artwork to make network requests, including when opened from disk. For unfamiliar material use a disposable browser with [independent network isolation](docs/design.md#trust-boundaries).

## Bring your own work

Use a direct source for the exact edition. The example uses a reserved host.

```json
{
  "items": [
    {
      "title": "Example edition",
      "type": "generative",
      "source": "https://artist.example/edition/index.html?seed=9#first",
      "provenance": {
        "contract": {"chain":"evm", "address":"0x0000000000000000000000000000000000000000", "tokenId":"9"}
      }
    }
  ]
}
```

Replace the reserved example URL with a verified direct render. A single item also works. Use `generative` for executable browser documents including scripted SVG, `image` for images, and `video` for original video. These are instructions for mounting media. They say nothing about whether a piece continually generates new states. Supply an explicit type for ambiguous URLs. This loader accepts a subset of DP-1 direct sources. It does no signature, rights or schedule validation.

## Test a playlist

```sh
node lab/audit.mjs --help
node lab/audit.mjs /private/items.json --mobile --origin https://artist.example --settle 6000 --interval 4000 --deadline 60000 --require-motion
```

- **Network.** Repeat `--origin` for each reviewed HTTPS dependency. A blocked request can explain a blank work. Inspect the dependency before granting access.
- **Displays.** Mobile emulation uses 384 × 800 at a pixel ratio of 2.625. Compare `--mobile --dpr 1` for pixel pressure. See [hardware and WebKit checks](docs/testing.md#compare-devices).
- **Timing.** All durations are in milliseconds. Use `--profile examples/profile.json` for per-work settings. The deadline covers each inspection. In the interactive lab, web documents get three minutes and direct images and videos get 25 seconds.
- **Privacy.** JSON goes to stdout unless you set `--report`. Reports omit raw URLs, titles, console messages and screenshots. Fingerprints can identify a known work.

| Result | What to do |
| --- | --- |
| motion-observed | Inspect the mechanism over a longer interval. Check for prerecorded content, finite drawing and interaction. |
| inspect-still-or-interactive | Adjust the dwell or supply the expected gesture. |
| inspect-image-sequence | Six consecutively numbered bitmaps loaded from the same directory. Check for prerecorded frames, sprites or textures. |
| inspect-embedded-media | Inspect a video or animation-capable format. A GIF may contain just one frame. |
| image-loaded / recorded-media | Direct image or video was loaded. Check fidelity and video playback separately. |
| inconclusive / failed / not-run | Inspect the issue codes. Repair the underlying failure and rerun. |

Exit 1 signals unresolved errors, inconclusive or skipped items. With `--require-motion` it also rejects every item lacking motion on both passes and working Next. Exit 2 means setup or input failure. Indices are zero-based. See [evidence and limits](docs/design.md).

## Use from React

Run `npm pack` in the standalone checkout. In your React 19 project, run `npm install /path/to/hedvigian-artwork-viewer-0.2.0-rc.2.tgz`. Import the stylesheet once and give the parent a definite size.

```tsx
import { OnChainArtworkViewer } from '@hedvigian/artwork-viewer';
import '@hedvigian/artwork-viewer/viewer.css';

export function Work({ direct }: { direct: string }) {
  return (
    <div style={{ width: '100%', height: '85dvh' }}>
      <OnChainArtworkViewer
        media={{ type: 'generative', uri: direct }}
        posterPolicy="never"
        stallTimeoutMs={30000}
        onEvidence={signal => console.info(signal)}
        onTerminalError={() => console.warn('Check the original source')}
      />
    </div>
  );
}
```

Keep transport settings under application control. Treat `onReady` as a load signal for the original. `onEvidence` distinguishes a frame load, a frame message, an image, a video and an optional poster. A poster can never trigger `onReady`. Motion and sound require separate checks.

See the [single work](examples/Work.tsx) and [playlist display](examples/Display.tsx). For a Next.js App Router example, copy Display.tsx and [page.tsx](examples/page.tsx) together into a new route. Use React 19. If you embed the TypeScript source directly in a `noEmit` host, enable `allowImportingTsExtensions`. The built package uses standard JavaScript import paths. Import the optional GraphicsCapabilities, PlaybackReport and PlaybackObservation types from the package root. Run `npm run test:consumer` to verify installation, source helpers, strict TypeScript, SSR and browser execution from a packed tarball.

The tarball contains the player, CSS and typed helpers. Use the source checkout for the lab and skill. The `/source`, `/playlist`, `/ipfs`, `/policy` and `/content-kind` exports are separately importable. Use `media.exactSource` for an already playable URL to disable resolution and retries via other gateways. `transport` accepts host-controlled gateways, an image route and a frame readiness protocol. Avoid passing metadata into these settings. A local gallery can keep authentication, indexing and relays entirely separate.

## Agent use

Copy the whole `skills/inspect-digital-art` folder into your agent's skill directory, for example `~/.codex/skills/`. Ask it to audit an edition with this checkout and report playback evidence and unresolved dependencies. The skill is usable independently. Try this task in your agent.

> Use $inspect-digital-art to compare two rotations of the offline playlist with the cold loads. Summarize evidence by item, identify untested interactions and explain what would require a physical GPU. Keep reports private.

ISC licensed. The license covers this software and its synthetic examples. Original works remain subject to their own rights.
