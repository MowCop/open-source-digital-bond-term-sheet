/**
 * The same day and night map drawn without WebGL, for browsers where it is switched off
 * (common on locked-down bank desktops). Uses the shader's formulas in worldClock.ts: change both together.
 */
const W = 2048;
const H = 1024;
const MW = 360; // the shadow is smooth, so it is worked out on a one-degree grid and scaled up
const MH = 180;
const R = Math.PI / 180;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const layer = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
};

export interface FlatView { width: number; height: number; scale: number; centre: number; centreLat: number }

export function createFlatMap(target: CanvasRenderingContext2D, dayImage: CanvasImageSource, nightImage: CanvasImageSource) {
  const day = layer(W, H);
  const night = layer(W, H);
  day.ctx.drawImage(dayImage, 0, 0, W, H);
  // Lighten keeps small city lights that plain shrinking would average away.
  for (const [dx, dy] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) {
    night.ctx.globalCompositeOperation = dx || dy ? 'lighten' : 'source-over';
    night.ctx.drawImage(nightImage, dx, dy, W, H);
  }
  night.ctx.globalCompositeOperation = 'source-over';
  const dayPixels = day.ctx.getImageData(0, 0, W, H);
  const nightPixels = night.ctx.getImageData(0, 0, W, H);
  const d = dayPixels.data;
  const n = nightPixels.data;
  const lift = Uint8ClampedArray.from({ length: 256 }, (_, v) => (v / 255) ** 0.78 * 1.12 * 255);
  const light = Float32Array.from({ length: 511 }, (_, v) => smooth(0.22, 0.65, v / 510) * 1.5 * 255);
  for (let i = 0; i < d.length; i += 4) {
    const glow = light[n[i] + n[i + 1]];
    d[i] = lift[d[i]];
    d[i + 1] = lift[d[i + 1]];
    d[i + 2] = lift[d[i + 2]];
    n[i] = d[i] * 0.09 + 3 + glow;
    n[i + 1] = d[i + 1] * 0.13 + 5.6 + glow * 0.78;
    n[i + 2] = d[i + 2] * 0.24 + 12.8 + glow * 0.42;
  }
  day.ctx.putImageData(dayPixels, 0, 0);
  night.ctx.putImageData(nightPixels, 0, 0);

  const mask = layer(MW, MH);
  const dusk = layer(MW, MH);
  const shaded = layer(W, H);
  const map = layer(W, H);
  const maskPixels = mask.ctx.createImageData(MW, MH);
  const duskPixels = dusk.ctx.createImageData(MW, MH);
  let shownLat = NaN;
  let shownLon = NaN;

  const shade = (lat: number, lon: number) => {
    const cosHour = Float32Array.from({ length: MW }, (_, i) => Math.cos((i - 179.5 - lon) * R));
    for (let j = 0, p = 0; j < MH; j++) {
      const a = (89.5 - j) * R;
      const s = Math.sin(a) * Math.sin(lat * R);
      const c = Math.cos(a) * Math.cos(lat * R);
      for (let i = 0; i < MW; i++, p += 4) {
        const alt = s + c * cosHour[i];
        maskPixels.data[p + 3] = 255 * (1 - smooth(-0.21, 0.05, alt));
        const glow = 0.13 * 255 * Math.exp(-(((alt - 0.01) / 0.05) ** 2));
        duskPixels.data[p] = glow;
        duskPixels.data[p + 1] = glow * 0.55;
        duskPixels.data[p + 2] = glow * 0.2;
        duskPixels.data[p + 3] = 255;
      }
    }
    mask.ctx.putImageData(maskPixels, 0, 0);
    dusk.ctx.putImageData(duskPixels, 0, 0);
    shaded.ctx.globalCompositeOperation = 'copy';
    shaded.ctx.drawImage(night.canvas, 0, 0);
    shaded.ctx.globalCompositeOperation = 'destination-in';
    shaded.ctx.drawImage(mask.canvas, 0, 0, W, H);
    map.ctx.globalCompositeOperation = 'copy';
    map.ctx.drawImage(day.canvas, 0, 0);
    map.ctx.globalCompositeOperation = 'source-over';
    map.ctx.drawImage(shaded.canvas, 0, 0);
    map.ctx.globalCompositeOperation = 'lighter';
    map.ctx.drawImage(dusk.canvas, 0, 0, W, H);
  };

  return (sun: { lat: number; lon: number }, view: FlatView) => {
    const turned = Math.abs(sun.lon - shownLon);
    // The shadow moves a quarter of a degree a minute, so it is only redrawn when that would show.
    if (!(turned < 0.05 || turned > 359.95) || !(Math.abs(sun.lat - shownLat) < 0.05)) {
      shade(sun.lat, sun.lon);
      shownLat = sun.lat;
      shownLon = sun.lon;
    }
    const mapWidth = 360 * view.scale;
    const top = view.height / 2 - (90 - view.centreLat) * view.scale;
    const ratio = target.canvas.width / view.width;
    target.setTransform(ratio, 0, 0, ratio, 0, 0);
    target.imageSmoothingQuality = 'high';
    let left = view.width / 2 - (view.centre + 180) * view.scale;
    left -= Math.ceil(left / mapWidth) * mapWidth;
    for (; left < view.width; left += mapWidth) target.drawImage(map.canvas, left, top, mapWidth, 180 * view.scale);
  };
}
