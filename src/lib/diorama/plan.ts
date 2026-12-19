// 지도 데이터 위에 무엇을 어디에 놓을지 정한다 (그리기와 무관한 순수 계산)
import {
  alongLine, centroid, distanceToRing, Grid, hashPoint, inside, rect, seeded, signedArea, toyHeight, toLocal,
  type Local, type LngLatLike, type Pt, type Ring,
} from './geo.ts';
import { ROAD_WIDTH } from './style.ts';
import { CITY } from './theme.ts';
import type { City } from './tiles.ts';
import type { Building } from './models.ts';

export type Shop = LngLatLike & { id: string; name: string; color: string };
export type Item = Pt & { angle: number; scale: number; color: string };
export type Plan = {
  urban: boolean; // 거짓이면 바닥을 풀밭으로 칠한다
  buildings: Building[];
  signs: { id: string; at: Pt; z: number; color: string }[];
  lawns: Ring[]; // 빈터의 잔디밭
  roundTrees: Item[];
  tallTrees: Item[];
  cars: Item[];
  buses: Item[];
  people: Item[];
};

const FREE = 0, WATER = 1, ROAD = 2, BUILT = 3, PLANTED = 4;
const MAX_TREES = 1700;
const pick = <T,>(list: T[], v: number): T => list[Math.floor(v * list.length) % list.length]!;

export function planCity(city: City, shops: Shop[], local: Local, radius: number, detail: number): Plan {
  const plan: Plan = { urban: true, buildings: [], signs: [], lawns: [], roundTrees: [], tallTrees: [], cars: [], buses: [], people: [] };
  const grid = new Grid(radius);
  const dist = (p: Pt) => Math.hypot(p.x, p.y);
  /** 지도를 움직여도 같은 자리에 같은 물건이 나오게 하는 난수 */
  const randAt = (p: Pt) => seeded(hashPoint(local.mx + p.x / local.metersPerUnit, local.my - p.y / local.metersPerUnit));

  for (const rings of city.blocked) grid.fill(rings, WATER);
  for (const r of city.roads) {
    const w = ROAD_WIDTH[r.cls] ?? (r.cls === 'rail' || r.cls === 'transit' ? 6 : 0);
    if (w) grid.stroke(r.line, w + 3, ROAD);
  }

  // 1. 건물과 가게
  const solid = city.buildings
    .filter((b) => signedArea(b.ring) > 12 && dist(centroid(b.ring)) < radius)
    .map((b): Building => {
      const rnd = seeded(b.seed);
      const near = dist(centroid(b.ring)) < detail;
      const built: Building = { ring: b.ring, holes: b.holes, height: toyHeight(b.height) + rnd(), wall: pick(CITY.walls, rnd()), detail: near, seed: rnd() };
      if (near && b.height < 14 && rnd() < 0.45) built.awning = pick(CITY.awnings, rnd());
      return built;
    });

  const here = shops.map((s) => ({ ...s, at: toLocal(local, s) })).filter((s) => dist(s.at) < radius * 0.95);
  for (const s of here) {
    let home: Building | undefined;
    let best = 14;
    for (const b of solid) {
      const d = distanceToRing(b.ring, s.at);
      if (d < best) [best, home] = [d, b];
    }
    if (!home) {
      // 지도 데이터에 건물이 없는 가게: 가장 가까운 길과 나란하게 작은 건물을 세운다
      let angle = 0;
      let road = Infinity;
      for (const r of city.roads)
        for (const p of alongLine(r.line, 8)) {
          const d = Math.hypot(p.x - s.at.x, p.y - s.at.y);
          if (d < road) [road, angle] = [d, p.angle];
        }
      home = { ring: rect(s.at, angle, 12, 10), holes: [], height: 8, wall: '#fbfaf7', detail: true, seed: 0.2 };
      solid.push(home);
    }
    home.height = Math.max(8, Math.min(18, home.height));
    home.wall = '#ffffff';
    home.awning = s.color;
    home.detail = true;
    const c = inside(home.ring, s.at) ? s.at : centroid(home.ring);
    plan.signs.push({ id: s.id, at: c, z: 0, color: s.color });
    plan.signs.at(-1)!.z = home.height;
  }
  for (const b of solid) grid.fill([b.ring, ...b.holes], BUILT);

  // 2. 건물 데이터가 드문 곳은 골목을 따라 장난감 집으로 채운다
  const cell = 60;
  const density = new Map<string, number>();
  const key = (p: Pt, dx = 0, dy = 0) => `${Math.floor(p.x / cell) + dx},${Math.floor(p.y / cell) + dy}`;
  for (const b of solid) {
    const k = key(centroid(b.ring));
    density.set(k, (density.get(k) ?? 0) + 1);
  }
  const greens = city.greens.map((g) => ({ ...g, box: bounds(g.ring) }));
  const isGreen = (p: Pt) =>
    greens.some((g) => p.x > g.box[0] && p.x < g.box[1] && p.y > g.box[2] && p.y < g.box[3] && inside(g.ring, p) && !g.holes.some((h) => inside(h, p)));
  const build = (c: Pt, angle: number, w: number, d: number, rnd: () => number) => {
    const ring = rect(c, angle, w, d);
    const house: Building = { ring, holes: [], height: 4.6 + Math.floor(rnd() * 3) * 3.1, wall: pick(CITY.walls, rnd()), detail: true, seed: rnd() };
    if (rnd() < 0.35) house.awning = pick(CITY.awnings, rnd());
    solid.push(house);
    grid.fill([ring], BUILT);
  };
  const town = city.roads.filter((r) => ['minor', 'tertiary', 'secondary', 'primary'].includes(r.cls) && !r.bridge);
  const streets = town.reduce((m, r) => m + r.line.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - r.line[i]!.x, p.y - r.line[i]!.y), 0), 0);
  const urban = (plan.urban = streets > radius * 36); // 시골은 1~2만 m, 도시는 4만 m 이상
  const sparse = (p: Pt) => (density.get(key(p)) ?? 0) < 3;
  for (const r of town)
    for (const p of alongLine(r.line, 15)) {
      if (dist(p) > detail * 1.3 || !sparse(p)) continue;
      for (const side of [-1, 1]) {
        const rnd = randAt({ x: p.x + side, y: p.y });
        if (rnd() > (urban ? 0.85 : 0.12)) continue;
        const w = 9 + rnd() * 3;
        const d = 8 + rnd() * 4;
        const off = side * (ROAD_WIDTH[r.cls]! / 2 + 3.5 + d / 2);
        const c = { x: p.x - Math.sin(p.angle) * off, y: p.y + Math.cos(p.angle) * off };
        if (!grid.free(c, p.angle, w + 1, d) || isGreen(c)) continue;
        build(c, p.angle, w, d, rnd);
      }
    }
  const walls = solid.filter((b) => b.detail).map((b) => ({ c: centroid(b.ring), angle: Math.atan2(b.ring[1]!.y - b.ring[0]!.y, b.ring[1]!.x - b.ring[0]!.x) }));
  const nearestAngle = (p: Pt) => {
    let best = Infinity;
    let angle = 0;
    for (const w of walls) {
      const d = (w.c.x - p.x) ** 2 + (w.c.y - p.y) ** 2;
      if (d < best) [best, angle] = [d, w.angle];
    }
    return angle;
  };

  // 3. 나무: 공원·숲은 촘촘히, 길가는 띄엄띄엄
  const lime = ['#9ccc2f', '#8cc126', '#aed63f'];
  const dark = ['#17805a', '#0f7350', '#23906a'];
  const plant = (p: Pt, rnd: () => number, tallRatio: number) => {
    if (plan.roundTrees.length + plan.tallTrees.length >= MAX_TREES || grid.at(p) !== FREE) return;
    const tall = rnd() < tallRatio;
    (tall ? plan.tallTrees : plan.roundTrees).push({ ...p, angle: rnd() * 6.28, scale: (tall ? 9.5 : 8) * (0.75 + rnd() * 0.55), color: pick(tall ? dark : lime, rnd()) });
    grid.set(p, PLANTED);
  };
  for (const r of city.roads) {
    const w = ROAD_WIDTH[r.cls];
    if (!w || w < 7 || r.bridge) continue;
    for (const p of alongLine(r.line, w > 10 ? 17 : 34)) {
      if (dist(p) > radius * 0.8) continue;
      for (const side of [-1, 1]) {
        const rnd = randAt({ x: p.x, y: p.y + side * 3 });
        if (rnd() > 0.6) continue;
        const off = side * (w / 2 + 4.2);
        plant({ x: p.x - Math.sin(p.angle) * off, y: p.y + Math.cos(p.angle) * off }, rnd, 0.25);
      }
    }
  }
  // 도시의 빈터: 건물 데이터가 드문 동네면 집을 더 놓고, 나머지는 작은 잔디밭에 나무를 모아 심는다
  const gap = urban ? 12 : 17;
  const x0 = Math.ceil((local.mx * local.metersPerUnit - detail * 1.3) / gap) * gap - local.mx * local.metersPerUnit;
  const y0 = Math.ceil((-local.my * local.metersPerUnit - detail * 1.3) / gap) * gap + local.my * local.metersPerUnit;
  for (let x = x0; x < detail * 1.3; x += gap)
    for (let y = y0; y < detail * 1.3; y += gap) {
      const rnd = randAt({ x, y });
      const c = { x: x + rnd() * 4, y: y + rnd() * 4 };
      const size = 9 + rnd() * 5;
      if (isGreen(c)) continue;
      if (!urban) {
        // 들판에는 나무를 몇 그루씩 흩어 놓는다
        if (rnd() < 0.16) for (let k = 1 + Math.floor(rnd() * 4); k > 0; k--) plant({ x: c.x + (rnd() - 0.5) * 16, y: c.y + (rnd() - 0.5) * 16 }, rnd, 0.4);
        continue;
      }
      // 주변 건물과 나란하게 놓아야 어색하지 않다
      const angle = nearestAngle(c);
      if (sparse(c) && rnd() < 0.6 && grid.free(c, angle, 13, 12)) {
        build(c, angle, 9 + rnd() * 2, 8 + rnd() * 2, rnd);
        continue;
      }
      if (rnd() > 0.75 || !grid.free(c, angle, size + 1, size * 0.8 + 1)) continue;
      plan.lawns.push(rect(c, angle, size, size * 0.8));
      for (let k = 2 + Math.floor(rnd() * 3); k > 0; k--) plant({ x: c.x + (rnd() - 0.5) * size * 0.8, y: c.y + (rnd() - 0.5) * size * 0.6 }, rnd, 0.35);
    }
  // 가까운 곳부터 심어야 상한에 걸려도 눈앞이 비지 않는다
  const spots: { p: Pt; tall: number; rnd: () => number }[] = [];
  for (const g of greens) {
    const step = g.wood ? 11 : 15;
    const rnd = seeded(g.seed);
    const [x0, x1, y0, y1] = [Math.max(-radius, g.box[0]), Math.min(radius, g.box[1]), Math.max(-radius, g.box[2]), Math.min(radius, g.box[3])];
    for (let x = x0; x < x1; x += step)
      for (let y = y0; y < y1; y += step) {
        const p = { x: x + rnd() * step, y: y + rnd() * step };
        if (rnd() < (g.wood ? 0.9 : 0.6) && dist(p) < radius && inside(g.ring, p) && !g.holes.some((h) => inside(h, p))) spots.push({ p, tall: g.wood ? 0.45 : 0.3, rnd });
      }
  }
  for (const s of spots.sort((a, b) => dist(a.p) - dist(b.p))) plant(s.p, s.rnd, s.tall);

  plan.buildings = solid;

  // 4. 차·버스·사람
  for (const r of city.roads) {
    const w = ROAD_WIDTH[r.cls];
    if (!w || w < 7) continue;
    const lane = w > 10 ? w / 4 : 1.7;
    for (const p of alongLine(r.line, w > 10 ? 42 : 60)) {
      const rnd = randAt({ x: p.x + 5, y: p.y });
      if (dist(p) > detail || rnd() > (w > 10 ? 0.75 : 0.4)) continue;
      const side = rnd() < 0.5 ? -1 : 1; // 우측통행
      const at = { x: p.x + Math.sin(p.angle) * lane * side, y: p.y - Math.cos(p.angle) * lane * side };
      const item = { ...at, angle: side > 0 ? p.angle : p.angle + Math.PI, scale: w > 10 ? 1.35 : 1.15, color: pick(CITY.cars, rnd()) };
      if (w >= 15 && rnd() < 0.2) plan.buses.push({ ...item, scale: 1.15, color: '#ffffff' });
      else plan.cars.push(item);
    }
    if (dist(centroid(r.line)) > detail * 1.5) continue;
    for (const p of alongLine(r.line, 16)) {
      const rnd = randAt({ x: p.x, y: p.y + 7 });
      if (dist(p) > detail * 0.7 || rnd() > 0.4) continue;
      const off = (rnd() < 0.5 ? -1 : 1) * (w / 2 + 2.6);
      for (let k = rnd() < 0.35 ? 2 : 1; k > 0; k--) {
        const q = { x: p.x - Math.sin(p.angle) * off + k * 1.5 * Math.cos(p.angle), y: p.y + Math.cos(p.angle) * off + k * 1.5 * Math.sin(p.angle) };
        if (grid.at(q) !== BUILT && grid.at(q) !== PLANTED) plan.people.push({ ...q, angle: rnd() * 6.28, scale: 1.9, color: pick(CITY.clothes, rnd()) });
      }
    }
  }
  return plan;
}

function bounds(r: Ring): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of r) {
    b[0] = Math.min(b[0], p.x);
    b[1] = Math.max(b[1], p.x);
    b[2] = Math.min(b[2], p.y);
    b[3] = Math.max(b[3], p.y);
  }
  return b;
}
