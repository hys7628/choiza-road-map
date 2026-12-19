import { describe, expect, it } from 'vitest';
import type { Restaurant } from '../types.ts';
import { kakaoSearchLink } from './filters.ts';

const query = (sido: string, sigungu: string, name: string) =>
  decodeURIComponent(kakaoSearchLink({ sido, sigungu, name } as Restaurant).split('/link/search/')[1]!);

describe('kakaoSearchLink', () => {
  it('같은 이름의 구가 여러 도시에 있어 시·도까지 넣는다', () => {
    expect(query('대전', '중구', '진로집')).toBe('대전 중구 진로집');
  });
  it('시·도와 시·군·구가 같으면 한 번만 쓴다', () => {
    expect(query('세종', '세종', '가게')).toBe('세종 가게');
  });
});
