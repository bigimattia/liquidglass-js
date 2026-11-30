import { lensGeometry } from "../src/optics.js";
import { resolveOptions } from "../src/options.js";
import { makeVideoCompositor } from "../src/renderers/webgl.js";

export function mountVideoGlass(video, elements, onChange, signal) {
  const canvas = document.createElement("canvas");
  canvas.className = "video-glass-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.hidden = true;
  video.after(canvas);
  const poster = new Image();
  poster.addEventListener("load", remeasure, { signal });
  if (video.poster) poster.src = video.poster;
  const lenses = elements.map((element) => ({ element }));
  const solid = matchMedia("(prefers-reduced-transparency: reduce), (forced-colors: active)");
  let composite;
  let options;
  let frame;
  let layout;
  let active = false;

  function show(visible) {
    if (visible === active) return;
    canvas.hidden = !visible;
    active = visible;
    onChange(visible);
  }

  function cancelFrame() {
    if (frame === undefined) return;
    if (video.requestVideoFrameCallback) video.cancelVideoFrameCallback?.(frame);
    else cancelAnimationFrame(frame);
    frame = undefined;
  }

  function measure(widthOfFrame, heightOfFrame) {
    const box = video.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(box.width * dpr);
    const height = Math.round(box.height * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    // Match the video's centered object-fit: cover geometry.
    const scale = Math.max(box.width / widthOfFrame, box.height / heightOfFrame);
    const fittedWidth = widthOfFrame * scale;
    const fittedHeight = heightOfFrame * scale;
    const x = (fittedWidth - box.width) / 2;
    const y = (fittedHeight - box.height) / 2;
    const frameRect = [x / fittedWidth, y / fittedHeight, box.width / fittedWidth, box.height / fittedHeight];
    const regions = [];
    for (const lens of lenses) {
      const controls = lens.element.closest("[data-media-controls]");
      if (controls && Number(getComputedStyle(controls).opacity) < .01) continue;
      const rect = lens.element.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const left = rect.left - box.left;
      const top = rect.top - box.top;
      const radius = Math.min(rect.width, rect.height) / 2;
      const scrubber = lens.element.hasAttribute("data-seek-lens");
      const settings = { ...options, radius, refraction: scrubber ? options.refraction * .35 : options.refraction };
      lens.geometry = lensGeometry(rect.width, rect.height, settings, lens.geometry, scrubber ? "viewport" : "sampled");
      const localX = Math.round(left * dpr);
      const localY = Math.round((box.height - top - rect.height) * dpr);
      regions.push({
        viewport: [localX, localY, Math.round(rect.width * dpr), Math.round(rect.height * dpr)],
        plateRect: [(left + x) / fittedWidth, (top + y) / fittedHeight, rect.width / fittedWidth, rect.height / fittedHeight],
        geometry: lens.geometry,
        radius,
      });
    }
    return { frameRect, regions, widthOfFrame, heightOfFrame };
  }

  function paint() {
    const image = video.readyState >= 2 ? video : poster;
    const width = image.videoWidth ?? image.naturalWidth;
    const height = image.videoHeight ?? image.naturalHeight;
    if (!composite || !options || solid.matches || !width || !height) {
      show(false);
      return;
    }
    if (layout?.widthOfFrame !== width || layout?.heightOfFrame !== height) layout = measure(width, height);
    show(Boolean(layout && composite(image, layout.frameRect, layout.regions)));
  }

  function track() {
    if (!composite || !options || solid.matches || video.paused || video.ended || frame !== undefined) return;
    const callback = () => {
      frame = undefined;
      paint();
      track();
    };
    // Upload the decoded frame immediately, with no extra animation-frame hop.
    frame = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(callback) : requestAnimationFrame(callback);
  }

  function refresh() {
    paint();
    track();
  }

  function remeasure() {
    layout = undefined;
    refresh();
  }

  const resize = new ResizeObserver(remeasure);
  resize.observe(video);
  for (const { element } of lenses) resize.observe(element);
  for (const event of ["loadeddata", "seeked", "play", "pause", "ended", "emptied"]) {
    video.addEventListener(event, refresh, { signal });
  }
  video.addEventListener("resize", remeasure, { signal });
  window.addEventListener("resize", remeasure, { signal });
  video.parentElement.addEventListener("transitionend", remeasure, { signal });
  video.parentElement.addEventListener("pointerenter", remeasure, { signal });
  video.parentElement.addEventListener("focusin", remeasure, { signal });
  solid.addEventListener("change", refresh, { signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    show(false);
    cancelFrame();
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    composite = makeVideoCompositor(canvas);
    if (composite) remeasure();
  }, { signal });
  signal.addEventListener("abort", () => {
    cancelFrame();
    resize.disconnect();
    canvas.remove();
  }, { once: true });

  return {
    update(next) {
      cancelFrame();
      if (next && composite === undefined) composite = makeVideoCompositor(canvas);
      options = composite && next ? resolveOptions(window, next) : null;
      remeasure();
      return Boolean(options);
    },
  };
}
