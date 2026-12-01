# Long-page glass benchmark

Start the playground with `mise run dev`, open the **Benchmark** tab, then choose **Run comparison**. Each configuration runs once as warmup and five times as measured trials. The table shows the median across those five trials. The JSON export includes individual runs and the time attributed to each renderer.

The tables record the renderer policy at the time of the prototype. The current Firefox automatic renderer uses CSS frost for general HTML. Select **Full-feed SVG** to reproduce the earlier Firefox automatic path with a declared HTML source.

The fixture uses 3 or 48 real HTML sections, each 400 CSS pixels high, with live text, editable inputs, and a high-contrast background. The same 620-pixel scripted scroll runs near the top of the short feed and deep inside the long feed. It includes a steady pass, a seam, a fast pass, and time for the resting renderer to recover. Each configuration uses the same optical settings except for the adaptive frost treatment. Benchmarks retry passes interrupted by tab visibility changes.

- **Frame intervals and estimated misses** come from page `requestAnimationFrame` callbacks and the refresh interval measured with no glass. These measurements can expose frame pacing differences. They do not measure GPU time or prove that every frame reached the display.
- **Ready** measures build and setup from the start of the fixture mount through the last observed lens or source style update in the initial settling window. It includes fixture creation and excludes page navigation, transfer, and a direct paint measurement.
- **Renderer time** is sampled from the library's controller. WebKit falls back to frost when full-source SVG exceeds its raster budget. The browser can also differ in how it paints an individual SVG pass.

## Firefox

Firefox 161.0 on macOS, isolated headless profile, 800 × 900 viewport, 2× DPR, approximately 60 Hz. The feed measured 720 × 440 CSS pixels.

| Sections | Configuration | Frame median (ms) | Frame p95 (ms) | Missed (%) | Ready (ms) | Viewport SVG (%) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 3 | No glass | 16.7 | 17.6 | 0.0 | 4.0 | 0.0 |
| 3 | CSS frost | 16.6 | 17.6 | 0.0 | 5.0 | 0.0 |
| 3 | Production auto | 32.6 | 34.4 | 36.2 | 19.0 | 100.0 |
| 3 | Full-feed SVG | 17.6 | 33.9 | 32.5 | 19.0 | 100.0 |
| 3 | Full-feed SVG + containment | 17.2 | 34.3 | 32.1 | 18.0 | 100.0 |
| 3 | Section-scoped SVG | 16.8 | 18.0 | 2.5 | 19.0 | 77.5 |
| 3 | Section-scoped SVG + adaptive frost | 16.7 | 17.5 | 1.2 | 19.0 | 35.5 |
| 48 | No glass | 16.8 | 17.6 | 1.2 | 37.0 | 0.0 |
| 48 | CSS frost | 16.8 | 17.6 | 6.2 | 38.0 | 0.0 |
| 48 | Production auto | 35.0 | 67.2 | 60.5 | 50.0 | 100.0 |
| 48 | Full-feed SVG | 36.5 | 55.7 | 57.9 | 37.0 | 100.0 |
| 48 | Full-feed SVG + containment | 34.3 | 67.7 | 57.7 | 32.0 | 100.0 |
| 48 | Section-scoped SVG | 17.3 | 34.6 | 35.4 | 52.0 | 77.7 |
| 48 | Section-scoped SVG + adaptive frost | 17.1 | 34.0 | 25.9 | 46.0 | 56.9 |

- **Section-scoped SVG** gave the clearest improvement. On the long feed, p95 fell from 55.7 ms to 34.6 ms and estimated misses fell from 57.9% to 35.4%. Missed-frame ranges still overlapped across runs. SVG was active for 77.7% of the measured scroll-and-pause window, with frost at the seam.
- **CSS containment** saved 5 ms in median long-feed setup with full-feed SVG. It moved the median p95 from 55.7 ms to 67.7 ms, with a similar missed-frame rate. The fixture did not establish a scrolling benefit.
- **Adaptive frost** reduced median estimated misses from 35.4% to 25.9% on top of scoping. The p95 gain was 0.6 ms and SVG coverage fell from 77.7% to 56.9%. Several runs entered fast mode more than once, which makes the visual cost sensitive to event timing.

The Firefox interaction check confirmed that reaching a seam removed the previous source filter without dropping the focused input or its edited value. Refraction returned in the next section and at section 36 after a deep scroll. Turning glass off removed all lab SVG filters, and the pinned counter remained clickable. A Page Down key scrolled 400 CSS pixels, and section-scoped SVG stayed active after narrowing the viewport.

A separate Firefox Profiler trace of two 2.6-second slow-scroll windows showed a drop in cumulative content-thread style markers from 85 ms with full-feed SVG to 17 ms with section scoping. The renderer thread recorded 123 ms of texture-upload markers for full-feed SVG and 50 ms for scoped SVG. These are marker durations from one headless trace and can overlap other work.


## macOS WebKit

Foreground macOS WKWebView with the same lab JavaScript and CSS bundled inline, 800 × 900 viewport, 2× DPR, approximately 59 Hz. These are measurements of the system WebKit runtime. Firefox ran headless, so absolute frame intervals are compared within each browser environment.

| Sections | Configuration | Frame median (ms) | Frame p95 (ms) | Missed (%) | Ready (ms) | Viewport SVG (%) |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 3 | No glass | 17.0 | 18.0 | 3.6 | 6.0 | 0.0 |
| 3 | CSS frost | 17.0 | 18.0 | 0.0 | 6.0 | 0.0 |
| 3 | Production auto | 17.0 | 18.0 | 1.2 | 5.0 | 0.0 |
| 3 | Full-feed SVG | 378.0 | 473.0 | 93.7 | 197.0 | 100.0 |
| 3 | Full-feed SVG + containment | 350.0 | 387.0 | 92.4 | 174.0 | 100.0 |
| 3 | Section-scoped SVG | 18.0 | 188.0 | 77.3 | 195.0 | 91.0 |
| 3 | Section-scoped SVG + adaptive frost | 17.0 | 164.0 | 61.8 | 175.0 | 62.2 |
| 48 | No glass | 17.0 | 18.0 | 1.2 | 27.0 | 0.0 |
| 48 | CSS frost | 17.0 | 18.0 | 0.0 | 31.0 | 0.0 |
| 48 | Production auto | 17.0 | 18.0 | 0.0 | 32.0 | 0.0 |
| 48 | Full-feed SVG | 17.0 | 18.0 | 0.0 | 32.0 | 0.0 |
| 48 | Full-feed SVG + containment | 17.0 | 18.0 | 2.5 | 17.0 | 0.0 |
| 48 | Section-scoped SVG | 17.0 | 193.0 | 77.0 | 212.0 | 87.8 |
| 48 | Section-scoped SVG + adaptive frost | 17.0 | 203.0 | 64.0 | 199.0 | 65.1 |

- **Section-scoped SVG** kept refraction available on the long feed for 87.8% of the measured window. The full-feed SVG case was frost throughout because the source exceeded the raster limit. On the short feed, where both ran SVG, scoping lowered p95 from 473 ms to 188 ms. Long-feed scoped p95 was still 193 ms, against 18 ms for CSS frost.
- **CSS containment** lowered long-feed setup from 32 ms to 17 ms while the renderer remained frost. On the short feed, it lowered full-feed SVG p95 from 473 ms to 387 ms, with missed-frame estimates above 90% in both cases.
- **Adaptive frost** reduced long-feed missed-frame estimates from 77.0% to 64.0% compared with scoping alone, but p95 rose from 193 ms to 203 ms. The lens spent 65.1% of the run in SVG and returned to SVG after the pause in every measured trial.

## Safari coverage

Safari desktop opened the lab and started the comparison. The run stalled, the native controls subsequently timed out, and WebDriver reported that remote automation was disabled. The WebKit table comes from the foreground WKWebView run. Safari Web Inspector traces and iOS hardware measurements remain unavailable.

## Recommendation

Try section-scoped SVG as an opt-in for Firefox pages that can declare stable sections and accept frost at section boundaries. Keep CSS frost for independently scrolling HTML on Safari. Retain the adaptive variant in the lab because it changes the effect during scrolling and its tail-latency benefit is inconsistent. Treat CSS containment as a page optimization where it has a measured setup benefit.
