import { useEffect, useRef, useState } from 'react';
import { loadKakaoMaps, type Clusterer, type KakaoMap, type KakaoMaps, type Marker } from '../lib/kakao.ts';
import type { Restaurant } from '../types.ts';

const APP_KEY = import.meta.env.VITE_KAKAO_JS_KEY as string | undefined;
const SEOUL = { lat: 37.5665, lng: 126.978 };

type Props = {
  restaurants: Restaurant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function MapView({ restaurants, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [sdk, setSdk] = useState<{ maps: KakaoMaps; map: KakaoMap; clusterer: Clusterer } | null>(null);
  const [error, setError] = useState<string | null>(APP_KEY ? null : 'VITE_KAKAO_JS_KEY가 없어 지도를 표시하지 않습니다.');
  const markersRef = useRef(new Map<string, Marker>());
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // SDK 로딩 + 지도 생성 (한 번)
  useEffect(() => {
    if (!APP_KEY || !containerRef.current) return;
    let cancelled = false;
    loadKakaoMaps(APP_KEY)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        const map = new maps.Map(containerRef.current, {
          center: new maps.LatLng(SEOUL.lat, SEOUL.lng),
          level: 8,
        });
        const clusterer = new maps.MarkerClusterer({ map, averageCenter: true, minLevel: 6, gridSize: 50 });
        setSdk({ maps, map, clusterer });
      })
      .catch((e: Error) => setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  // 필터 결과가 바뀌면 마커를 다시 그리고 전체가 보이게 맞춘다
  useEffect(() => {
    if (!sdk) return;
    const { maps, map, clusterer } = sdk;
    clusterer.clear();
    markersRef.current.clear();
    if (restaurants.length === 0) return;

    const bounds = new maps.LatLngBounds();
    const markers = restaurants.map((r) => {
      const position = new maps.LatLng(r.lat, r.lng);
      bounds.extend(position);
      const marker = new maps.Marker({ position, title: r.name });
      maps.event.addListener(marker, 'click', () => onSelectRef.current(r.id));
      markersRef.current.set(r.id, marker);
      return marker;
    });
    clusterer.addMarkers(markers);
    map.setBounds(bounds, 40);
  }, [sdk, restaurants]);

  // 선택한 가게로 이동
  useEffect(() => {
    if (!sdk || !selectedId) return;
    const r = restaurants.find((x) => x.id === selectedId);
    if (!r) return;
    if (sdk.map.getLevel() > 4) sdk.map.setLevel(4);
    sdk.map.panTo(new sdk.maps.LatLng(r.lat, r.lng));
  }, [sdk, selectedId, restaurants]);

  return (
    <div className="map">
      <div ref={containerRef} className="map-canvas" />
      {error && <div className="map-notice">{error}</div>}
    </div>
  );
}
