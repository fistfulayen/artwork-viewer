# Artwork Viewer

Run the original digital artwork in a browser. Use the same React player for a single edition, a gallery wall and a repeatable playback test. [Why we built this](docs/design.md) · [Contributing](CONTRIBUTING.md) · [Agent skill](skills/inspect-digital-art/SKILL.md)

**[Try the browser demo](https://fistfulayen.github.io/artwork-viewer/)** · [Download the lab, React package or skill](https://github.com/fistfulayen/artwork-viewer/releases/latest) · [Report a playback case](https://github.com/fistfulayen/artwork-viewer/issues/new/choose)

[![Playback Lab showing the included moving canvas example](docs/playback-lab.png)](https://fistfulayen.github.io/artwork-viewer/)

## New in 0.2

[Download 0.2.0-rc.1](https://github.com/fistfulayen/artwork-viewer/releases/tag/v0.2.0-rc.1) to try these features. The stable download above stays on 0.1 until the hardware checks are complete.

[What we learned testing 110 artworks](docs/110-artworks.md) · [Testing guide](docs/testing.md) · [Change log](CHANGELOG.md)

Try a work in the browser, then measure its behavior with the local harness. **Frame only** means the document loaded. Open Diagnostics to inspect the browser and download a report without the artwork address. Use **Open artwork + → Try six examples** to explore the moving canvas, still, white field, intentional startup failure, touch piece and clock.

## Play something

Open the demo and use Next to switch from Phase drift to Eccentric circles. The downloadable Playback-Lab.html also works locally. The two examples need no connection. Remote artworks still need their own hosts. For private material use a local, isolated copy.

## Develop locally

Use Node 22.12+ with npm in the standalone checkout. The development branch requires Chromium's OS sandbox for tests and audits. See the [trust boundaries](docs/design.md#trust-boundaries) before opening unfamiliar files.

```sh
npm ci
npx playwright install chromium
npm test
npm run build:lab
npm start
```

The standalone HTML file is written to site/index.html. Open http://127.0.0.1:4173 for the development server. Two original, self-contained pieces demonstrate a running canvas and a still. Try the arrows, Restart and fullscreen. **Open artwork** accepts a direct source or a local JSON file. The interactive page runs in your browser and allows the artwork to make network requests. Use a disposable, unprivileged browser for unfamiliar work.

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
node lab/audit.mjs --mobile --cycles 2 --report local-check.json
node lab/audit.mjs /private/items.json --mobile --origin https://artist.example --settle 6000 --interval 4000 --deadline 60000 --require-motion
```

The first command uses offline fixtures and requires a new output path. Use `--profile examples/profile.json` for per-work settings. Compare `--headed`, `--require-hardware` and Apple Silicon `--require-metal` in the [testing guide](docs/testing.md). Repeat `--origin` for each reviewed HTTPS dependency. For WebKit, install it with Playwright and add `--webkit`. Set `CHROME_BIN` for a specific Chromium executable. Timing arguments are milliseconds. Use `--mobile --dpr 1` to investigate pixel pressure at the same touch viewport. The default mobile ratio is 2.625. Compare both reports before drawing conclusions about physical hardware. The deadline covers each inspection. A timeout reports the interrupted phase. Web documents can show their own loading progress in the interactive lab for up to three minutes. The lab gives direct images and videos up to 25 seconds. Run once in isolation and again in a single queue automatically. Redirect stdout to a private JSON report. No screenshots, titles, raw URLs or console messages are written to the report. Source fingerprints can still identify known works.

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

Build a local tarball with `npm pack` in the standalone checkout. Install that tarball in a React 19 app, import the stylesheet once, and size the parent.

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

See the [single work](examples/Work.tsx) and [playlist display](examples/Display.tsx). For a Next.js App Router example, copy Display.tsx and [page.tsx](examples/page.tsx) together into a new route. Use React 19. Import the optional GraphicsCapabilities, PlaybackReport and PlaybackObservation types from the package root. Run `npm run test:consumer` to verify installation, source helpers, strict TypeScript, SSR and browser execution from a packed tarball.

The tarball contains the player, CSS and typed helpers. Use the source checkout for the lab and skill. The `/source`, `/playlist`, `/ipfs`, `/policy` and `/content-kind` exports are separately importable. Use `media.exactSource` for an already playable URL to disable resolution and retries via other gateways. `transport` accepts host-controlled gateways, an image route and a frame readiness protocol. Avoid passing metadata into these settings. A local gallery can keep authentication, indexing and relays entirely separate.

## Agent use

Copy the whole `skills/inspect-digital-art` folder into your agent's skill directory, for example `~/.codex/skills/`. Ask it to audit an edition with this checkout and report playback evidence and unresolved dependencies. The skill is usable independently. Try this task in your agent.

> Use $inspect-digital-art to compare two rotations of the offline playlist with the cold loads. Summarize evidence by item, identify untested interactions and explain what would require a physical GPU. Keep reports private.

ISC licensed. The license covers this software and its synthetic examples. Original works remain subject to their own rights.
