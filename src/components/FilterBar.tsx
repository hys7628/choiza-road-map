import { categoryOptions, EMPTY_FILTERS, sidoOptions, sigunguOptions, type Filters } from '../lib/filters.ts';
import type { Restaurant } from '../types.ts';

type Props = {
  all: Restaurant[];
  filters: Filters;
  onChange: (f: Filters) => void;
};

export function FilterBar({ all, filters, onChange }: Props) {
  const sidos = sidoOptions(all);
  const sigungus = sigunguOptions(all, filters.sido);
  const categories = categoryOptions(all, filters);
  const active = filters.sido !== '' || filters.categories.length > 0;

  const toggleCategory = (value: Filters['categories'][number]) =>
    onChange({
      ...filters,
      categories: filters.categories.includes(value)
        ? filters.categories.filter((c) => c !== value)
        : [...filters.categories, value],
    });

  return (
    <div className="filters">
      <div className="filter-row">
        <select
          aria-label="시·도"
          value={filters.sido}
          onChange={(e) => onChange({ ...filters, sido: e.target.value, sigungu: '' })}
        >
          <option value="">전국</option>
          {sidos.map((o) => (
            <option key={o.value} value={o.value}>
              {o.value} ({o.count})
            </option>
          ))}
        </select>
        <select
          aria-label="시·군·구"
          value={filters.sigungu}
          disabled={!filters.sido}
          onChange={(e) => onChange({ ...filters, sigungu: e.target.value })}
        >
          <option value="">전체</option>
          {sigungus.map((o) => (
            <option key={o.value} value={o.value}>
              {o.value} ({o.count})
            </option>
          ))}
        </select>
        {active && (
          <button type="button" className="reset" onClick={() => onChange(EMPTY_FILTERS)}>
            초기화
          </button>
        )}
      </div>
      {categories.length > 0 && (
        <div className="chips" role="group" aria-label="음식 종류">
          {categories.map((o) => (
            <button
              key={o.value}
              type="button"
              className="chip"
              aria-pressed={filters.categories.includes(o.value)}
              onClick={() => toggleCategory(o.value)}
            >
              {o.value} <span className="chip-count">{o.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
