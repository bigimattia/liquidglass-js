const defaults = Object.freeze({
  mode: "auto",
  source: null,
  viewportSource: null,
  backdrop: null,
  radius: 24,
  blur: 2,
  refraction: 18,
  bevel: 24,
  curvature: 2,
  chroma: 0,
  saturation: 1.35,
  tint: 0.14,
  glow: 0.23,
  edgeHighlight: 0.85,
  lightAngle: 145,
  interactive: true,
});

const ranges = {
  radius: [0, Infinity],
  blur: [0, Infinity],
  refraction: [0, Infinity],
  bevel: [0.5, Infinity],
  curvature: [0.25, 8],
  chroma: [0, 1],
  saturation: [0, Infinity],
  tint: [0, 1],
  glow: [0, 1],
  edgeHighlight: [0, 1],
  lightAngle: [-Infinity, Infinity],
};

export function resolveOptions(view, changes, current = defaults) {
  const options = { ...current };
  const optics = changes.options;
  if (optics !== undefined && (!optics || typeof optics !== "object" || Array.isArray(optics))) {
    throw new TypeError("options must be an object");
  }
  for (const key of ["mode", "source", "viewportSource", "backdrop"]) {
    if (changes[key] !== undefined) options[key] = changes[key];
  }
  if (changes.source !== undefined) options.viewportSource = options.backdrop = null;
  for (const key of [...Object.keys(ranges), "interactive"]) {
    const value = optics?.[key] !== undefined ? optics[key] : changes[key];
    if (value !== undefined) options[key] = value;
  }
  for (const [key, [min, max]] of Object.entries(ranges)) {
    const value = options[key];
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new RangeError("Invalid liquidGlass option: " + key);
    }
  }
  if (!["auto", "viewport", "backdrop", "sampled", "frost", "off"].includes(options.mode)) {
    throw new TypeError('mode must be "auto", "viewport", "backdrop", "sampled", "frost", or "off"');
  }
  if (typeof options.interactive !== "boolean") {
    throw new TypeError("interactive must be a boolean");
  }
  for (const key of ["source", "viewportSource"]) {
    const target = options[key];
    if (target !== null && typeof target !== "string" &&
      (!(target instanceof view.HTMLElement) || target.ownerDocument !== view.document)) {
      throw new TypeError(key + " must be an ID, selector, same-document HTML element, or null");
    }
  }
  const media = options.backdrop;
  if (media !== null && typeof media !== "string" && (
    !(media instanceof view.HTMLElement) || media.ownerDocument !== view.document
    || !["img", "video", "canvas"].includes(media.localName)
  )) throw new TypeError("backdrop must be a selector, a same-document image, video, canvas, or null");
  return options;
}
