# Liquid Glass JS

A dependency-free glass material for ordinary HTML elements. It can blur a live backdrop, refract a declared media source, or apply SVG displacement to a small HTML scene. Angular, React and Vue bind the same JavaScript core to their lifecycle.

## Playground

Try the [interactive demo on GitHub Pages](https://bigimattia.github.io/liquidglass-js/).

![Glass playground with a grid in the live scroll pane](docs/images/playground.png)

To run the playground locally:

```sh
mise trust
mise install
mise run dev
```

Open [the local playground](http://127.0.0.1:4173/demo/) to see live content beneath a pinned glass bar. **Automatic** chooses native backdrop refraction in Chromium and CSS frost in Firefox and Safari. Select **Viewport SVG** to try displacement on the declared HTML source. **Advanced** adds radius, bevel, curvature, chroma, blur, and tint opacity.

In **Usage**, choose a mode and a language to copy the corresponding layout and configuration. The **Viewport SVG** example identifies the HTML element behind the glass with `source`.

The native-controls showcase has its own renderer picker. Select Button, Switch, Slider, Segmented, or Media and copy the Tailwind markup or the matching JavaScript, Angular, Vue, or React configuration. The Media preview uses a shared WebGL canvas for the video and its controls. The copyable configurations use the library's sampled-media API for individual lenses.

Open [Benchmark](demo/scope-lab/index.html) from the playground to compare full-feed SVG, section-scoped SVG, offscreen CSS containment, and scroll-adaptive frost on the same live feed. Keep the tab visible for the full run. The downloadable JSON includes per-pass measurements, actual renderer time, and source switches. See the [benchmark report](docs/large-page-glass-benchmark.md) for the measured results.

## Install

```sh
npm install @ikeofficial/liquid-glass-js
```

The package includes minified ESM and CSS, TypeScript declarations, and an [agent skill](skills/liquid-glass-js/SKILL.md). Frameworks are optional peers of their respective adapters. Installing the core alone adds zero dependencies. The playground and build tools use separate development dependencies.

## Publishing

The **Publish to npm** GitHub Actions workflow publishes `@ikeofficial/liquid-glass-js` to npmjs.com. Add an npm granular access token with permission to publish this package and bypass 2FA as the `NPM_TOKEN` repository secret under GitHub Settings → Secrets and variables → Actions. Do not commit the token. npm plans to remove direct publishing with granular tokens in January 2027; migrate to [trusted publishing](https://docs.npmjs.com/trusted-publishers/) before then.

Update the version in `package.json`, then run **Publish to npm** from the Actions tab. Each published npm version must be new. To build a local archive, run `mise run install` and `mise run pack`.

## License

[MIT](LICENSE)

## Plain JavaScript

```js
import { liquidGlass } from "@ikeofficial/liquid-glass-js";
import "@ikeofficial/liquid-glass-js/style.css";

const glass = liquidGlass("item", { options: { radius: 30 } });

glass.update({ options: { blur: 6 } });
glass.destroy();
```

The call returns a controller. Reapplying to the same element updates the existing controller. `update(options)` merges options. Use `update(options, { replace: true })` to reset omitted options. Call `destroy()` when the element unmounts. Read `glass.renderer` for the active renderer or listen on the host for `liquidglass:rendererchange`.

For plain HTML, copy the `src/` folder from the repository and serve it over HTTP. Load `liquid-glass.css` with a stylesheet link and import `liquidGlass` from the folder’s `liquid-glass.js` in a module script.

## Angular

Add `LiquidGlassDirective` to a standalone component’s imports and load the shared stylesheet globally, for example via your Angular workspace’s styles list. Angular 20 or later within the package’s peer range.

```ts
import { Component } from "@angular/core";
import { LiquidGlassDirective } from "@ikeofficial/liquid-glass-js/angular";

@Component({
  imports: [LiquidGlassDirective],
  template: `
    <div class="glass-shell">
      <main class="glass-source"><div #feed>Scrollable content</div></main>
      <button class="glass-bar"
        [liquidGlass]="{ mode: 'viewport', source: feed, options: { radius: 24 } }">
        Continue
      </button>
    </div>
  `,
  styles: `
    .glass-shell { position: relative; isolation: isolate; }
    .glass-source { height: 24rem; overflow: auto; }
    .glass-bar {
      position: absolute; inset: 1rem 1rem auto; min-height: 3rem;
      border: 0; background: transparent; color: inherit;
    }
  `,
})
export class Action {}
```

An element ID or selector such as `source: '#feed'` also works.

## React

```jsx
import { useLiquidGlass } from "@ikeofficial/liquid-glass-js/react";
import "@ikeofficial/liquid-glass-js/style.css";

export function Action() {
  const ref = useLiquidGlass({ options: { radius: 22 } });
  return <button ref={ref}>Continue</button>;
}
```

The hook returns a callback ref for a DOM element. In TypeScript, you can narrow it with `useLiquidGlass<HTMLButtonElement>()`.

## Vue

```vue
<script setup>
import { vLiquidGlass } from "@ikeofficial/liquid-glass-js/vue";
import "@ikeofficial/liquid-glass-js/style.css";
</script>

<template>
  <button v-liquid-glass="{ options: { radius: 22 } }">Continue</button>
</template>
```

The directive can also be registered globally with `app.directive("liquid-glass", vLiquidGlass)`.

## Rendering modes

| Mode | Behavior |
| --- | --- |
| `auto` (default when `mode` is omitted) | Sampled WebGL for an explicit, usable media source. Otherwise native backdrop displacement in Chromium or CSS frost in Firefox and Safari |
| `viewport` | Explicit SVG displacement on a bounded HTML `source`. Use for small, controlled scenes |
| `sampled` | Sample an explicit image, video, or canvas with WebGL. Use frost if sampling is unavailable |
| `backdrop` | Use native backdrop displacement where supported, with CSS frost as fallback |
| `frost` | CSS blur, tint, and highlights |
| `off` | Disables glass and restores author styling |

`source` accepts an HTML element, an ID, or a selector resolved in the lens’s document or shadow root. Keep the source axis-aligned and place the lens in an overlapping layer. The source and lens must be in separate subtrees for viewport mode. For an explicit viewport scene that scrolls in Safari, declare the content wrapper inside the scroll container as the source. Put `overflow: auto` on the outer container and place the pinned lens outside it. Call `glass.refresh()` after changing the relative position or replacing a selector target without an options update.

Viewport SVG applies a CSS filter to the source, which creates a stacking context and can change positioning for fixed descendants. Keep fixed overlays outside that source. The source may contain ordinary text, images, and interactive HTML. Native video compositing varies by browser. Use an ordinary lens host with available `::before` and `::after` pseudo-elements.

On WebKit, Viewport SVG positions its filter relative to the source's bounding box and limits the displacement passes to the lens with room for the warp. It uses frost when the source's estimated raster exceeds 8,388,608 device pixels or 4,096 device pixels on either side. The estimate uses the larger of the layout and displayed dimensions, scaled by the device pixel ratio.

The SVG renderers use an internally generated PNG data URL and fall back to frost if it cannot load. Reduced motion disables pointer tracking. Reduced transparency and forced colors use a solid treatment. The `liquid-glass` class with the shared stylesheet gives you a CSS-only treatment.

For automatic media refraction, place a same-origin or CORS-enabled image, video, or canvas behind the lens and call `liquidGlass("play-glass", { source: "player-video" })`. Use a borderless, axis-aligned source with `object-fit: fill`, centered `cover`, or centered `contain`. Video repaints with its frames. Call `glass.refresh()` after redrawing a canvas or repositioning the media with a transform. The native-control examples use Tailwind CSS v4 and the shared glass stylesheet.

## Options

| Option | Default | Effect |
| --- | --- | --- |
| `mode` | `"auto"` | Renderer selection from the table above |
| `source` | `null` | ID, selector, or element behind the glass |
| `options` | — | Optional optical adjustments listed below |

| Optical option | Default | Effect |
| --- | --- | --- |
| `radius` | 24 | Corner radius in CSS pixels. Set size with your CSS |
| `refraction` | 18 | Requested edge displacement in CSS pixels. The bevel limits the effective displacement. Zero disables distortion |
| `bevel` | 24 | Width of the refracted edge in CSS pixels |
| `curvature` | 2 | Shape of the optical bevel, 0.25–8 |
| `chroma` | 0 | Color-channel spread, 0–1 |
| `blur` | 2 | Frost in CSS pixels |
| `saturation` | 1.35 | Color saturation multiplier |
| `tint` | 0.14 | Tint opacity, 0–1. Set `--liquid-glass-tint-rgb` as an RGB triplet |
| `glow` | 0.23 | Interior highlight opacity, 0–1 |
| `edgeHighlight` | 0.85 | Rim light intensity, 0–1 |
| `lightAngle` | 145 | Rim gradient angle in degrees |
| `interactive` | `true` | Pointer-tracking highlight |

## Agent skill

Copy [`skills/liquid-glass-js`](skills/liquid-glass-js) into your project’s `.agents/skills/` directory. Invoke `$liquid-glass-js` and provide a checkout or tarball path.

## References

The content-rendering approach draws on [Aave’s Building Glass for the Web](https://aave.com/design/building-glass-for-the-web) and the browser measurements reported by [gentpan/liquidglass](https://github.com/gentpan/liquidglass). The playground uses original generated photography.
