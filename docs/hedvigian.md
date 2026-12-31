# The Hedvigian collection run

[Hedvigian](https://www.hedvigian.com/) is a moving target. A show can change and a work can be in more than one show. The harness reads the public gallery each time you start. It never needs a wallet, account, API key or database connection.

## Before you start

Use the latest source checkout with Node 22.12 or newer. Run `npm ci` and `npx playwright install chromium`. Use a disposable machine or isolated account with no credentials or access to sensitive networks. Chromium must be able to start with its OS sandbox.

This is an **online, opt-in** test. The standard [offline tutorial](testing.md#try-it-offline) and continuous integration use synthetic fixtures. A gallery outage should never block a contributor’s pull request.

## Pick a starting point

```sh
npm run hedvigian -- --list
npm run hedvigian -- --list --show kim-asendorf
npm run hedvigian -- --show kim-asendorf --start 11 --limit 1 --mobile --out ../one-work
```

The first command lists exhibitions. The second prints zero-based indices and exact public slugs for that show. The third tests the work currently at index 11. Check the index again if the show changes.

## Run everything

```sh
npm run hedvigian -- --all --out ../long-play
```

Every appearance gets a slot, including recurring works. The inventory reads `/api/groups?public=1` in exhibition order. The combined sequence has returned only the first 1,000 placements. The groups endpoint lowercases contract addresses, so the harness also pages through each Tezos show's sequence to recover the exact spelling. A missing page or a count mismatch stops the run before playback.

For each slot we ask the public artwork API for that edition in that show. The token ID stays a string. We check the contract, token ID, chain family and slug before selecting the gallery’s media. Missing originals, local preview paths and unsupported sources go on the review list. No thumbnails, screenshots or other editions are substituted.

The lab starts each playable edition cold, then uses **Next** through a batch of eight, including the wrap back to the first work. A new batch gets a new browser. Transitions across batch boundaries are untested. A missing source keeps its inventory position but does not enter the playback queue. If a timeout interrupts a rotation, remaining items in that rotation are marked `not-run`. The next batch still runs.

Use `--batch 2` with `--start N --limit 2` to investigate an adjacent pair. Add `--cycles 2` for two rotations. Use `--headed` to watch, `--mobile` for touch emulation or `--require-metal` on a suitable Mac. See [device checks](testing.md#compare-devices). A full run can take hours and make thousands of requests. Lookups run one at a time, with playback between batches. Start small, run only one copy and avoid scheduling frequent full sweeps.

## Stop, resume and review

A missing artwork record (HTTP 404) goes on the review list. If the gallery API stops responding, sends a rate limit (429) or returns a server error, the harness retries twice. Each request has a 30-second timeout. If those retries fail, the harness stops without marking the batch complete. Once the service recovers, resume to retry the batch.

Stop with Ctrl+C. Repeat the command with the same options and add `--resume`.

```sh
npm run hedvigian -- --all --out ../long-play --resume
```

The output directory must be new for a fresh run. The parent must exist. Resume checks the ordered placement list and playback options, then reuses completed batch files. If the browser or GPU check fails, the run stops. Measurements go into a separate `interrupted-*.json` file. Resume retries that batch. If a particular work keeps crashing the browser, narrow the range with `--start N --limit 1` in a fresh directory. You can continue from the following index in another directory. Keep the failed batch for investigation.

Checkpoints require a local filesystem with hard links. Files ending in `.partial` are never treated as completed work. Keep the same machine and checkout. Resume preserves historical measurements, including failures. For a fresh test of changed media, use a new directory. A URL fingerprint cannot detect different bytes served from the same address.

- **inventory.json** records each placement and its index within the selected show or whole collection. A range retains its original indices.
- **batch-000000.json** and subsequent files contain the full [Playback Lab reports](testing.md) and a slot map. Match a slot’s `local` to the report row’s `index`. A slot with only an issue never ran. Batch filenames count positions within the requested range.
- **review.json** links each flagged placement to its gallery page and lists the reasons. An outgoing error belongs to the departing work. Retest both works in isolation if attribution is uncertain.

Exit 0 means no flags. Exit 1 means something needs review. Exit 2 means setup, session, hardware verification or file handling failed. A static drawing is a valid artwork even when it needs manual review. Moving pixels alone do not prove continuous generation.

## Network and privacy

The harness serves the lab in memory under the gallery’s origin in a fresh browser context so the public IPFS relay accepts the parent. It keeps the artwork in an opaque frame with scripts and pointer lock enabled. Gallery IPFS image and document paths retain the CID, file path, seed query and fragment. Potentially signed HTTPS URLs stay on the original host. The gallery’s Arweave HTML display parameter is added only when absent.

Each batch permits the direct origins it needs from the [allowed origins](../examples/hedvigian-origins.json). Many hosts serve unrelated users. An allowed host says nothing about the trustworthiness of its content. Art Blocks generator batches also permit cdnjs. The same permissions apply to all works in a batch. For a narrower review use `--batch 1`. After reviewing a dependency, add `--origin https://example.org` once for each additional HTTPS origin. Unlisted direct sources are flagged before playback. A denied subresource can produce `origin-blocked`. Playwright routing cannot enforce complete network isolation. See [trust boundaries](design.md#trust-boundaries).

Reports contain public slugs, links, settings and fingerprints. Keep them private. When [filing a bug](../CONTRIBUTING.md), share the smallest synthetic reproduction you can make, the browser and the relevant issue codes. Leave the artwork and reports out of Git.
