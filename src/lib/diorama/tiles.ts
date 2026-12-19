// OpenFreeMap 벡터 타일(OpenStreetMap)에서 3D 소품 배치에 필요한 도형만 꺼낸다.
import { VectorTile, type VectorTileFeature, type VectorTileLayer } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { cleanRing, fromMerc, hashPoint, signedArea, tilesAround, type Local, type Pt, type Ring } from './geo.ts';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const Z = 14;

export type City = {
  buildings: { ring: Ring; holes: Ring[]; height: number; seed: number }[];
  roads: { cls: string; line: Pt[]; bridge: boolean }[];
  greens: { ring: Ring; holes: Ring[]; wood: boolean; seed: number }[];
  blocked: Ring[][]; // 물·운동장처럼 아무것도 놓지 않을 곳
};

let template: Promise<string> | undefined;
const tiles = new Map<string, Promise<VectorTile | null>>();

const tileUrl = () =>
  (template ??= fetch(TILEJSON)
    .then((r) => r.json() as Promise<{ tiles: string[] }>)
    .then((j) => j.tiles[0]!)
    .catch((e: unknown) => {
      template = undefined;
      throw e;
    }));

function load(x: number, y: number): Promise<VectorTile | null> {
  const key = `${x}/${y}`;
  let t = tiles.get(key);
  if (!t) {
    t = tileUrl()
      .then((u) => fetch(u.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y))))
      .then(async (r) => {
        if (r.status === 204 || r.status === 404) return null; // 빈 타일
        if (!r.ok) throw new Error(`지도 타일 HTTP ${r.status}`);
        return new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())));
      });
    t.catch(() => tiles.delete(key));
    tiles.set(key, t);
    if (tiles.size > 16) tiles.delete(tiles.keys().next().value!);
  }
  return t;
}

/**
 * 한 피처의 고리들을 다각형으로 나눈다. 타일은 높이가 같은 건물 여러 동을 한 피처로 묶어 보내므로 꼭 나눠야 한다.
 * 타일 좌표는 y가 아래라 바깥 고리의 넓이가 양수, 구멍이 음수다.
 */
export function splitPolygons(rings: Pt[][]): Pt[][][] {
  const out: Pt[][][] = [];
  for (const r of rings) {
    const area = signedArea(r);
    if (area > 0 || (area < 0 && !out.length)) out.push([r]);
    else if (area < 0) out.at(-1)!.push(r);
  }
  return out;
}

const features = function* (layer: VectorTileLayer | undefined): Generator<VectorTileFeature> {
  for (let i = 0; i < (layer?.length ?? 0); i++) yield layer!.feature(i);
};

export async function loadCity(local: Local, radius: number): Promise<City> {
  const list = tilesAround(local, radius, Z);
  const loaded = await Promise.all(list.map((t) => load(t.x, t.y)));
  const city: City = { buildings: [], roads: [], greens: [], blocked: [] };
  const n = 2 ** Z;

  list.forEach((t, k) => {
    const tile = loaded[k];
    if (!tile) return;
    const place = (r: Pt[], extent: number) => r.map((p) => fromMerc(local, (t.x + p.x / extent) / n, (t.y + p.y / extent) / n));
    const near = (r: Pt[], pad = 0) => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of r) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      const m = radius + pad;
      return x0 < m && x1 > -m && y0 < m && y1 > -m;
    };
    /** 다각형마다 타일 안 시작점(origin)과, 지도를 옮겨도 변하지 않는 씨앗을 함께 준다 */
    const polygons = (f: VectorTileFeature) =>
      splitPolygons(f.loadGeometry()).flatMap(([outer, ...inner]) => {
        const ring = cleanRing(place(outer!, f.extent));
        if (ring.length < 3 || !near(ring)) return [];
        const holes: Ring[] = inner.map((h) => cleanRing(place(h, f.extent)).reverse()).filter((h) => h.length >= 3);
        const origin = outer![0]!;
        return [{ ring, holes, origin, seed: hashPoint((t.x + origin.x / f.extent) / n, (t.y + origin.y / f.extent) / n) }];
      });

    for (const f of features(tile.layers['building'])) {
      if (f.properties['hide_3d']) continue;
      const height = Number(f.properties['render_height'] ?? 6);
      for (const { origin: o, ...p } of polygons(f))
        // 옆 타일과 겹치는 여백의 건물은 한 번만
        if (o.x >= 0 && o.y >= 0 && o.x < f.extent && o.y < f.extent) city.buildings.push({ ...p, height });
    }
    for (const f of features(tile.layers['transportation'])) {
      if (f.type !== 2 || f.properties['brunnel'] === 'tunnel') continue;
      for (const raw of f.loadGeometry()) {
        const line = place(raw, f.extent);
        if (near(line)) city.roads.push({ cls: String(f.properties['class']), line, bridge: f.properties['brunnel'] === 'bridge' });
      }
    }
    const green = (layer: string, ok: (cls: string) => boolean, wood: (cls: string) => boolean) => {
      for (const f of features(tile.layers[layer])) {
        const cls = String(f.properties['class']);
        if (f.type !== 3 || !ok(cls)) continue;
        for (const { ring, holes, seed } of polygons(f)) city.greens.push({ ring, holes, seed, wood: wood(cls) });
      }
    };
    green('landcover', (c) => c === 'wood' || c === 'grass', (c) => c === 'wood');
    green('park', () => true, () => false);
    for (const f of features(tile.layers['water'])) for (const p of polygons(f)) city.blocked.push([p.ring, ...p.holes]);
    for (const f of features(tile.layers['landuse']))
      if (['pitch', 'stadium', 'cemetery', 'railway'].includes(String(f.properties['class'])))
        for (const p of polygons(f)) city.blocked.push([p.ring]);
  });
  return city;
}
