# Browser playback, evidence and roadmap

## What we reused

The player grew out of a production gallery. Its most useful unit of reuse was the component that already mounted the work, retried failures and cleaned up on navigation. A separate lab that tested a new iframe implementation could pass while the gallery failed.

We reviewed several upstream projects. [Feral Display](https://github.com/feral-file/ffos-user/tree/develop/components/feral-display) targets a managed device with native playback. The archived [FF Player](https://github.com/feral-file/ff-player) points to the newer stack. [Whitehash](https://github.com/maerzhase/whitehash) focuses on fxhash resolution and preservation. [Art Blocks’ on-chain generator viewer](https://github.com/ArtBlocks/on-chain-generator-viewer) covers contract-backed generators. [ff-source-resolver](https://github.com/feral-file/ff-source-resolver) and [dp1-js](https://github.com/feral-file/dp1-js) address source identification and playlist handling respectively. The missing combination for our workflow was an embeddable browser player and reproducible evidence for mixed collections with the same playback code. These projects remain useful upstream integrations.

## Four boundaries

1. **Identity.** Maintain a durable tuple of chain, contract and string token ID outside the player. Keep the edition, canonical page, raw source, resolved source and preview distinct. Preserve repeated query keys, encoded seed material, case, directory and fragment. Keep a digest of inline documents. A gateway migration requires a verified content mapping. The resolver handles native IPFS, Arweave, and 64-hex OnchFS references including the legacy fxhash2 host. It cannot verify the bytes returned by a gateway.
2. **Presentation.** A host selects the medium using authoritative sources and byte evidence. The player runs HTML and interactive SVG in sandboxed iframes, images in img and videos in video. Contain by default. Change the mounted identity on a transition. Keep playback failures visible and apply bounded deadlines for unattended displays. Retain the original for retry. A thumbnail may describe a catalog entry. Under the default presentation policy a poster is never requested.
3. **Observation.** A load event only proves a lifecycle transition. A host relay can exchange a readiness message with the current opaque frame. Even that message is untrusted. The Playwright runner captures navigation and resource failures, selected browser diagnostics, media hints and visual changes. It never writes to the collection.
4. **Judgment.** Preserve separate evidence for still, finite drawing, recorded loop, interaction, ongoing generation, networked or hardware-dependent behavior. Unknown is valid. Validate geometric fidelity, delayed gestures, sound and changing state over a meaningful interval. Keep the curatorial decision independent.

## How to read an audit

Each cold pass uses a fresh browser context. The sequence pass uses one page, invokes the actual Next control after every item including wraparound, and checks that the player advanced. Mobile Chromium uses a touch viewport of 384 × 800 at 2.625 device pixel ratio. Chromium uses its default graphics policy with the OS sandbox enabled. WebKit emulation does not cover every iOS behavior.

After settling, three artwork-only screenshots are resampled to 144 × 144 RGB using the full rectangle, including its edges. This changes proportions in the measurement buffer only. Both consecutive comparisons must exceed 150 changed channels with an absolute difference greater than five. This is a conservative screening heuristic for visible change. The runner also requires a canvas or SVG and excludes video and obvious animated image hints. A single-frame GIF, a tiny texture, CSS-only work, nested document, a silent browser error, time-driven piece, loading indicator or canvas playing captured frames can defeat these heuristics. A document can misrepresent its own DOM and media elements. Treat frame diagnostics as untrusted. Set a page-level no-referrer policy for media such as video. Use a longer dwell and inspect the source and dependencies. A SHA-256 fingerprint of a URL cannot detect new bytes at the same address.

An interactive work may need the viewer to act. A once-a-day work needs observations at the relevant time boundary. Video requires checking decoded playback and codec support. A GPU work needs a physical-device test with the intended browser and display. A clean run is evidence for the sampled conditions only.

## Trust boundaries

Treat artwork, playlist and all messages as untrusted input. The frame allows scripts and pointer lock with an opaque origin. The host can explicitly enable sandboxed popups. Keep application credentials and unpublished playlists out of render URLs. Use separate media origins and restrict local routes. Never add allow-same-origin for proxied code. Respect response embedding policies. A relay must independently enforce allowed hosts, content identifiers, redirects, byte and time limits and isolation of active content. This project ships no public proxy.

The playlist parser rejects root-relative paths, literal loopback, private and link-local addresses and the current browser origin by default. Only a trusted host can opt into local sources with `readPlaylist(input, { allowLocal: true })`. The instrumented runner can use absolute same-origin media when the host explicitly includes its HTTPS origin in the allowed list. This does not enable private-network literals or grant the frame same-origin privileges. Direct component props are trusted host inputs. Validate the final origin in your application, including server rendering. This check cannot predict DNS, subresources or redirects. Gateway bases must end in a slash. Direct HTTPS URLs with queries or fragments stay on their original host. Treat native IPFS references and their parameters as public when enabling alternate gateways.

The CLI requests offline mode by default and routes browser requests through a list of selected HTTPS origins when online. Browser routing has limits including redirects and non-HTTP protocols. It is not a network security boundary. Use an isolated, unprivileged environment with independent network controls for unfamiliar work. The interactive page has ordinary browser network access. No remote collection, credentials or public artwork fixtures are required for tests.

## Boundaries in 0.2

See the [testing guide](testing.md) for variable sample counts, profiles, graphics evidence, repeated rotations and user gestures. The hardware probe runs separately before and after each batch. The browser-only download contains a smaller set of observations. Original sources stay inside their sandbox and the CLI never uploads reports.

## Further work

More physical browser comparisons, nested-document diagnostics, decoded video checks and content manifests are welcome. Optional DP-1 validation and archival adapters should keep wallet indexing, publication, auth and exhibition decisions with the caller.

## Storage inside an opaque frame

Harm van den Dorpel’s *Stained Unravel, Spring* (token 1) writes a grid to `localStorage` on `pagehide`. Even looking up that property throws in a normal sandbox. This edition has no readback path. On secure origins the viewer verifies the full inline URI against a pinned digest before mounting once. It inserts a small in-memory Storage adapter ahead of the original scripts. The original source stays in the playlist and its scripts and token seed stay byte-identical. The adapter lives only in this frame, has a fixed quota and disappears when you leave. It grants no host access, persistence or additional sandbox permission. Titles and playlist flags cannot opt in other documents. The audit records separate original and transport hashes.

Two public Art Blocks documents use the same isolated store. Jeff Davis’s *Construction Token #399* loads an older Processing runtime, and Florian Zumbrunn’s *Moments – Digital Edition #79* tracks recently seen hashes. The viewer fetches only those two exact HTTPS URLs with Subresource Integrity, no credentials or referrer, no redirects and a deadline. An unavailable or changed document falls back to its original URL, with no adapter. A query, fragment or different token never opts in. A new mount starts with empty storage. The store supports the methods these programs use and makes no promise of persistent history.
