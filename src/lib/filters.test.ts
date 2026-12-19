import { describe, expect, it } from 'vitest';
import type { Restaurant } from '../types.ts';
import { categoryOptions, filterRestaurants, sidoOptions, sigunguOptions, youtubeLink } from './filters.ts';

const r = (id: string, sido: string, sigungu: string, category: Restaurant['category']): Restaurant => ({
  id,
  name: id,
  category,
  bizType: '',
  sido,
  sigungu,
  address: '',
  lat: 37,
  lng: 127,
  license: { service: 'general', orgCode: '', name: id, roadAddress: '' },
  appearances: [],
});

const list = [r('a', '서울', '중구', '고기'), r('b', '서울', '마포구', '일식'), r('c', '부산', '해운대구', '고기')];

describe('filters', () => {
  it('지역과 음식 종류로 거른다', () => {
    expect(filterRestaurants(list, { sido: '서울', sigungu: '', categories: [] }).map((x) => x.id)).toEqual(['a', 'b']);
    expect(filterRestaurants(list, { sido: '', sigungu: '', categories: ['고기'] }).map((x) => x.id)).toEqual(['a', 'c']);
    expect(filterRestaurants(list, { sido: '서울', sigungu: '중구', categories: ['일식'] })).toEqual([]);
  });

  it('선택지는 개수 많은 순', () => {
    expect(sidoOptions(list)).toEqual([{ value: '서울', count: 2 }, { value: '부산', count: 1 }]);
    expect(sigunguOptions(list, '서울').map((o) => o.value)).toEqual(['마포구', '중구']);
    expect(sigunguOptions(list, '')).toEqual([]);
  });

  it('음식 종류 개수는 지역 필터를 따른다', () => {
    expect(categoryOptions(list, { sido: '부산', sigungu: '', categories: [] })).toEqual([{ value: '고기', count: 1 }]);
  });

  it('유튜브 링크에 등장 시점을 붙인다', () => {
    const a = { source: 'youtube' as const, url: 'u', videoId: 'v1', title: '', publishedAt: '' };
    expect(youtubeLink({ ...a, timestampSec: 90 })).toBe('https://youtu.be/v1?t=90');
    expect(youtubeLink(a)).toBe('https://youtu.be/v1');
  });
});
