# Locate the first failure

| Evidence | Next diagnostic |
| --- | --- |
| Root DNS failure | Resolve the issuer's original content identifier through a verified transport. Compare every path and edition parameter. Retain the old reference. |
| HTML loads but scripts or textures fail | Resolve relative paths against the correct directory. Inspect redirects, MIME, CORS, 429s and HTML error pages returned with status 200. Confirm that a directory actually contains index.html before adding it. |
| URL displays alone but fails in a frame | Check frame-ancestors, X-Frame-Options and sandbox dependencies. Offer an original link or supported presentation device. Respect embed restrictions. |
| An iframe fires load yet looks frozen | Check HTTP and network errors, multiple samples, operator gestures and the browser console. Compare an isolated load with the same sequence. A minimal work can be intentionally uniform. |
| Motion despite a static label | Inspect bytes and nested SVG image links for animated images or video, numbered bitmap sequences drawn to canvas, preload progress, clocks and finite drawing loops. Check whether source code keeps generating new states. |
| Black WebGL canvas | Inspect shader compiler and linker logs separately from audio. Verify dimensions, supported extensions, context loss and WebGPU adapter availability. Never change the artist's algorithm to pass a test. |
| Works initially, then fails after Next | Check active frames and timers, context loss, canceled work, DPR-squared buffer costs, and whether navigation stayed responsive. Release the outgoing work. Compare the same touch viewport at two pixel ratios with --mobile and --mobile --dpr 1. A lower-resolution pass is a diagnostic only. |
| Different results after a repair | Compare the effective token, catalog version, local override, transport URI, inline bytes, browser version and device. Avoid stale catalog responses rolling back a repair. |
| Failure only in automation | Compare a clean launch and the host. Check injected scripts, forced software rendering, blocked dependencies, screenshot overhead and test concurrency before blaming the artist. |

Treat retries as bounded experiments. Stop after a reproducible blocker or when a repair would change the work. Record unknowns and the capability or upstream fix needed.
