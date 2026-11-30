import { drawWebGl } from "./webgl.js";

function mediaRect(source, image, box) {
  if (source.localName === "canvas") return box;
  const width = image.videoWidth ?? image.naturalWidth;
  const height = image.videoHeight ?? image.naturalHeight;
  if (!width || !height) return null;
  const fit = source.ownerDocument.defaultView.getComputedStyle(source).objectFit || "fill";
  if (fit === "fill") return box;
  if (fit !== "cover" && fit !== "contain") return null;
  const ratio = Math[fit === "cover" ? "max" : "min"](box.width / width, box.height / height);
  const fittedWidth = width * ratio;
  const fittedHeight = height * ratio;
  return {
    left: box.left + (box.width - fittedWidth) / 2,
    top: box.top + (box.height - fittedHeight) / 2,
    width: fittedWidth,
    height: fittedHeight,
  };
}

export function makeSampledLens(element, source, schedule, paintVideoFrame) {
  const document = element.ownerDocument;
  const view = document.defaultView;
  const canvas = document.createElement("canvas");
  canvas.className = "liquid-glass-sampled";
  canvas.setAttribute("aria-hidden", "true");
  const output = canvas.getContext("2d");
  const sample = document.createElement("canvas");
  const sampling = sample.getContext("2d");
  const events = new view.AbortController();
  const { signal } = events;
  const video = source.localName === "video" ? source : null;
  let poster;
  let videoFrame;
  let animationFrame;
  const observer = new view.ResizeObserver(schedule);
  observer.observe(source);

  function trackVideo() {
    if (signal.aborted || video.paused || video.ended || videoFrame !== undefined || animationFrame !== undefined) return;
    if (video.requestVideoFrameCallback) {
      videoFrame = video.requestVideoFrameCallback(() => {
        videoFrame = undefined;
        paintVideoFrame();
        trackVideo();
      });
    } else {
      animationFrame = view.requestAnimationFrame(() => {
        animationFrame = undefined;
        paintVideoFrame();
        trackVideo();
      });
    }
  }

  if (video) {
    for (const event of ["loadeddata", "seeked", "resize", "emptied", "pause", "ended"]) {
      video.addEventListener(event, schedule, { signal });
    }
    video.addEventListener("play", trackVideo, { signal });
    trackVideo();
  } else {
    source.addEventListener("load", schedule, { signal });
  }
  const root = source.getRootNode();
  root.addEventListener("scroll", schedule, { capture: true, passive: true, signal });
  if (root !== document) document.addEventListener("scroll", schedule, { capture: true, passive: true, signal });
  view.addEventListener("resize", schedule, { signal });

  function frame() {
    if (!video || video.readyState >= 2) return source;
    if (!video.poster) return null;
    if (poster?.src !== video.poster) {
      poster = new view.Image();
      if (video.crossOrigin !== null) poster.crossOrigin = video.crossOrigin;
      poster.addEventListener("load", schedule, { signal });
      poster.src = video.poster;
    }
    return poster.complete ? poster : null;
  }

  return {
    render(geometry, options) {
      if (!output || !sampling || !source.isConnected) return false;
      const videoFrameSource = frame();
      if (!videoFrameSource || (source.localName === "img" && !source.complete)
        || (source.localName === "canvas" && (!source.width || !source.height))) return false;
      const lens = element.getBoundingClientRect();
      const box = source.getBoundingClientRect();
      if (!lens.width || !lens.height || !box.width || !box.height
        || lens.right <= box.left || lens.bottom <= box.top || lens.left >= box.right || lens.top >= box.bottom) return false;
      const rect = mediaRect(source, videoFrameSource, box);
      if (!rect) return false;

      const { columns, rows, strength } = geometry;
      if (canvas.width !== columns || canvas.height !== rows || sample.width !== columns || sample.height !== rows) {
        canvas.width = sample.width = columns;
        canvas.height = sample.height = rows;
      }
      const x = columns / lens.width;
      const y = rows / lens.height;
      sampling.clearRect(0, 0, columns, rows);
      sampling.save();
      sampling.beginPath();
      sampling.rect((box.left - lens.left) * x, (box.top - lens.top) * y, box.width * x, box.height * y);
      sampling.clip();
      try {
        sampling.drawImage(videoFrameSource, (rect.left - lens.left) * x, (rect.top - lens.top) * y,
          rect.width * x, rect.height * y);
      } catch (error) {
        if (error.name !== "InvalidStateError") throw error;
        return false;
      } finally {
        sampling.restore();
      }
      if (!drawWebGl(document, sample, geometry, strength, options, output)) {
        // Reset origin cleanliness before a later frame or source is sampled.
        sample.width = columns;
        return false;
      }
      if (canvas.parentNode !== element) element.prepend(canvas);
      return true;
    },
    hide() {
      canvas.remove();
    },
    dispose() {
      events.abort();
      observer.disconnect();
      if (videoFrame !== undefined) video.cancelVideoFrameCallback?.(videoFrame);
      if (animationFrame !== undefined) view.cancelAnimationFrame(animationFrame);
      canvas.remove();
    },
  };
}
