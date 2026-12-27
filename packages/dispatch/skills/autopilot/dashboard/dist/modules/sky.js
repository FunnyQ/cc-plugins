const MAX_BEACONS = 8;
const FRAME_MS = 1_000 / 30;
const SLOW_FRAME_MS = 60;

const VERTEX = `
attribute vec2 at;
void main() { gl_Position = vec4(at, 0.0, 1.0); }`;

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time, dawn, light;
uniform vec2 pointer;
uniform vec3 beacons[${MAX_BEACONS}];
uniform vec3 pulse;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, gain = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += gain * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    gain *= 0.5;
  }
  return sum;
}
float clouds(vec2 p) {
  vec2 warp = vec2(fbm(p + time * 0.010), fbm(p + 5.2 - time * 0.008));
  return smoothstep(0.36, 0.86, fbm(p * 1.25 + warp * 1.5 + vec2(time * 0.016, 0.0)));
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float aspect = size.x / size.y;
  vec2 space = vec2(uv.x * aspect, uv.y);
  vec2 p = space * 2.1 + (pointer - 0.5) * 0.05;

  float wake = 0.0, ripple = 0.0;
  for (int i = 0; i < ${MAX_BEACONS}; i++) {
    vec2 away = space - vec2(beacons[i].x * aspect, beacons[i].y);
    float r = length(away * vec2(0.8, 1.25));
    float near = exp(-r * r * 26.0) * beacons[i].z;
    wake += near;
    ripple += sin(r * 74.0 - time * 1.9) * near;
  }
  wake = min(wake, 1.0);

  vec2 sun = normalize(vec2(0.7, 0.72));
  float d = clouds(p);
  float lit = clamp((d - clouds(p + sun * 0.11)) * 1.7 + 0.5, 0.0, 1.0);
  d *= 1.0 - wake * 0.55;

  float horizon = smoothstep(0.25, 1.25, dot(uv, vec2(0.45, 0.8)));
  vec3 night = mix(vec3(0.060, 0.094, 0.125), vec3(0.082, 0.130, 0.168), uv.y);
  night += vec3(0.150, 0.180, 0.205) * d * (0.28 + lit * 0.72);
  night += vec3(0.300, 0.145, 0.055) * dawn * horizon * (0.18 + d * lit * 0.95);

  vec3 day = mix(vec3(0.735, 0.835, 0.905), vec3(0.655, 0.785, 0.880), uv.y);
  day = mix(day, mix(vec3(0.800, 0.860, 0.905), vec3(0.985, 0.990, 0.995), lit), d * 0.92);
  day += vec3(0.075, 0.010, -0.075) * dawn * horizon * (0.35 + d * 0.65);

  vec3 warm = mix(vec3(0.230, 0.130, 0.050), vec3(0.090, 0.030, -0.060), light);
  vec3 colour = mix(night, day, light) + warm * wake * 0.55 + ripple * 0.012;

  float ring = length(space - vec2(pulse.x * aspect, pulse.y)) - pulse.z * 0.55;
  colour += exp(-ring * ring * 900.0) * (1.0 - pulse.z) * step(0.001, pulse.z) * 0.14;

  colour += (hash(gl_FragCoord.xy + fract(time)) - 0.5) / 160.0;
  gl_FragColor = vec4(colour, 1.0);
}`;

function build(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const at = gl.getAttribLocation(program, "at");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(program, name);
  return {
    size: uniform("size"),
    time: uniform("time"),
    dawn: uniform("dawn"),
    light: uniform("light"),
    pointer: uniform("pointer"),
    beacons: uniform("beacons"),
    pulse: uniform("pulse"),
  };
}

/** `read` answers `{ dawn, light, beacons }` once per frame, with beacons as viewport points. */
export function createSky(canvas, read) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  let uniforms = gl && build(gl);
  if (!uniforms) return null;

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const pointer = { x: 0.5, y: 0.5, toX: 0.5, toY: 0.5 };
  const eased = { dawn: null, light: null };
  const strengths = new Map();
  let landing = null;
  let scale = 0.5;
  let slowFrames = 0;
  let last = 0;
  let clock = 40;
  let frame = 0;
  let on = false;

  const ease = (name, target, amount) => {
    eased[name] =
      eased[name] === null
        ? target
        : eased[name] + (target - eased[name]) * amount;
    return eased[name];
  };

  function beaconData(beacons, settle) {
    const live = new Set(beacons.map(({ ref }) => ref));
    for (const beacon of beacons.slice(0, MAX_BEACONS)) {
      const strength = strengths.get(beacon.ref)?.strength ?? 0;
      strengths.set(beacon.ref, {
        ...beacon,
        strength: strength + (1 - strength) * settle,
      });
    }
    for (const [ref, beacon] of strengths) {
      if (live.has(ref)) continue;
      beacon.strength *= 0.99 - settle * 0.99;
      if (beacon.strength < 0.01) strengths.delete(ref);
    }
    const data = new Float32Array(MAX_BEACONS * 3);
    [...strengths.values()].slice(0, MAX_BEACONS).forEach((beacon, index) => {
      data.set(
        [beacon.x / innerWidth, 1 - beacon.y / innerHeight, beacon.strength],
        index * 3,
      );
    });
    return data;
  }

  function draw(now) {
    const width = Math.max(1, Math.round(innerWidth * scale));
    const height = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    const scene = read();
    const settle = still.matches ? 1 : 0.05;
    pointer.x += (pointer.toX - pointer.x) * 0.04;
    pointer.y += (pointer.toY - pointer.y) * 0.04;
    const age = landing ? (now - landing.at) / 2_200 : 0;
    if (age >= 1) landing = null;

    gl.uniform2f(uniforms.size, width, height);
    gl.uniform1f(uniforms.time, clock);
    gl.uniform1f(uniforms.dawn, ease("dawn", scene.dawn, settle));
    gl.uniform1f(
      uniforms.light,
      ease("light", scene.light, Math.min(1, settle * 3)),
    );
    gl.uniform2f(uniforms.pointer, pointer.x, pointer.y);
    gl.uniform3fv(uniforms.beacons, beaconData(scene.beacons, settle));
    gl.uniform3f(
      uniforms.pulse,
      landing ? landing.x / innerWidth : 0,
      landing ? 1 - landing.y / innerHeight : 0,
      landing ? 1 - (1 - age) ** 3 : 0,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const gap = now - last;
    if (gap < FRAME_MS - 2) return;
    last = now;
    clock += Math.min(gap, 100) / 1_000;
    slowFrames = gap > SLOW_FRAME_MS && gap < 1_000 ? slowFrames + 1 : 0;
    if (slowFrames > 12 && scale > 0.2) {
      scale *= 0.7;
      slowFrames = 0;
    }
    draw(now);
  }

  function run() {
    cancelAnimationFrame(frame);
    if (!on || document.hidden || gl.isContextLost()) return;
    if (still.matches) requestAnimationFrame(draw);
    else frame = requestAnimationFrame(loop);
  }

  addEventListener(
    "pointermove",
    (event) => {
      pointer.toX = event.clientX / innerWidth;
      pointer.toY = 1 - event.clientY / innerHeight;
    },
    { passive: true },
  );
  document.addEventListener("visibilitychange", run);
  still.addEventListener("change", run);
  addEventListener("resize", () => still.matches && run());
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
  });
  canvas.addEventListener("webglcontextrestored", () => {
    uniforms = build(gl);
    run();
  });

  return {
    show(next) {
      on = next;
      run();
    },
    refresh() {
      if (still.matches) run();
    },
    land(point) {
      if (!still.matches) landing = { ...point, at: performance.now() };
    },
  };
}
