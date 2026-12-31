# Make a gallery from a wallet

[Play the sampler](https://fistfulayen.github.io/artwork-viewer/gallery/) to try the controls. Open **Make one from your wallet**, copy the prompt, add public addresses and send it to a coding agent with Node.js. The hosted sampler and the current source build of `--demo` draw from [public Hedvigian shows](https://www.hedvigian.com/). Press **Play 8** or choose a track. The heart remembers a shared edition once, in the order you picked it.

## How to watch the four mixes

There are three ways the player opens a work. It decodes an image, plays a video, or runs a web document in a sandbox. What happens after that is the interesting part. Try these transitions with the volume low.

| Mix | What to try | What the viewer has to get right |
| --- | --- | --- |
| [On Rotation](https://fistfulayen.github.io/artwork-viewer/gallery/#on-rotation) | Go from the portrait of Sir Mix-A-Lot to greweb’s *Plottable Pipes #36*, then to Mika Tajima’s *Archive of Feelings #39*. | Fit the entire photograph, keep the exact [fxhash parameters](https://objkt.com/collections/fxhash/projects/29237) and start the widescreen video. Pause and resume it. |
| [After Hours](https://fistfulayen.github.io/artwork-viewer/gallery/#after-hours) | Compare Mark Webster’s [*Cosmic Poems*](https://objkt.com/collections/fxhash/projects/29320) with Andreas Gysin’s *ERTDFGCVB*. Focus *CENTURY* and try the 1 and 2 keys. | A finished typographic drawing can stay still. The next work is a video. A keyboard event inside the last program belongs to the artwork. |
| [Sound Check](https://fistfulayen.github.io/artwork-viewer/gallery/#sound-check) | Go from Glen E. Friedman’s photo of Black Flag to [*Umoja*](https://objkt.com/collections/fxhash/projects/29636). Give the crowd time to fill in. Follow greweb’s video loop with *Atlas*. | Separate a slow drawing from a recording. Unload the previous player when the next work starts. A GPU-heavy work may need longer on software graphics. |
| [At Home](https://fistfulayen.github.io/artwork-viewer/gallery/#at-home) | Go from *Quantizer* to the piano portrait and back. Try touch in *Pixel Deck*. Compare Zancan’s *Aux Arbres* with [*720 Minutes*](https://opensea.io/collection/720-minutes-by-alexis-andre). | A networked work can change between visits. A fixed drawing and a clock need different observation windows. Preserve edition identity in all three. |

The labels describe what to try. A frame loading says nothing about whether it drew. Some pieces depend on a GPU, a network service or a user gesture. *Memories of Digital Data* starts its noise generator on a press. Check sound separately and make sure it stops when you leave. For photographic sequences, embedded recordings, hardware requirements and longer tests, see the [playback field notes](110-artworks.md) and [testing guide](testing.md).

Choose **Download this playlist** below the last track. Open the JSON in [Playback Lab](https://fistfulayen.github.io/artwork-viewer/) under **Open artwork +**. Compare a cold start with returning via Next and Previous. Include the previous work in any [playback report](https://github.com/fistfulayen/artwork-viewer/issues/new/choose).

### How the sample is built

Each [pick](../gallery/picks.json) names a public show, chain, contract, string token ID, expected medium and display label. The build rechecks public membership, identity and the SHA-256 of the source string. For entries with a document hash it also verifies and bundles the exact Art Blocks HTML, including the edition data. This avoids hitting the generator on each turn of the queue. Remote media and libraries still need a network connection. The artists retain their rights.

These fxhash samples use the original On-Chain File System URLs with the complete query intact. Other works may need an IPFS directory and a gateway that allows embedding and WebAssembly. A relay that only permits its own site to frame a document cannot serve that document to an unrelated gallery.

## One file, no server

For the current mixes, run `npm ci --ignore-scripts` and `npm run build:gallery` from the repository with Node 22.12 or newer. Use the commands below from the repository root.

For the earlier 0.4.1 playlists, download [gallery.mjs](https://github.com/fistfulayen/artwork-viewer/releases/download/v0.4.1/gallery.mjs) and compare its SHA-256 digest with [SHA256SUMS](https://github.com/fistfulayen/artwork-viewer/releases/download/v0.4.1/SHA256SUMS).

```sh
node site/gallery.mjs --demo --out sampler.html
node site/gallery.mjs --wallet "$ETH_ADDRESS" --wallet "$TEZ_ADDRESS" --title "After Hours" --out after-hours.html
node site/gallery.mjs --wallet "base:$BASE_ADDRESS" --out base.html
node site/gallery.mjs --playlist my-mix.json --title "Sunday Morning" --out sunday.html
```

Replace the address variables with public addresses or set them locally. Choose fresh paths outside your repository. Outputs never overwrite a previous gallery. Each command makes a separate collection. Repeat `--wallet` to combine accounts, including the same address on different chains.

| Input | Read-only lookup |
| --- | --- |
| `0x…` or `ethereum:0x…` | Ethereum mainnet via [Alchemy](https://www.alchemy.com/docs/reference/nft-api-endpoints/nft-api-endpoints/nft-ownership-endpoints/get-nf-ts-for-owner-v-3) |
| `base:0x…` | Base mainnet via Alchemy |
| `tz1…` through `tz4…`, or `KT1…` | Tezos FA2 balances via [TzKT](https://api.tzkt.io/) |
| `--playlist` | Local [direct-source JSON](../README.md#bring-your-own-work) in playlist order, with optional artist and collection fields |

Ethereum and Base use your locally configured `ALCHEMY_API_KEY` or `ALCHEMY_ETH_MAINNET_API_KEY`. The provider sees the queried address and may meter requests. Check your account limits. If you already have the originals through your agent, use a playlist to avoid a new lookup. Tezos, playlists and the sampler need no key. No wallet app, signatures or transaction permissions are involved.

## Make a mixtape

1. Open the HTML file in a browser. Review the titles and search by artist, collection, title, medium or token ID. Heart a few trusted works in order.
2. Select **My mix** and press **Play** or **Shuffle**. Either starts a queue from the visible selection. Use the arrow buttons or keyboard to move. Choose manual advance, 30 seconds, two minutes or ten minutes. The timer includes loading time. Try fullscreen on a spare monitor.
3. Return to **List**. **Save gallery** downloads the hearted works in selection order as a fresh HTML file. The **Playback Lab playlist** link saves JSON. Search and shuffle leave the saved order alone. Save before closing the tab. Hearts live in memory only.

The HTML contains the viewer and source references, sometimes including inline artwork. External media still need network access. A file viewer on a phone may disable scripts. Use a browser that runs local HTML. To update a collection, make a new snapshot.

## What went into the file

The importer checks positive balances and keeps one entry per chain, contract and token ID, even across wallets. It reads the indexer's edition metadata. Indexes change and can lag. This is a snapshot, not independent ownership verification.

Ethereum and Base prefer a declared generator, then animation, then original image. Tezos uses the artifact URI. A web label describes the viewing method. Check sustained motion, interaction and recorded media separately in [Playback Lab](testing.md). The **Skipped records** section counts spam flags, missing originals, unsupported sources, invalid holdings and duplicates. It never silently swaps a failed generator for a preview.

A failed page stops the import. Each account is limited to 200 pages of 50 records. The file builder limits normalized entries to 10,000 and their combined serialized size to 60 MiB. For larger sets, use separate wallets or smaller playlists. Empty selections create no file.

## Privacy and trust

Anyone can send something to a public address. Spam flags are incomplete. Review sources before playing, especially before starting a queue. Personal galleries open without fetching artwork. The curated public sampler starts the cover work immediately. Unsigned public IPFS images and video may retry the same CID and path on Filebase and Pinata. Playback may tell external hosts your IP address. Web works run in the viewer’s opaque sandbox. Use a disposable device or account with network isolation for unfamiliar works. See the [trust boundaries](design.md#trust-boundaries).

Never give an agent a seed phrase, private key or provider key in chat. Gallery files contain no configured provider credentials or separate wallet list. Metadata, URLs and even titles can identify you. Keep files private, including downloads and any playlist containing signed URLs. Check the rights to each work before sharing a mix. The viewer’s software license does not grant rights to the art.
