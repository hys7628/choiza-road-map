// 영업 여부 점검. 가게마다 마지막 점검 후 90일이 지났을 때만 다시 본다 (파이프라인은 매일 돌지만 점검은 3개월에 한 번).
// 행정안전부 인허가 대장의 영업상태가 "폐업"일 때만 폐업으로 처리한다.
// 단독 실행: npm run check-status

import type { ClosedRestaurant, LicensePlace, Restaurant, ReviewItem } from '../src/types.ts';
import { isSameSpot } from './geocode.ts';
import { isMain } from './lib/env.ts';
import { mapLimit } from './lib/http.ts';
import { readData, writeData } from './lib/io.ts';
import { licenseState, searchLicenses } from './lib/license.ts';
import { matchName } from './lib/normalize.ts';

type Verdict =
  | { verdict: 'open' }
  | { verdict: 'closed'; record: LicensePlace }
  | { verdict: 'suspect'; reason: string };

/**
 * 폐업 판정. records는 같은 지자체에서 찾은 업소들.
 * 대장에서 사라졌거나, 폐업했지만 같은 자리·같은 이름의 새 인허가가 영업 중이면 지우지 않고 검토로 보낸다.
 */
export function decide(r: Pick<Restaurant, 'id' | 'license'>, records: LicensePlace[]): Verdict {
  const record = records.find((p) => p.id === r.id);
  if (!record) return { verdict: 'suspect', reason: '인허가 대장에서 찾지 못함' };
  const state = licenseState(record);
  if (state === 'open') return { verdict: 'open' };
  if (state === 'other') return { verdict: 'suspect', reason: `영업상태 "${record.status}"` };

  const successor = records.find(
    (p) =>
      p.id !== r.id &&
      licenseState(p) === 'open' &&
      matchName(p.name, r.license.name) === 'exact' &&
      isSameSpot(p, record),
  );
  return successor
    ? { verdict: 'suspect', reason: `폐업(${record.closedOn ?? '날짜 없음'})했지만 같은 자리에 새 인허가 ${successor.id}가 영업 중` }
    : { verdict: 'closed', record };
}

/** 한 번에 10% 넘게 폐업으로 나오면 API 이상으로 본다 (1곳은 예외) */
export function tooManyClosed(closedCount: number, total: number): boolean {
  return closedCount > 1 && closedCount > total * 0.1;
}

/** 가게별 점검 주기 (일) */
export const CHECK_INTERVAL_DAYS = 90;

/** 점검한 적이 없거나 마지막 점검 후 주기가 지났으면 점검 대상 */
export function isDue(r: Pick<Restaurant, 'lastCheckedAt'>, now: Date, intervalDays = CHECK_INTERVAL_DAYS): boolean {
  if (!r.lastCheckedAt) return true;
  const last = Date.parse(r.lastCheckedAt);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= intervalDays * 24 * 60 * 60 * 1000;
}

/** 이번에 점검하지 않은 가게의 기존 영업 검토 항목은 남기고, 점검한 가게는 새 결과로 바꾼다 */
export function mergeStatusReviews(previous: ReviewItem[], fresh: ReviewItem[], checkedIds: Set<string>): ReviewItem[] {
  const kept = previous.filter((q) => q.kind === 'status' && !checkedIds.has(q.key));
  return [...kept, ...fresh];
}

/** 같은 지자체에서 등록 상호로 찾고, 상호가 바뀌어 안 나오면 도로명주소로 다시 찾는다 */
async function findRecords(r: Restaurant): Promise<LicensePlace[]> {
  const { service, orgCode, name, roadAddress } = r.license;
  const byName = (await searchLicenses(service, { name, orgCode })).places;
  const road = roadAddress.match(/\S+[로길]\s+(?:지하\s*)?\d+(?:-\d+)?/)?.[0];
  if (byName.some((p) => p.id === r.id) || !road) return byName;
  return [...byName, ...(await searchLicenses(service, { road, orgCode })).places];
}

export async function checkStatus(
  restaurants: Restaurant[],
  nowDate = new Date(),
): Promise<{
  open: Restaurant[];
  closed: ClosedRestaurant[];
  reviews: ReviewItem[];
  unknown: number;
  checkedIds: Set<string>;
}> {
  const now = nowDate.toISOString();
  const due = restaurants.filter((r) => isDue(r, nowDate));
  const results = await mapLimit(due, 4, async (r) => {
    try {
      return { r, result: decide(r, await findRecords(r)) };
    } catch (error) {
      console.warn(`  ⚠ ${r.name}: ${(error as Error).message}`);
      return { r, result: undefined }; // 조회 실패는 판단하지 않고 다음 실행 때 다시 본다
    }
  });
  const checked = results.flatMap(({ r, result }) => (result ? [{ r, result }] : []));

  const closedNow = checked.filter((x) => x.result.verdict === 'closed');
  if (tooManyClosed(closedNow.length, restaurants.length)) {
    throw new Error(
      `폐업 판정이 ${closedNow.length}/${restaurants.length}곳으로 너무 많습니다. API 이상으로 보고 아무것도 바꾸지 않습니다.`,
    );
  }

  const updatedById = new Map<string, Restaurant>();
  const closedIds = new Set<string>();
  const closed: ClosedRestaurant[] = [];
  const reviews: ReviewItem[] = [];
  for (const { r, result } of checked) {
    const updated: Restaurant = { ...r, lastCheckedAt: now };
    if (result.verdict === 'closed') {
      const { status, closedOn } = result.record;
      closed.push({ ...updated, closedAt: now, evidence: { status, ...(closedOn && { closedOn }) } });
      closedIds.add(r.id);
      continue;
    }
    if (result.verdict === 'suspect') {
      reviews.push({ kind: 'status', key: r.id, reason: result.reason, detail: `${r.name} (${r.address})` });
    }
    updatedById.set(r.id, updated);
  }
  // 점검하지 않은 가게는 그대로, 순서도 그대로 둔다 (실행마다 같은 결과)
  const open = restaurants.filter((r) => !closedIds.has(r.id)).map((r) => updatedById.get(r.id) ?? r);
  return {
    open,
    closed,
    reviews,
    unknown: due.length - checked.length,
    checkedIds: new Set(checked.map(({ r }) => r.id)),
  };
}

if (isMain(import.meta.url)) {
  const restaurants = readData<Restaurant[]>('restaurants.json', []);
  const previousClosed = readData<ClosedRestaurant[]>('closed.json', []);
  const queue = readData<ReviewItem[]>('review-queue.json', []);

  const result = await checkStatus(restaurants);
  writeData('restaurants.json', result.open);
  writeData('closed.json', [...result.closed, ...previousClosed]);
  writeData('review-queue.json', [
    ...queue.filter((q) => q.kind !== 'status'),
    ...mergeStatusReviews(queue, result.reviews, result.checkedIds),
  ]);
  console.log(
    `영업 점검: ${restaurants.length}곳 중 ${result.checkedIds.size}곳 점검 (${CHECK_INTERVAL_DAYS}일 주기) — 폐업 ${result.closed.length}, 검토 ${result.reviews.length}, 조회 실패 ${result.unknown}`,
  );
}
