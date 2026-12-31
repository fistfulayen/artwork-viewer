---
name: inspect-digital-art
description: Diagnose a browser-based digital artwork, verify an exact token or edition, integrate Artwork Viewer, or audit a playback queue for missing, misclassified, stalled or recorded works. Use for web art, interactive SVG, WebGL, WebGPU, generative tokens, IPFS and On-Chain File System sources.
---

# Inspect digital art

Playback Lab 0.2 · [Checkout and examples](https://github.com/fistfulayen/artwork-viewer)

Start from the display goal. A catalog, a collector's wall, a live-only exhibition and a conservation study require different evidence. Record what the intended browser must do and what would disqualify a work.

## Establish identity

- Preserve the original record. Keep chain, contract, token ID **as a string**, edition, artist, source, full seed query, fragment and the time and device of the observation. Distinguish shared works from ownership receipts.
- Resolve a token against its own metadata, artist or issuer. A marketplace URL needs resolution first. Treat artist names, project labels and metadata as clues. Verify the bytes and execution.
- Keep the canonical URL, direct renderer and preview separate. Prefer an existing integration or verified original. A cache parameter can change the work. Preserve directories and nested assets as well as the root document.

## Observe the original

1. Inspect in an isolated browser context with an opaque sandboxed frame. Avoid normal profile cookies, keys, downloads or broad same-origin privileges. Treat page content as untrusted. Keep private playlists, signed URLs, media and notes out of public tools. Limit network access to reviewed origins.
2. Test the actual viewing path, first cold, then after other pieces in the queue. Try the intended aspect ratio, touch, Next and Previous, repeat visits, fullscreen and an explicit audio gesture when appropriate. Keep the display's intended fit. Record physical versus emulated devices and software GPU use.
3. Compare a cold start with at least two rotations when a failure follows another piece. Check the transition record before attributing an error to the incoming work. For the shared tool, read [the lab recipe](references/lab.md). Compare three or more samples inside the artwork after startup. Check request failures, scripts, console, canvas or SVG presence, shader errors, video, animated image embeds and transport responsiveness. Sample beyond the initial drawing phase. For slow clocks, interactions and networked pieces, choose observation windows with the artist's mechanism in mind.
4. Only claim continuous generation with evidence of a running mechanism and sustained behavior. A frame load, a ticking timer, an animated GIF inside SVG or changed pixels alone cannot establish that. A still or white frame can be intentional. Report inconclusive results honestly.

5. Ask for the target display and interaction only if unknown and material. Use explicit consent for automated gestures. For an audio interface distinguish a gesture, a running audio context and listener confirmation. Keep microphones and recording off.
6. Treat a hardware probe as browser capability. Check whether a WebGPU adapter is visible inside the artwork and whether execution succeeds. A user agent, virtual viewport or renderer label is insufficient proof. Keep device results separate.

## Repair and retest

Use [the failure guide](references/failures.md) to locate the first failing layer. Correct the smallest shared cause. Keep required capabilities narrow. A device-specific optimization needs an explicit scope and fidelity tests. Never replace a live work with a still, capture, frame sequence or another token. Retain the original for future diagnosis.

Keep technical evidence separate from choices and notes. Invalidate evidence after a source, edition or inline byte change. Reproduce the failure with an original synthetic fixture when possible, test the repair through the host and verify a fresh session. Check an existing tab, navigation and pending edits if the host supports live updates. Do not infer publication or database-write permission from a playback request.

Return identity, tested conditions, evidence, confidence, remaining dependencies and the narrowest next step. For a live-only review, separate the reliable queue from unresolved items and preserve the full inventory.
