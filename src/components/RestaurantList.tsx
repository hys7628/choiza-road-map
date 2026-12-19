import { useEffect, useRef } from 'react';
import type { Restaurant } from '../types.ts';

type Props = {
  restaurants: Restaurant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  emptyMessage: string;
};

export function RestaurantList({ restaurants, selectedId, onSelect, emptyMessage }: Props) {
  const selectedRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selectedId]);

  if (restaurants.length === 0) return <p className="empty">{emptyMessage}</p>;

  return (
    <ul className="list">
      {restaurants.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            ref={r.id === selectedId ? selectedRef : undefined}
            className="list-item"
            aria-current={r.id === selectedId}
            onClick={() => onSelect(r.id)}
          >
            <span className="list-name">{r.name}</span>
            <span className="list-meta">
              {r.category} · {r.sido} {r.sigungu !== r.sido ? r.sigungu : ''}
              {r.appearances.length > 1 && ` · ${r.appearances.length}회 등장`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
