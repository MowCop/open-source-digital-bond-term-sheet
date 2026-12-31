import dayUrl from '@/assets/world-day.webp';
import nightUrl from '@/assets/world-night.webp';
import { createFlatMap } from '@/lib/worldClockFlat';

const R = Math.PI / 180;
const DAY = 864e5;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Where the sun is overhead (low-precision solar position, good to about 0.01 degree). */
export function sunAt(t: number) {
  const n = t / DAY - 10957.5;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * R;
  const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const e = (23.439 - 4e-7 * n) * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / R;
  const gmst = 280.46061837 + 360.98564736629 * n;
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / R, lon: mod(ra - gmst + 180, 360) - 180 };
}

type Side = 'right' | 'left' | 'below';
const CITIES: [string, number, number, string, Side][] = [
  ['New York', 40.7, -74, 'America/New_York', 'right'],
  ['Chicago', 41.9, -87.6, 'America/Chicago', 'below'],
  ['London', 51.5, -0.1, 'Europe/London', 'left'],
  ['Paris', 48.9, 2.35, 'Europe/Paris', 'below'],
  ['Frankfurt', 50.1, 8.7, 'Europe/Berlin', 'right'],
  ['Dubai', 25.2, 55.3, 'Asia/Dubai', 'right'],
  ['Mumbai', 19, 72.8, 'Asia/Kolkata', 'right'],
  ['Singapore', 1.35, 103.8, 'Asia/Singapore', 'right'],
  ['Hong Kong', 22.3, 114.2, 'Asia/Hong_Kong', 'left'],
  ['Tokyo', 35.7, 139.7, 'Asia/Tokyo', 'right'],
  ['Sydney', -33.9, 151.2, 'Australia/Sydney', 'left'],
  ['Los Angeles', 34, -118.2, 'America/Los_Angeles', 'right'],
  ['São Paulo', -23.5, -46.6, 'America/Sao_Paulo', 'right'],
  ['Johannesburg', -26.2, 28, 'Africa/Johannesburg', 'right'],
];

const VERTEX = 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision highp float;varying vec2 v;uniform vec2 c,r,s;uniform sampler2D D,N;
void main(){vec2 g=c+v*r;vec2 q=vec2(g.x/360.+.5,.5-g.y/180.);
 vec3 d=texture2D(D,q).rgb,n=texture2D(N,q).rgb;
 d=pow(d,vec3(.78))*1.12;
 float m=(n.r+n.g)*.5;
 vec3 night=d*vec3(.09,.13,.24)+vec3(.012,.022,.05)+vec3(1.,.78,.42)*smoothstep(.22,.65,m)*1.5;
 float a=radians(g.y),b=radians(s.y),alt=sin(a)*sin(b)+cos(a)*cos(b)*cos(radians(g.x-s.x));
 vec3 o=mix(night,d,smoothstep(-.21,.05,alt));
 o+=vec3(1.,.55,.2)*.13*exp(-pow((alt-.01)/.05,2.));
 gl_FragColor=vec4(o,1.);}`;

const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Draws the live map into root (see WorldClockFront.tsx for the markup). Returns a cleanup function. */
export function mountWorldClock(root: HTMLElement): () => void {
  const el = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-wc="${name}"]`)!;
  const canvas = el<HTMLCanvasElement>('map');
  const hours = el('hours');
  const pins = el('pins');
  const sun = el('sun');
  const clock = el('utc');
  const date = el('date');
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const stop = new AbortController();
  const on = { signal: stop.signal };

  const cities = CITIES.map(([name, lat, lon, timeZone, side]) => {
    const pin = document.createElement('div');
    pin.className = `wc-pin wc-${side}`;
    const label = document.createElement('p');
    const time = document.createElement('b');
    label.append(name, time);
    pin.append(document.createElement('i'), label);
    pins.append(pin);
    return { lat, lon, side, pin, time, format: new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }) };
  });
  const marks = Array.from({ length: 24 }, (_, h) => {
    const mark = document.createElement('span');
    mark.textContent = String(h);
    hours.append(mark);
    return mark;
  });

  let offset = 0; // ms away from the present while the map is being moved
  let centre = window.innerWidth < 641 ? 13 : 33;
  let width = 0, height = 0, scale = 1, centreLat = 7;
  let gl: WebGLRenderingContext | null = null;
  let flat: ReturnType<typeof createFlatMap> | null = null;
  let uniforms: Record<string, WebGLUniformLocation | null> = {};
  let loaded = 0, sweepFrom = 0, swept = false, dirty = true, last = 0, frame = 0;
  let back: ReturnType<typeof setTimeout> | undefined;

  const size = () => {
    width = window.innerWidth;
    height = window.innerHeight;
    scale = Math.max(width / 360, height / 165);
    centreLat = Math.max(-90 + height / scale / 2, Math.min(90 - height / scale / 2, 7));
    const d = gl ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    canvas.width = width * d;
    canvas.height = height * d;
    gl?.viewport(0, 0, canvas.width, canvas.height);
    dirty = true;
  };
  const x = (lon: number) => width / 2 + (mod(lon - centre + 180, 360) - 180) * scale;
  const y = (lat: number) => height / 2 - (lat - centreLat) * scale;

  const load = async (url: string) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  };
  const startFlat = async () => {
    const context = canvas.getContext('2d');
    if (!context) return;
    try {
      const [day, night] = await Promise.all([load(dayUrl), load(nightUrl)]);
      if (stop.signal.aborted) return;
      flat = createFlatMap(context, day, night);
      // Skip the opening sweep on machines too slow to play it smoothly.
      const paint = performance.now();
      flat(sunAt(Date.now() - DAY / 2), { width, height, scale, centre, centreLat });
      context.getImageData(0, 0, 1, 1);
      const cost = performance.now() - paint;
      if (!still && cost < 80) sweepFrom = performance.now();
      dirty = true;
    } catch (error) {
      console.error('World map image did not load', error);
    }
  };

  const start = () => {
    gl = canvas.getContext('webgl', { antialias: false });
    if (!gl) { void startFlat(); return; }
    const g = gl;
    loaded = 0;
    const program = g.createProgram()!;
    for (const [kind, source] of [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = g.createShader(kind)!;
      g.shaderSource(shader, source);
      g.compileShader(shader);
      g.attachShader(program, shader);
    }
    g.linkProgram(program);
    g.useProgram(program);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    const p = g.getAttribLocation(program, 'p');
    g.enableVertexAttribArray(p);
    g.vertexAttribPointer(p, 2, g.FLOAT, false, 0, 0);
    uniforms = Object.fromEntries(['c', 'r', 's', 'D', 'N'].map(n => [n, g.getUniformLocation(program, n)]));
    [dayUrl, nightUrl].forEach(async (url, i) => {
      try {
        const image = await load(url);
        if (stop.signal.aborted) return;
        let source: TexImageSource = image;
        if (g.getParameter(g.MAX_TEXTURE_SIZE) < 4096) {
          const small = document.createElement('canvas');
          small.width = 2048;
          small.height = 1024;
          small.getContext('2d')!.drawImage(image, 0, 0, 2048, 1024);
          source = small;
        }
        g.activeTexture(g.TEXTURE0 + i);
        g.bindTexture(g.TEXTURE_2D, g.createTexture());
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, source);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        loaded += 1;
        if (loaded === 2 && !still && !swept) {
          swept = true;
          sweepFrom = performance.now();
        }
        dirty = true;
      } catch (error) {
        console.error('World map image did not load', error);
      }
    });
  };

  const draw = (now: number) => {
    if (sweepFrom) { // opening sweep through the past 24 hours, landing on the present
      const k = Math.min(1, Math.max(0, (now - sweepFrom) / 5000));
      const eased = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2;
      offset = -DAY * (1 - eased);
      if (k === 1) { sweepFrom = 0; offset = 0; }
      dirty = true;
    }
    if (dirty || now - last > 1000) {
      dirty = false;
      last = now;
      const t = Date.now() + offset;
      const s = sunAt(t);
      const utc = mod(t / 36e5, 24);
      if (gl && loaded === 2) {
        gl.uniform2f(uniforms.c, centre, centreLat);
        gl.uniform2f(uniforms.r, width / scale / 2, height / scale / 2);
        gl.uniform2f(uniforms.s, s.lon, s.lat);
        gl.uniform1i(uniforms.D, 0);
        gl.uniform1i(uniforms.N, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (flat) {
        flat(s, { width, height, scale, centre, centreLat });
      }
      marks.forEach((mark, h) => {
        mark.style.transform = `translateX(${x((h - utc) * 15)}px)`;
        mark.className = h === 12 ? 'wc-noon' : h > 5 && h < 19 ? 'wc-day' : '';
      });
      sun.style.transform = `translate(${x(s.lon)}px,${y(s.lat)}px)`;
      for (const city of cities) {
        const part = Object.fromEntries(city.format.formatToParts(t).map(q => [q.type, q.value]));
        const at = x(city.lon);
        const before = city.side === 'left' ? 92 : city.side === 'below' ? 26 : 8;
        const after = city.side === 'left' ? 8 : city.side === 'below' ? 26 : 104;
        city.time.textContent = `${part.hour}:${part.minute}`;
        city.pin.classList.toggle('wc-open', !part.weekday.startsWith('S') && +part.hour >= 8 && +part.hour < 18);
        city.pin.style.transform = `translate(${at}px,${y(city.lat)}px)`;
        city.pin.style.visibility = at < before || at > width - after ? 'hidden' : '';
      }
      const hhmm = new Date(t).toISOString().slice(11, 16);
      clock.textContent = `${hhmm} UTC`;
      date.textContent = DATE.format(t);
      hours.setAttribute('aria-valuenow', utc.toFixed(2));
      hours.setAttribute('aria-valuetext', `${hhmm} UTC`);
    }
    frame = requestAnimationFrame(draw);
  };

  const drag = (target: HTMLElement, move: (dx: number) => void) => {
    let from: number | null = null;
    const end = () => { from = null; };
    target.addEventListener('pointerdown', e => { from = e.clientX; target.setPointerCapture(e.pointerId); }, on);
    target.addEventListener('pointermove', e => {
      if (from === null) return;
      move(e.clientX - from);
      from = e.clientX;
      dirty = true;
    }, on);
    target.addEventListener('pointerup', end, on);
    target.addEventListener('pointercancel', end, on);
  };
  drag(canvas, dx => { centre = mod(centre - dx / scale + 180, 360) - 180; });

  // Moving the hour strip shows another time; the map returns to the present by itself.
  const shift = (ms: number) => {
    sweepFrom = 0;
    offset += ms;
    dirty = true;
    clearTimeout(back);
    back = setTimeout(() => { offset = 0; dirty = true; }, 4000);
  };
  drag(hours, dx => shift((-dx / scale / 15) * 36e5));
  hours.addEventListener('keydown', e => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    shift(step * 9e5);
  }, on);
  window.addEventListener('resize', size, on);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); loaded = 0; }, on);
  canvas.addEventListener('webglcontextrestored', () => { start(); size(); }, on);

  start();
  size();
  frame = requestAnimationFrame(draw);

  return () => {
    stop.abort();
    cancelAnimationFrame(frame);
    clearTimeout(back);
    cities.forEach(city => city.pin.remove());
    marks.forEach(mark => mark.remove());
  };
}
