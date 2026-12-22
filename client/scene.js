/* ─── Ocean scene ────────────────────────────────────────────────────────
   Draws the sea, sky and island on a full-screen canvas with WebGL.
   Scrolling lowers the camera: it starts just above the waves, passes
   through the surface, then sinks into darker water.
   If WebGL is missing, the CSS gradient behind the canvas is shown instead.
   ──────────────────────────────────────────────────────────────────────── */
(() => {
  const VERTEX = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';

  const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uCam;    // camera height in metres, negative is underwater
uniform float uDeep;   // 0 just under the surface, 1 at the bottom of the page
uniform float uNight;  // 0 dusk, 1 night

const float SWELL = 1.0;   // wave height

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++){ s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; }
  return s;
}

// Sharp-crested waves: many directions, each one dragging the next
#define WAVES(NAME, COUNT) float NAME(vec2 p){ \
  p *= .42; float a = 1., f = 1., v = 1.1, g = .6, s = 0., w = 0.; \
  for (int i = 0; i < COUNT; i++){ \
    vec2 d = vec2(sin(g), cos(g)); float x = dot(d, p) * f + uTime * v; \
    float h = exp(sin(x) - 1.); p -= d * h * cos(x) * a * .32; \
    s += h * a; w += a; a *= .79; f *= 1.2; v *= 1.07; g += 2.4; } \
  return (s / w - 1.) * SWELL; }
WAVES(swell, 6)
WAVES(ripples, 13)

// 0 on a tall phone screen, 1 on a wide one
float wide(){ return smoothstep(.6, 1.2, uRes.x / uRes.y); }
// How far up the camera looks: phones get a lower horizon, leaving room for text
float pitch(){ return mix(.31, .17, wide()); }
float islandX(){ return clamp((uRes.x / uRes.y - .4) * .235, .02, .29); }
vec3 lightDir(){
  float x = islandX();
  vec3 sun = vec3(x - mix(.11, .17, wide()), .055, 1.);
  vec3 moon = vec3(x + mix(.067, .03, wide()), mix(.36, .29, wide()), 1.);
  return normalize(mix(sun, moon, uNight));
}

// Gradient and glow only: also used for reflections, where detail would be lost
vec3 skyBase(vec3 rd, vec3 L){
  float y = max(rd.y, 0.), d = max(dot(rd, L), 0.);

  vec3 dusk = mix(vec3(.62, .27, .13), vec3(.105, .115, .165), 1. - exp(-y * 10.));
  dusk = mix(dusk, vec3(.010, .024, .052), 1. - exp(-y * 4.2));
  dusk *= .38 + .62 * smoothstep(-.6, .9, dot(normalize(rd.xz), normalize(L.xz)));
  vec3 night = mix(vec3(.026, .046, .078), vec3(.002, .005, .013), 1. - exp(-y * 5.));
  vec3 col = mix(dusk, night, uNight);

  // glow around the sun or moon
  col += mix(vec3(1., .42, .16) * (.16 * pow(d, 18.) + .6 * pow(d, 260.)),
             vec3(.30, .42, .60) * (.055 * pow(d, 12.) + .4 * pow(d, 420.)), uNight);

  return col;
}

vec3 skyColor(vec3 rd){
  vec3 L = lightDir();
  float y = max(rd.y, 0.), d = max(dot(rd, L), 0.);
  vec3 col = skyBase(rd, L);

  // long, thin cloud banks
  vec2 cp = rd.xz / (y + .11);
  float c = fbm(cp * vec2(.55, 1.5) + vec2(uTime * .006, 3.));
  c = smoothstep(.46, .82, c) * smoothstep(.0, .07, y);
  vec3 cloudDusk = mix(vec3(.055, .07, .10), vec3(.80, .32, .15), .75 * exp(-y * 6.) * (.35 + .65 * pow(d, 3.)));
  vec3 cloudNight = vec3(.012, .02, .035) + vec3(.10, .14, .20) * pow(d, 12.);
  float disc = smoothstep(.99962, .99972, d);
  col += disc * mix(vec3(5., 2.6, 1.1), vec3(.95, 1., 1.05) * (.75 + .35 * fbm(rd.xy * 90.)), uNight);
  col = mix(col, mix(cloudDusk, cloudNight, uNight), c * .8);

  // stars
  vec2 sp = rd.xy / rd.z * 95.;
  float star = step(.982, hash(floor(sp))) * smoothstep(.22, .0, length(fract(sp) - .5));
  col += uNight * star * (1. - c) * smoothstep(.05, .3, y) * hash(floor(sp) + 7.) * .8;
  return col;
}

float bump(float x, float w){ return exp(-x * x / (w * w)); }

float islandShape(float x){
  return .078 * bump(x - .02, .075) + .052 * bump(x - .125, .06) + .034 * bump(x + .085, .055) + .016 * bump(x - .03, .24);
}

vec3 reflection(vec3 rd, vec3 L){
  vec3 col = skyBase(rd, L);
  float h = islandShape(rd.x / rd.z - islandX()) - .008;
  return mix(col, col * .28, smoothstep(h + .012, h - .02, rd.y / rd.z));
}

// Mountain ridges on the horizon, faded by sea haze
vec3 withIsland(vec3 rd, vec3 col){
  if (rd.z < .05) return col;
  float a = rd.x / rd.z, e = max(rd.y / rd.z, 0.), x = a - islandX();
  vec3 haze = mix(vec3(.40, .20, .12), vec3(.020, .036, .062), uNight);

  float far = .040 * bump(x + .30, .12) + .030 * bump(x - .26, .16);
  far = far * (.7 + .6 * fbm(vec2(a * 14., 2.))) - .008;
  col = mix(col, mix(vec3(.10, .10, .13), vec3(.012, .02, .035), uNight) * .6 + haze * .42, smoothstep(far, far - .0025, e) * step(0., far));

  float h = islandShape(x);
  if (e > .13) return col;
  h *= .66 + .68 * fbm(vec2(a * 13., 5.));
  float trees = noise(vec2(a * 330., 1.)) * .55 + noise(vec2(a * 140., 9.)) * .45;
  h += .0052 * trees * smoothstep(.0, .02, h) - .0085;
  float ridge = fbm(vec2(a * 34. + e * 22., e * 26. - a * 12.));
  float lit = smoothstep(.35, .75, ridge) * smoothstep(.12, -.12, x);
  vec3 rock = mix(vec3(.010, .017, .012), vec3(.002, .005, .008), uNight) * (.5 + 1.2 * ridge);
  rock += lit * mix(vec3(.062, .042, .018), vec3(.007, .013, .018), uNight);
  rock *= .75 + .5 * noise(vec2(a * 300., e * 420.));
  rock = mix(rock, haze, .07 + .42 * exp(-e * 60.));
  col = mix(col, rock, smoothstep(h, h - .0016, e) * step(0., h));

  // one light on the shore
  vec2 q = vec2(x + .045, e - .012);
  col += vec3(1., .62, .28) * (.0000035 / (dot(q, q) + .0000025)) * (.35 + .65 * uNight) * step(0., rd.y);
  return col;
}

vec3 aboveWater(vec3 ro, vec3 rd){
  if (rd.y > -.0015) return withIsland(rd, skyColor(rd));

  float t = max(0., -ro.y / rd.y), end = (-SWELL - ro.y) / rd.y;
  vec3 p = ro + rd * t;
  for (int i = 0; i < 22; i++){
    float gap = p.y - swell(p.xz);
    if (gap < .004 * (1. + t * .1) || t > end) break;
    t += gap * .9 + .002; p = ro + rd * t;
  }

  float e = .02 + t * .004;
  float h = ripples(p.xz);
  vec3 n = normalize(vec3(h - ripples(p.xz + vec2(e, 0)), e, h - ripples(p.xz + vec2(0, e))));
  n = normalize(mix(n, vec3(0, 1, 0), .72 * min(1., sqrt(t * .009))));

  float facing = max(dot(-rd, n), 0.);
  float fresnel = .03 + .97 * pow(1. - facing, 5.);
  vec3 r = reflect(rd, n); r.y = abs(r.y) + .004;
  vec3 L = lightDir();

  vec3 body = mix(vec3(.007, .024, .034), vec3(.002, .007, .014), uNight);
  float crest = smoothstep(-.75, -.1, p.y);
  body += crest * mix(vec3(.020, .055, .060), vec3(.004, .013, .020), uNight) * (.4 + .6 * pow(max(dot(rd, L), 0.), 3.));

  vec3 col = body + fresnel * reflection(r, L) * .9;
  float glint = pow(max(dot(normalize(r), L), 0.), 260.);
  col += glint * mix(vec3(3.2, 1.45, .6), vec3(.75, .9, 1.1), uNight);
  return mix(col, reflection(normalize(vec3(rd.x, .001, rd.z)), L) * .62, 1. - exp(-t * t * .000012));
}

vec3 underWater(vec3 ro, vec3 rd, vec2 uv){
  float light = exp(-uDeep * 3.4);
  vec3 top = mix(vec3(.013, .082, .112), vec3(.006, .034, .064), uNight);
  vec3 low = mix(vec3(.004, .022, .036), vec3(.001, .007, .016), uNight);
  vec3 col = mix(low, top, smoothstep(-.35, .75, uv.y) * .75) * (.10 + .90 * light);

  // rippling surface seen from below
  if (rd.y > .01){
    float t = (-.5 - ro.y) / rd.y;
    vec2 q = ro.xz + rd.xz * t;
    float w = ripples(q * 1.4) - ripples(q * 1.4 + vec2(.05, .09));
    float shine = smoothstep(-.01, .05, w);
    col += top * (.3 + 2.2 * shine) * exp(-t * .22) * light;
  }

  // light shafts fanning out from the sun or moon
  vec2 src = vec2(islandX() * 1.5 - .25, 1.15);
  vec2 v = uv - src;
  float ang = atan(v.x, -v.y);
  float shafts = noise(vec2(ang * 9. + uTime * .05, uTime * .10)) * noise(vec2(ang * 23. - uTime * .07, 4. + uTime * .13));
  shafts = smoothstep(.16, .75, shafts) * exp(-length(v) * 1.15);
  col += top * shafts * 3.0 * light;

  // drifting particles
  for (int i = 0; i < 3; i++){
    float k = float(i);
    vec2 g = uv * (9. + k * 6.) + vec2(uTime * (.05 + .02 * k), uTime * .04 - uDeep * (16. + 8. * k) + ro.y);
    vec2 id = floor(g);
    vec2 o = fract(g) - .5 - .35 * (vec2(hash(id), hash(id + 3.)) * 2. - 1.);
    float s = smoothstep(.045, .0, length(o)) * step(.62, hash(id + 11.));
    col += s * vec3(.10, .17, .19) * (.25 + .55 * light) / (1. + k * .6);
  }

  // the sea floor rises into view at the very bottom
  float floorIn = smoothstep(.72, 1., uDeep);
  for (int i = 0; i < 2; i++){
    float k = float(i);
    float y = -.62 + .24 * floorIn - k * .07 + .13 * (fbm(vec2(uv.x * (1.6 + k) + k * 7., 1.)) - .5) + .012 * fbm(vec2(uv.x * 26., k));
    float sand = fbm(uv * vec2(9., 30.));
    col = mix(col, mix(vec3(.007, .020, .028), vec3(.003, .010, .015), k) * (.5 + sand), smoothstep(y, y - .012 - .02 * (1. - k), uv.y) * floorIn);
  }
  return col;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * uRes) / uRes.y;
  vec3 ro = vec3(0., uCam, uTime * .12);
  vec3 rd = normalize(vec3(uv.x, uv.y + pitch(), 1.5));

  // The lens is half a metre ahead of the eye, so the waterline crosses the screen
  vec3 lens = ro + rd * .5;
  float line = lens.y - swell(lens.xz);
  vec3 col = line > 0. ? aboveWater(ro, rd) : underWater(ro, rd, uv);
  col *= 1. - .55 * smoothstep(.014, .0, abs(line));

  col *= 1. - .28 * dot(uv, uv);
  col = 1. - exp(-col * 1.55);
  col = pow(col, vec3(1. / 2.2));
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .018;
  gl_FragColor = vec4(col, 1.);
}`;

  const canvas = document.getElementById('scene');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Ocean scene unavailable:', gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, 'p');
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  const uniform = Object.fromEntries(['uRes', 'uTime', 'uCam', 'uDeep', 'uNight'].map((n) => [n, gl.getUniformLocation(program, n)]));

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const FRAME_MS = 1000 / 30;
  const isNight = () => (document.documentElement.dataset.theme === 'night' ? 1 : 0);
  let quality = 1, night = isNight(), time = 40, last = 0, slowFrames = 0, frame = null;

  function resize() {
    // Cap the pixel count: the scene is soft, so it can be drawn small and scaled up
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const scale = Math.min(1, Math.sqrt(480000 / (width * height))) * quality;
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function draw() {
    const screens = scrollY / innerHeight;
    const pageEnd = document.documentElement.scrollHeight / innerHeight - 1;
    let cam = Math.max(-2.6, 1.5 - screens * 4.8);
    let deep = Math.min(1, Math.max(0, (screens - 0.6) / Math.max(0.1, pageEnd - 0.6)));
    if (still.matches) { // no camera movement: just "above" or "below"
      cam = screens < 0.5 ? 1.5 : -2.6;
      deep = screens < 0.5 ? 0 : 0.35;
    }
    gl.uniform2f(uniform.uRes, canvas.width, canvas.height);
    gl.uniform1f(uniform.uTime, time);
    gl.uniform1f(uniform.uCam, cam);
    gl.uniform1f(uniform.uDeep, deep);
    gl.uniform1f(uniform.uNight, night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const elapsed = now - last;
    if (elapsed < FRAME_MS - 2) return;
    last = now;

    // Slow device: lower the resolution until it keeps up
    slowFrames = elapsed > 55 && elapsed < 1000 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 12 && quality > 0.4) {
      quality *= 0.8;
      slowFrames = 0;
      resize();
    }

    time += Math.min(elapsed, 100) / 1000;
    night += (isNight() - night) * 0.06;
    draw();
  }

  function start() {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    if (still.matches) {
      night = isNight();
      frame = requestAnimationFrame(draw);
    } else {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  addEventListener('resize', () => { resize(); start(); });
  addEventListener('scroll', () => { if (still.matches) start(); }, { passive: true });
  document.addEventListener('visibilitychange', start);
  document.addEventListener('themechange', () => { if (still.matches) start(); });
  still.addEventListener('change', start);
  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(frame); canvas.hidden = true; });

  resize();
  start();
})();
