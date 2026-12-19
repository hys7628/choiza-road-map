import { describe, expect, it } from 'vitest';
import { inside, localAt, rect, toLocal } from './geo.ts';
import { planCity, type Shop } from './plan.ts';
import type { City } from './tiles.ts';

const at = { lng: 126.978, lat: 37.5665 };
const local = localAt(at);
const shop: Shop = { id: 'a', name: '가게', color: '#e4472f', ...at };
const empty: City = { buildings: [], roads: [], greens: [], blocked: [] };

describe('planCity', () => {
  it('가게가 든 건물에 간판과 차양을 달고 너무 높으면 낮춘다', () => {
    const tower = { ring: rect({ x: 3, y: 0 }, 0, 20, 20), holes: [], height: 120, seed: 1 };
    const p = planCity({ ...empty, buildings: [tower] }, [shop], local, 300, 200);
    expect(p.buildings).toHaveLength(1);
    expect(p.buildings[0]).toMatchObject({ awning: shop.color, height: 18 });
    expect(p.signs[0]).toMatchObject({ id: 'a', z: 18 });
  });

  it('건물 데이터가 없으면 가게 자리에 작은 건물을 세운다', () => {
    const p = planCity(empty, [shop], local, 300, 200);
    expect(p.buildings).toHaveLength(1);
    expect(inside(p.buildings[0]!.ring, toLocal(local, at))).toBe(true);
  });

  it('멀리 있는 가게는 놓지 않고, 나무는 도로 위에 심지 않는다', () => {
    const far = { ...shop, lng: 127.1 };
    const road = { cls: 'minor', bridge: false, line: [{ x: -250, y: 0 }, { x: 250, y: 0 }] };
    const park = { ring: rect({ x: 0, y: 0 }, 0, 400, 100), holes: [], wood: true, seed: 3 };
    const p = planCity({ ...empty, roads: [road], greens: [park] }, [far], local, 300, 200);
    expect(p.signs).toHaveLength(0);
    const trees = [...p.roundTrees, ...p.tallTrees].filter((t) => Math.abs(t.x) < 245); // 도로가 있는 구간
    expect(trees.length).toBeGreaterThan(50);
    expect(trees.every((t) => Math.abs(t.y) > 3.5)).toBe(true);
  });
});
