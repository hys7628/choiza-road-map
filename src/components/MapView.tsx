import { AttributionControl, LngLatBounds, Map as MapLibreMap, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { renderIcons } from '../lib/diorama/icons.ts';
import { DioramaLayer } from '../lib/diorama/layer.ts';
import { dioramaStyle } from '../lib/diorama/style.ts';
import { categoryColor, TOY_ZOOM } from '../lib/diorama/theme.ts';
import type { Restaurant } from '../types.ts';

setWorkerUrl(workerUrl);

type Props = {
  restaurants: Restaurant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

const shopData = (restaurants: Restaurant[]) => ({
  type: 'FeatureCollection' as const,
  features: restaurants.map((r) => ({
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: [r.lng, r.lat] },
    properties: { id: r.id, name: r.name, category: r.category },
  })),
});

/** 실제 도로·건물 위에 장난감 도시를 얹은 지도. 확대하면 3D 거리, 축소하면 미니어처 아이콘 */
export function MapView({ restaurants, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<{ map: MapLibreMap; layer: DioramaLayer } | null>(null);
  const [near, setNear] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // 지도 생성 (한 번)
  useEffect(() => {
    if (!containerRef.current || !labelsRef.current) return;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: dioramaStyle,
        center: [127.6, 36.2],
        zoom: 6,
        minZoom: 4.5,
        maxZoom: 19,
        maxPitch: 60,
        maxBounds: [
          [118, 30],
          [137, 42],
        ],
        canvasContextAttributes: { antialias: true },
        attributionControl: false,
      });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 지도 생성 실패는 여기서만 알 수 있다
      setError('이 브라우저에서는 3D 지도를 표시할 수 없습니다 (WebGL 필요).');
      return;
    }
    const layer = new DioramaLayer(labelsRef.current, (id) => onSelectRef.current(id), setError);
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new AttributionControl({ compact: true }), 'top-left');
    map.on('zoom', () => setNear(map.getZoom() >= TOY_ZOOM));

    map.on('load', () => {
      for (const [name, image] of renderIcons()) map.addImage(name, image, { pixelRatio: 2 });
      map.addLayer(layer, 'place');
      map.addSource('shops', { type: 'geojson', data: shopData([]), cluster: true, clusterRadius: 46, clusterMaxZoom: 13 });
      map.addLayer({
        id: 'shops',
        type: 'symbol',
        source: 'shops',
        maxzoom: TOY_ZOOM,
        filter: ['!', ['has', 'point_count']],
        layout: {
          'icon-image': ['concat', 'shop-', ['get', 'category']],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 6, 0.55, 14, 0.85],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'text-field': ['step', ['zoom'], '', 11, ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': '#1d1d1f', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      });
      map.addLayer({
        id: 'clusters',
        type: 'symbol',
        source: 'shops',
        maxzoom: TOY_ZOOM,
        filter: ['has', 'point_count'],
        layout: {
          'icon-image': 'cluster',
          'icon-size': ['interpolate', ['linear'], ['get', 'point_count'], 2, 0.6, 100, 1],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 15,
          'text-offset': [0, -0.2],
          'text-anchor': 'top',
          'text-allow-overlap': true,
        },
        paint: { 'text-color': '#b9381f', 'text-halo-color': '#ffffff', 'text-halo-width': 2.5 },
      });
      map.on('click', 'shops', (e) => {
        const id = e.features?.[0]?.properties['id'] as string | undefined;
        if (id) onSelectRef.current(id);
      });
      map.on('click', 'clusters', (e) => {
        const f = e.features?.[0];
        if (!f || f.geometry.type !== 'Point') return;
        const center = f.geometry.coordinates as [number, number];
        void (map.getSource('shops') as GeoJSONSource)
          .getClusterExpansionZoom(f.properties['cluster_id'] as number)
          .then((zoom) => map.easeTo({ center, zoom: zoom + 0.5 }));
      });
      for (const id of ['shops', 'clusters']) {
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = ''));
      }
      setView({ map, layer });
    });
    return () => {
      setView(null);
      map.remove();
    };
  }, []);

  // 필터 결과가 바뀌면 가게를 다시 놓고 전체가 보이게 맞춘다
  useEffect(() => {
    if (!view) return;
    const { map, layer } = view;
    (map.getSource('shops') as GeoJSONSource).setData(shopData(restaurants));
    layer.setShops(restaurants.map((r) => ({ id: r.id, name: r.name, lng: r.lng, lat: r.lat, color: categoryColor(r.category) })));
    if (restaurants.length === 0) return;
    const bounds = new LngLatBounds();
    for (const r of restaurants) bounds.extend([r.lng, r.lat]);
    map.fitBounds(bounds, { padding: { top: 70, bottom: 30, left: 40, right: 40 }, maxZoom: 15, pitch: 0, bearing: 0 });
  }, [view, restaurants]);

  // 선택한 가게의 거리로 내려간다
  useEffect(() => {
    if (!view) return;
    view.layer.setSelected(selectedId);
    const r = restaurants.find((x) => x.id === selectedId);
    if (!r) return;
    const h = view.map.getContainer().clientHeight;
    const narrow = view.map.getContainer().clientWidth < 700;
    view.map.flyTo({
      center: [r.lng, r.lat],
      zoom: Math.max(18, view.map.getZoom()),
      pitch: 52,
      bearing: -28,
      padding: { top: 0, left: 0, right: 0, bottom: narrow ? h * 0.42 : 0 }, // 휴대폰은 아래쪽을 카드가 가린다
      maxDuration: 3500,
    });
  }, [view, selectedId, restaurants]);

  return (
    <div className="map">
      <div ref={containerRef} className="map-canvas" />
      {near && <div className="tilt-shift" aria-hidden="true" />}
      <div ref={labelsRef} className="shop-labels" />
      {error && <div className="map-notice">{error}</div>}
    </div>
  );
}
