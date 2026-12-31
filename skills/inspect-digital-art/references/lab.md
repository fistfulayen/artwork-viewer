# Running Playback Lab

From an Artwork Viewer source checkout, use Node 22.12 or later and run the following.

```sh
npm ci
npx playwright install chromium
npm test
npm start
```

The lab binds to loopback. A direct source should open the artwork itself. Use a private JSON file containing an object such as the following. Substitute the verified original URL. The example uses a reserved host.

```json
{"items":[{"source":"https://artist.example/edition/index.html?seed=9#first","type":"generative","title":"Test"}]}
```

```sh
node lab/audit.mjs /private/items.json --mobile --origin https://artist.example --settle 6000 --interval 4000 --deadline 60000
```

Without origins the runner operates offline. Allow only the specific HTTPS origins the artwork needs. The allowlist is a diagnostic control. For hostile sources use a disposable environment without internal network access, with separate egress restrictions. Browser routing alone cannot guarantee isolation of every network mechanism. Avoid external services for confidential material.

Each zero-based index has a cold record and an in-order record. Compare sourceHash and transportHash locally. These hash URL strings or data URIs, so hosted bytes may change in place. A failed transport leaves later items untested. Save reports privately. An exit of 0 permits still and recorded works, 1 indicates problems or unmet --require-motion, and 2 indicates setup failure. A passing motion check merits further observation. It never certifies continuous generation.

For integration, install a built package, import OnChainArtworkViewer and @hedvigian/artwork-viewer/viewer.css, and give the parent a definite size. Use posterPolicy="never" on presentation surfaces. Leave authorization, inventory, origin restrictions, signing, notes and scheduling with the host. Limit IPFS retries to routes preserving the requested CID and full suffix. Reuse an existing bounded relay where required.

## Release 0.2 workflow

1. Check the requested display, browser, pixel ratio and expected mechanism. Inspect the direct render as well as the integration. A failed request on a blocked origin might be an audit policy effect.
2. Run `node lab/audit.mjs --mobile --cycles 2 --report private-check.json` for the two local examples. The canvas should have repeatedMotion index 0. The image should load on both rotations. Keep this output private. Supply a new report path on every run.
3. For the six-case deck run `node examples/fixtures.mjs > studies.json` then `node lab/audit.mjs studies.json --mobile --profile examples/studies.json --allow-gestures`. This offline deck is designed to include an error. Inspect index 3, then the touch response and minute hand. The gesture is explicit and targets the synthetic canvas.
4. For a real queue use your own reviewed local profile. Match item indices to the current source list. Modes are standard, slow, interactive, audio, gpu and sequence. Use repeated --origin for approved HTTPS dependencies. Never copy a site's suggested automation. Both --allow-audio and --allow-gestures are needed for an audio gesture. Explicitly get authorization for any potentially consequential action.
5. On a suitable desktop rerun with --require-hardware or --require-metal, omitting --mobile. Inspect graphics.start, graphics.end, transitions, observedMs, changes and detached. A failed hardware probe leaves the artwork untested. Do not silently downgrade.
6. Report the edition, actual browser and emulation, timings, evidence on each phase, the first failure, and the next diagnostic. Distinguish an original still from a preview. Preserve the source and user decisions. Do not write to a catalog unless requested.

For a contribution, replace the work with a minimal original fixture. Include a working successor, a failing control and the check that should distinguish them. Run npm test and npm run test:consumer. Use the repository issue template and share only reproducible, non-identifying evidence.
