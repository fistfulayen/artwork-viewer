# Artwork Viewer

**A React player for digital art and a browser lab for figuring out why the 43rd piece worked yesterday.**

I spent a good chunk of my career trying to get music to play on the Internet. Having apparently learned absolutely nothing from that experience, I started collecting software as art.

**[Make a gallery](https://fistfulayen.github.io/artwork-viewer/gallery/)** · **[Try the browser demo](https://fistfulayen.github.io/artwork-viewer/)** · [Downloads](https://github.com/fistfulayen/artwork-viewer/releases/tag/v0.4.1) · [Report a playback case](https://github.com/fistfulayen/artwork-viewer/issues/new/choose) · [Contribute a fix](https://github.com/fistfulayen/artwork-viewer/blob/main/CONTRIBUTING.md)

[Hedvig and I](https://www.hedvigian.com/) live with a lot of this work. I think of some of Kim Asendorf’s pieces the way I think of a record I didn’t quite get the first time I heard it. Somewhere along the way I went from “I don’t get it” to “Can we put that one on again?”

So I’d like the damn thing to **play**.

You get a piece working in a browser. Great. You hang a screen on the wall. Great. You let it run through the collection and go to bed. In the morning the screen is white.

Did the artist make it white? Is it going to do something at noon? Did the piece *before* this one crash the browser?

My favorite “fix” is to show a screenshot of the work. Imagine pressing Play and getting the album cover.

I got tired of fighting the intricacies of displaying generative art every time I started a new project. I wanted one viewer I could use in the gallery, on the wall, and while putting together a show. I also wanted a way to answer the questions above without spending the night staring at a white rectangle.

So here it is. **Use it.** When you find the next weird thing we haven’t thought of, [show us how to reproduce it](https://github.com/fistfulayen/artwork-viewer/issues/new/choose). Even better, [fix it and send a pull request](CONTRIBUTING.md). Please include a test. I’d love to only learn each of these lessons once.

— Ian Rogers

## Make me a mixtape

I have a lot of art I haven’t seen in a while. I’d like to put some of it on after dinner. I’d also like to finish dinner before I have to learn anything else about IPFS.

[**On Rotation**](https://fistfulayen.github.io/artwork-viewer/gallery/) starts with Kim Asendorf and goes straight to Sir Mix-A-Lot at Dick’s Drive-In. I’ve waited a long time to put those two on the same bill. Follow the yellow pipe in greweb’s *Plottable Pipes*, check the time with Alexis André, then tap Kazuhiro Tanimoto’s sunset for sound.

Three more eight-track mixes from [our collection](https://www.hedvigian.com/).

- [**After Hours**](https://fistfulayen.github.io/artwork-viewer/gallery/#after-hours) — Matt Kane’s moon, Johnny Cash in headphones and a pair of typography experiments. One runs in your browser. The other is a movie. Try pausing it.
- [**Sound Check**](https://fistfulayen.github.io/artwork-viewer/gallery/#sound-check) — Black Flag get the room to themselves. Then Kamau Kamau and Ian Wright paint the audience in, one person at a time.
- [**At Home**](https://fistfulayen.github.io/artwork-viewer/gallery/#at-home) — Look at the floor tiles in Jean-Claude Deutsch’s photo of Serge Gainsbourg and Jane Birkin. Hit Previous. There’s the transition.

Each mix has a photograph, a video, an fxhash piece and programs you can play with. [What to look for as you go](docs/gallery.md#how-to-watch-the-four-mixes).

Heart two pieces, hit **My mix** and **Save gallery**. Open the file you just made. Or download a whole playlist as JSON and load it in [Playback Lab](https://fistfulayen.github.io/artwork-viewer/). The artists retain their rights to their work.

To do that with your own collection, give your coding agent this prompt with your public addresses.

> Use the [Make an Art Gallery skill](https://github.com/fistfulayen/artwork-viewer/blob/v0.4.1/skills/make-art-gallery/SKILL.md) to make me a private gallery called “After Hours”. Combine these public wallets, keep one copy of each edition and give me an HTML file I can open and shuffle. My addresses are …

No signing. Tezos works without a key. Ethereum and Base use an Alchemy key set locally or a playlist your agent already has. Keep credentials out of chat. The file starts with a list so you can pick works you trust. [How it works, privacy and the command line](docs/gallery.md).

## Start here

| I want to… | First step |
| --- | --- |
| See a work in a browser | [Open Playback Lab](https://fistfulayen.github.io/artwork-viewer/) and choose **Open artwork +**. |
| Find out why a piece stops after Next | Run the [offline check](#first-audit) and compare cold loads with two rotations. |
| Run the collection I built this for | [Check every published placement on Hedvigian](#take-it-for-a-spin-through-our-collection). |
| Embed the player | [Use the React component](#use-from-react). React and React DOM are its only runtime dependencies. |
| Contribute a case | [Reduce it to a synthetic example](CONTRIBUTING.md) and add a failing test. |

**Version 0.4.1** puts 20 real editions in the gallery and fixes a sandbox storage error in *Spring*. The playback audit CLI requires Chromium’s OS sandbox by default. Use optional WebKit only for reviewed works. Physical graphics verification is pending.

[What we learned testing 110 artworks](docs/110-artworks.md) · [Testing guide](docs/testing.md) · [Release notes](CHANGELOG.md)

## First audit

From the repository root, with Node 22.12 or later and npm installed, run the following. The two synthetic regression fixtures are bundled. The audit runs offline by default.

```sh
npm ci
npx playwright install chromium
npm run build
node lab/audit.mjs --mobile --cycles 2 --summary --report local-check.json
```

Expect six observations. Index 0 is **Phase drift**, a moving canvas. Index 1 is **Eccentric circles**, an original still. Both should load cold and survive two rotations. The last line should read `Repeated motion observed at indices: 0`. Keep the JSON private and choose a new report name on the next run.

For a visual check, run `npm start` and open [the local lab](http://127.0.0.1:4173). Navigate with the arrows or use **Open artwork + → Run six test cases**. One deliberately throws at startup. The browser may still report **Frame only** because the document loaded. The [six-work tutorial](docs/testing.md#try-it-offline) shows how the CLI catches the error.

Run `npm run build:lab` for a single HTML file at `site/index.html`. The interactive lab allows the artwork to make network requests, including when opened from disk. For unfamiliar material use a disposable browser with [independent network isolation](docs/design.md#trust-boundaries).

## Take it for a spin through our collection

After the [first audit](#first-audit), try this from the latest [source checkout](https://github.com/fistfulayen/artwork-viewer).

These commands use [Hedvigian](https://www.hedvigian.com/) online. Playback executes third-party art. Use an isolated machine and check the [network permissions, report format and resume rules](docs/hedvigian.md) first. Keep reports out of Git. The repository ships no collection artwork.

```sh
npm run hedvigian -- --show andreas-gysin --limit 2 --cycles 2 --out ../first-listen
```

That’s two works, each loaded on its own, then twice around the queue using the actual Next button. Read `../first-listen/review.json` for the works that need a look. A work can play beautifully and still throw an error when you leave it.

Want the whole thing? The first command lists the public exhibitions. The second attempts **every appearance in every published show**, including repeats. Anything it can’t play goes on the review list. Budget several hours or leave it overnight. You can interrupt it and repeat the same command with `--resume`.

```sh
npm run hedvigian -- --list
npm run hedvigian -- --all --out ../long-play
```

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

Run `npm pack` in the standalone checkout. In your React 19 project, run `npm install /path/to/hedvigian-artwork-viewer-0.4.1.tgz`. Import the stylesheet once and give the parent a definite size.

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

- See the [single work](examples/Work.tsx) and [playlist display](examples/Display.tsx). For a Next.js App Router example, copy Display.tsx and [page.tsx](examples/page.tsx) together into a new route. Use React 19.
- If you embed the TypeScript source directly in a `noEmit` host, enable `allowImportingTsExtensions`. The built package uses standard JavaScript import paths.
- Import the optional GraphicsCapabilities, PlaybackReport and PlaybackObservation types from the package root.
- Run `npm run test:consumer` to verify installation, source helpers, strict TypeScript, SSR and browser execution from a packed tarball.

The tarball contains the player, CSS and typed helpers. Use the source checkout for the lab and skill. The `/source`, `/playlist`, `/ipfs`, `/policy` and `/content-kind` exports are separately importable. Use `media.exactSource` for an already playable URL to disable resolution and retries via other gateways. `transport` accepts host-controlled gateways, an image route and a frame readiness protocol. Avoid passing metadata into these settings. A local gallery can keep authentication, indexing and relays entirely separate.

## Agent use

Copy the whole `skills/inspect-digital-art` folder into your agent's skill directory, for example `~/.codex/skills/`. Ask it to audit an edition with this checkout and report playback evidence and unresolved dependencies. The skill is usable independently. Try this task in your agent.

> Use $inspect-digital-art to compare two rotations of the offline playlist with the cold loads. Summarize evidence by item, identify untested interactions and explain what would require a physical GPU. Keep reports private.

ISC licensed. The license covers this software and its synthetic examples. Original works remain subject to their own rights.
