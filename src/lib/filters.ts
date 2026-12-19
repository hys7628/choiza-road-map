import { CATEGORIES, type Appearance, type Category, type Restaurant } from '../types.ts';

export type Filters = {
  sido: string; // '' = 전체
  sigungu: string; // '' = 전체
  categories: Category[]; // 비어 있으면 전체
};

export const EMPTY_FILTERS: Filters = { sido: '', sigungu: '', categories: [] };

export function filterRestaurants(list: Restaurant[], f: Filters): Restaurant[] {
  return list.filter(
    (r) =>
      (!f.sido || r.sido === f.sido) &&
      (!f.sigungu || r.sigungu === f.sigungu) &&
      (f.categories.length === 0 || f.categories.includes(r.category)),
  );
}

type Option = { value: string; count: number };

function countBy(list: Restaurant[], key: (r: Restaurant) => string): Option[] {
  const counts = new Map<string, number>();
  for (const r of list) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'ko'));
}

export const sidoOptions = (list: Restaurant[]) => countBy(list, (r) => r.sido);

export const sigunguOptions = (list: Restaurant[], sido: string) =>
  sido ? countBy(list.filter((r) => r.sido === sido), (r) => r.sigungu) : [];

/** 지역 필터만 적용한 상태에서 음식 종류별 개수. 0인 종류는 뺀다 */
export function categoryOptions(list: Restaurant[], f: Filters): { value: Category; count: number }[] {
  const inRegion = filterRestaurants(list, { ...f, categories: [] });
  return CATEGORIES.map((value) => ({
    value,
    count: inRegion.filter((r) => r.category === value).length,
  })).filter((o) => o.count > 0);
}

export function youtubeLink(a: Appearance): string {
  if (!a.videoId) return a.url;
  return `https://youtu.be/${a.videoId}${a.timestampSec ? `?t=${a.timestampSec}` : ''}`;
}

/** 카카오 장소 ID는 쓰지 않으므로 "시·도 시·군·구 상호" 검색 화면을 연다. 중구처럼 여러 도시에 있는 구가 많아 시·도까지 넣는다 */
export const kakaoSearchLink = (r: Restaurant) =>
  `https://map.kakao.com/link/search/${encodeURIComponent([...new Set([r.sido, r.sigungu]), r.name].join(' '))}`;

export const kakaoDirectionsLink = (r: Restaurant) =>
  `https://map.kakao.com/link/to/${encodeURIComponent(r.name)},${r.lat},${r.lng}`;
