# Contributing a playback case

Describe the intended work, the first observable failure, browser version, OS, physical device or emulation, GPU, pixel ratio, viewport, cold start, queue order and timing. Include the expected result and the limits of your evidence. Keep private reports, signed links, tokens, collection exports and third-party media out of the repository.

1. Minimize to an original offline example in `lab/demo.mjs` or `test/`. For a gateway bug, use a synthetic identifier, directory, repeated query keys and fragment. Include a negative control.
2. Run `npm ci`, `npx playwright install chromium` and `npm test`. Confirm the case fails before the fix. For UI changes try desktop, touch, fullscreen, restart, Next, Previous and audio gestures. Record whether any dependence on a real device remains.
3. Put edition identity and URL handling in pure functions, lifecycle in the player, measurements in the lab and platform decisions in adapters. Keep the opaque frame boundary. No telemetry or automatic public uploads. Run `npm audit` and `npm pack --dry-run` before proposing a release.
4. Send the smallest change with test evidence and documentation. Explain any new network origin, permission or dependency. Use a private channel with maintainers for sensitive security reports.

Contributions must be yours to share under the ISC license.

## Find the right layer

| Change | Entry point | Focused test |
| --- | --- | --- |
| Edition URL or playlist parsing | `src/source.ts`, `src/playlist.ts` | `test/source.test.mjs` |
| Loading, retry and frame messages | `src/viewer.tsx` | `test/browser.test.mjs` |
| Which work owns a failure | `lab/observations.mjs`, `lab/network.mjs` | `test/rotation.test.mjs` |
| Published exhibition inventory, playback and resume | `lab/hedvigian.mjs`, `lab/gallery-run.mjs` | `test/gallery.test.mjs` |
| Gestures, sampling and device checks | `lab/inspect.mjs`, `lab/sampling.mjs`, `lab/metal.mjs` | `test/profiles.test.mjs`, `test/sampling.test.mjs`, `test/metal.test.mjs` |
| Evidence and reports | `lab/report.mjs`, `src/diagnostics.ts` | `test/report.test.mjs`, `test/cli.test.mjs` |

After `npm run build`, run a focused test with `node --test test/source.test.mjs`. Before opening a PR run `npm run format:check`, `npm run check:lab` and `npm test`. Use `npm run format` to apply the shared style. See [the testing guide](docs/testing.md) for all three consumer browsers.

The standalone policy and content-kind helpers also serve host applications that manage their own media and fallback routes. Preserve those imports when changing the built-in player.

## Releasing a candidate

Run `npm run test:consumer` in the checkout to install the packed archive in a temporary project. Use the current package version for the tag, source ZIP, skill ZIP, React tarball and offline HTML. Build from the same commit, verify checksums, and verify the hosted demo against that build. Keep physical-device results separate from CI. Record unsupported hardware and any missing release checks. Keep release candidates marked as prereleases until verified.
