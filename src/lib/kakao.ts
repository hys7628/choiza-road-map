// 카카오맵 JavaScript SDK 로더와, 이 앱에서 쓰는 부분만의 타입.
// https://apis.map.kakao.com/web/documentation/

export type LatLng = { getLat(): number; getLng(): number };
export type LatLngBounds = { extend(latlng: LatLng): void };
export type KakaoMap = {
  setBounds(bounds: LatLngBounds, padding?: number): void;
  panTo(latlng: LatLng): void;
  setLevel(level: number, options?: { animate?: boolean }): void;
  getLevel(): number;
  relayout(): void;
};
export type Marker = { setMap(map: KakaoMap | null): void; setZIndex(z: number): void };
export type Clusterer = { addMarkers(markers: Marker[]): void; clear(): void };

export type KakaoMaps = {
  load(callback: () => void): void;
  LatLng: new (lat: number, lng: number) => LatLng;
  LatLngBounds: new () => LatLngBounds;
  Map: new (container: HTMLElement, options: { center: LatLng; level: number }) => KakaoMap;
  Marker: new (options: { position: LatLng; title?: string }) => Marker;
  MarkerClusterer: new (options: {
    map: KakaoMap;
    averageCenter?: boolean;
    minLevel?: number;
    gridSize?: number;
  }) => Clusterer;
  event: { addListener(target: unknown, type: string, handler: () => void): void };
};

declare global {
  interface Window {
    kakao?: { maps: KakaoMaps };
  }
}

let loading: Promise<KakaoMaps> | undefined;

/** SDK를 한 번만 불러온다. 키는 카카오 개발자 콘솔에서 배포 도메인으로 제한해 둘 것 */
export function loadKakaoMaps(appKey: string): Promise<KakaoMaps> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false&libraries=clusterer`;
    script.async = true;
    script.onload = () => {
      const maps = window.kakao?.maps;
      if (!maps) return reject(new Error('카카오맵 SDK를 불러오지 못했습니다'));
      maps.load(() => resolve(maps));
    };
    script.onerror = () => reject(new Error('카카오맵 SDK를 불러오지 못했습니다 (키·도메인 등록 확인)'));
    document.head.appendChild(script);
  });
  return loading;
}
