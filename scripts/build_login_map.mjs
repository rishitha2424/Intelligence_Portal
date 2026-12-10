/**
 * Build-time generator: converts src/data/countries_geo.json (Natural Earth 110m)
 * into a single pre-computed SVG path string + Robinson-projected real telecom hubs
 * and submarine/terrestrial arcs in src/data/loginWorldMap.js.
 *
 * Re-run only if countries_geo.json changes: node scripts/build_login_map.mjs
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GEO_PATH = path.join(ROOT, 'src/data/countries_geo.json');
const OUT_PATH = path.join(ROOT, 'src/data/loginWorldMap.js');

const WIDTH = 1600;
const HEIGHT = 800;

// Official Robinson projection table (lat deg, AA horizontal scale, BB vertical fraction)
const ROB_TABLE = [
  [0, 1.0000, 0.0000],
  [5, 0.9986, 0.0620],
  [10, 0.9954, 0.1240],
  [15, 0.9900, 0.1860],
  [20, 0.9822, 0.2480],
  [25, 0.9730, 0.3100],
  [30, 0.9600, 0.3720],
  [35, 0.9427, 0.4340],
  [40, 0.9216, 0.4958],
  [45, 0.8962, 0.5571],
  [50, 0.8679, 0.6176],
  [55, 0.8350, 0.6769],
  [60, 0.7986, 0.7346],
  [65, 0.7597, 0.7903],
  [70, 0.7186, 0.8435],
  [75, 0.6732, 0.8936],
  [80, 0.6213, 0.9394],
  [85, 0.5722, 0.9761],
  [90, 0.5322, 1.0000]
];

function interpRobinson(absLat) {
  const clamped = Math.max(0, Math.min(90, absLat));
  const idx = Math.min(ROB_TABLE.length - 2, Math.floor(clamped / 5));
  const t = (clamped - ROB_TABLE[idx][0]) / 5;
  const aa = ROB_TABLE[idx][1] + t * (ROB_TABLE[idx + 1][1] - ROB_TABLE[idx][1]);
  const bb = ROB_TABLE[idx][2] + t * (ROB_TABLE[idx + 1][2] - ROB_TABLE[idx][2]);
  return [aa, bb];
}

// Map bounds calibrated so Antarctica-free world (-58..+84 lat) fills 1600x800 cleanly
const [, BB_MAX] = interpRobinson(84);
const [, BB_MIN] = interpRobinson(58);
const BB_SPAN = BB_MAX + BB_MIN;

function projectLonLat(lon, lat) {
  const sign = lat < 0 ? -1 : 1;
  const [aa, bb] = interpRobinson(Math.abs(lat));
  const xNorm = ((lon / 180) * aa + 1) / 2;
  const yRob = sign * bb;
  const yNorm = (BB_MAX - yRob) / BB_SPAN;
  const x = 35 + xNorm * (WIDTH - 70);
  const y = 32 + yNorm * (HEIGHT - 95);
  return [x, y];
}

function roundHalf(v) {
  return Math.round(v * 2) / 2;
}

function sqDistSeg(p, a, b) {
  let x = a[0], y = a[1];
  let dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = b[0]; y = b[1]; }
    else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyRing(pts, tol) {
  if (pts.length <= 4) return pts;
  const sqTol = tol * tol;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxD = 0;
    let maxI = 0;
    for (let i = first + 1; i < last; i++) {
      const d = sqDistSeg(pts[i], pts[first], pts[last]);
      if (d > maxD) {
        maxD = d;
        maxI = i;
      }
    }
    if (maxD > sqTol) {
      keep[maxI] = 1;
      if (maxI - first > 1) stack.push([first, maxI]);
      if (last - maxI > 1) stack.push([maxI, last]);
    }
  }
  const res = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) res.push(pts[i]);
  }
  return res;
}

function ringCrossesAntimeridian(ring) {
  for (let i = 1; i < ring.length; i++) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 180) return true;
  }
  return false;
}

function ringToSvgSubpath(ring) {
  if (!ring || ring.length < 3 || ringCrossesAntimeridian(ring)) return '';
  const projected = ring.map(([lon, lat]) => projectLonLat(lon, Math.max(-58, Math.min(84, lat))));
  const simplified = simplifyRing(projected, 0.9);
  if (simplified.length < 3) return '';

  // Skip ultra-tiny slivers
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of simplified) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if ((maxX - minX) + (maxY - minY) < 4) return '';

  const parts = [];
  let prevX = null, prevY = null;
  for (let i = 0; i < simplified.length; i++) {
    const x = roundHalf(simplified[i][0]);
    const y = roundHalf(simplified[i][1]);
    if (i === 0) {
      parts.push(`M${x},${y}`);
      prevX = x;
      prevY = y;
    } else if (x !== prevX || y !== prevY) {
      parts.push(`L${x},${y}`);
      prevX = x;
      prevY = y;
    }
  }
  if (parts.length < 3) return '';
  parts.push('Z');
  return parts.join('');
}

const geo = JSON.parse(fs.readFileSync(GEO_PATH, 'utf8'));
const subpaths = [];
let countryCount = 0;

for (const feat of geo.features || []) {
  const name = feat.properties?.ADMIN || feat.properties?.NAME || '';
  const iso = feat.properties?.ISO_A3 || '';
  if (iso === 'ATA' || name === 'Antarctica') continue;
  const geom = feat.geometry;
  if (!geom) continue;
  countryCount++;

  if (geom.type === 'Polygon') {
    for (const ring of geom.coordinates || []) {
      const sp = ringToSvgSubpath(ring);
      if (sp) subpaths.push(sp);
    }
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates || []) {
      for (const ring of poly || []) {
        const sp = ringToSvgSubpath(ring);
        if (sp) subpaths.push(sp);
      }
    }
  }
}

const WORLD_MAP_PATH = subpaths.join('');

// Real telecom hub coordinates projected with exact same Robinson math
const RAW_HUBS = [
  { id: 'nyc', label: 'New York', lon: -74.01, lat: 40.71, major: true, mobile: true, delay: '0.2s', dur: '3.4s' },
  { id: 'sfo', label: 'San Francisco', lon: -122.42, lat: 37.77, major: true, mobile: true, delay: '1.1s', dur: '3.9s' },
  { id: 'mex', label: 'Mexico City', lon: -99.13, lat: 19.43, major: false, mobile: false, delay: '2.0s', dur: '2.8s' },
  { id: 'gru', label: 'Sao Paulo', lon: -46.63, lat: -23.55, major: true, mobile: true, delay: '0.7s', dur: '4.1s' },
  { id: 'lon', label: 'London', lon: -0.13, lat: 51.51, major: true, mobile: true, delay: '0.4s', dur: '3.2s' },
  { id: 'fra', label: 'Frankfurt', lon: 8.68, lat: 50.11, major: true, mobile: false, delay: '1.5s', dur: '3.7s' },
  { id: 'los', label: 'Lagos', lon: 3.38, lat: 6.52, major: false, mobile: false, delay: '2.3s', dur: '3.1s' },
  { id: 'jnb', label: 'Johannesburg', lon: 28.05, lat: -26.20, major: true, mobile: true, delay: '0.9s', dur: '4.3s' },
  { id: 'dxb', label: 'Dubai', lon: 55.27, lat: 25.20, major: true, mobile: true, delay: '1.3s', dur: '3.5s' },
  { id: 'bom', label: 'Mumbai', lon: 72.88, lat: 19.08, major: true, mobile: false, delay: '0.5s', dur: '3.3s' },
  { id: 'maa', label: 'Chennai', lon: 80.27, lat: 13.08, major: false, mobile: false, delay: '1.8s', dur: '2.9s' },
  { id: 'sin', label: 'Singapore', lon: 103.82, lat: 1.35, major: true, mobile: true, delay: '1.0s', dur: '3.8s' },
  { id: 'hkg', label: 'Hong Kong', lon: 114.17, lat: 22.32, major: false, mobile: false, delay: '2.4s', dur: '3.2s' },
  { id: 'tyo', label: 'Tokyo', lon: 139.69, lat: 35.68, major: true, mobile: true, delay: '0.6s', dur: '4.0s' },
  { id: 'syd', label: 'Sydney', lon: 151.21, lat: -33.87, major: true, mobile: true, delay: '1.7s', dur: '4.4s' }
];

const HUB_MAP = new Map();
const TELECOM_HUBS = RAW_HUBS.map(h => {
  const [px, py] = projectLonLat(h.lon, h.lat);
  const item = { ...h, x: Math.round(px * 10) / 10, y: Math.round(py * 10) / 10 };
  HUB_MAP.set(h.id, item);
  return item;
});

const RAW_LINKS = [
  ['sfo', 'nyc', true, 0, 5.2, -32],
  ['nyc', 'lon', true, 0.8, 5.8, -68],
  ['nyc', 'mex', false, 1.4, 4.4, -22],
  ['mex', 'gru', false, 2.1, 6.2, 42],
  ['nyc', 'gru', true, 0.3, 6.6, -45],
  ['lon', 'fra', false, 1.0, 3.6, -14],
  ['lon', 'los', false, 2.5, 5.4, -36],
  ['fra', 'dxb', true, 0.6, 5.1, -38],
  ['los', 'jnb', false, 1.9, 4.9, -24],
  ['dxb', 'jnb', true, 1.2, 6.4, 48],
  ['dxb', 'bom', false, 0.4, 4.1, -24],
  ['bom', 'maa', false, 2.2, 3.5, 16],
  ['bom', 'sin', true, 0.9, 4.8, -28],
  ['sin', 'hkg', false, 1.6, 4.0, -24],
  ['hkg', 'tyo', true, 0.2, 4.5, -30],
  ['sin', 'syd', true, 1.5, 5.9, -40]
];

const TELECOM_ARCS = RAW_LINKS.map(([aId, bId, mobile, begin, dur, lift]) => {
  const a = HUB_MAP.get(aId);
  const b = HUB_MAP.get(bId);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 + lift;
  const d = `M${a.x},${a.y} Q${Math.round(mx * 10) / 10},${Math.round(my * 10) / 10} ${b.x},${b.y}`;
  return { id: `${aId}-${bId}`, d, mobile, begin: `${begin}s`, dur: `${dur}s` };
});

const fileContent = `// Auto-generated from src/data/countries_geo.json (Natural Earth 110m, Robinson projection ${WIDTH}x${HEIGHT}).
// Do not edit by hand — regenerate with: node scripts/build_login_map.mjs

export const WORLD_MAP_VIEWBOX = '0 0 ${WIDTH} ${HEIGHT}';

export const WORLD_MAP_PATH = ${JSON.stringify(WORLD_MAP_PATH)};

export const TELECOM_HUBS = ${JSON.stringify(TELECOM_HUBS)};

export const TELECOM_ARCS = ${JSON.stringify(TELECOM_ARCS)};
`;

fs.writeFileSync(OUT_PATH, fileContent, 'utf8');
const rawBytes = Buffer.byteLength(fileContent, 'utf8');
const gzBytes = zlib.gzipSync(fileContent).length;
console.log(`Built loginWorldMap.js: ${countryCount} countries, ${subpaths.length} rings | raw ${(rawBytes / 1024).toFixed(1)} KB | gzip ${(gzBytes / 1024).toFixed(1)} KB`);
