import { describe, expect, it } from 'vitest';
import { splitPolygons } from './tiles.ts';

// 타일 좌표(y가 아래): 바깥 고리는 화면에서 시계 방향
const outer = (x: number) => [{ x, y: 0 }, { x: x + 10, y: 0 }, { x: x + 10, y: 10 }, { x, y: 10 }];
const hole = (x: number) => [{ x: x + 2, y: 2 }, { x: x + 2, y: 4 }, { x: x + 4, y: 4 }, { x: x + 4, y: 2 }];

describe('splitPolygons', () => {
  it('한 피처로 묶인 건물 여러 동을 따로 나눈다', () => {
    expect(splitPolygons([outer(0), outer(20), outer(40)])).toEqual([[outer(0)], [outer(20)], [outer(40)]]);
  });
  it('구멍은 바로 앞 건물에 붙인다', () => {
    expect(splitPolygons([outer(0), outer(20), hole(20)])).toEqual([[outer(0)], [outer(20), hole(20)]]);
  });
});
