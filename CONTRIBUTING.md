# Contributing to Artwork Viewer

If a piece plays perfectly until you put another piece in front of it, **please tell us what you played first**. You may have just saved somebody a weekend.

The easiest PR to review fixes one observable problem, includes a small example we can run offline, and shows that the next piece still works.

## Pick a starting point

- **Found a playback problem?** [File a playback case](https://github.com/fistfulayen/artwork-viewer/issues/new?template=playback.md). A useful report is a contribution in its own right. No code required.
- **Found a possible security or privacy issue?** [Report it privately](https://github.com/fistfulayen/artwork-viewer/security/advisories/new) before opening a public issue, branch or PR. See [SECURITY.md](SECURITY.md).
- **Small fix, test or documentation improvement?** Go straight to a PR. If you have a reproduction but no fix yet, a draft PR is welcome.
- **Planning a new platform, public API, dependency, network service or permission?** [Discuss the idea first](https://github.com/fistfulayen/artwork-viewer/issues). Explain what somebody wants to play, why the current path fails and the smallest change you think would help.

## Your first PR

[Fork the repository](https://github.com/fistfulayen/artwork-viewer/fork). Use Node.js 22.12 or newer. The main CI job uses Node 24. Replace `YOUR-USERNAME` with your GitHub username and pick a branch name that describes your change.

```sh
git clone https://github.com/YOUR-USERNAME/artwork-viewer.git
cd artwork-viewer
git switch -c fix/preserve-edition-seed
npm ci --ignore-scripts
npm run build
node test/source.test.mjs
```

That last command runs a focused test file without launching a browser. Rebuild after changing TypeScript because the tests import the compiled package.

### A real example

An IPFS gateway redirected a directory to the same address with a trailing slash. The artwork loaded, but the redirect dropped the seed. It was drawing the wrong edition. A test that asked “Did a canvas appear?” would have passed.

Try the [regression test](test/source.test.mjs) on its own.

```sh
node --test-name-pattern="seeded IPFS roots" test/source.test.mjs
```

A good PR description can be this short.

> **Preserve the edition seed when opening an IPFS directory**
>
> **Before** — The directory redirect could discard the query. The same work opened with a different seed.
>
> **After** — The resolver supplies the directory slash and preserves the exact query and fragment. The test checks the full URL, including an encoded character and a literal plus sign.
>
> **Control** — A file URL, a signed address and an unknown gateway stay unchanged. Network access and permissions are unchanged.

For your own fix, write a test that fails on the old behavior and passes with your change. Add a nearby case that should stay unchanged. Use original, synthetic inputs. A test should still work if the artist’s server is down.

## Where the change belongs

| What broke | Start here | Example test |
| --- | --- | --- |
| Edition identity, URLs or playlist parsing | [Source](src/source.ts), [IPFS](src/ipfs.ts), [playlist](src/playlist.ts) | [Source](test/source.test.mjs) |
| Loading, retries or navigation | [Player](src/viewer.tsx), [frame lifecycle](src/use-frame.ts) | [Browser](test/browser.test.mjs) |
| Compatibility inside a sandboxed artwork | [Frame adapter](src/frame.ts) | [Frame](test/frame.test.mjs) |
| Wallet import or gallery export | [Collection](gallery/collection.mjs), [indexers](gallery/indexers.mjs), [gallery](gallery/app.jsx) | [Wallet](test/wallet.test.mjs), [gallery UI](test/gallery-browser.test.mjs) |
| A failure blamed on the wrong work | [Observations](lab/observations.mjs), [network](lab/network.mjs) | [Rotation](test/rotation.test.mjs) |
| Gesture, motion, GPU or report evidence | [Inspection](lab/inspect.mjs), [sampling](lab/sampling.mjs), [reports](lab/report.mjs) | [Profiles](test/profiles.test.mjs), [sampling](test/sampling.test.mjs), [Metal](test/metal.test.mjs), [reports](test/report.test.mjs) |
| Exhibition inventory or resume | [Hedvigian adapter](lab/hedvigian.mjs), [gallery runner](lab/gallery-run.mjs) | [Gallery](test/gallery.test.mjs) |

Keep URL decisions in pure functions, browser lifecycle in the player, measurements in the lab and platform rules in adapters. Preserve standalone imports, including the policy and content-kind helpers.

Follow the surrounding style. Keep unrelated cleanup, generated files and version bumps out of the diff. If an agent helped, read the whole diff and verify its claims yourself.

## What we look for in review

1. **The right work.** Preserve chain, contract, string token ID, case, path, repeated query keys, encoding and fragment. Retry only the same work. Never substitute a poster, recording or different edition for a failed live program.
2. **The next work still plays.** Try a cold start and A → B → A. Check that the old frame, audio, listeners and timers stop. Late errors from A must stay with A.
3. **The sandbox holds.** Treat artwork, metadata, playlists and frame messages as untrusted. Keep the opaque origin. Never add `allow-same-origin` to make an artwork play. Check messages against the current frame. For an exception like [Spring’s storage adapter](docs/design.md#storage-inside-an-opaque-frame), explain the exact scope and test that a near match gets no special treatment.
4. **No surprises on the network.** Tests should run without real wallets, credentials or live services. Explain new origins, permissions, dependencies and data flows. Keep retries bounded. Never forward a signed URL to another gateway. No telemetry or automatic uploads. Read the [trust boundaries](docs/design.md#trust-boundaries) before running unfamiliar code.
5. **Evidence we can share.** Summarize observations. Keep private reports, signed links, credentials, wallet exports, generated galleries and third-party artwork out of commits, issues and PR attachments. Only submit material you can share under the [ISC license](LICENSE).

## Check and submit

For code changes, run these checks from the repository root.

```sh
npx playwright install chromium
npm run format:check
npm run check:lab
npm test
git diff --check
```

Use `npm run format` to apply the shared style and inspect the resulting diff. For a docs-only change, check the links and try the instructions you changed. See the [testing guide](docs/testing.md) for the offline walkthrough and the [CI workflow](.github/workflows/test.yml) for consumer tests in Chromium, WebKit and Firefox.

For playback changes, run `npm start` and open [Playback Lab](http://127.0.0.1:4173). Try Next, Previous, Restart and the controls you touched. For UI changes include touch, fullscreen, resizing and audio gestures where relevant. Report browser version, OS, device or emulation, GPU, viewport, pixel ratio, order and timing. Say what you couldn't test. A frame load proves very little, and moving pixels alone cannot establish live generation.

Stage just the files for this fix and review the diff. Substitute your own paths and commit message for this example.

```sh
git add src/source.ts test/source.test.mjs
git diff --cached --check
git diff --cached
git commit -m "Preserve the edition seed when opening an IPFS directory"
git push -u origin HEAD
```

[Open a pull request](https://github.com/fistfulayen/artwork-viewer/compare) from your fork into `fistfulayen/artwork-viewer:main`. Use a title that describes your change, fill in the [PR template](.github/pull_request_template.md), and link any related issue. Update the docs if behavior changed. Follow up on review comments and failing checks in the same branch.

We’ll ask for changes if the fix hides a failure, loosens isolation or special-cases an artist by name. If the behavior is still uncertain, tell us what evidence would settle it.

## For maintainers preparing a release

Run `npm audit`, `npm pack --dry-run` and the [packed consumer tests](docs/testing.md#verify-an-installed-package). Build the tag, source ZIP, skills, React tarball and HTML from the same commit and version. Verify checksums and compare the hosted demo with that build. Keep physical-device evidence separate from CI. Record unsupported hardware and missing checks. Mark candidates as prereleases until verified.
