import type { Category } from '../../types.ts';

/** 음식 종류별 간판·차양 색 */
export const CATEGORY_COLOR: Record<string, string> = {
  고기: '#e4472f',
  '국밥·탕': '#f08a24',
  한식: '#6d4fd0',
  면: '#f2b705',
  일식: '#1f8fd6',
  중식: '#c2263f',
  양식: '#12967a',
  해산물: '#1aa6b8',
  분식: '#f2648c',
  술집: '#8a5a3c',
  '카페·디저트': '#c062c9',
  기타: '#5d6b7a',
} satisfies Partial<Record<Category, string>>;

export const categoryColor = (c: string) => CATEGORY_COLOR[c] ?? CATEGORY_COLOR['기타']!;

export const CITY = {
  ground: '#e9e7e2',
  block: '#efede8',
  road: '#a3a3a8',
  roadEdge: '#f7f6f3',
  park: '#b5d63d',
  grass: '#c3de57',
  lawn: '#a3c444', // 햇빛을 받아 밝아지므로 바탕 지도의 풀색보다 어둡게
  water: '#8fd0ee',
  walls: ['#fbfaf7', '#f6f4ef', '#fbfaf7', '#d8cbb8', '#c9bba6', '#ececec', '#e9dfd0'],
  awnings: ['#f5a51d', '#7b55c7', '#ef5a34', '#17a88a', '#2f8fdd'],
  cars: ['#e23b3b', '#f6c21c', '#2d8fdc', '#ffffff', '#f2762e', '#3c3f46'],
  clothes: ['#f2b705', '#2d8fdc', '#e4472f', '#d94f9b', '#17a88a', '#ffffff', '#f2762e'],
};

/** 이 배율부터 장난감 도시(3D 소품)를 보여준다 */
export const TOY_ZOOM = 15.6;
