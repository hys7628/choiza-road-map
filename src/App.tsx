import { lazy, Suspense, useMemo, useState } from 'react';
import restaurantsData from '../data/restaurants.json';
import { FilterBar } from './components/FilterBar.tsx';
import { RestaurantCard } from './components/RestaurantCard.tsx';
import { RestaurantList } from './components/RestaurantList.tsx';
import { EMPTY_FILTERS, filterRestaurants, type Filters } from './lib/filters.ts';
import type { Restaurant } from './types.ts';

// 3D 지도는 용량이 커서 목록을 먼저 띄우고 따로 불러온다
const MapView = lazy(() => import('./components/MapView.tsx').then((m) => ({ default: m.MapView })));

const ALL = restaurantsData as Restaurant[];

export function App() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => filterRestaurants(ALL, filters), [filters]);
  const selected = visible.find((r) => r.id === selectedId) ?? null;

  const changeFilters = (f: Filters) => {
    setFilters(f);
    setSelectedId(null);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="title">
          <h1>최자로드 맛집 지도</h1>
          <p>
            {visible.length === ALL.length ? `${ALL.length}곳` : `${visible.length} / ${ALL.length}곳`}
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
        {selected && <RestaurantCard restaurant={selected} onClose={() => setSelectedId(null)} />}
      </main>
    </div>
  );
}
