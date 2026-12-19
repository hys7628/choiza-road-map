import type { StyleSpecification, LineLayerSpecification, ExpressionSpecification } from 'maplibre-gl';
import { CITY, TOY_ZOOM } from './theme.ts';

/** 실제 폭(m)으로 그리되, 멀리서도 보이게 최소 굵기를 둔다 */
const meters = (m: number, min: number): ExpressionSpecification => {
  const px = (z: number) => (m * 2 ** z) / 62225;
  return ['interpolate', ['exponential', 2], ['zoom'], 12, Math.max(min, px(12)), 14, Math.max(min, px(14)), 16, px(16), 21, px(21)];
};

/** 도로 종류별 폭(m). scene.ts의 배치 계산과 같은 값을 쓴다 */
export const ROAD_WIDTH: Record<string, number> = {
  motorway: 22,
  trunk: 20,
  primary: 19,
  secondary: 15,
  tertiary: 11,
  minor: 7,
  service: 4.5,
};

const road = (cls: string, part: 'edge' | 'fill'): LineLayerSpecification => {
  const w = ROAD_WIDTH[cls]!;
  const big = w >= 15;
  return {
    id: `road-${cls}-${part}`,
    type: 'line',
    source: 'osm',
    'source-layer': 'transportation',
    minzoom: big ? 6 : w >= 11 ? 10 : w >= 7 ? 12.5 : 14,
    filter: ['all', ['==', ['get', 'class'], cls], ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': part === 'edge' ? CITY.roadEdge : ['interpolate', ['linear'], ['zoom'], 11, '#ffffff', 14, CITY.road],
      'line-width': part === 'edge' ? meters(w + 4, big ? 2 : 1) : meters(w, big ? 1.4 : 0.7),
      'line-opacity': part === 'edge' ? ['interpolate', ['linear'], ['zoom'], 12, 0, 14, 1] : 1,
    },
  };
};

/** 멀리서는 연두색 땅, 가까이서는 도시면 밝은 보도, 시골이면 풀밭 */
export const groundColor = (urban: boolean): ExpressionSpecification => [
  'interpolate', ['linear'], ['zoom'], 9, '#cfe37c', 12, '#dfe6c4', 14, CITY.ground, 15, CITY.ground, TOY_ZOOM, urban ? CITY.ground : CITY.grass,
];

const CLASSES = ['service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
const name: ExpressionSpecification = ['coalesce', ['get', 'name:ko'], ['get', 'name']];
const label = { 'text-color': '#4d5560', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 };

export const dioramaStyle: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  light: { anchor: 'map', position: [1.3, 225, 40], intensity: 0.35, color: '#fffaf0' },
  layers: [
    {
      id: 'ground',
      type: 'background',
      paint: { 'background-color': groundColor(true) },
    },
    {
      id: 'landuse',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landuse',
      minzoom: 11,
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'retail', 'school', 'hospital', 'university']]],
      paint: { 'fill-color': CITY.block },
    },
    {
      id: 'landcover',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'farmland', 'wetland']]],
      paint: {
        'fill-color': ['match', ['get', 'class'], 'wood', '#9fca35', 'farmland', '#d3e48a', CITY.grass],
        'fill-antialias': false,
      },
    },
    {
      id: 'landcover-sand',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'sand'],
      paint: { 'fill-color': '#f4e3b2' },
    },
    { id: 'park', type: 'fill', source: 'osm', 'source-layer': 'park', minzoom: 10, paint: { 'fill-color': CITY.park } },
    {
      id: 'pitch',
      type: 'fill',
      source: 'osm',
      'source-layer': 'landuse',
      minzoom: 14,
      filter: ['in', ['get', 'class'], ['literal', ['pitch', 'playground', 'stadium']]],
      paint: { 'fill-color': '#ee8a4a' },
    },
    { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': CITY.water } },
    {
      id: 'waterway',
      type: 'line',
      source: 'osm',
      'source-layer': 'waterway',
      minzoom: 11,
      paint: { 'line-color': CITY.water, 'line-width': meters(5, 0.8) },
    },
    {
      id: 'border',
      type: 'line',
      source: 'osm',
      'source-layer': 'boundary',
      filter: ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': '#ffffff', 'line-width': 1.2, 'line-opacity': 0.8 },
      maxzoom: 12,
    },
    {
      id: 'path',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 14.5,
      filter: ['==', ['get', 'class'], 'path'],
      paint: { 'line-color': '#f3f1ec', 'line-width': meters(2.2, 0.6) },
    },
    ...CLASSES.map((c) => road(c, 'edge')),
    ...CLASSES.map((c) => road(c, 'fill')),
    {
      id: 'road-dash',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 15.2,
      filter: [
        'all',
        ['in', ['get', 'class'], ['literal', ['tertiary', 'secondary', 'primary', 'trunk', 'motorway']]],
        ['!=', ['get', 'brunnel'], 'tunnel'],
      ],
      paint: { 'line-color': '#ffffff', 'line-width': meters(0.6, 0.6), 'line-dasharray': [7, 7] },
    },
    {
      id: 'rail',
      type: 'line',
      source: 'osm',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['all', ['in', ['get', 'class'], ['literal', ['rail', 'transit']]], ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': '#8a8076', 'line-width': meters(3, 0.8), 'line-dasharray': [0.5, 0.4] },
    },
    {
      id: 'road-name',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'transportation_name',
      minzoom: 14.5,
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'minor']]],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 18, 14],
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': '#77777c', 'text-halo-width': 1.2 },
    },
    {
      // 3D 소품이 나타나기 전 배율에서 건물 윤곽을 보여준다
      id: 'building-far',
      type: 'fill-extrusion',
      source: 'osm',
      'source-layer': 'building',
      minzoom: 14,
      maxzoom: TOY_ZOOM,
      paint: {
        'fill-extrusion-color': '#f6f3ee',
        'fill-extrusion-height': ['min', 34, ['get', 'render_height']],
        'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 14.6, 1],
      },
    },
    {
      id: 'place',
      type: 'symbol',
      source: 'osm',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'quarter', 'neighbourhood', 'island']]],
      maxzoom: TOY_ZOOM,
      layout: {
        'text-field': name,
        'text-font': ['Noto Sans Bold'],
        'text-size': ['match', ['get', 'class'], 'city', 14, 'town', 12, 11],
        'text-padding': 8,
      },
      paint: label,
    },
  ],
};
