// The view from the window: a cloud deck below a horizon. The light follows the
// clock, the theme sets how far the window is dimmed, pace follows how many
// sessions are working, and warmth follows whether one is waiting for the person.
const FRAME_MS = 1000 / 30;
const MAX_WIDTH = 960;

const VERTEX =
  "attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }";
const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uDrift, uNight, uWarm, uDay, uGlow, uDusk, uSunX, uSunY;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; }
  return v;
}
float deck(vec2 p){ return fbm(p * .42 + .9 * fbm(p * .16 + 3.)); }

vec3 hour(vec3 day, vec3 dawn, vec3 dusk, vec3 night){
  return mix(mix(night, day, uDay), mix(dawn, dusk, uDusk), uGlow);
}

vec3 air(vec3 rd, vec3 sun){
  float h = clamp(rd.y, 0., 1.);
  float az = pow(max(dot(normalize(rd.xz), normalize(sun.xz)), 0.), 3.);
  vec3 low = mix(
    hour(vec3(.88, .925, .945), vec3(.975, .87, .83), vec3(.955, .82, .86), vec3(.80, .84, .89)),
    hour(vec3(.20, .315, .41), vec3(.36, .25, .30), vec3(.33, .19, .30), vec3(.11, .155, .22)), uNight);
  vec3 high = mix(
    hour(vec3(.60, .755, .875), vec3(.70, .77, .88), vec3(.68, .69, .86), vec3(.63, .69, .81)),
    hour(vec3(.06, .15, .25), vec3(.075, .115, .205), vec3(.085, .075, .19), vec3(.025, .045, .085)), uNight);
  vec3 c = mix(low, high, pow(mix(h, min(h * 1.7, 1.), uNight), .6));
  vec3 glow = mix(
    hour(vec3(1., .95, .84), vec3(1., .90, .76), vec3(1., .80, .80), vec3(.90, .92, .96)),
    hour(vec3(.42, .52, .60), vec3(.62, .44, .42), vec3(.58, .32, .42), vec3(.25, .32, .42)), uNight);
  c = mix(c, glow, (.45 + .35 * uGlow) * az * exp(-h * 4.5));
  c = mix(c, vec3(.98, .50, .24), uWarm * mix(.8, .7, uNight) * (.12 + .88 * az) * exp(-h * mix(5., 9., uNight)));
  return c;
}

float limit(float x, float top){ return x / pow(1. + pow(x / top, 5.), .2); }

float disc(vec2 q, float r){ return smoothstep(r, r - .004, length(q)); }

void main(){
  vec2 p = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  vec3 rd = normalize(vec3(p.x, p.y - .16, 1.05));
  float sunUp = smoothstep(-.25, .05, uSunY);
  vec3 sun = normalize(vec3(mix(-uSunX, uSunX, sunUp) * .68, .16, 1.));
  vec3 col = air(vec3(rd.x, max(rd.y, 0.), rd.z), sun);
  if (rd.y < -.004) {
    float jitter = hash(gl_FragCoord.xy) * .8;
    vec3 far = air(vec3(rd.x, .015, rd.z), sun);
    vec3 lit = mix(
      hour(vec3(1., .995, .98), vec3(1., .92, .88), vec3(1., .87, .89), vec3(.87, .90, .95)),
      hour(vec3(.48, .58, .68), vec3(.62, .45, .48), vec3(.58, .36, .47), vec3(.33, .41, .52)), uNight);
    vec3 shade = mix(
      hour(vec3(.66, .755, .845), vec3(.72, .75, .86), vec3(.67, .67, .83), vec3(.63, .69, .80)),
      hour(vec3(.095, .165, .24), vec3(.105, .115, .195), vec3(.105, .085, .185), vec3(.05, .08, .13)), uNight);
    lit = mix(lit, mix(vec3(1., .80, .64), vec3(.74, .47, .38), uNight), uWarm * mix(.7, .3, uNight));
    vec4 acc = vec4(0.);
    for (int i = 0; i < 16; i++) {
      float f = (float(i) + jitter) / 16.;
      float t = -(1. + f * .85) / rd.y;
      vec2 q = rd.xz * t + vec2(uDrift * .25, uDrift);
      float d = deck(q);
      float a = smoothstep(.66 - f * .5, .84 - f * .5, d) * .75;
      float toSun = clamp((d - deck(q + sun.xz * .55)) * 3.2 + .5, 0., 1.);
      vec3 c = mix(shade, lit, clamp(toSun * .75 + (1. - f) * .4, 0., 1.));
      c = mix(far, c, exp(-t * .045));
      acc += vec4(c * a, a) * (1. - acc.a);
      if (acc.a > .97) break;
    }
    vec3 floorColor = mix(far, shade, exp(1. / rd.y * .045));
    col = mix(col, acc.rgb + floorColor * (1. - acc.a), smoothstep(-.004, -.03, rd.y));
  }
  // Labels sit straight on the sky, so the light stays inside what their ink can take.
  float luma = dot(col, vec3(.2126, .7152, .0722));
  vec3 dimmed = col * limit(luma, .27) / max(luma, .001);
  vec3 bright = 1. - (1. - col) * limit(1. - luma, .235) / max(1. - luma, .001);
  col = mix(bright, dimmed, uNight);
  if (rd.y > 0.) {
    vec2 view = rd.xy / rd.z;
    float dark = (1. - uDay) * (1. - uGlow);
    vec2 cell = floor(p * 70.);
    vec2 star = fract(p * 70.) - .5 - (vec2(hash(cell + 3.), hash(cell + 9.)) - .5) * .6;
    col += step(.965, hash(cell)) * smoothstep(.11, .0, length(star)) * dark * smoothstep(.02, .16, rd.y) * mix(.16, .5, uNight);
    vec3 sunColor = mix(vec3(1., .985, .94), hour(vec3(.44, .47, .46), vec3(.56, .40, .34), vec3(.60, .33, .38), vec3(.4)), uNight);
    col = mix(col, sunColor, disc(view - vec2(uSunX * .68, uSunY * .75), .034) * sunUp);
    vec2 moon = view - vec2(-uSunX * .68, .05 - uSunY * .07);
    float crescent = disc(moon, .026) * (1. - disc(moon - vec2(.012, .007), .024));
    col = mix(col, mix(vec3(.98, .985, 1.), vec3(.46, .51, .58), uNight), crescent * (1. - sunUp));
  }
  col += (hash(gl_FragCoord.xy + 7.) - .5) / 128.;
  gl_FragColor = vec4(col, 1.);
}
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
    throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

export function createSky(canvas, { still = false } = {}) {
  const gl = canvas?.getContext("webgl", {
    antialias: false,
    alpha: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(
    gl.getAttribLocation(program, "p"),
    2,
    gl.FLOAT,
    false,
    0,
    0,
  );
  const at = Object.fromEntries(
    [
      "uRes",
      "uDrift",
      "uNight",
      "uWarm",
      "uDay",
      "uGlow",
      "uDusk",
      "uSunX",
      "uSunY",
    ].map((n) => [n, gl.getUniformLocation(program, n)]),
  );

  const now = {
    night: 0,
    warm: 0,
    pace: 0,
    day: 1,
    glow: 0,
    dusk: 0,
    sunX: 0,
    sunY: 1,
  };
  const want = { ...now };
  let drift = 40;
  let scale = 0.6;
  let on = false;
  let frame = 0;
  let last = 0;
  let slow = 0;

  function resize() {
    const width = Math.min(
      canvas.clientWidth * scale,
      MAX_WIDTH * (scale / 0.6),
    );
    const w = Math.max(1, Math.round(width));
    const h = Math.max(
      1,
      Math.round((width * canvas.clientHeight) / canvas.clientWidth),
    );
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
  }

  function draw() {
    resize();
    gl.uniform2f(at.uRes, canvas.width, canvas.height);
    gl.uniform1f(at.uDrift, drift);
    gl.uniform1f(at.uNight, now.night);
    gl.uniform1f(at.uWarm, now.warm);
    gl.uniform1f(at.uDay, now.day);
    gl.uniform1f(at.uGlow, now.glow);
    gl.uniform1f(at.uDusk, now.dusk);
    gl.uniform1f(at.uSunX, now.sunX);
    gl.uniform1f(at.uSunY, now.sunY);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(time) {
    frame = requestAnimationFrame(tick);
    const gap = time - last;
    if (gap < FRAME_MS - 4) return;
    last = time;
    const step = Math.min(gap, 100) / 1000;
    slow = gap > 60 && gap < 1000 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 20 && scale > 0.2) {
      scale *= 0.7;
      slow = 0;
    }
    for (const k of Object.keys(now))
      now[k] += (want[k] - now[k]) * Math.min(1, step * 1.6);
    drift += step * now.pace;
    draw();
  }

  function run() {
    cancelAnimationFrame(frame);
    if (!on || document.hidden) return;
    if (still) {
      Object.assign(now, want);
      draw();
      return;
    }
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  document.addEventListener("visibilitychange", run);
  window.addEventListener("resize", () => still && run());

  return {
    set(next) {
      Object.assign(want, next);
      if (still) run();
    },
    settle() {
      Object.assign(now, want);
    },
    toggle(value) {
      on = value;
      run();
    },
  };
}
