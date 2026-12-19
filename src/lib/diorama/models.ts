// 장난감 도시의 부품: 건물·차양·간판 형상과 나무·차·사람 모형. 위쪽이 +z, 단위는 미터.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshLambertMaterial,
  SphereGeometry,
  SRGBColorSpace,
  ShapeUtils,
  Vector2,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { centroid, inset, inside, rect, signedArea, type Pt, type Ring } from './geo.ts';

type V3 = [number, number, number];
const cache = new Map<string, Color>();
const color = (c: string) => {
  let v = cache.get(c);
  if (!v) cache.set(c, (v = new Color(c)));
  return v;
};

/** 면을 계속 이어 붙여 하나의 메시로 만든다 (그리기 호출 수를 줄이기 위해) */
export class Faces {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private uv: number[] = [];

  tri(a: V3, b: V3, c: V3, col: string, uvs: [number, number][] = [[0, 0], [0, 0], [0, 0]], shade = [1, 1, 1]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const k = color(col);
    [a, b, c].forEach((p, i) => {
      this.pos.push(...p);
      this.nor.push(nx / l, ny / l, nz / l);
      this.col.push(k.r * shade[i]!, k.g * shade[i]!, k.b * shade[i]!);
      this.uv.push(...uvs[i]!);
    });
  }

  /** a→b가 아랫변, d→c가 윗변. bottom은 아랫변을 어둡게 하는 정도(접지 그늘) */
  quad(a: V3, b: V3, c: V3, d: V3, col: string, u = 0, v = 0, bottom = 1) {
    this.tri(a, b, c, col, [[0, 0], [u, 0], [u, v]], [bottom, bottom, 1]);
    this.tri(a, c, d, col, [[0, 0], [u, v], [0, v]], [bottom, 1, 1]);
  }

  flat(ring: Ring, holes: Ring[], z: number, col: string) {
    const v = (r: Ring) => r.map((p) => new Vector2(p.x, p.y));
    const all = [...ring, ...holes.flat()];
    for (const [i, j, k] of ShapeUtils.triangulateShape(v(ring), holes.map(v)) as [number, number, number][]) {
      const a = all[i]!, b = all[j]!, c = all[k]!;
      const ccw = signedArea([a, b, c]) > 0;
      const [q, r] = ccw ? [b, c] : [c, b];
      this.tri([a.x, a.y, z], [q.x, q.y, z], [r.x, r.y, z], col);
    }
  }

  box(c: Pt, angle: number, w: number, d: number, z0: number, z1: number, col: string) {
    const r = rect(c, angle, w, d);
    r.forEach((p, i) => {
      const q = r[(i + 1) % 4]!;
      this.quad([p.x, p.y, z0], [q.x, q.y, z0], [q.x, q.y, z1], [p.x, p.y, z1], col);
    });
    this.flat(r, [], z1, col);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

export type CityFaces = { plain: Faces; windows: Faces; store: Faces };
export const cityFaces = (): CityFaces => ({ plain: new Faces(), windows: new Faces(), store: new Faces() });

export type Building = {
  ring: Ring; // 반시계 방향
  holes: Ring[];
  height: number;
  wall: string;
  awning?: string; // 있으면 1층에 줄무늬 차양을 단다
  detail: boolean; // 가까운 건물만 난간·창문·옥상 설비를 만든다
  seed: number; // 0~1
};

const STORE_H = 3.4;

export function addBuilding(f: CityFaces, b: Building) {
  const { ring, height: h, wall } = b;
  const storeTop = h < 5.5 ? h - 0.5 : STORE_H;
  for (const [ri, r] of [ring, ...b.holes].entries()) {
    for (let i = 0; i < r.length; i++) {
      const p = r[i]!;
      const q = r[(i + 1) % r.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const at = (o: Pt, z: number): V3 => [o.x, o.y, z];
      if (!b.detail || ri > 0 || len < 2.6) {
        f.plain.quad(at(p, 0), at(q, 0), at(q, h), at(p, h), wall, 0, 0, 0.8);
        continue;
      }
      f.store.quad(at(p, 0), at(q, 0), at(q, storeTop), at(p, storeTop), wall, Math.max(1, Math.round(len / 4.2)), 1, 0.85);
      const top = h - 0.5;
      const floors = Math.round((top - storeTop) / 3.1);
      if (floors >= 1)
        f.windows.quad(at(p, storeTop), at(q, storeTop), at(q, top), at(p, top), wall, Math.max(1, Math.round(len / 3)), floors);
      else if (top > storeTop) f.plain.quad(at(p, storeTop), at(q, storeTop), at(q, top), at(p, top), wall);
      f.plain.quad(at(p, top), at(q, top), at(q, h), at(p, h), wall);
      if (b.awning && len > 3.5) addAwning(f.plain, p, q, storeTop - 0.25, b.awning);
    }
  }

  // 옥상: 난간을 두르고 바닥을 한 단 낮춘다
  const inner = b.detail && b.holes.length === 0 ? inset(ring, 0.55) : null;
  if (!inner) {
    f.plain.flat(ring, b.holes, h, wall);
    return;
  }
  const deck = h - 0.8;
  ring.forEach((p, i) => {
    const j = (i + 1) % ring.length;
    const q = ring[j]!, pi = inner[i]!, qi = inner[j]!;
    f.plain.quad([p.x, p.y, h], [q.x, q.y, h], [qi.x, qi.y, h], [pi.x, pi.y, h], '#ffffff');
    f.plain.quad([qi.x, qi.y, deck], [pi.x, pi.y, deck], [pi.x, pi.y, h], [qi.x, qi.y, h], wall);
  });
  // 옥상 바닥: 시멘트색, 또는 우리나라 건물에 흔한 초록 방수 페인트
  f.plain.flat(inner, [], deck, b.seed < 0.22 ? '#8cc4a0' : b.seed < 0.6 ? '#d5d1c9' : '#c6c9cc');
  const area = signedArea(inner);
  const c = centroid(inner);
  if (area > 45 && b.seed > 0.35 && inside(inner, c)) {
    const p = ring[0]!, q = ring[1]!;
    const s = Math.min(4.5, Math.sqrt(area) * 0.3);
    f.plain.box(c, Math.atan2(q.y - p.y, q.x - p.x), s, s * 0.75, deck, deck + 1.5 + b.seed, '#eceae6');
  }
}

/** 벽(p→q) 바깥으로 비스듬히 내려오는 줄무늬 차양 */
export function addAwning(f: Faces, p: Pt, q: Pt, z: number, col: string) {
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  const dx = (q.x - p.x) / len, dy = (q.y - p.y) / len;
  const out = 1.6, drop = 0.9, lip = 0.5, margin = 0.4;
  const n = Math.max(3, Math.round((len - margin * 2) / 0.9) | 1);
  const w = (len - margin * 2) / n;
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? '#ffffff' : col;
    const at = (t: number, o: number, up: number): V3 => [p.x + dx * t + dy * o, p.y + dy * t - dx * o, up];
    const a = margin + i * w, e = a + w;
    f.quad(at(a, out, z - drop), at(e, out, z - drop), at(e, 0.02, z), at(a, 0.02, z), c);
    f.quad(at(a, out, z - drop - lip), at(e, out, z - drop - lip), at(e, out, z - drop), at(a, out, z - drop), c);
  }
}

/** 가게 옥상의 과녁 모양 원판 간판. 지도를 보는 쪽(남남동)을 향해 기울어 있다 */
export function addSign(f: Faces, at: Pt, z: number, col: string, r = 3.6) {
  const n: V3 = [0.31, -0.6, 0.738];
  const u: V3 = [0.889, 0.459, 0];
  const v: V3 = [-n[2] * u[1], n[2] * u[0], n[0] * u[1] - n[1] * u[0]];
  const c: V3 = [at.x, at.y, z + r * 0.95];
  const pt = (ang: number, rad: number, off: number): V3 => {
    const a = Math.cos(ang) * rad, b = Math.sin(ang) * rad;
    return [c[0] + u[0] * a + v[0] * b + n[0] * off, c[1] + u[1] * a + v[1] * b + n[1] * off, c[2] + u[2] * a + v[2] * b + n[2] * off];
  };
  f.box(at, 0, 0.5, 0.5, z - 0.8, z + r * 0.9, '#f4f4f4');
  const N = 36;
  const rings: [number, number, string][] = [[r, 0.4, col], [r * 0.74, 0.46, '#ffffff'], [r * 0.52, 0.52, col], [r * 0.2, 0.58, '#ffffff']];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2;
    f.quad(pt(a, r, -0.4), pt(b, r, -0.4), pt(b, r, 0.4), pt(a, r, 0.4), col);
    f.tri(pt(0, 0, -0.4), pt(b, r, -0.4), pt(a, r, -0.4), col);
    for (const [rad, off, k] of rings) f.tri(pt(0, 0, off), pt(a, rad, off), pt(b, rad, off), k);
  }
}

// ---- 창문 무늬 ----

function texture(draw: (c: CanvasRenderingContext2D, s: number) => void): CanvasTexture {
  const s = 128;
  const el = document.createElement('canvas');
  el.width = el.height = s;
  const c = el.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, s, s);
  draw(c, s);
  const t = new CanvasTexture(el);
  t.wrapS = t.wrapT = 1000; // RepeatWrapping
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const pane = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: string, bottom: string) => {
  c.fillStyle = '#c9c6c0';
  c.fillRect(x - 5, y - 5, w + 10, h + 12);
  c.fillStyle = '#ffffff';
  c.fillRect(x - 4, y - 4, w + 8, h + 8);
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
};

export type CityMaterials = Record<keyof CityFaces, MeshLambertMaterial>;

export const cityMaterials = (): CityMaterials => ({
  plain: new MeshLambertMaterial({ vertexColors: true }),
  windows: new MeshLambertMaterial({
    vertexColors: true,
    map: texture((c) => {
      pane(c, 30, 24, 68, 78, '#6f7d88', '#a9b8c1');
      c.fillStyle = '#ffffff';
      c.fillRect(61, 24, 6, 78);
      c.fillRect(30, 58, 68, 5);
    }),
  }),
  store: new MeshLambertMaterial({
    vertexColors: true,
    map: texture((c) => {
      pane(c, 10, 34, 60, 72, '#7e8f9a', '#c4d3d9');
      pane(c, 84, 34, 32, 90, '#5d6a74', '#8fa0aa');
    }),
  }),
});

// ---- 반복해서 심는 모형 ----

const paint = (g: BufferGeometry, fn: (x: number, y: number, z: number) => string | number): BufferGeometry => {
  const flat = g.index ? g.toNonIndexed() : g;
  const p = flat.getAttribute('position');
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = fn(p.getX(i), p.getY(i), p.getZ(i));
    const c = typeof v === 'number' ? { r: v, g: v, b: v } : color(v);
    out.set([c.r, c.g, c.b], i * 3);
  }
  flat.setAttribute('color', new BufferAttribute(out, 3));
  flat.deleteAttribute('uv');
  return flat;
};
const merge = (parts: BufferGeometry[]) => mergeGeometries(parts)!;
const cylinder = (r: number, h: number, z: number, seg = 8) =>
  new CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2).translate(0, 0, z + h / 2);

/** 잎이 우툴두툴한 둥근 나무(높이 1 기준). tall이면 짙은 원뿔형 */
export function foliage(tall: boolean): BufferGeometry {
  const g = new IcosahedronGeometry(1, 4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // 같은 위치의 꼭짓점이 같이 움직이도록 좌표로만 흔든다
    const n = Math.sin(x * 11 + z * 7) * Math.sin(y * 13 + x * 5) * Math.sin(z * 12 + y * 9);
    const k = 1 + n * 0.14;
    if (tall) {
      const taper = 1 - 0.42 * ((z + 1) / 2);
      p.setXYZ(i, x * k * 0.27 * taper, y * k * 0.27 * taper, 0.55 + z * k * 0.45);
    } else p.setXYZ(i, x * k * 0.36, y * k * 0.36, 0.62 + z * k * 0.36);
  }
  g.computeVertexNormals();
  return paint(g, (_x, _y, z) => 0.72 + 0.36 * z);
}

export const trunk = () => paint(cylinder(0.045, 0.3, 0, 6), () => '#8a6a4f');

/** 길이 방향이 +x인 자동차. 흰 부분이 차 색으로 물든다 */
export function car(): BufferGeometry {
  return merge([
    paint(new RoundedBoxGeometry(4.2, 1.9, 0.95, 3, 0.35).translate(0, 0, 0.85), () => 1),
    paint(new RoundedBoxGeometry(2.3, 1.66, 0.8, 2, 0.28).translate(-0.15, 0, 1.5), () => '#39424c'),
    paint(new RoundedBoxGeometry(1.75, 1.6, 0.22, 2, 0.1).translate(-0.15, 0, 1.92), () => 1),
    ...[-1.3, 1.3].map((x) => paint(new CylinderGeometry(0.42, 0.42, 2, 12).translate(x, 0, 0.42), () => '#25272b')),
  ]);
}

export function bus(): BufferGeometry {
  return merge([
    paint(new RoundedBoxGeometry(11, 2.5, 2.7, 3, 0.35).translate(0, 0, 1.85), (_x, _y, z) => (z > 1.7 ? '#f0622d' : '#e9531f')),
    paint(new RoundedBoxGeometry(10.3, 2.58, 1, 2, 0.1).translate(0, 0, 2.25), () => '#3d4954'),
    paint(new RoundedBoxGeometry(4, 1.4, 0.3, 1, 0.1).translate(0, 0, 3.3), () => '#f7f4ef'),
    ...[-3.6, 3.6].map((x) => paint(new CylinderGeometry(0.5, 0.5, 2.6, 12).translate(x, 0, 0.5), () => '#25272b')),
  ]);
}

export const personBody = () =>
  merge([
    paint(new CapsuleGeometry(0.26, 0.4, 2, 8).rotateX(Math.PI / 2).translate(0, 0, 0.98), () => 1),
    paint(cylinder(0.2, 0.7, 0), () => '#39445a'),
  ]);

export const personHead = () =>
  merge([
    paint(new SphereGeometry(0.25, 10, 8).translate(0, 0, 1.62), () => '#f3c9a5'),
    paint(new SphereGeometry(0.27, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, 1.66), () => '#2c2320'),
  ]);
