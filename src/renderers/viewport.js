import { lensGeometry } from "../optics.js";
import {
  appendRefraction, attrs, filterId, filterRoot, makeMapRequest, setDisplacement, svg,
} from "./svg.js";

const sources = new WeakMap();
// Keep WebKit's full-source filter buffers small on high-density displays.
const webkitMaxSourceArea = 8 * 1024 * 1024;
const webkitMaxSourceSide = 4096;

function installFilter(source, owner, id) {
  let entry = sources.get(source);
  if (!entry) {
    const { style } = source;
    const computed = source.ownerDocument.defaultView.getComputedStyle(source).filter;
    entry = {
      value: style.getPropertyValue("filter"),
      priority: style.getPropertyPriority("filter"),
      base: computed && computed !== "none" ? computed : "",
      lenses: new Map(),
    };
    sources.set(source, entry);
  }
  entry.lenses.set(owner, 'url("#' + id + '")');
  writeFilters(source, entry);
}

function writeFilters(source, { base, lenses, priority }) {
  const value = [base, ...lenses.values()].filter(Boolean).join(" ");
  if (source.style.getPropertyValue("filter") !== value) {
    source.style.setProperty("filter", value, priority);
  }
}

function removeFilter(source, owner) {
  const entry = sources.get(source);
  if (!entry?.lenses.delete(owner)) return;
  if (entry.lenses.size) writeFilters(source, entry);
  else {
    source.style.setProperty("filter", entry.value, entry.priority);
    sources.delete(source);
  }
}

function measure(element, source, webkit) {
  const lens = element.getBoundingClientRect();
  const pane = source.getBoundingClientRect();
  if (lens.right <= pane.left || lens.bottom <= pane.top || lens.left >= pane.right || lens.top >= pane.bottom) return null;
  const { offsetWidth: width, offsetHeight: height } = source;
  if (!width || !height || !pane.width || !pane.height || !lens.width || !lens.height) return null;
  if (webkit) {
    const pixelRatio = source.ownerDocument.defaultView.devicePixelRatio || 1;
    const pixelWidth = Math.ceil(Math.max(width, pane.width) * pixelRatio);
    const pixelHeight = Math.ceil(Math.max(height, pane.height) * pixelRatio);
    if (pixelWidth > webkitMaxSourceSide || pixelHeight > webkitMaxSourceSide
      || pixelWidth * pixelHeight > webkitMaxSourceArea) return null;
  }
  const xScale = width / pane.width;
  const yScale = height / pane.height;
  return {
    viewport: { x: 0, y: 0, width, height },
    lens: {
      x: (lens.left - pane.left) * xScale,
      y: (lens.top - pane.top) * yScale,
      width: lens.width * xScale,
      height: lens.height * yScale,
    },
  };
}

function displacementRegion({ width, height }, lens, strength) {
  const padding = Math.ceil(strength + 2);
  const left = Math.max(0, Math.floor(lens.x - padding));
  const top = Math.max(0, Math.floor(lens.y - padding));
  const right = Math.min(width, Math.ceil(lens.x + lens.width + padding));
  const bottom = Math.min(height, Math.ceil(lens.y + lens.height + padding));
  return { x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height };
}

export function makeViewportLens(element, source, engine) {
  const owner = {};
  const document = source.ownerDocument;
  const view = document.defaultView;
  const { root, defs } = filterRoot(source);
  const mapRequest = makeMapRequest(document, paint);
  let geometry;
  let current;
  let lastPaint;
  let graph;
  let map;
  let flood;
  let displacements;
  let boundedStages;
  let chromatic;
  let settle;
  const webkit = engine === "webkit";

  function paint(bounds = measure(element, source, webkit)) {
    const { options, applied } = current;
    if (!bounds || mapRequest.failed || !source.isConnected || !element.isConnected) {
      view.clearTimeout(settle);
      removeFilter(source, owner);
      lastPaint = undefined;
      applied(false);
      return;
    }
    if (!mapRequest.url || mapRequest.key !== geometry.key) return;
    const { viewport, lens } = bounds;
    const { chroma } = options;
    const key = [...Object.values(viewport), ...Object.values(lens), geometry.key, chroma].join("/");
    if (key === lastPaint) {
      applied(true);
      return;
    }
    lastPaint = key;

    if (chromatic !== !!chroma) {
      chromatic = !!chroma;
      // WebKit resolves user-space filter regions on HTML against the page.
      const units = webkit ? "objectBoundingBox" : "userSpaceOnUse";
      graph = svg(document, "filter", {
        id: filterId(), filterUnits: units, primitiveUnits: units,
        "color-interpolation-filters": "sRGB",
      });
      flood = svg(document, "feFlood", { "flood-color": "#808000", result: "neutral" });
      map = svg(document, "feImage", { preserveAspectRatio: "none", result: "lens" });
      graph.append(flood, map, svg(document, "feComposite", {
        in: "lens", in2: "neutral", operator: "over", result: "offsets",
      }));
      const firstMapStage = graph.childElementCount - 1;
      displacements = appendRefraction(graph, chromatic);
      if (webkit) {
        boundedStages = [...graph.children].slice(firstMapStage);
        // Combine the displaced strip with the original pixels around it.
        graph.append(svg(document, "feComposite", {
          in: "SourceGraphic", in2: "neutral", operator: "out", result: "outside",
        }), svg(document, "feComposite", {
          in: "warped", in2: "outside", operator: "arithmetic", k2: 1, k3: 1,
        }));
      }
      defs.replaceChildren(graph);
    }
    const newImage = map.getAttribute("href") !== mapRequest.url;
    const { width, height } = viewport;
    const region = webkit ? { x: 0, y: 0, width: 1, height: 1 } : viewport;
    const mapBounds = webkit
      ? { x: lens.x / width, y: lens.y / height, width: lens.width / width, height: lens.height / height }
      : lens;
    attrs(graph, region);
    const strip = webkit ? displacementRegion(viewport, lens, geometry.strength) : region;
    attrs(flood, strip);
    if (boundedStages) for (const stage of boundedStages) attrs(stage, strip);
    attrs(map, { ...mapBounds, href: mapRequest.url });
    setDisplacement(displacements, geometry.strength / (webkit ? Math.max(width, height) : 1), chroma);
    if (webkit) graph.id = filterId();
    installFilter(source, owner, graph.id);
    if (webkit && newImage) {
      // WebKit can cache the first output before feImage paints.
      view.clearTimeout(settle);
      settle = view.setTimeout(() => {
        graph.id = filterId();
        installFilter(source, owner, graph.id);
      }, 94);
    }
    applied(true);
  }

  return {
    render(options, applied) {
      current = { options, applied };
      const bounds = measure(element, source, webkit);
      if (bounds) {
        const { width, height } = bounds.lens;
        geometry = lensGeometry(width, height, options, geometry, "viewport");
        mapRequest.requestMap(geometry);
      }
      paint(bounds);
    },
    dispose() {
      mapRequest.cancel();
      view.clearTimeout(settle);
      removeFilter(source, owner);
      root.remove();
    },
  };
}
