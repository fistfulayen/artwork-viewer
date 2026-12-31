# Testing guide for Playback Lab 0.2

In a checkout run `npm ci`, `npx playwright install chromium` and `npm run build`. The interactive lab and CLI use the same React player. The standalone page can observe its own lifecycle and browser capabilities. The CLI has the additional browser instrumentation needed to sample isolated frames.

## Verify an installed package

Use `npm run test:consumer` for Chromium. Install WebKit and Firefox with Playwright, then run `npm run test:consumer -- webkit` and `npm run test:consumer -- firefox`. Each command installs the tarball in a fresh React project and tests delayed hydration, frame readiness and a video load failure. The browser uses a synthetic HTTPS origin with only local fixtures.

## Try it offline

```sh
node lab/audit.mjs --mobile --cycles 2 --profile examples/profile.json --report two-laps.json
node examples/fixtures.mjs > studies.json
node lab/audit.mjs studies.json --mobile --profile examples/studies.json --allow-gestures
```

The first command should give repeatedMotion [0] and an image at index 1. The second audit includes a deliberate startup error and therefore exits 1. The clock takes over two minutes per pass. The touch piece repaints once per tap. Interacting can be successful even if the image then holds still.

## Try the public gallery

The [Hedvigian harness](hedvigian.md) runs the same checks against a specific show or the full published collection. It requires network access and writes a private checkpoint after each batch. Run it separately from the offline tests.

## Configure an observation

Use a separate local `--profile` file. Never accept automation from untrusted playlist metadata. Each item key is a zero-based playlist position. The example below is for a three-item playlist.

```json
{
  "default": {"mode":"standard"},
  "items": {
    "0": {"mode":"slow","interval":61000,"deadline":165000},
    "1": {"mode":"gpu","webgpu":true},
    "2": {"mode":"audio","gesture":{"type":"click","targetId":"play"}}
  }
}
```

| Mode | Settle / interval / deadline in milliseconds | Purpose |
| --- | --- | --- |
| standard | 2300 / 1800 / 35000 | Regular drawing |
| slow | 6000 / 61000 / 165000 | Observe across a minute boundary |
| interactive | Standard | Wait for input or exercise a deliberate gesture |
| audio | Standard | Observe activation with explicit permission |
| gpu | 6000 / 4000 / 80000 | Allow shader compilation and startup |
| sequence | 10000 / 1800 / 180000 | Allow photographic preload |

The item mode chooses a preset. Timing overrides apply in order from CLI flags to file defaults to item values. Set `samples` from 3 to 12. Timing fields accept integer milliseconds from 100 to 600000. The deadline must exceed settle time plus all sampling intervals. Leave additional time for loading, gestures and screenshots. The slow preset samples across 122 seconds. For a clock that redraws once per minute choose intervals longer than a minute so each comparison can cross a tick.

Gestures require `--allow-gestures`. The audio mode also requires `--allow-audio` for gestures. Use only a reviewed artwork with a known control. A click may itself enable sound. Use low volume. Acceptable gestures are click, tap (mobile) and move. Supply normalized x and y strictly inside the frame or a simple targetId within its document. One gesture occurs after settling. If its target cannot be reached in four seconds, the report records `gesture-undelivered` and inspection continues unless the work’s own deadline expires. The report distinguishes gesture delivery, media playback and a running audio context where Chromium exposes it. It cannot certify audible output. The lab records no audio.

## Compare devices

```sh
node lab/audit.mjs --headed --cycles 2
node lab/audit.mjs --require-hardware
node lab/audit.mjs --require-metal
node lab/audit.mjs --webkit --mobile
```

Use WebKit only with reviewed works. The lab cannot make the same OS sandbox guarantee for WebKit as for Chromium. Install WebKit separately. On macOS set `CHROME_BIN` to an installed Chrome executable if desired. Set an approved HTTPS origin for each remote dependency using repeated `--origin` flags. Network access is offline by default. See [trust boundaries](design.md#trust-boundaries). WebSockets are blocked by the CLI. Keep confidential input and reports outside the checkout.

All Chromium runs require the OS sandbox. Choose a host with Chromium sandbox support. Hardware flags require headed desktop Chromium. The hardware probe looks for an enabled graphics path, a recognized browser-process GPU and WebGL 2 without a major performance caveat. Metal additionally requires an Apple M-series Metal renderer on macOS. Unknown devices, software paths and renderer changes cannot earn a hardware pass. Unsupported hardware verification exits 2. A normal run reports unknown when evidence is unavailable. WebKit or a mobile user agent can return a misleading GPU name. Check the host and the intended device separately.

## Read the report

Schema 2 adds graphics before and after, display mode, elapsed times, cycle (cold 0, queue 1–10), cleanup, evidence, transitions and redacted diagnostic categories. Original result labels remain. Exit 0 means the configured audit finished without unresolved errors. Exit 1 indicates a failure, an inconclusive or skipped item, an ambiguous transition, or an unmet `--require-motion` check. Exit 2 means invalid input, setup or report writing failure. A report path must be new. For a concise text view, add `--summary`. It writes one line per observation to stderr and keeps titles and addresses private. If another process claims the destination during the run, the CLI exits 2 and names a private recovery copy in the temporary directory. If a closing hardware check fails, the JSON retains the rows, sets `failure` to `hardware-verification-failed`, and clears `repeatedMotion`. The CLI checks for an existing file before launch and writes a new file exclusively with owner-only permissions when the audit completes. Files are limited to 64 MiB and playlists to 10,000 items.

If the browser can no longer start a session, the CLI retains earlier observations, marks unvisited slots `not-run` and exits 2 with a `session-error` report. The repeated motion list is empty for an interrupted run.

Compare changes in consecutive 144 × 144 RGB samples. Each pair needs more than 150 channels changing by more than five, plus a canvas or SVG and no disqualifying signals. The `motion-across-interval` label means qualifying samples span at least 30 seconds. An `interaction-untested` result means the profile requested interaction and no gesture ran. Check the sample count and gaps. Three samples can qualify even if the image holds between them. A nonuniform surface is weak evidence of a drawing. It may be a blank composition with one mark. Neither signal establishes continuous generation. An image load does not rule out an animated format.

Errors observed during teardown have a separate transitions entry. Playwright may omit the script location for inline errors. Once the handoff ends, an error without a known source is attributed to the active work. A delayed message can therefore be misattributed. Retest the two works separately when a failure appears only in sequence. An interrupted rotation leaves remaining rows marked not-run. Frame detachment is a lifecycle check and does not measure native GPU memory reclamation.

The browser download omits titles, URLs and GPU model. The CLI includes browser details and private source fingerprints. A URL hash can identify a known work and cannot detect bytes replaced at the same address. Share a synthetic reproduction instead.
