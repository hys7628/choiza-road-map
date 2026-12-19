// 3D 미니어처 지도의 좌표·배치 계산 (순수 함수). 거리 단위는 모두 미터이고 x=동쪽, y=북쪽.

export type Pt = { x: number; y: number };
export type Ring = Pt[];
export type LngLatLike = { lng: number; lat: number };

const EARTH = 40075016.686;

export const mercX = (lng: number) => (lng + 180) / 360;
export const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};

/** 기준점 주변을 평면 미터 좌표로 바꾸는 변환 */
export type Local = { mx: number; my: number; metersPerUnit: number };

export const localAt = (c: LngLatLike): Local => ({
  mx: mercX(c.lng),
  my: mercY(c.lat),
  metersPerUnit: EARTH * Math.cos((c.lat * Math.PI) / 180),
});

export const fromMerc = (l: Local, mx: number, my: number): Pt => ({
  x: (mx - l.mx) * l.metersPerUnit,
  y: (l.my - my) * l.metersPerUnit,
});

export const toLocal = (l: Local, p: LngLatLike): Pt => fromMerc(l, mercX(p.lng), mercY(p.lat));

/** 반경 안에 걸치는 타일 번호 */
export function tilesAround(l: Local, radius: number, z: number): { x: number; y: number }[] {
  const n = 2 ** z;
  const r = radius / l.metersPerUnit;
  const out: { x: number; y: number }[] = [];
  for (let x = Math.floor((l.mx - r) * n); x <= Math.floor((l.mx + r) * n); x++)
    for (let y = Math.floor((l.my - r) * n); y <= Math.floor((l.my + r) * n); y++) out.push({ x, y });
  return out;
}

/** 같은 입력이면 항상 같은 값을 내는 난수 (지도를 움직여도 나무·차가 그대로 있게) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const hashPoint = (mx: number, my: number) =>
  (Math.imul(Math.round(mx * 2e7), 73856093) ^ Math.imul(Math.round(my * 2e7), 19349663)) >>> 0;

export function signedArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j]!.x * r[i]!.y - r[i]!.x * r[j]!.y;
  return a / 2;
}

/** 닫는 점·너무 가까운 점을 지우고 반시계 방향으로 맞춘다 */
export function cleanRing(r: Ring): Ring {
  const out: Ring = [];
  for (const p of r) {
    const q = out.at(-1);
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 0.4) out.push(p);
  }
  while (out.length > 1 && Math.hypot(out[0]!.x - out.at(-1)!.x, out[0]!.y - out.at(-1)!.y) <= 0.4) out.pop();
  return signedArea(out) < 0 ? out.reverse() : out;
}

export const centroid = (r: Ring): Pt => {
  let x = 0;
  let y = 0;
  for (const p of r) {
    x += p.x;
    y += p.y;
  }
  return { x: x / r.length, y: y / r.length };
};

export function inside(r: Ring, p: Pt): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!;
    const b = r[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

export function distanceToRing(r: Ring, p: Pt): number {
  if (inside(r, p)) return 0;
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j]!;
    const b = r[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

/** 반시계 방향 다각형을 안쪽으로 d만큼 줄인다. 모양이 무너지면 null */
export function inset(r: Ring, d: number): Ring | null {
  const n = r.length;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const a = r[(i + n - 1) % n]!;
    const b = r[i]!;
    const c = r[(i + 1) % n]!;
    const l1 = Math.hypot(b.x - a.x, b.y - a.y);
    const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const n1 = { x: -(b.y - a.y) / l1, y: (b.x - a.x) / l1 };
    const n2 = { x: -(c.y - b.y) / l2, y: (c.x - b.x) / l2 };
    const k = 1 + n1.x * n2.x + n1.y * n2.y;
    if (k < 0.35 || Math.min(l1, l2) < d * 1.5) return null;
    out.push({ x: b.x + ((n1.x + n2.x) * d) / k, y: b.y + ((n1.y + n2.y) * d) / k });
  }
  const area = signedArea(out);
  return area > 0 && area < signedArea(r) ? out : null;
}

export const rect = (c: Pt, angle: number, w: number, d: number): Ring => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
  ].map(([x, y]) => ({ x: c.x + x! * cos - y! * sin, y: c.y + x! * sin + y! * cos }));
};

/** 선을 따라 일정한 간격으로 점과 진행 방향을 뽑는다 */
export function alongLine(line: Pt[], step: number, offset = step / 2): (Pt & { angle: number })[] {
  const out: (Pt & { angle: number })[] = [];
  let next = offset;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    for (; next <= walked + len; next += step) {
      const t = (next - walked) / len;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle });
    }
    walked += len;
  }
  return out;
}

/** 고층 건물이 가게를 가리지 않게 높이를 장난감 비율로 누른다 */
export const toyHeight = (h: number) => Math.min(34, h <= 12 ? Math.max(4, h) : 12 + (h - 12) * 0.35);

/** 무엇이 이미 놓였는지 기록하는 격자. 나무·집이 도로나 건물과 겹치지 않게 한다 */
export class Grid {
  readonly size: number;
  readonly cells: Uint8Array;
  constructor(
    readonly radius: number,
    readonly cell = 2.5,
  ) {
    this.size = Math.ceil((radius * 2) / cell);
    this.cells = new Uint8Array(this.size * this.size);
  }
  private idx(v: number) {
    return Math.floor((v + this.radius) / this.cell);
  }
  at(p: Pt): number {
    const x = this.idx(p.x);
    const y = this.idx(p.y);
    return x < 0 || y < 0 || x >= this.size || y >= this.size ? 255 : this.cells[y * this.size + x]!;
  }
  set(p: Pt, v: number) {
    const x = this.idx(p.x);
    const y = this.idx(p.y);
    if (x >= 0 && y >= 0 && x < this.size && y < this.size) this.cells[y * this.size + x] = v;
  }
  fill(rings: Ring[], v: number) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of rings[0] ?? []) {
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    }
    const from = Math.max(0, this.idx(lo));
    const to = Math.min(this.size - 1, this.idx(hi));
    for (let row = from; row <= to; row++) {
      const y = (row + 0.5) * this.cell - this.radius;
      const xs: number[] = [];
      for (const r of rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const a = r[i]!;
          const b = r[j]!;
          if (a.y > y !== b.y > y) xs.push(((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x);
        }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const x0 = Math.max(0, this.idx(xs[k]!));
        const x1 = Math.min(this.size - 1, this.idx(xs[k + 1]!));
        for (let x = x0; x <= x1; x++) this.cells[row * this.size + x] = v;
      }
    }
  }
  stroke(line: Pt[], width: number, v: number) {
    for (const p of alongLine(line, this.cell * 0.8, 0)) {
      const r = width / 2;
      for (let o = -r; o <= r; o += this.cell * 0.8)
        this.set({ x: p.x - Math.sin(p.angle) * o, y: p.y + Math.cos(p.angle) * o }, v);
    }
  }
  /** 사각형(회전 포함) 자리가 전부 비어 있는지 */
  free(c: Pt, angle: number, w: number, d: number): boolean {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let a = -w / 2; a <= w / 2 + 0.01; a += w / Math.ceil(w / 2))
      for (let b = -d / 2; b <= d / 2 + 0.01; b += d / Math.ceil(d / 2))
        if (this.at({ x: c.x + a * cos - b * sin, y: c.y + a * sin + b * cos }) !== 0) return false;
    return true;
  }
}
