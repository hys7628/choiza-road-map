import { describe, expect, it } from 'vitest';
import { alongLine, cleanRing, distanceToRing, Grid, inset, inside, localAt, rect, seeded, signedArea, tilesAround, toLocal, toyHeight } from './geo.ts';

const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];

describe('좌표 변환', () => {
  const seoul = localAt({ lng: 126.978, lat: 37.5665 });
  it('동쪽은 +x, 북쪽은 +y이고 단위는 미터', () => {
    const p = toLocal(seoul, { lng: 126.979, lat: 37.5675 });
    expect(p.x).toBeCloseTo(88.2, 0);
    expect(p.y).toBeCloseTo(111.3, 0);
  });
  it('반경에 걸치는 타일만 고른다', () => {
    const t = tilesAround(seoul, 760, 14);
    expect(t).toContainEqual({ x: 13970, y: 6344 });
    expect(t.length).toBeLessThanOrEqual(4);
  });
});

describe('다각형', () => {
  it('닫는 점을 지우고 반시계 방향으로 맞춘다', () => {
    const r = cleanRing([...square, square[0]!].reverse());
    expect(r).toHaveLength(4);
    expect(signedArea(r)).toBe(100);
  });
  it('안팎과 거리를 구한다', () => {
    expect(inside(square, { x: 5, y: 5 })).toBe(true);
    expect(distanceToRing(square, { x: 13, y: 5 })).toBeCloseTo(3);
  });
  it('안쪽으로 줄이고, 줄일 수 없으면 null', () => {
    expect(signedArea(inset(square, 1)!)).toBeCloseTo(64);
    expect(inset(square, 8)).toBeNull();
  });
});

describe('배치', () => {
  it('같은 씨앗이면 같은 난수', () => {
    const [a, b] = [seeded(7), seeded(7)];
    expect([a(), a()]).toEqual([b(), b()]);
  });
  it('꺾인 선도 일정한 간격으로 나눈다', () => {
    const p = alongLine([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 5, 0);
    expect(p.map((q) => [q.x, q.y])).toEqual([[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]]);
  });
  it('차 있는 자리에는 놓을 수 없다', () => {
    const g = new Grid(50);
    expect(g.free({ x: 0, y: 0 }, 0.5, 8, 8)).toBe(true);
    g.fill([rect({ x: 5, y: 0 }, 0, 6, 6)], 3);
    expect(g.free({ x: 0, y: 0 }, 0.5, 8, 8)).toBe(false);
    expect(g.free({ x: 49, y: 0 }, 0, 8, 8)).toBe(false); // 바깥
  });
  it('높은 건물은 눌러서 가게를 가리지 않게 한다', () => {
    expect(toyHeight(9)).toBe(9);
    expect(toyHeight(250)).toBe(34);
  });
});
