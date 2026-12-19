import { useEffect, useRef } from 'react';
import { kakaoSearchLink } from '../lib/filters.ts';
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
        <li key={r.id} className="list-row" data-selected={r.id === selectedId}>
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
          <a
            className="list-detail"
            href={kakaoSearchLink(r)}
            target="_blank"
            rel="noreferrer"
            aria-label={`${r.name} 카카오맵에서 자세히 보기`}
          >
            자세히 보기
          </a>
        </li>
      ))}
    </ul>
  );
}
