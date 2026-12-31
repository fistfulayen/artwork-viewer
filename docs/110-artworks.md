# What We Learned Testing 110 Digital Artworks in a Browser

An artwork sat on a blank screen. Its document had loaded. The player let us advance. On a different machine, the same edition drew two changing frames and kept going. Which machine should a curator believe?

We needed to know three things. Did we open the right edition? Did it produce the intended experience on the target display? Would the next work start after it?

## What we measured

The first audit covered 110 candidate rows from a private collection review. We could link 99 rows to 98 distinct tokens. One token occurred twice. We retained the 11 unresolved edition choices in the denominator. The first screen used a touch viewport with software graphics and a sandboxed player. This was browser emulation. It says little about a particular phone’s GPU.

| First review | Rows |
| --- | ---: |
| Repeat motion evidence | 49 |
| Unresolved playback, including timeouts | 22 |
| Specific technical blocker | 3 |
| Interaction needed | 3 |
| Photographic sequences | 2 |
| Images or recordings | 9 |
| Fixed composition, finite drawing or refinement | 11 |
| Exact edition needed | 11 |
| **Total** | **110** |

These categories incorporate manual inspection and describe that snapshot. They are not automated predictions of artistic intent. We counted a repeated token once when making a viewing queue. A curator can also deliberately choose a still or a sequence of photographs.

## The second machine

We selected 14 unresolved editions for a follow-up on an Apple M4 with Chrome 159. The desktop viewport was 1160 × 820 at pixel ratio 1. We checked Metal and a WebGL 2 context before and after each batch, and checked a WebGPU adapter independently. We compared three samples inside each executable work after startup, first in a fresh context and again after another work. We allowed 70 seconds between the first and last samples for a clock.

**Eleven of the 14 showed motion on both passes.** One original PNG loaded as an image. An interactive player stayed idle without a gesture. A fourth category mattered most for diagnosis. One program threw an exception twice although the browser offered a hardware WebGPU adapter. Next worked on every attempted transition.

This was a deliberately selected subset. Hardware, viewport, density, browser and timing differed. We cannot assign the improvement to the GPU alone or extrapolate an 11/14 rate to other collections. A short animation could also be a finite drawing or an animated loader. We still inspect the mechanism.

## How to investigate a blank screen

1. **Keep the seed intact.** A marketplace thumbnail can depict another moment or a different edition. Compare chain, contract, string token ID, directory, full search string and fragment. A changed query can change the work.
2. **Trace the first missing dependency.** A successful HTML response can hide a missing script, texture, seed service or socket. An IPFS directory needs a gateway that preserves relative paths. For Arweave, keep the transaction and path together. An obsolete fxhash link can point at an OnchFS identifier. Verify the same identifier and seed on another transport before blaming the generator. Host availability alone cannot determine a platform’s status.
3. **Measure beyond startup.** A script can draw once, request a gesture, refine a fixed composition, or change only when a minute turns. A recording drawn onto a canvas can change every pixel. Numbered image fetches can be photographs or textures. Check the underlying work before classifying it.
4. **Take a second lap.** We reproduced a case where an exception from an outgoing frame appeared against a healthy successor. The regression fixture throws during pagehide and then mounts a moving canvas. Check frame detachment and the next work independently.
5. **Leave the failure visible.** A preview can conceal a broken renderer. Preserve the original and the diagnostic. A collector can make an informed exception only if they know which medium they saw.

## Reproduce the method

[Run the synthetic examples](testing.md). The moving canvas, still, blank field, startup error, touch interaction and clock are original to this project. The [transition test](../test/rotation.test.mjs) exercises two laps. Only aggregate observations from the collection appear here. The private sources, selections, recordings and individual reports are excluded.
