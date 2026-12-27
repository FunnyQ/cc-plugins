const MAX = 4;
const COLUMNS = 512;

const VERTEX = "attribute vec2 at;void main(){gl_Position=vec4(at,0.,1.);}";

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float scale;
uniform float time;
uniform vec2 pointer;
uniform sampler2D curves;
uniform vec4 rect[${MAX}];
uniform vec4 state[${MAX}];
uniform vec3 tint[${MAX}];
uniform float scorch[${MAX}];
uniform vec3 ground;
uniform vec3 fall;
uniform float day;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float ripple(float y, float t) {
  vec2 p = vec2(y, t), i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float level(float column, float row) {
  vec4 c = texture2D(curves, vec2((column + .5) / ${COLUMNS}., (row + .5) / ${MAX}.));
  return (c.r * 255. * 256. + c.g * 255.) / 65535.;
}
float topAt(float x, float row, vec4 r) {
  float at = clamp((x - r.x) / r.z, 0., 1.) * ${COLUMNS - 1}.;
  float share = mix(level(floor(at), row), level(min(floor(at) + 1., ${COLUMNS - 1}.), row), fract(at));
  return r.y + r.w * (1. - share);
}
float inside(vec2 p, float row, vec4 r, float head, float blur) {
  float x = clamp(p.x, r.x, head);
  float slope = (topAt(x + 1.5, row, r) - topAt(x - 1.5, row, r)) / 3.;
  float d = (p.y - topAt(x, row, r)) / sqrt(1. + slope * slope);
  return smoothstep(-blur, blur, d)
    * smoothstep(-blur, blur, r.y + r.w - p.y)
    * smoothstep(-blur, blur, p.x - r.x)
    * smoothstep(-blur, blur, head - p.x);
}
vec4 over(vec4 top, vec4 under) { return top + under * (1. - top.a); }
vec4 paint(vec3 color, float alpha) { return vec4(color * alpha, alpha); }

vec4 embers(vec2 p, float head, float brim, float floor_, float unit, float burn, float row, vec3 ink) {
  vec4 sum = vec4(0.);
  float small = 1. - smoothstep(.4, 1., unit);
  float count = mix(26., 20., small) * (.6 + burn * .4);
  for (int k = 0; k < 26; k++) {
    float id = float(k) + row * 31.;
    if (float(k) >= count) break;
    float pace = mix(.16, .34, hash(vec2(id, 1.))) * (.8 + burn * .5);
    float turn = time * pace + hash(vec2(id, 2.));
    float age = fract(turn), round_ = floor(turn);
    float a = hash(vec2(id, round_)), b = hash(vec2(round_ + 7., id)), c = hash(vec2(id + 3., round_ + 5.));
    vec2 at = vec2(head - 2. * unit, mix(brim + mix(4., 3., small), floor_ - 2. + 4. * small, mix(a * a * .6, a, small)));
    at.x += (12. + 105. * b * b + 20. * burn) * age * mix(1., .62, small);
    at.x += sin(age * 9. + c * 6.3) * 3.5 * age * unit;
    at.y -= (10. + 62. * c) * age * age * mix(1., .05, small);
    float ash = step(.6, b) * (1. - small);
    float spin = c * 6.3 + age * (3. + 5. * a);
    vec2 d = p - at;
    if (dot(d, d) > 260.) continue;
    d = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * d;
    d.y *= mix(1.25, 2.3, ash);
    d.x += d.y * d.y * .12 * ash;
    float radius = mix(.8, mix(1.5, 2.6, ash), c) * mix(1., .72, small) * mix(1., 1.25, day) * (1. - age * .55);
    float core = smoothstep(radius + .55, radius - .55, length(d));
    float life = smoothstep(0., .06, age) * smoothstep(1., .55, age);
    float hot = smoothstep(mix(mix(.8, .35, ash), 1.1, small), .0, age);
    vec3 cold = mix(vec3(.42, .39, .38), vec3(.2, .15, .13), day);
    vec3 glow = mix(vec3(1., .36, .06), vec3(1., .78, .34), hot * mix(1., .35, day));
    vec3 tone = mix(mix(cold, glow, hot), mix(ink, vec3(1., .92, .7), hot * .7), small);
    float halo = exp(-dot(d, d) / (radius * radius * 9.)) * hot * mix(.5, .16, day);
    sum = over(paint(tone, clamp(core + halo, 0., 1.) * life), sum);
  }
  return sum;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;
  vec4 color = vec4(0.);

  for (int i = 0; i < ${MAX}; i++) {
    float row = float(i);
    vec4 r = rect[i];
    float head = state[i].x, burn = state[i].y, live = state[i].z, front = state[i].w, charred = scorch[i];
    float unit = mix(.36, 1., clamp(r.w / 200., 0., 1.));
    float floor_ = r.y + r.w;
    float small = 1. - smoothstep(.4, 1., unit);
    if (r.z <= 0. || head <= r.x || p.y < r.y - 60. * unit || p.y > floor_ + 24. * unit) continue;

    float lift = (5. + front * (7. + burn * 9.)) * unit;
    float brim = topAt(head, row, r);
    float heat = mix(1. - smoothstep(.2, .85, (p.y - brim) / max(1., floor_ - brim) + (ripple(p.y / 26., time * .1 + row * 5.) - .5) * .2), 1., small);
    float hold = live * heat * smoothstep(brim - 1., brim + min(34., r.w * .3), p.y);
    float slow = time * .16 + row * 9.;
    float broad = unit * hold * (ripple(p.y / (46. * unit), slow) * 6. + ripple(p.y / (17. * unit), slow * 1.4) * 3.);
    float frayed = hold * (ripple(p.y / 5.5, slow * 1.2) * 2. + ripple(p.y / 2.1, slow * .8) * 1.3) * mix(.6, 1., unit);
    float line_ = head - min(broad, (head - r.x) * .5);
    float edge = line_ - frayed;

    if (p.y < floor_) {
      float shadow = 0.;
      for (int s = 1; s <= 8; s++) {
        float far = float(s) / 8.;
        shadow += inside(p - vec2(lift * 1.5, lift * .5) * far * 1.6, row, r, line_, 1. + lift * far);
      }
      color = over(paint(fall, shadow / 8. * mix(.2, .4, front) * (1. - day * mix(.35, .7, live))), color);
    }

    vec3 ink = tint[i];
    float body = inside(p, row, r, edge, .6);
    if (body > 0.) {
      float top = topAt(p.x, row, r);
      float down = clamp((p.y - top) / max(8., floor_ - top), 0., 1.);
      float along = (p.x - r.x) / max(1., head - r.x);
      vec3 face = ink * mix(mix(1., .86, unit), 1.04, along);
      face = mix(face, ground, down * mix(.12, .42, clamp(r.w / 200., 0., 1.)) * mix(1., .45, day));
      face += smoothstep(5. * unit, 1., p.y - top) * .18;


      vec2 away = (p - pointer) / 130.;
      face += exp(-dot(away, away)) * .12;

      float grain = hash(floor(p * 1.5)) - .5;
      face += grain * .022;
      face = mix(mix(face, ground, mix(.74, .5, day)), face, front);

      float mottle = ripple(p.x / 6. + 40., p.y / 7.) * .65 + ripple(p.x / 2.4, p.y / 2.6 + 9.) * .35;
      float wide = (line_ - p.x) / unit + (mottle - .5) * 15.;
      float near = (edge - p.x) / unit + (mottle - .5) * 3.5;
      float spread = .75 + .6 * ripple(p.y / (30. * unit) + 80., slow * .5);
      vec3 toast = face * vec3(.86, .66, .45);
      vec3 brown = mix(vec3(.33, .16, .07), ink * .3, .35);
      vec3 coal = mix(vec3(.085, .06, .055), vec3(.23, .13, .085), day) + mottle * .07;
      vec3 burnt = mix(face, toast, smoothstep(mix(38., 27., day) * spread, mix(10., 6., day), wide) * mix(.9, .75, day));
      burnt = mix(burnt, brown, smoothstep(mix(14., 9., day) * spread, mix(5., 2.5, day), wide) * mix(.92, .75, day));
      burnt = mix(burnt, coal, smoothstep(mix(6.5, 4.2, day) * spread, mix(2.8, 1.4, day), near) * mix(1., .8, day));
      burnt = mix(face, burnt, charred * heat);

      float draft = ripple(p.y / (15. * unit), time * .55 + row * 4.) * .7 + ripple(p.y / (5. * unit), time * 1.1) * .3;
      float alight = smoothstep(.3, .58, draft) * heat;
      float rim = smoothstep(mix(2.8, 3.6, day), .8, edge - p.x) * alight;
      float veins = smoothstep(.66, .8, mottle) * smoothstep(9., 3., near) * smoothstep(.3, .8, draft);
      vec3 fire = mix(vec3(1., .3, .03), vec3(1., .78, .32), smoothstep(.42, .8, draft));
      burnt = mix(burnt, fire, clamp(rim * mix(.75, 1., charred) + veins * .75 * charred * heat, 0., 1.));
      burnt += vec3(1., .34, .06) * exp(-max(near, 0.) / 9.) * alight * mix(.3, .1, day) * mix(.4, 1., charred);
      float rear = edge - p.x;
      vec3 lit = mix(face, ink * 1.14 + .07, exp(-max(rear, 0.) / 16.));
      lit = mix(lit, mix(ink, vec3(1., .95, .8), .8), smoothstep(3.2, .8, rear));
      face = mix(face, mix(burnt, lit, small), live);
      color = over(paint(clamp(face, 0., 1.), body), color);
    }

    float past = p.x - edge;
    if (live > .5 && past > -6. && past < 170. * unit && floor_ - brim > 1.) {
      float haze = exp(-max(past, 0.) / (11. * unit)) * smoothstep(brim - 6. * (1. - small), brim + 10. * unit, p.y)
        * smoothstep(floor_, floor_ - 1., p.y) * (1. - body) * heat * mix(.3, .1, day)
        * mix(smoothstep(.15, .85, ripple(p.y / 44., time * .4 + row * 4.)), 1.2, small);
      color = over(paint(mix(vec3(1., .42, .1), ink, small), haze), color);
      color = over(embers(p, line_, brim, floor_, unit, burn, row, ink)
        * mix(1., smoothstep(r.y - 1., r.y + 1., p.y) * smoothstep(r.y + r.w * 1.5, r.y + r.w * 1.5 - 1., p.y), small) * mix(.35, 1., charred), color);
    }
  }
  gl_FragColor = color;
}`;

export function heightAt(points, x) {
  const next = points.findIndex((point) => point.x >= x);
  if (next < 0) return points.at(-1).y;
  if (next === 0) return points[0].y;
  const a = points[next - 1],
    b = points[next];
  return a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
}

export function scorchedId(plates) {
  return plates.findLast((plate) => plate.burning)?.id;
}

function compile(gl) {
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
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  console.warn("Live material is off:", gl.getProgramInfoLog(program));
  return null;
}

function colorReader() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return (value) => {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(
      (n) => n / 255,
    );
  };
}

export function createStage(canvas) {
  const host = canvas.parentElement;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const readColor = colorReader();
  let gl = null;
  let program = null;
  let view = { on: false, graph: null, bars: null };
  const shown = new Map();
  let frame = 0;
  let clock = 0;
  let last = 0;
  let pointer = [-999, -999];
  let visible = true;
  const places = {};

  function start() {
    gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true });
    program = gl && compile(gl);
    if (!program) return false;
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
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    for (const name of [
      "size",
      "scale",
      "time",
      "pointer",
      "rect",
      "state",
      "tint",
      "scorch",
      "ground",
      "fall",
      "day",
    ])
      places[name] = gl.getUniformLocation(program, name);
    return true;
  }

  function platesOf({ graph, bars }, box) {
    if (graph) {
      const { l, r, t, b } = graph;
      const lines = graph.lines.slice(-MAX);
      const scorched = scorchedId(lines);
      return lines.map((line) => ({
        ...line,
        rect: [l, t, r - l, b - t],
        end: line.head.x,
        front: line.on ? 1 : 0,
        scorch: line.id === scorched ? 1 : 0,
        element: host.querySelector('[data-line="' + line.id + '"]'),
      }));
    }
    return (bars ?? []).slice(0, MAX).flatMap((bar) => {
      const element = host.querySelector('[data-bar="' + bar.id + '"]');
      if (!element) return [];
      const track = element.getBoundingClientRect();
      const { height } = element
        .querySelector(".solid")
        .getBoundingClientRect();
      const left = track.left - box.left;
      return {
        ...bar,
        element,
        rect: [left, track.top - box.top, track.width, height],
        end: left + (track.width * bar.left) / 100,
        front: 1,
        scorch: 1,
      };
    });
  }

  function upload(plates) {
    const pixels = new Uint8Array(COLUMNS * MAX * 4).fill(255);
    plates.forEach(({ points, rect: [x, y, w, h] }, row) => {
      if (!points) return;
      for (let i = 0; i < COLUMNS; i++) {
        const top = heightAt(points, x + (i / (COLUMNS - 1)) * w);
        const level = Math.round((1 - (top - y) / h) * 65535);
        pixels.set([level >> 8, level & 255], (row * COLUMNS + i) * 4);
      }
    });
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      COLUMNS,
      MAX,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    );
  }

  function ease(plate, share) {
    const target = {
      head: plate.end,
      front: plate.front,
      scorch: plate.scorch,
    };
    const now =
      shown.get(plate.id) ??
      (still.matches ? target : { ...target, head: plate.rect[0] });
    const step = (key, near) =>
      Math.abs(target[key] - now[key]) < near
        ? target[key]
        : now[key] + (target[key] - now[key]) * share;
    const next = {
      head: step("head", 0.3),
      front: step("front", 0.004),
      scorch: step("scorch", 0.004),
    };
    shown.set(plate.id, next);
    return Object.keys(target).some((key) => next[key] !== target[key]);
  }

  function draw(at) {
    frame = 0;
    if (!program || !view.on || !visible || document.hidden) return;
    const delta = Math.min(0.05, (at - last) / 1000 || 0.016);
    last = at;
    if (!still.matches) clock += delta;
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(2, devicePixelRatio || 1);
    const width = Math.round(box.width * scale);
    const height = Math.round(box.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    const plates = platesOf(view, box);
    if (view.isNew) upload(plates);
    view.isNew = false;
    const rects = new Float32Array(MAX * 4);
    const states = new Float32Array(MAX * 4);
    const tints = new Float32Array(MAX * 3);
    const scorches = new Float32Array(MAX);
    let moving = false;
    plates.forEach((plate, i) => {
      moving =
        ease(plate, still.matches ? 1 : 1 - Math.exp(-delta * 6)) || moving;
      const { head, front, scorch } = shown.get(plate.id);
      scorches[i] = scorch;
      const isLit = plate.burning && !still.matches;
      rects.set(plate.rect, i * 4);
      states.set(
        [head, Math.min(1.5, plate.level), isLit ? 1 : 0, front],
        i * 4,
      );
      tints.set(
        readColor(getComputedStyle(plate.element).getPropertyValue("--tone")),
        i * 3,
      );
      moving ||= isLit;
    });
    const style = getComputedStyle(host);
    gl.uniform2f(places.size, box.width, height / scale);
    gl.uniform1f(places.scale, scale);
    gl.uniform1f(places.time, clock);
    gl.uniform2f(places.pointer, pointer[0] - box.left, pointer[1] - box.top);
    gl.uniform4fv(places.rect, rects);
    gl.uniform4fv(places.state, states);
    gl.uniform3fv(places.tint, tints);
    gl.uniform1fv(places.scorch, scorches);
    gl.uniform3fv(places.ground, readColor(style.getPropertyValue("--ground")));
    gl.uniform3fv(places.fall, readColor(style.getPropertyValue("--cast")));
    gl.uniform1f(places.day, view.theme === "dark" || view.bars ? 0 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    host.dataset.gl = "on";
    if (moving && !still.matches) request();
  }

  function request() {
    frame ||= requestAnimationFrame(draw);
  }

  function point(event) {
    pointer =
      event.type === "pointerleave"
        ? [-999, -999]
        : [event.clientX, event.clientY];
    request();
  }

  function lost(event) {
    event.preventDefault();
    program = null;
    delete host.dataset.gl;
  }

  function restored() {
    start();
    request();
  }

  const resized = new ResizeObserver(request);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    request();
  });
  resized.observe(host);
  seen.observe(host);
  host.addEventListener("pointermove", point);
  host.addEventListener("pointerleave", point);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  document.addEventListener("visibilitychange", request);
  still.addEventListener("change", request);

  return {
    update(next) {
      view = { ...next, isNew: true };
      if (!view.on) {
        delete host.dataset.gl;
        return;
      }
      if (program || (!gl && start())) request();
    },
    stop() {
      cancelAnimationFrame(frame);
      resized.disconnect();
      seen.disconnect();
      document.removeEventListener("visibilitychange", request);
      still.removeEventListener("change", request);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
