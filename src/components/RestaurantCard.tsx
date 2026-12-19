import { kakaoDirectionsLink, kakaoSearchLink, youtubeLink } from '../lib/filters.ts';
import type { Restaurant } from '../types.ts';
import { ShareButton } from './ShareButton.tsx';

type Props = { restaurant: Restaurant; onClose: () => void };

const formatDate = (iso: string) => iso.slice(0, 10).replaceAll('-', '.');

export function RestaurantCard({ restaurant: r, onClose }: Props) {
  return (
    <article className="card" aria-label={r.name}>
      <header className="card-head">
        <div>
          <h2>{r.name}</h2>
          <p className="card-meta">
            {r.category} · {r.address}
          </p>
        </div>
        <button type="button" className="close" aria-label="닫기" onClick={onClose}>
          ×
        </button>
      </header>

      <ul className="appearances">
        {r.appearances.map((a) => (
          <li key={a.url}>
            <a href={a.source === 'youtube' ? youtubeLink(a) : a.url} target="_blank" rel="noreferrer">
              <span className="badge">{a.source === 'youtube' ? '영상' : '인스타'}</span>
              <span className="appearance-title">{a.title}</span>
              <span className="appearance-date">{formatDate(a.publishedAt)}</span>
            </a>
          </li>
        ))}
      </ul>

      <div className="card-actions">
        <a href={kakaoSearchLink(r)} target="_blank" rel="noreferrer">
          카카오맵에서 찾기
        </a>
        <ShareButton restaurant={r} />
        <a href={kakaoDirectionsLink(r)} target="_blank" rel="noreferrer" className="primary">
          길찾기
        </a>
      </div>
    </article>
  );
}
