import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import restaurantsData from '../data/restaurants.json';
import { FilterBar } from './components/FilterBar.tsx';
import { RestaurantCard } from './components/RestaurantCard.tsx';
import { RestaurantList } from './components/RestaurantList.tsx';
import { EMPTY_FILTERS, filterRestaurants, type Filters } from './lib/filters.ts';
import { REPORT_URL, shopIdFromPath, shopPath, SITE_NAME } from './lib/share.ts';
import type { Restaurant } from './types.ts';

// 3D 지도는 용량이 커서 목록을 먼저 띄우고 따로 불러온다
const MapView = lazy(() => import('./components/MapView.tsx').then((m) => ({ default: m.MapView })));

const ALL = restaurantsData as Restaurant[];

// 공유 링크로 들어왔으면 그 가게를 연 채로 시작한다
const SHARED_ID = shopIdFromPath(window.location.pathname);
const SHARED = ALL.find((r) => r.id === SHARED_ID) ?? null;

export function App() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(SHARED?.id ?? null);

  const visible = useMemo(() => filterRestaurants(ALL, filters), [filters]);
  const selected = visible.find((r) => r.id === selectedId) ?? null;

  // 주소창의 주소를 그대로 복사해도 보고 있는 가게가 공유되게 한다
  useEffect(() => {
    window.history.replaceState(null, '', import.meta.env.BASE_URL + (selected ? shopPath(selected.id) : ''));
    document.title = selected ? `${selected.name} | ${SITE_NAME}` : SITE_NAME;
  }, [selected]);

  const changeFilters = (f: Filters) => {
    setFilters(f);
    setSelectedId(null);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="title">
          <h1>{SITE_NAME}</h1>
          <p className="count">
            {visible.length === ALL.length ? `${ALL.length}곳` : `${visible.length} / ${ALL.length}곳`}
          </p>
          <p className="notice">
            팬이 만든 비공식 지도 ·{' '}
            <a href={REPORT_URL} target="_blank" rel="noreferrer">
              폐업·오류 제보
            </a>
          </p>
        </header>
        <FilterBar all={ALL} filters={filters} onChange={changeFilters} />
        <RestaurantList
          restaurants={visible}
          selectedId={selectedId}
          onSelect={setSelectedId}
          emptyMessage={ALL.length === 0 ? '아직 수집된 맛집이 없습니다.' : '조건에 맞는 맛집이 없습니다.'}
        />
      </aside>
      <main className="map-area">
        <Suspense fallback={<div className="map map-canvas" />}>
          <MapView restaurants={visible} selectedId={selectedId} onSelect={setSelectedId} />
        </Suspense>
        {SHARED_ID && !SHARED && !selected && (
          <div className="map-notice" role="status">
            공유된 가게가 지금은 지도에 없어요. 폐업해서 빠졌을 수 있어요.
          </div>
        )}
        {selected && <RestaurantCard key={selected.id} restaurant={selected} onClose={() => setSelectedId(null)} />}
      </main>
    </div>
  );
}
