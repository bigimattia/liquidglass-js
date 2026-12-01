import { liquidGlass } from "../../src/liquid-glass.js";

const byId = (id) => document.getElementById(id);
const configurations = {
  off: "No glass",
  frost: "CSS frost",
  auto: "Production auto",
  viewport: "Full-feed SVG",
  containment: "Full-feed SVG + containment",
  scoped: "Section-scoped SVG",
  adaptive: "Section-scoped SVG + adaptive frost",
};
const scroller = byId("scroller");
const feed = byId("feed");
const lens = byId("lens");
const select = byId("configuration");
const length = byId("sections");
const status = byId("status");
const standardOptics = { radius: 22, refraction: 28, bevel: 32, blur: 4, tint: 0.18, interactive: false };
const fastOptics = { ...standardOptics, blur: 1, tint: 0.34 };
const margin = 32;
const sectionHeight = 400;
const idleDelay = 150;
const fastSpeed = 600;
const sizes = [3, 48];
const nextFrame = () => new Promise(requestAnimationFrame);
let scene;
let report;
let running = false;
let visibilityChanges = 0;
const interrupted = Symbol("interrupted benchmark run");

document.addEventListener("visibilitychange", () => { visibilityChanges++; });

for (const [value, label] of Object.entries(configurations)) select.add(new Option(label, value));
select.value = "scoped";

function createFeed(count) {
  const fragment = document.createDocumentFragment();
  for (let section = 0; section < count; section++) {
    const node = document.createElement("section");
    node.className = "scene-section";
    const title = document.createElement("h2");
    title.textContent = "Section " + (section + 1);
    node.append(title);
    for (let card = 0; card < 8; card++) {
      const article = document.createElement("article");
      article.className = "scene-card";
      const heading = document.createElement("strong");
      heading.textContent = ["Coastline", "Weather", "Traffic", "Local news"][card % 4];
      const detail = document.createElement("p");
      detail.textContent = "Live text and high-contrast lines for checking refraction.";
      article.append(heading, detail);
      if (card === 0) {
        const input = document.createElement("input");
        input.setAttribute("aria-label", "Notes for section " + (section + 1));
        input.value = "Editable notes";
        article.append(input);
      }
      node.append(article);
    }
    fragment.append(node);
  }
  return fragment;
}

function mount(configuration, count, position = 0) {
  scene?.destroy();
  feed.classList.toggle("contained", configuration === "containment");
  feed.replaceChildren(createFeed(count));
  scroller.scrollTop = position;
  const scoped = configuration === "scoped" || configuration === "adaptive";
  const mode = configuration === "containment" ? "viewport" : configuration;
  const abort = new AbortController();
  const glass = liquidGlass(lens, {
    mode: scoped ? "frost" : mode,
    source: scoped ? null : feed,
    options: standardOptics,
  });
  const switchCounts = { source: 0, seams: 0, fast: 0 };
  let target;
  let previousTop = scroller.scrollTop;
  let previousTime = performance.now();
  let fast = false;
  let timer;
  let updateFrame;
  let reason = "";
  let displayed = "";

  function showState() {
    const next = "Renderer: " + glass.renderer + (reason ? " · " + reason : "");
    if (displayed === next) return;
    displayed = next;
    byId("renderer").textContent = next;
  }

  function updateSource() {
    updateFrame = undefined;
    const inset = lens.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const top = scroller.scrollTop + inset - margin;
    const bottom = top + lens.offsetHeight + margin * 2;
    const index = Math.floor(top / sectionHeight);
    const section = index >= 0 && bottom <= (index + 1) * sectionHeight ? feed.children[index] : null;
    const next = fast ? "fast" : section || "seam";
    if (target === next) return;
    target = next;
    if (next === "fast") switchCounts.fast++;
    else if (next === "seam") switchCounts.seams++;
    else switchCounts.source++;
    reason = fast ? "fast scroll" : section ? section.firstChild.textContent : "section boundary";
    glass.update({
      mode: next === section ? "viewport" : "frost",
      source: next === section ? section : null,
      options: fast ? fastOptics : standardOptics,
    });
    showState();
  }

  function queueSource() {
    updateFrame ??= requestAnimationFrame(updateSource);
  }

  function onScroll() {
    if (configuration === "adaptive") {
      const time = performance.now();
      const top = scroller.scrollTop;
      const distance = Math.abs(top - previousTop);
      const elapsed = time - previousTime;
      previousTop = top;
      previousTime = time;
      if (distance > 0) {
        if (elapsed < idleDelay && distance * 1000 / Math.max(elapsed, 1) >= fastSpeed) fast = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          fast = false;
          queueSource();
        }, idleDelay);
      }
    }
    queueSource();
  }

  lens.addEventListener("liquidglass:rendererchange", showState, { signal: abort.signal });
  if (scoped) {
    scroller.addEventListener("scroll", onScroll, { passive: true, signal: abort.signal });
    window.addEventListener("resize", queueSource, { signal: abort.signal });
    updateSource();
  }
  showState();

  scene = {
    glass,
    switchCounts,
    destroy() {
      abort.abort();
      clearTimeout(timer);
      cancelAnimationFrame(updateFrame);
      glass.destroy();
    },
  };
  return scene;
}

function quantile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.round((sorted.length - 1) * fraction)];
}

async function refreshInterval() {
  const stamps = [];
  for (let frame = 0; frame < 31; frame++) stamps.push(await nextFrame());
  return quantile(stamps.slice(1).map((stamp, i) => stamp - stamps[i]), 0.5);
}

async function whileVisible(measure) {
  for (;;) {
    if (document.hidden) {
      await new Promise((resolve) => document.addEventListener("visibilitychange", resolve, { once: true }));
      continue;
    }
    const revision = visibilityChanges;
    try {
      const result = await measure(revision);
      if (revision === visibilityChanges) return result;
    } catch (error) {
      if (error !== interrupted) throw error;
    }
  }
}

async function sample(configuration, count, nominalInterval, revision) {
  const initialPosition = count === 3 ? 0 : 20 * sectionHeight;
  const started = performance.now();
  const current = mount(configuration, count, initialPosition);
  let ready = performance.now() - started;
  const observer = new MutationObserver(() => { ready = performance.now() - started; });
  observer.observe(feed, { subtree: true, attributes: true, attributeFilter: ["style"] });
  observer.observe(lens, { attributes: true, attributeFilter: ["style"] });
  try {
    await new Promise((resolve) => setTimeout(resolve, 245));
    await nextFrame();
    await nextFrame();
  } finally {
    observer.disconnect();
  }
  const rendererTime = {};
  const intervals = [];
  let previous = await nextFrame();
  const firstFrame = previous;
  let pausedRenderer;
  while (true) {
    const stamp = await nextFrame();
    if (revision !== visibilityChanges) throw interrupted;
    const elapsed = stamp - firstFrame;
    const dt = stamp - previous;
    previous = stamp;
    const renderer = current.glass.renderer;
    rendererTime[renderer] = (rendererTime[renderer] ?? 0) + dt;

    if (elapsed < 1000) {
      intervals.push(dt);
      scroller.scrollTop = initialPosition + elapsed * 0.26;
    } else if (elapsed < 1300) {
      scroller.scrollTop = initialPosition + 260;
    } else if (elapsed < 1660) {
      intervals.push(dt);
      scroller.scrollTop = initialPosition + 260 + (elapsed - 1300);
    } else {
      scroller.scrollTop = initialPosition + 620;
      pausedRenderer = renderer;
      if (elapsed >= 2000) break;
    }
  }
  const missed = intervals.reduce((total, ms) => total + Math.max(0, Math.round(ms / nominalInterval) - 1), 0);
  const duration = Object.values(rendererTime).reduce((total, ms) => total + ms, 0);
  return {
    median: quantile(intervals, 0.5),
    p95: quantile(intervals, 0.95),
    missedPercent: 100 * missed / (intervals.length + missed),
    ready,
    rendererTime,
    viewportPercent: 100 * (rendererTime.viewport ?? 0) / duration,
    pausedRenderer,
    switches: { ...current.switchCounts },
  };
}

function showResults() {
  const rows = report.results.map(({ configuration, count, runs }) => {
    const row = document.createElement("tr");
    const values = ["median", "p95", "missedPercent", "ready", "viewportPercent"]
      .map((key) => quantile(runs.map((run) => run[key]), 0.5).toFixed(1));
    for (const value of [configurations[configuration], count, ...values]) {
      row.insertCell().textContent = value;
    }
    return row;
  });
  byId("results").replaceChildren(...rows);
}

async function runComparison() {
  if (running) return;
  running = true;
  byId("run").disabled = byId("download").disabled = select.disabled = length.disabled = true;
  byId("results").replaceChildren();
  status.textContent = "Calibrating. Keep this tab visible.";
  try {
    mount("off", sizes[0]);
    const nominalInterval = await whileVisible(refreshInterval);
    report = {
      userAgent: navigator.userAgent,
      viewport: [innerWidth, innerHeight],
      feedSize: [scroller.clientWidth, scroller.clientHeight],
      devicePixelRatio,
      nominalInterval,
      contentVisibility: CSS.supports("content-visibility", "auto"),
      results: [],
    };
    for (const count of sizes) {
      const configurationsForSize = Object.keys(configurations)
        .map((configuration) => ({ configuration, count, runs: [] }));
      for (let pass = 0; pass <= 5; pass++) {
        const order = configurationsForSize.slice(pass).concat(configurationsForSize.slice(0, pass));
        for (const entry of order) {
          status.textContent = configurations[entry.configuration] + " · " + count + " sections · " +
            (pass === 0 ? "warmup" : "run " + pass + " of 5");
          const result = await whileVisible((revision) => sample(entry.configuration, count, nominalInterval, revision));
          if (pass) entry.runs.push(result);
        }
      }
      report.results.push(...configurationsForSize);
      showResults();
    }
    status.textContent = "Comparison complete · " + (1000 / nominalInterval).toFixed(0) + " Hz measured";
    return report;
  } catch (error) {
    status.textContent = error.message;
    throw error;
  } finally {
    running = false;
    byId("run").disabled = select.disabled = length.disabled = false;
    byId("download").disabled = !report?.results.length;
    mount(select.value, Number(length.value));
  }
}

select.addEventListener("change", () => mount(select.value, Number(length.value)));
length.addEventListener("change", () => mount(select.value, Number(length.value)));
byId("controls").addEventListener("submit", (event) => {
  event.preventDefault();
  runComparison().catch(console.error);
});
byId("action").addEventListener("click", () => {
  byId("count").textContent = Number(byId("count").textContent) + 1;
});
byId("download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "liquid-glass-benchmark.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

mount(select.value, Number(length.value));
