import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LicensePlace, Restaurant, ReviewItem } from '../src/types.ts';
import { checkStatus, decide, isDue, mergeStatusReviews, tooManyClosed } from './check-status.ts';
import { searchLicenses } from './lib/license.ts';

vi.mock('./lib/license.ts', async (original) => ({
  ...(await original<typeof import('./lib/license.ts')>()),
  searchLicenses: vi.fn(),
}));
const search = vi.mocked(searchLicenses);

const ROAD = '서울특별시 중구 테스트로 1 (신당동)';
const record = (id: string, over: Partial<LicensePlace> = {}): LicensePlace => ({
  id,
  service: 'general',
  orgCode: '3010000',
  name: id,
  bizType: '한식',
  status: '영업/정상',
  roadAddress: ROAD,
  lotAddress: '',
  ...over,
});
const restaurant = (id: string, lastCheckedAt?: string): Restaurant => ({
  id,
  name: id,
  category: '한식',
  bizType: '한식',
  sido: '서울',
  sigungu: '중구',
  address: ROAD,
  lat: 37,
  lng: 127,
  license: { service: 'general', orgCode: '3010000', name: id, roadAddress: ROAD },
  appearances: [],
  ...(lastCheckedAt && { lastCheckedAt }),
});

describe('decide', () => {
  const r = restaurant('가게');
  const closed = record('가게', { status: '폐업', closedOn: '2026-11-01' });

  it('대장이 폐업이면 폐업, 영업·휴업이면 유지', () => {
    expect(decide(r, [closed])).toMatchObject({ verdict: 'closed', record: { closedOn: '2026-11-01' } });
    expect(decide(r, [record('가게')]).verdict).toBe('open');
    expect(decide(r, [record('가게', { status: '휴업' })]).verdict).toBe('open');
  });

  it('대장에 없거나 취소·말소 상태면 지우지 않고 검토', () => {
    expect(decide(r, []).verdict).toBe('suspect');
    expect(decide(r, [record('가게', { status: '취소/말소/만료/정지/중지' })]).verdict).toBe('suspect');
  });

  it('폐업했어도 같은 자리·같은 이름의 새 인허가가 영업 중이면 검토', () => {
    expect(decide(r, [closed, record('새번호', { name: '가게' })]).verdict).toBe('suspect');
    expect(decide(r, [closed, record('새번호', { name: '다른집' })]).verdict).toBe('closed');
    expect(decide(r, [closed, record('새번호', { name: '가게', roadAddress: '서울특별시 중구 테스트로 99' })]).verdict).toBe('closed');
  });
});

describe('tooManyClosed', () => {
  it('10%를 넘으면 중단, 1곳은 예외', () => {
    expect(tooManyClosed(1, 3)).toBe(false);
    expect(tooManyClosed(10, 100)).toBe(false);
    expect(tooManyClosed(11, 100)).toBe(true);
    expect(tooManyClosed(2, 5)).toBe(true);
  });
});

describe('isDue (90일 주기)', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  it('점검한 적 없으면 대상', () => {
    expect(isDue({}, now)).toBe(true);
    expect(isDue({ lastCheckedAt: '이상한값' }, now)).toBe(true);
  });
  it('90일이 안 지났으면 건너뛰고, 지났으면 대상', () => {
    expect(isDue({ lastCheckedAt: '2026-10-01T00:00:00Z' }, now)).toBe(false);
    expect(isDue({ lastCheckedAt: '2026-09-20T00:00:00Z' }, now)).toBe(true);
  });
});

describe('mergeStatusReviews', () => {
  it('이번에 점검하지 않은 가게의 영업 검토는 남긴다', () => {
    const prev: ReviewItem[] = [
      { kind: 'status', key: 'a', reason: '이전' },
      { kind: 'status', key: 'b', reason: '이전' },
      { kind: 'geocode', key: 'c', reason: '다른 종류' },
    ];
    const fresh: ReviewItem[] = [{ kind: 'status', key: 'b', reason: '새로' }];
    expect(mergeStatusReviews(prev, fresh, new Set(['b']))).toEqual([
      { kind: 'status', key: 'a', reason: '이전' },
      { kind: 'status', key: 'b', reason: '새로' },
    ]);
  });
});

describe('checkStatus', () => {
  const now = new Date('2026-12-19T00:00:00Z');
  beforeEach(() => {
    search.mockReset();
  });

  it('주기가 지난 가게만 점검하고, 나머지는 그대로 순서도 유지', async () => {
    search.mockImplementation(async (_s, q) => ({ places: [record(q.name!)], truncated: false }));
    const restaurants = [
      restaurant('최근집', '2026-12-01T00:00:00Z'),
      restaurant('오래된집', '2026-01-01T00:00:00Z'),
      restaurant('새집'),
    ];
    const result = await checkStatus(restaurants, now);
    expect([...result.checkedIds]).toEqual(['오래된집', '새집']);
    expect(result.open.map((r) => r.id)).toEqual(['최근집', '오래된집', '새집']);
    expect(result.open[0]).toBe(restaurants[0]);
    expect(result.open[1]?.lastCheckedAt).toBe(now.toISOString());
  });

  it('폐업이면 빼서 근거와 함께 돌려준다', async () => {
    search.mockResolvedValue({ places: [record('가게', { status: '폐업', closedOn: '2026-11-01' })], truncated: false });
    const result = await checkStatus([restaurant('가게')], now);
    expect(result.open).toEqual([]);
    expect(result.closed[0]).toMatchObject({ id: '가게', evidence: { status: '폐업', closedOn: '2026-11-01' } });
  });

  it('상호가 바뀌어 이름으로 안 나오면 주소로 다시 찾는다', async () => {
    search.mockImplementation(async (_s, q) => ({ places: q.road ? [record('가게', { name: '바뀐상호' })] : [], truncated: false }));
    const result = await checkStatus([restaurant('가게')], now);
    expect(search).toHaveBeenLastCalledWith('general', { road: '테스트로 1', orgCode: '3010000' });
    expect(result.reviews).toEqual([]);
    expect(result.open).toHaveLength(1);
  });

  it('조회 실패는 폐업으로 보지 않고 점검 시각도 남기지 않는다', async () => {
    search.mockRejectedValue(new Error('한도 초과'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await checkStatus([restaurant('가게')], now);
    warn.mockRestore();
    expect(result).toMatchObject({ unknown: 1, closed: [], reviews: [] });
    expect(result.open[0]).not.toHaveProperty('lastCheckedAt');
    expect(result.checkedIds.size).toBe(0);
  });
});
