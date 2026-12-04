import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { liquidGlass } from "@ikeofficial/liquid-glass-js";
import { lensGeometry } from "../src/optics.js";
import { makeSvgLens } from "../src/renderers/svg.js";

test("the bevel bends inward, mirrors across the lens, and leaves the center flat", () => {
  const { columns, rows, offsets } = lensGeometry(99, 47, { radius: 12, bevel: 14, curvature: 2, refraction: 28 });
  const point = (x, y) => [...offsets.subarray(2 * (y * columns + x), 2 * (y * columns + x) + 2)];
  const [mx, my] = point(8, 2);
  const [rx, ry] = point(columns - 9, 2);
  const [bx, by] = point(8, rows - 3);
  assert(mx > 0 && my > 0);
  assert.equal(rx, -mx);
  assert.equal(ry, my);
  assert.equal(bx, mx);
  assert.equal(by, -my);
  assert.deepEqual(point(49, 23), [0, 0]);
});

test("the wide capsule leaves pixels outside the rim untouched", () => {
  const { columns, rows, offsets } = lensGeometry(
    368, 122, { radius: 108, bevel: 30, curvature: 2, refraction: 28 },
  );
  for (const cell of [0, columns - 1, columns * rows - 1]) {
    assert.deepEqual([...offsets.subarray(cell * 2, cell * 2 + 2)], [0, 0]);
  }
  assert(offsets.every((offset) => Number.isFinite(offset) && Math.abs(offset) <= 1));
});

test("native backdrop keeps a wide bar's center clear and limits sideways pull", () => {
  const width = 608, height = 96;
  const { columns, rows, offsets, strength } = lensGeometry(width, height, {
    radius: 22, refraction: 56, bevel: 32, curvature: 2,
  });
  const sample = (column, row) => 2 * (row * columns + column);
  assert(strength > 4 && strength < 6);
  const top = offsets[sample(Math.floor(columns / 2), Math.round(10 * rows / height)) + 1];
  const left = offsets[sample(Math.round(10 * columns / width), Math.floor(rows / 2))];
  const right = offsets[sample(columns - Math.round(10 * columns / width) - 1, Math.floor(rows / 2))];
  assert(top * strength > 4);
  assert(left > 0 && left * strength < 1.2);
  assert.equal(left, -right);
  for (let row = 0; row < rows; row++) {
    const y = (row + .5) * height / rows;
    if (y < 24 || y > height - 24) continue;
    for (let column = 0; column < columns; column++) {
      const x = (column + .5) * width / columns;
      if (x < 24 || x > width - 24) continue;
      const index = sample(column, row);
      assert.equal(offsets[index], 0);
      assert.equal(offsets[index + 1], 0);
    }
  }
});

test("the encoded viewport warp preserves orientation and limits stretching at 56px", () => {
  for (const [width, height, radius] of [[807, 96, 22], [288, 96, 22], [110, 54, 27], [288, 96, 0]]) {
    const { columns, rows, offsets, strength } = lensGeometry(width, height, {
      radius, refraction: 56, bevel: 32, curvature: 2,
    }, undefined, "viewport");
    assert(strength > 7);
    const samples = Float64Array.from(offsets, (offset, index) => {
      const cell = Math.floor(index / 2);
      const horizontal = index % 2 === 0;
      const position = horizontal ? cell % columns * width / columns : Math.floor(cell / columns) * height / rows;
      const encoded = Math.round(128 + 127 * offset);
      return position + 2 * strength * (encoded / 255 - 0.5);
    });
    function determinant(a, b, c) {
      return (samples[b] - samples[a]) * (samples[c + 1] - samples[a + 1])
        - (samples[b + 1] - samples[a + 1]) * (samples[c] - samples[a]);
    }
    for (let y = 0; y < rows - 1; y++) {
      for (let x = 0; x < columns - 1; x++) {
        const topLeft = 2 * (y * columns + x);
        const topRight = topLeft + 2;
        const bottomLeft = topLeft + 2 * columns;
        const bottomRight = bottomLeft + 2;
        assert(Math.hypot(samples[topRight] - samples[topLeft],
          samples[topRight + 1] - samples[topLeft + 1]) < 2.2 * width / columns);
        assert(Math.hypot(samples[bottomLeft] - samples[topLeft],
          samples[bottomLeft + 1] - samples[topLeft + 1]) < 2.2 * height / rows);
        assert(determinant(topLeft, topRight, bottomLeft) > 0);
        assert(determinant(topRight, bottomRight, topLeft) > 0);
        assert(determinant(bottomLeft, topLeft, bottomRight) > 0);
        assert(determinant(bottomRight, bottomLeft, topRight) > 0);
      }
    }
  }
});

test("native backdrop reuses the SVG graph and caches effective displacement maps", async () => {
  const { window } = new JSDOM("<div></div>");
  let encodes = 0;
  window.HTMLCanvasElement.prototype.getContext = () => ({
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {},
  });
  window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64," + ++encodes;
  window.Image.prototype.decode = () => Promise.resolve();
  const { document } = window;
  const lens = makeSvgLens(document.querySelector("div"));
  const settings = { radius: 108, bevel: 30, curvature: 2, chroma: 0, blur: 0, saturation: 1, edgeHighlight: .94 };
  const weaker = lensGeometry(368, 122, { ...settings, refraction: 22 });
  const stronger = lensGeometry(368, 122, { ...settings, refraction: 48 });
  lens.render(weaker, settings, () => {});
  await new Promise(setImmediate);
  const filter = document.querySelector("filter");
  const displacement = filter.querySelector("feDisplacementMap");
  const previous = Number(displacement.getAttribute("scale"));
  lens.render(stronger, settings, () => {});
  await new Promise(setImmediate);
  assert.equal(document.querySelector("filter"), filter);
  assert(Number(displacement.getAttribute("scale")) > previous);
  lens.render(weaker, settings, () => {});
  assert.equal(Number(displacement.getAttribute("scale")), previous);
  assert.equal(encodes, 2);
  lens.dispose();
  assert.equal(document.querySelector("filter"), null);
  window.close();
});

test("keep a single controller, validate updates atomically and restore author styling", () => {
  const { window } = new JSDOM("<button>Continue</button>", { pretendToBeVisual: true });
  window.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  window.matchMedia = () => new window.EventTarget();
  const item = window.document.querySelector("button");
  item.style.setProperty("--liquid-glass-radius", "4px", "important");
  const glass = liquidGlass(item, { radius: 26, chroma: .3 });
  assert.equal(liquidGlass(item, { radius: 27 }), glass);
  assert.equal(item.style.getPropertyValue("--liquid-glass-radius"), "27px");
  assert.throws(() => glass.update({ radius: 12, chroma: 2 }), RangeError);
  assert.equal(item.style.getPropertyValue("--liquid-glass-radius"), "27px");
  glass.update({ mode: "frost" }, { replace: true });
  assert.equal(item.style.getPropertyValue("--liquid-glass-radius"), "24px");
  glass.destroy();
  glass.destroy();
  assert.equal(item.style.getPropertyValue("--liquid-glass-radius"), "4px");
  assert.equal(item.style.getPropertyPriority("--liquid-glass-radius"), "important");
  assert(!item.classList.contains("liquid-glass"));
  window.close();
});

test("automatic media selection watches pending video across fallbacks and releases its frame callback", async () => {
  const { window } = new JSDOM('<video id="media"></video><button>Lens</button>', { pretendToBeVisual: true });
  window.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  window.matchMedia = () => new window.EventTarget();
  Object.defineProperty(window.navigator, "userAgent", { value: "Chrome/140.0" });
  window.CSS = { supports: () => true };
  window.HTMLCanvasElement.prototype.getContext = (type) => type === "2d" ? {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {},
  } : null;
  window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,AA";
  window.Image.prototype.decode = () => Promise.resolve();
  const video = window.document.querySelector("video");
  const lens = window.document.querySelector("button");
  Object.defineProperties(lens, { clientWidth: { value: 60 }, clientHeight: { value: 40 } });
  Object.defineProperty(video, "paused", { value: false });
  let cancelled;
  let requested = 0;
  video.requestVideoFrameCallback = () => ++requested;
  video.cancelVideoFrameCallback = (id) => { cancelled = id; };
  const nextFrame = () => new Promise((resolve) => window.requestAnimationFrame(() => setImmediate(resolve)));
  const glass = liquidGlass(lens, { mode: "sampled", backdrop: "#media" });
  try {
    await nextFrame();
    assert.equal(glass.renderer, "frost");
    assert.equal(lens.querySelector("canvas"), null);
    glass.update({ mode: "off" });
    assert.equal(cancelled, 1);
    assert.equal(glass.renderer, "off");
    glass.update({ mode: "auto", source: "media" });
    await nextFrame();
    assert.equal(glass.renderer, "backdrop");
    assert.equal(requested, 2);
    assert.equal(cancelled, 1);
  } finally {
    glass.destroy();
    window.close();
  }
  assert.equal(cancelled, 2);
});

test("automatic HTML selection uses native backdrop or frost and leaves viewport SVG opt-in", async () => {
  for (const [userAgent, expected] of [
    ["Chrome/140.0", "backdrop"], ["Firefox/140.0", "frost"], ["AppleWebKit/605.1.15", "frost"],
  ]) {
    const { window } = new JSDOM('<main id="feed" style="filter: blur(1px) !important"></main><button>Lens</button>', {
      pretendToBeVisual: true,
    });
    const { document } = window;
    Object.defineProperty(window.navigator, "userAgent", { value: userAgent });
    window.CSS = { supports: () => true };
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    window.matchMedia = () => new window.EventTarget();
    const bounds = { width: 60, height: 40, top: 0, left: 0, right: 60, bottom: 40 };
    window.HTMLElement.prototype.getBoundingClientRect = () => bounds;
    for (const key of ["clientWidth", "offsetWidth", "clientHeight", "offsetHeight"]) {
      Object.defineProperty(window.HTMLElement.prototype, key, { value: key.endsWith("Width") ? 60 : 40 });
    }
    let encodes = 0;
    window.HTMLCanvasElement.prototype.getContext = () => ({
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
      putImageData() {},
    });
    window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64," + ++encodes;
    window.Image.prototype.decode = () => Promise.resolve();
    const source = document.querySelector("main");
    const lens = document.querySelector("button");
    const frame = () => new Promise((resolve) => window.requestAnimationFrame(() => setImmediate(resolve)));
    const glass = liquidGlass(lens, { viewportSource: "#feed" });
    try {
      await frame();
      assert.equal(glass.renderer, expected);
      assert.equal(source.style.filter, "blur(1px)");
      assert.equal(document.querySelector("filter") !== null, expected === "backdrop");

      glass.update({ mode: "viewport", viewportSource: source });
      await frame();
      assert.equal(glass.renderer, "viewport");
      assert.match(source.style.filter, /^blur\(1px\) url\(/);
      assert.equal(source.style.getPropertyPriority("filter"), "important");

      let sourceSize = { width: 772, height: 447 };
      let sourceTop = 0;
      Object.defineProperty(window, "devicePixelRatio", { value: 2 });
      Object.defineProperties(source, {
        offsetWidth: { get: () => sourceSize.width },
        offsetHeight: { get: () => sourceSize.height },
      });
      source.getBoundingClientRect = () => ({
        ...bounds, ...sourceSize, right: sourceSize.width, top: sourceTop,
        bottom: sourceTop + sourceSize.height,
      });
      glass.refresh();
      await frame();
      const webkit = userAgent.startsWith("AppleWebKit/");
      assert.equal(glass.renderer, "viewport");
      const graph = document.querySelector("filter");
      assert.equal(graph.getAttribute("filterUnits"), webkit ? "objectBoundingBox" : "userSpaceOnUse");
      assert.equal(graph.getAttribute("primitiveUnits"), webkit ? "objectBoundingBox" : "userSpaceOnUse");
      assert.equal(Number(graph.getAttribute("height")), webkit ? 1 : 447);
      assert.equal(Number(graph.querySelector("feImage").getAttribute("width")), webkit ? 60 / 772 : 60);
      const warp = graph.querySelector("feDisplacementMap");
      assert.equal(warp.hasAttribute("height"), webkit);
      if (webkit) {
        assert(Number(warp.getAttribute("height")) < 0.2);
        assert.equal(graph.lastElementChild.getAttribute("in2"), "outside");
      }

      const scroller = document.createElement("section");
      source.before(scroller);
      scroller.append(source);
      sourceTop = -40;
      scroller.dispatchEvent(new window.Event("scroll"));
      await frame();
      assert.equal(Number(graph.querySelector("feImage").getAttribute("y")), webkit ? 40 / 447 : 40);
      if (webkit) assert(Number(warp.getAttribute("y")) > 0);

      sourceTop = 0;
      sourceSize = { width: 1792, height: 1280 };
      glass.refresh();
      await frame();
      assert.equal(glass.renderer, webkit ? "frost" : "viewport");
      if (webkit) assert.equal(source.style.filter, "blur(1px)");

      sourceSize = { width: 60, height: 40 };
      glass.refresh();
      await frame();
      assert.equal(glass.renderer, "viewport");
      assert.match(source.style.filter, /^blur\(1px\) url\(/);

      scroller.style.overflowY = "auto";
      Object.defineProperty(scroller, "scrollHeight", { value: 200 });
      glass.update({ mode: "auto" });
      await frame();
      assert.equal(glass.renderer, expected);
      assert.equal(source.style.filter, "blur(1px)");
      glass.update({ mode: "viewport" });
      await frame();
      assert.equal(glass.renderer, "viewport");

      const second = document.createElement("button");
      lens.after(second);
      const siblingGlass = liquidGlass(second, { mode: "viewport", viewportSource: source });
      await frame();
      assert.equal(source.style.filter.match(/url\(/g).length, 2);
      siblingGlass.destroy();
      assert.equal(source.style.filter.match(/url\(/g).length, 1);

      const mapCount = encodes;
      glass.update({ chroma: .4 });
      await frame();
      assert.equal(document.querySelectorAll("feDisplacementMap").length, 3);
      assert.equal(encodes, mapCount);

      glass.update({ mode: "off" });
      assert.equal(glass.renderer, "off");
      assert(!lens.classList.contains("liquid-glass"));
      assert.equal(lens.style.getPropertyValue("--liquid-glass-radius"), "");
      assert.equal(source.style.filter, "blur(1px)");
      assert.equal(source.style.getPropertyPriority("filter"), "important");
      assert.equal(document.querySelector("filter"), null);

      glass.update({ mode: "viewport", viewportSource: "[" });
      await frame();
      assert.equal(glass.renderer, "frost");
      glass.update({ mode: "backdrop", viewportSource: source });
      await frame();
      assert.equal(glass.renderer, expected === "backdrop" ? "backdrop" : "frost");
      assert.equal(source.style.filter, "blur(1px)");
      glass.update({ mode: "auto", viewportSource: "#missing" });
      await frame();
      assert.equal(glass.renderer, expected === "backdrop" ? "backdrop" : "frost");

      if (expected === "backdrop") {
        let attempts = 0;
        window.Image.prototype.decode = () => ++attempts === 1 ? Promise.reject() : Promise.resolve();
        glass.update({ mode: "auto", viewportSource: source, radius: 7 });
        await frame();
        assert.equal(glass.renderer, "frost");
        assert.equal(source.style.filter, "blur(1px)");
        assert.equal(attempts, 1);
        glass.update({ mode: "viewport" });
        await frame();
        assert.equal(glass.renderer, "viewport");
        assert.equal(attempts, 2);
      }
    } finally {
      glass.destroy();
      window.close();
    }
  }
});

