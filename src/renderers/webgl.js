const renderers = new WeakMap();

const vertex = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
    uv = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
  }
`;

const fragment = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
#else
  precision mediump float;
#endif
  varying vec2 uv;
  uniform sampler2D plate;
  uniform sampler2D lens;
  uniform vec2 strength;
  uniform float chroma;
  uniform vec4 plateRect;
  uniform vec3 rounded;

  void main() {
    if (rounded.z > 0.0) {
      vec2 halfSize = rounded.xy * 0.5;
      vec2 q = abs((uv - 0.5) * rounded.xy) - halfSize + rounded.z;
      if (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) > rounded.z) discard;
    }
    vec4 map = texture2D(lens, uv);
    vec2 offset = (map.rg * 255.0 - 128.0) / 127.0 * strength;
    vec2 point = plateRect.xy + uv * plateRect.zw;
    offset *= plateRect.zw;
    vec4 color = texture2D(plate, point + offset);
    if (chroma > 0.0) {
      color.r = texture2D(plate, point + offset * (1.0 - chroma)).r;
      color.b = texture2D(plate, point + offset * (1.0 + chroma)).b;
    }
    gl_FragColor = color;
  }
`;

function setup(gl) {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  for (const [unit, name] of ["plate", "lens"].entries()) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  }
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const plateRect = gl.getUniformLocation(program, "plateRect");
  gl.uniform4f(plateRect, 0, 0, 1, 1);
  return {
    strength: gl.getUniformLocation(program, "strength"),
    chroma: gl.getUniformLocation(program, "chroma"),
    plateRect,
    rounded: gl.getUniformLocation(program, "rounded"),
  };
}

const displacementPixels = new WeakMap();

function mapPixels(geometry) {
  let pixels = displacementPixels.get(geometry);
  if (pixels) return pixels;
  const { columns, rows, offsets } = geometry;
  pixels = new Uint8ClampedArray(columns * rows * 4);
  for (let i = 0; i < columns * rows; i++) {
    pixels[4 * i] = 128 + 127 * offsets[2 * i];
    pixels[4 * i + 1] = 128 + 127 * offsets[2 * i + 1];
    pixels[4 * i + 3] = 255;
  }
  displacementPixels.set(geometry, pixels);
  return pixels;
}

function createRenderer(document) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", {
    antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
  });
  if (!gl) return null;
  let uniforms = setup(gl);
  let uploadedMap;

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    uniforms = null;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    uniforms = setup(gl);
    uploadedMap = undefined;
  });

  return function draw(source, geometry, strength, { chroma }, output) {
    if (!uniforms || gl.isContextLost()) return false;
    const { width, height, columns, rows } = geometry;
    if (canvas.width !== columns || canvas.height !== rows) {
      canvas.width = columns;
      canvas.height = rows;
    }
    gl.viewport(0, 0, columns, rows);
    gl.activeTexture(gl.TEXTURE0);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch (error) {
      if (error.name !== "SecurityError") throw error;
      return false;
    }

    if (uploadedMap !== geometry.key) {
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, mapPixels(geometry));
      uploadedMap = geometry.key;
    }
    const scale = strength / (1 + chroma);
    gl.uniform2f(uniforms.strength, scale / width, scale / height);
    gl.uniform1f(uniforms.chroma, chroma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    output.clearRect(0, 0, columns, rows);
    output.drawImage(canvas, 0, 0);
    return true;
  };
}

export function drawWebGl(document, source, geometry, strength, options, output) {
  if (!renderers.has(document)) renderers.set(document, createRenderer(document));
  return renderers.get(document)?.(source, geometry, strength, options, output) ?? false;
}

// The preview draws the video and every lens in the same frame buffer.
export function makeVideoCompositor(canvas) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  const uniforms = gl && setup(gl);
  if (!uniforms) return null;
  const textures = new WeakMap();
  const neutral = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, neutral);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    new Uint8Array([128, 128, 0, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  return function draw(video, frame, lenses) {
    if (gl.isContextLost()) return false;
    gl.activeTexture(gl.TEXTURE0);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    } catch (error) {
      if (error.name === "SecurityError" || error.name === "InvalidStateError") return false;
      throw error;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, neutral);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4fv(uniforms.plateRect, frame);
    gl.uniform2f(uniforms.strength, 0, 0);
    gl.uniform3f(uniforms.rounded, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    for (const { viewport, plateRect, geometry, radius } of lenses) {
      const { columns, rows, strength, width, height } = geometry;
      let texture = textures.get(geometry);
      if (!texture) {
        texture = gl.createTexture();
        textures.set(geometry, texture);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, columns, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, mapPixels(geometry));
      } else gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.viewport(...viewport);
      gl.uniform4fv(uniforms.plateRect, plateRect);
      gl.uniform2f(uniforms.strength, strength / width, strength / height);
      gl.uniform3f(uniforms.rounded, width, height, radius);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    return true;
  };
}
