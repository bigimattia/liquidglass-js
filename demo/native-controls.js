import { liquidGlass } from "../src/liquid-glass.js";
import { bindCopy } from "./copy-code.js";
import { mountVideoGlass } from "./video-glass.js";

const shell = "relative isolate overflow-hidden rounded-full shadow-[0_5px_18px_#243c6538] ring-1 ring-inset ring-white/80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-800";
const lensBox = "pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden";
const lens = (name) => `
  <canvas id="native-${name}-source" data-glass-source="${name}" class="pointer-events-none absolute inset-0 size-full rounded-[inherit]" aria-hidden="true"></canvas>
  <span data-lens class="${lensBox}" aria-hidden="true"></span>`;
const mediaLens = (scrubber = false) =>
  `<span data-lens${scrubber ? " data-seek-lens" : ""} class="${lensBox}" aria-hidden="true"></span>`;
const mediaButton = (action, label, graphic) => `<button type="button" data-${action} aria-label="${label}"
  class="${shell} grid size-12 shrink-0 cursor-pointer place-items-center border-0 bg-white/5 text-white ring-0! hover:bg-white/12 focus-visible:outline-white sm:size-20 ${action === "play" ? "size-20! text-xl sm:size-36! sm:text-3xl" : "text-sm"}">
  ${mediaLens()}
  <span class="relative z-10 font-semibold [text-shadow:0_1px_5px_#11253a]" aria-hidden="true">${graphic}</span>
</button>`;

function paintGlassSources(root, signal, refresh = () => {}) {
  const canvases = [...root.querySelectorAll("[data-glass-source]")];
  const paint = () => {
    for (const canvas of canvases) {
      const width = Math.max(1, Math.round(canvas.clientWidth * 2));
      const height = Math.max(1, Math.round(canvas.clientHeight * 2));
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) continue;
      const kind = canvas.dataset.glassSource;
      const gradient = context.createLinearGradient(0, 0, width, height);
      const colors = kind === "action" ? ["#e5eafa", "#c5cff4", "#e5dbf7"]
        : kind === "slider" ? ["#e2dcf1", "#d0c6ec", "#e9d9eb"]
        : kind === "switch" ? ["#c6d9d8", "#a9c7c4", "#d0ded6"]
        : ["#d5e8ef", "#b4d9e8", "#d8f1ed"];
      colors.forEach((color, index) => gradient.addColorStop(index / 2, color));
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      if (kind === "slider") {
        context.fillStyle = "#376969";
        context.fillRect(0, height * .4, width / 2, height * .2);
        context.fillStyle = "#a8bdbf";
        context.fillRect(width / 2, height * .4, width / 2, height * .2);
      } else if (kind === "switch") {
        context.fillStyle = root.querySelector("input")?.checked ? "#10b981" : "#8297a4";
        context.fillRect(0, height * .13, width, height * .74);
      }
    }
    refresh();
  };
  const observer = new ResizeObserver(paint);
  canvases.forEach((canvas) => observer.observe(canvas));
  root.addEventListener("input", paint, { signal });
  root.addEventListener("change", paint, { signal });
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
  paint();
}

function toggleSaved(root, signal) {
  const button = root.querySelector("[data-save]");
  const label = button?.querySelector("[data-label]");
  if (!button || !label) return;
  button.addEventListener("click", () => {
    const saved = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(saved));
    label.textContent = saved ? "Preset saved" : "Save preset";
  }, { signal });
}

function syncVolume(root, signal) {
  const input = root.querySelector("input");
  const value = root.querySelector("output");
  const track = root.querySelector("[data-track]");
  if (!input || !value || !track) return;
  const update = () => {
    value.value = input.value + "%";
    track.style.setProperty("--level", String(input.valueAsNumber / 100));
  };
  input.addEventListener("input", update, { signal });
  input.addEventListener("pointerdown", () => { track.dataset.dragging = "true"; }, { signal });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture", "blur"]) {
    input.addEventListener(event, () => { delete track.dataset.dragging; }, { signal });
  }
  update();
}

function bindSwitch(root, signal) {
  const input = root.querySelector("input");
  const track = root.querySelector("[data-switch-track]");
  if (!input || !track) return;
  let startX = 0, moved = false;
  track.addEventListener("pointerdown", (event) => {
    startX = event.clientX; moved = false;
    track.dataset.dragging = "true";
    track.setPointerCapture(event.pointerId);
  }, { signal });
  track.addEventListener("pointermove", (event) => {
    if (!track.hasPointerCapture(event.pointerId)) return;
    const delta = event.clientX - startX;
    if (Math.abs(delta) > 4) moved = true;
    if (moved) track.style.setProperty("--position", String(Math.max(0, Math.min(1, (input.checked ? 1 : 0) + delta / (track.clientWidth / 2)))));
  }, { signal });
  const finish = (event) => {
    if (!track.hasPointerCapture(event.pointerId)) return;
    if (moved) {
      input.checked = Number(track.style.getPropertyValue("--position")) >= .5;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      event.preventDefault();
    }
    track.style.removeProperty("--position");
    delete track.dataset.dragging;
  };
  track.addEventListener("pointerup", finish, { signal });
  track.addEventListener("pointercancel", finish, { signal });
  track.addEventListener("click", (event) => { if (moved) { event.preventDefault(); moved = false; } }, { signal });
}

function bindSegmented(root, signal) {
  const track = root.querySelector("fieldset");
  const inputs = [...root.querySelectorAll('input[type="radio"]')];
  if (!track || !inputs.length) return;
  let dragging = false;
  const select = (event) => {
    const rect = track.getBoundingClientRect();
    const index = Math.max(0, Math.min(inputs.length - 1, Math.floor((event.clientX - rect.left) / rect.width * inputs.length)));
    if (!inputs[index].checked) { inputs[index].checked = true; inputs[index].dispatchEvent(new Event("change", { bubbles: true })); }
  };
  track.addEventListener("pointerdown", (event) => { dragging = true; track.dataset.dragging = "true"; track.setPointerCapture(event.pointerId); event.preventDefault(); select(event); inputs.find((input) => input.checked)?.focus(); }, { signal });
  track.addEventListener("pointermove", (event) => { if (dragging) select(event); }, { signal });
  const finish = () => { dragging = false; delete track.dataset.dragging; };
  track.addEventListener("pointerup", finish, { signal });
  track.addEventListener("pointercancel", finish, { signal });
}

function bindMedia(root, signal) {
  const video = root.querySelector("video");
  const play = root.querySelector("[data-play]");
  const seek = root.querySelector("[data-seek]");
  const error = root.querySelector("[data-media-error]");
  const icon = play?.querySelector("[data-icon]");
  const rewind = root.querySelector("[data-rewind]");
  const forward = root.querySelector("[data-forward]");
  if (!video || !play || !seek || !error || !icon || !rewind || !forward) return;
  const duration = () => Number.isFinite(video.duration) ? video.duration : 0;

  const sync = () => {
    const paused = video.paused || video.ended;
    play.setAttribute("aria-label", paused ? "Play" : "Pause");
    icon.innerHTML = paused ? '<path d="M8 5v14l11-7z" fill="currentColor"/>' : '<path d="M7 5h4v14H7zm6 0h4v14h-4z" fill="currentColor"/>';
    seek.max = String(duration());
    seek.value = String(video.currentTime);
    seek.parentElement.style.setProperty("--progress", duration() ? String(video.currentTime / duration() * 100) + "%" : "0%");
    seek.disabled = !duration();
  };

  const jump = (time) => {
    if (duration()) video.currentTime = Math.max(0, Math.min(duration(), time));
  };

  play.addEventListener("click", () => {
    if (video.paused || video.ended) {
      video.play().then(() => { error.hidden = true; }, () => { error.hidden = false; });
    } else {
      video.pause();
    }
  }, { signal });
  rewind.addEventListener("click", () => jump(video.currentTime - 15), { signal });
  forward.addEventListener("click", () => jump(video.currentTime + 15), { signal });
  seek.addEventListener("input", () => jump(seek.valueAsNumber), { signal });
  for (const event of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended"]) {
    video.addEventListener(event, sync, { signal });
  }
  video.addEventListener("error", () => { error.hidden = false; }, { signal });
  error.hidden = !video.error;
  sync();
}

const examples = {
  action: {
    html: `<button type="button" data-save aria-pressed="false"
  class="${shell} group inline-flex min-h-14 min-w-48 cursor-pointer items-center justify-center gap-2.5 border-0 bg-transparent px-6 font-semibold tracking-tight text-slate-950 transition duration-200 ease-out hover:bg-white/15 active:scale-95 aria-pressed:bg-white/10 motion-reduce:transition-none">
  ${lens("action")}
  <span class="relative z-10 grid size-6 shrink-0 place-items-center text-slate-700" aria-hidden="true">
    <span class="group-aria-pressed:hidden">＋</span>
    <span class="hidden group-aria-pressed:block">✓</span>
  </span>
  <span data-label class="relative z-10">Save preset</span>
</button>`,
    options: { source: "native-action-source", radius: 40, refraction: 24, bevel: 25 },
    enhance: toggleSaved,
  },
  switch: {
    html: `<label class="group inline-flex cursor-pointer items-center gap-3 rounded-3xl bg-white/38 px-4 py-3 font-medium text-slate-950 shadow-[0_8px_24px_#36574626] ring-1 ring-inset ring-white/65">
  <input type="checkbox" role="switch" class="peer sr-only" />
  <span data-switch-track class="relative group/switch h-11 w-22 touch-none rounded-full [--position:0] group-has-checked:[--position:1] bg-slate-700/40 shadow-inner ring-1 ring-inset ring-white/55 transition-colors peer-checked:bg-emerald-500 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-indigo-800 motion-reduce:transition-none" aria-hidden="true">
    <span class="${shell} absolute! top-1 left-1 h-9 w-[var(--thumb-width)] [--thumb-width:2.25rem] translate-x-[calc(var(--position)*(5rem-var(--thumb-width)))] transition-[transform,width] duration-300 ease-[cubic-bezier(.2,.7,.25,1.2)] group-data-[dragging=true]/switch:[--thumb-width:3.5rem] motion-reduce:transition-none">
      ${lens("switch")}
    </span>
  </span>
  <span>Reflections</span>
</label>`,
    options: { source: "native-switch-source", radius: 18, refraction: 19, bevel: 18 },
    enhance: bindSwitch,
  },
  slider: {
    html: `<div class="w-full max-w-sm rounded-3xl border border-white/60 bg-white/40 px-5 py-4 font-medium text-slate-950 shadow-[0_10px_28px_#39276a32]">
  <label class="block">
    <span class="flex justify-between">Volume <output aria-hidden="true">62%</output></span>
    <span data-track class="group relative mt-2 block h-12 rounded-full [--level:.62] focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-indigo-800">
      <span class="pointer-events-none absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-[linear-gradient(90deg,#376969_calc(var(--level)*100%),#a8bdbf_0)]" aria-hidden="true"></span>
      <span class="${shell} pointer-events-none absolute! top-1/2 left-[calc(var(--level)*(100%-3.25rem)+1.625rem)] h-8 w-8 -translate-x-1/2 -translate-y-1/2 transition-[width] duration-200 group-data-[dragging=true]:w-13" aria-hidden="true">
        ${lens("slider")}
      </span>
      <input type="range" min="0" max="100" value="62" class="absolute inset-0 m-0 size-full cursor-pointer appearance-none opacity-0 [&::-webkit-slider-thumb]:h-8 [&::-webkit-slider-thumb]:w-13 [&::-webkit-slider-thumb]:appearance-none [&::-moz-range-thumb]:h-8 [&::-moz-range-thumb]:w-13" />
    </span>
  </label>
</div>`,
    options: { source: "native-slider-source", radius: 16, refraction: 7, bevel: 12 },
    enhance: syncVolume,
  },
  segmented: {
    html: `<fieldset class="relative m-0 grid min-w-0 grid-cols-3 rounded-full border border-white/65 bg-white/25 p-1 backdrop-blur-md touch-none shadow-[0_10px_28px_#25486430] text-sm font-medium text-slate-950 [--index:0] has-[[value=week]:checked]:[--index:1] has-[[value=month]:checked]:[--index:2]">
  <legend class="sr-only">Time range</legend>
  <span class="${shell} pointer-events-none absolute! inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] translate-x-[calc(var(--index)*100%)] transition-transform duration-340 ease-[cubic-bezier(.2,.7,.25,1.15)] motion-reduce:transition-none" aria-hidden="true">
    ${lens("segmented")}
  </span>
  <label class="relative cursor-pointer rounded-full px-4 py-2 text-center focus-within:outline-2 focus-within:outline-indigo-800"><input class="sr-only" type="radio" name="period" value="day" checked />Day</label>
  <label class="relative cursor-pointer rounded-full px-4 py-2 text-center focus-within:outline-2 focus-within:outline-indigo-800"><input class="sr-only" type="radio" name="period" value="week" />Week</label>
  <label class="relative cursor-pointer rounded-full px-4 py-2 text-center focus-within:outline-2 focus-within:outline-indigo-800"><input class="sr-only" type="radio" name="period" value="month" />Month</label>
</fieldset>`,
    options: { source: "native-segmented-source", radius: 28, refraction: 18, bevel: 19 },
    enhance: bindSegmented,
  },
  media: {
    html: `<div class="group relative isolate aspect-video w-full max-w-4xl overflow-hidden rounded-2xl bg-slate-950 shadow-2xl ring-1 ring-white/30">
  <video id="native-video" src="./shore-motion.mp4" poster="./shore.jpg" muted playsinline preload="metadata"
    class="absolute inset-0 size-full object-cover" aria-label="Animated shoreline"></video>
  <div data-media-controls class="absolute inset-x-0 top-1/2 z-10 flex opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 -translate-y-1/2 items-center justify-center gap-4 sm:gap-8">
    ${mediaButton("rewind", "Back 15 seconds", '<svg viewBox="0 0 48 48" class="size-7 sm:size-9" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M10 23a15 15 0 1 1 11 16M10 23l-4-5m4 5 5-4"/><text x="24" y="29" fill="currentColor" stroke="none" text-anchor="middle" font-size="13" font-family="sans-serif">15</text></svg>')}
    ${mediaButton("play", "Play", '<svg data-icon viewBox="0 0 24 24" class="size-8 sm:size-12" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>')}
    ${mediaButton("forward", "Forward 15 seconds", '<svg viewBox="0 0 48 48" class="size-7 sm:size-9" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M38 23a15 15 0 1 0-11 16m11-16 4-5m-4 5-5-4"/><text x="24" y="29" fill="currentColor" stroke="none" text-anchor="middle" font-size="13" font-family="sans-serif">15</text></svg>')}
  </div>
  <div data-media-controls class="absolute inset-x-3 bottom-3 z-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 sm:inset-x-7 sm:bottom-5">
    <div class="${shell} flex h-7 items-center bg-black/10 ring-0! px-3 sm:h-9 sm:px-4">
      ${mediaLens(true)}
      <span class="pointer-events-none absolute inset-x-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/35 sm:inset-x-4" aria-hidden="true"><span class="block h-full w-[var(--progress,0%)] rounded-full bg-white"></span></span>
      <input data-seek type="range" aria-label="Seek video" min="0" max="0" step="0.01" disabled
        class="relative z-10 m-0 h-full w-full cursor-pointer opacity-0 focus-visible:outline-2 focus-visible:outline-white" />
    </div>
  </div>
  <p data-media-error role="status" hidden class="absolute inset-x-3 top-3 rounded-lg bg-black/75 p-2 text-sm text-white">Unable to play the video.</p>
</div>`,
    options: { source: "native-video", radius: 48, refraction: 42, bevel: 40 },
    enhance: bindMedia,
  },
};

function optionsFor(example, mode) {
  const { source, ...optics } = example.options;
  return {
    mode,
    ...(mode === "auto" ? { source } : {}),
    options: { ...optics, blur: mode === "frost" ? 6 : .25, tint: .025, saturation: 1.08, glow: .12, edgeHighlight: .75 },
  };
}

function sourceCode(example, framework, settings) {
  const { html, enhance } = example;
  const template = (markup) => markup.replace(/^/gm, "    ");
  const style = 'import "@ikeofficial/liquid-glass-js/style.css";';
  const options = JSON.stringify(settings).replace(/"([a-zA-Z]+)":/g, "$1: ").replace(/,/g, ", ");
  const behavior = "\n" + paintGlassSources.toString() + "\n" + (enhance ? "\n" + enhance.toString() + "\n" : "");
  const typedBehavior = behavior.replace("(root, signal)", "(root: HTMLElement, signal: AbortSignal)")
    .replace('(time) =>', '(time: number) =>')
    .replace('querySelector("[data-track]")', 'querySelector<HTMLElement>("[data-track]")')
    .replace('querySelector("[data-seek]")', 'querySelector<HTMLInputElement>("[data-seek]")')
    .replace('querySelector("[data-media-error]")', 'querySelector<HTMLElement>("[data-media-error]")');
  const attach = `\n    paintGlassSources(root, events.signal, () => lenses.forEach((glass) => glass.refresh()));` + (enhance ? `\n    ${enhance.name}(root, events.signal);` : "");

  if (framework === "html") return html;
  if (framework === "js") {
    return `import { liquidGlass } from "@ikeofficial/liquid-glass-js";
${style}
${behavior}
// Wrap the HTML example in an element with id="glass-example".
const root = document.querySelector("#glass-example");
const events = new AbortController();
const options = ${options};
const lenses = [...root.querySelectorAll("[data-lens]")].map((element) =>
  liquidGlass(element, { ...options }),
);${attach.trimEnd().replace(/\n    /g, "\n")}

export function dispose() {
  events.abort();
  lenses.forEach((glass) => glass.destroy());
}`;
  }
  if (framework === "angular") {
    // Angular template bindings use single-quoted string literals inside the attribute.
    const binding = options.replaceAll('"', "'");
    const markup = html.replaceAll("data-lens", '[liquidGlass]="options"');
    return `import { Component${enhance ? ", afterNextRender, DestroyRef, ElementRef, inject" : ""} } from "@angular/core";
import { LiquidGlassDirective } from "@ikeofficial/liquid-glass-js/angular";
import type { LiquidGlassOptions } from "@ikeofficial/liquid-glass-js";

// Add "@ikeofficial/liquid-glass-js/style.css" to the application's global styles.
${typedBehavior}
@Component({
  selector: "app-glass-control",
  imports: [LiquidGlassDirective],
  template: \`
${template(markup)}
  \`,
})
export class GlassControl {
  readonly options: LiquidGlassOptions = ${binding};
${enhance ? `
  constructor() {
    const root = inject(ElementRef<HTMLElement>).nativeElement;
    const events = new AbortController();
    inject(DestroyRef).onDestroy(() => events.abort());
    afterNextRender(() => { paintGlassSources(root, events.signal); ${enhance.name}(root, events.signal); });
  }
` : ""}}`;
  }
  if (framework === "vue") {
    const markup = html.replaceAll("data-lens", 'v-liquid-glass="options"').replace(/^<([a-z]+)/, enhance ? '<$1 ref="root"' : "<$1");
    return `<script setup lang="ts">
${enhance ? 'import { onMounted, onBeforeUnmount, ref } from "vue";\n' : ""}import { vLiquidGlass } from "@ikeofficial/liquid-glass-js/vue";
import type { LiquidGlassOptions } from "@ikeofficial/liquid-glass-js";
${style}
${typedBehavior}
const options: LiquidGlassOptions = ${options};
${enhance ? `
const root = ref<HTMLElement | null>(null);
const events = new AbortController();
onMounted(() => { if (root.value) { paintGlassSources(root.value, events.signal); ${enhance.name}(root.value, events.signal); } });
onBeforeUnmount(() => events.abort());` : ""}
</script>

<template>
${template(markup)}
</template>`;
  }

  let number = 0;
  const markup = html.replaceAll("data-lens", () => `ref={glass${++number}}`)
    .replaceAll("class=", "className=").replaceAll("stroke-width=", "strokeWidth=").replaceAll("text-anchor=", "textAnchor=").replaceAll("font-size=", "fontSize=").replaceAll("font-family=", "fontFamily=").replace('value="62"', 'defaultValue="62"')
    .replace(/ checked\b/g, " defaultChecked").replace("playsinline", "playsInline");
  const hooks = Array.from({ length: number }, (_, index) =>
    `  const glass${index + 1} = useLiquidGlass<HTMLSpanElement>(options);`).join("\n");
  return `import { useLiquidGlass } from "@ikeofficial/liquid-glass-js/react";
${enhance ? `import { useEffect, useRef } from "react";\n` : ""}import type { LiquidGlassOptions } from "@ikeofficial/liquid-glass-js";
${style}
${typedBehavior}
export function GlassControl() {
  const options: LiquidGlassOptions = ${options};
${hooks}
${enhance ? `
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const events = new AbortController();${attach.replace("() => lenses.forEach((glass) => glass.refresh())", "() => {} ")}
    return () => events.abort();
  }, []);
` : ""}
  return (
${template(enhance ? `<div ref={container}>\n${htmlIndent(markup)}\n</div>` : markup)}
  );
}`;
}

function htmlIndent(markup) {
  return markup.replace(/^/gm, "  ");
}

export function mountControlShowcase() {
  const preview = document.getElementById("control-preview");
  const output = document.getElementById("control-code");
  const selector = document.getElementById("control-selector");
  const renderer = document.getElementById("control-renderer");
  const status = document.getElementById("control-renderer-status");
  const language = document.getElementById("control-code-selector");
  let controllers = [];
  let events;
  let videoGlass;
  let compositedVideo = false;
  const rendererNames = { sampled: "Sampled media (WebGL)", viewport: "Viewport SVG",
    backdrop: "Native backdrop", frost: "Frosted glass", off: "Glass off" };

  function selectedExample() {
    return examples[selector.querySelector(":checked").value];
  }

  function displaySource() {
    output.textContent = sourceCode(
      selectedExample(), language.querySelector(":checked").value,
      optionsFor(selectedExample(), renderer.value),
    );
  }

  function showRenderer() {
    const active = new Set(compositedVideo ? ["sampled"] : controllers.map((glass) => glass.renderer));
    const labels = [...active].map((name) => rendererNames[name]);
    status.textContent = "Rendering with " + labels.join(", ") + ".";
  }

  function applyRenderer() {
    const options = optionsFor(selectedExample(), renderer.value);
    const composed = videoGlass?.update(options.mode === "auto" ? options : null);
    const settings = composed
      ? { mode: "frost", options: { ...options.options, blur: 0, saturation: 1 } }
      : options;
    controllers.forEach((glass) => glass.update(settings, { replace: true }));
    showRenderer();
    displaySource();
  }

  function select() {
    const example = selectedExample();
    events?.abort();
    controllers.forEach((glass) => glass.destroy());
    preview.querySelector("video")?.pause();
    preview.dataset.control = selector.querySelector(":checked").value;
    preview.innerHTML = example.html;
    events = new AbortController();
    const elements = [...preview.querySelectorAll("[data-lens]")];
    controllers = elements.map((element) => {
      element.addEventListener("liquidglass:rendererchange", showRenderer, { signal: events.signal });
      return liquidGlass(element, { mode: "off" });
    });
    compositedVideo = false;
    const video = preview.querySelector("video");
    videoGlass = video ? mountVideoGlass(video, elements, (active) => {
      compositedVideo = active;
      showRenderer();
    }, events.signal) : null;
    paintGlassSources(preview, events.signal, () => controllers.forEach((glass) => glass.refresh()));
    example.enhance?.(preview, events.signal);
    applyRenderer();
  }

  selector.addEventListener("change", select);
  renderer.addEventListener("change", applyRenderer);
  language.addEventListener("change", displaySource);
  bindCopy(document.getElementById("copy-control"), output);
  select();
}
