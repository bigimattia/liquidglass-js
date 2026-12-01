---
name: liquid-glass-js
description: Install and integrate the Liquid Glass JS library with plain JavaScript, Angular, React, or Vue. Use when a user requests this library or wants to tune its viewport or live-page refraction.
---

## Install

- Install the supplied `ikeofficial-liquid-glass-js-*.tgz` using the target project’s package manager. From a library checkout, run `mise run install` and `mise run pack` to build the archive in `dist/`. If neither source nor archive is available, ask for its location.
- Always load `@ikeofficial/liquid-glass-js/style.css`. In Angular, add it to the app’s global styles. For plain HTML without a bundler, copy the library’s `src/` folder to public assets, link `liquid-glass.css`, and import the ES module `liquid-glass.js`.

## Attach to an existing element

- JavaScript uses `const glass = liquidGlass(element, options)` from `@ikeofficial/liquid-glass-js`. Call `glass.update(changes)` when tuning and `glass.destroy()` when unmounting.
- Angular imports the standalone `LiquidGlassDirective` from `@ikeofficial/liquid-glass-js/angular` and uses `[liquidGlass]="options"`.
- React imports `useLiquidGlass` from `@ikeofficial/liquid-glass-js/react` and passes its return value to the element’s `ref`.
- Vue imports `vLiquidGlass` from `@ikeofficial/liquid-glass-js/vue` and uses `v-liquid-glass="options"` on the element.

Use an ordinary HTML host with geometry supplied by the app’s CSS and available `::before` and `::after` pseudo-elements. The adapters clean themselves up and treat a new options object as the complete configuration.

## Choose the source

- `liquidGlass("lens-id", { source: "source-id" })` uses automatic renderer selection. An HTML element or a selector also works. Source selectors resolve in the lens's document or shadow root.
- For regular page HTML, start with `liquidGlass("lens-id")`. Automatic mode uses native backdrop displacement in Chromium and CSS backdrop blur, saturation, tint, and highlights in Firefox and Safari.
- For targeted refraction, pass a same-origin or CORS-enabled image, video, or canvas as `source`. Keep it borderless and axis-aligned with `object-fit: fill` or centered `cover` or `contain`. Automatic mode tries sampled WebGL first. Use `mode: "sampled"` to select this path explicitly with frost as fallback.
- Use `{ mode: "viewport", source: "feed" }` to refract a small HTML scene explicitly. Put the lens above the bounded source in a separate layer. With Angular, pass a template reference such as `{ mode: "viewport", source: feed }`.
- Set `mode: "frost"` for CSS frost or `mode: "off"` to disable glass. Set optional optical adjustments under `options`, for example `{ source: "feed", options: { radius: 24 } }`.
- Call `glass.refresh()` after moving the lens relative to the source, redrawing a source canvas, or replacing its selector target. Run `mise run dev` and use **Usage** for live HTML examples or **Controls** for explicit media and matching JavaScript, Angular, React, and Vue examples.
