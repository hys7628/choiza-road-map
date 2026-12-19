// 후보를 행정안전부 인허가 대장의 업소로 확정하고, 확정된 결과로 restaurants.json 내용을 만든다.
// 확정 결과는 data/geocode-cache.json에 남겨 같은 후보를 다시 검색하지 않는다.

import type {
  Candidate,
  Category,
  ClosedRestaurant,
  GeocodeResult,
  LicensePlace,
  LicenseService,
  Override,
  Restaurant,
  ReviewItem,
} from '../src/types.ts';
import { isOverseasTitle } from './extract.ts';
import { mapLimit } from './lib/http.ts';
import { LICENSE_SERVICES, licenseState, searchLicenses, type LicenseQuery } from './lib/license.ts';
import { matchName, normalizeName, parseRegion, SIDO_NAMES } from './lib/normalize.ts';

/** 확정하지 못한 후보는 이 기간이 지나면 다시 검색한다 (그사이 대장이 바뀌었을 수 있음) */
const RETRY_AFTER_DAYS = 30;

type Region = { sido: string; sigungu: string };

const addressOf = (p: LicensePlace) => p.roadAddress || p.lotAddress;

/** "서울특별시 종로구 삼청로 90-1, 2층 (삼청동)" → "서울 종로구 삼청로 90-1". 같은 건물인지 비교할 때 쓴다 */
export function buildingAddress(address: string): string {
  const { sido, sigungu } = parseRegion(address);
  const rest = address.match(/\S+[로길]\s+(?:지하\s*)?\d+(?:-\d+)?/)?.[0];
  return rest ? [sido, sigungu, rest].filter(Boolean).join(' ') : '';
}

/** 후보의 지역: 주소가 있으면 주소에서, 없으면 원문 첫 줄(조사한 region)이 시·도로 시작할 때 거기서 */
export function candidateRegion(c: Pick<Candidate, 'address' | 'context'>): Region | undefined {
  const line = c.address ?? c.context.split('\n')[0] ?? '';
  return SIDO_NAMES.includes(line.trim().split(/\s+/)[0] ?? '') ? parseRegion(line) : undefined;
}

function inRegion(p: LicensePlace, want: Region): boolean {
  return [p.roadAddress, p.lotAddress].some((a) => {
    if (!a) return false;
    const got = parseRegion(a);
    // "경기 성남시"만 알 때 "성남시 분당구"도 같은 지역으로 본다
    return got.sido === want.sido && (!want.sigungu || `${got.sigungu} `.startsWith(`${want.sigungu} `));
  });
}

/**
 * 장소 주소에서 지역 이름 조각을 뽑는다. "서울특별시 강남구 도산대로1길 3 (신사동)" → 강남구, 강남, 도산대로, 신사동, 신사 …
 * 한 글자짜리(예: 중구 → 중)는 오탐이 많아 버린다.
 */
export function regionTokens(place: LicensePlace): string[] {
  const tokens = new Set<string>();
  const add = (t: string | undefined) => {
    if (!t || /\d/.test(t.replace(/\d+가$/, ''))) return;
    if (t.length >= 2) tokens.add(t);
    const dong = t.replace(/\d+가$/, ''); // 명동2가 → 명동
    if (dong.length >= 2) tokens.add(dong);
    const stem = dong.replace(/(특별자치시|특별자치도|광역시|특별시|시|군|구|동|읍|면|리)$/, '');
    if (stem.length >= 2) tokens.add(stem);
  };
  // 시·도 다음부터 번지(숫자로 시작하는 토큰) 앞까지
  const middle = (address: string) => {
    const parts = address.split(/\s+/).slice(1);
    const end = parts.findIndex((t) => /^(산?\d|지하)/.test(t));
    return end === -1 ? parts : parts.slice(0, end);
  };
  middle(place.lotAddress).forEach(add);
  for (const t of middle(place.roadAddress)) {
    if (!/[로길]$/.test(t)) {
      add(t);
      continue;
    }
    tokens.add(t);
    const base = t.match(/^([가-힣]+로)\d/)?.[1]; // 동호로7길 → 동호로
    if (base) tokens.add(base);
  }
  add(place.roadAddress.match(/\(([가-힣]+\d*[동가리읍면])[,)]/)?.[1]);
  return [...tokens];
}

/** "#강남맛집", 태그 "을지로맛집" → 강남, 을지로. 해외 지명과 음식 이름처럼 보이는 것도 섞이지만 검색어 보조로만 쓴다 */
export function regionHints(context: string): string[] {
  const hints = [...context.matchAll(/(?:^|[\s#])([가-힣]{2,6})맛집/g)].map((m) => m[1]!);
  return [...new Set(hints)].filter((h) => !isOverseasTitle(h));
}

/** 상호에 든 지명("여수식당"의 여수)은 위치 근거가 아니므로 원문에서 상호를 지운다 */
function withoutName(context: string, name: string): string {
  const pattern = [...name.replace(/\s+/g, '')].map((ch) => ch.replace(/[^\p{L}\p{N}]/u, '\\$&')).join('\\s*');
  return context.replace(new RegExp(pattern, 'gu'), ' ');
}

/** 영상 제목·설명·태그에 그 장소의 지역 이름이 나오는가 */
export function hasRegionEvidence(place: LicensePlace, context: string, name = ''): boolean {
  const text = name ? withoutName(context, name) : context;
  return regionTokens(place).some((t) => text.includes(t));
}

/** "보은 김천식당"처럼 첫 낱말이 지명일 수 있는 상호를 나눈다 */
function splitRegionPrefix(name: string): { prefix: string; rest: string } | undefined {
  const m = /^([가-힣]{2,5})\s+(.{2,})$/.exec(name.trim());
  return m ? { prefix: m[1]!, rest: m[2]! } : undefined;
}

/** 바로 옆 건물까지 쓰는 같은 이름의 가게는 한 곳으로 본다 (남영돈, 평양집) */
const SAME_SHOP_M = 60;

export function isSameSpot(a: LicensePlace, b: LicensePlace): boolean {
  const building = buildingAddress(a.roadAddress);
  if (building && building === buildingAddress(b.roadAddress)) return true;
  if (a.lat === undefined || a.lng === undefined || b.lat === undefined || b.lng === undefined) return false;
  const dy = (a.lat - b.lat) * 111_000;
  const dx = (a.lng - b.lng) * 111_000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy) <= SAME_SHOP_M;
}

const describePlaces = (places: LicensePlace[]) =>
  places
    .slice(0, 5)
    .map((p) => `${p.name}(${addressOf(p)}, ${p.status}${p.closedOn ? ` ${p.closedOn}` : ''}, ${p.id})`)
    .join(' / ');

/**
 * 인허가 검색 결과 중 후보와 같은 가게를 하나만 고른다. 둘 이상이거나 없으면 확정하지 않는다.
 * 지역(주소 또는 조사한 region)을 알면 시·군·구가 같아야 하고, 모르면 영상 원문에 그 가게의 지역 이름이 나와야 한다.
 */
export function pickPlace(
  candidate: Pick<Candidate, 'name' | 'address' | 'context'> & { appearance?: { publishedAt: string } },
  places: LicensePlace[],
  truncated = false,
): { status: 'ok'; place: LicensePlace } | { status: 'ambiguous' | 'not_found'; reason: string } {
  const split = splitRegionPrefix(candidate.name);
  const named = places
    .map((p) => {
      const match = matchName(p.name, candidate.name);
      if (match === 'exact' || !split || !regionTokens(p).includes(split.prefix)) return { p, match, byPrefix: false };
      // 첫 낱말이 그 가게의 실제 지역이면 나머지를 상호로 보고, 지역 근거로도 인정한다
      const rest = matchName(p.name, split.rest);
      return rest === 'exact' ? { p, match: rest, byPrefix: true } : { p, match, byPrefix: false };
    })
    .filter((x) => x.match !== 'none');
  if (named.length === 0) {
    return { status: 'not_found', reason: `인허가 대장에서 "${candidate.name}"을 찾지 못함 (간판과 등록 상호가 다를 수 있음)` };
  }

  const region = candidateRegion(candidate);
  const inArea = named.filter(({ p, match, byPrefix }) => {
    if (region && !inRegion(p, region)) return false;
    if (region?.sigungu) return true;
    // 시·군·구를 모르면 상호가 정확히 같고 원문에 동네 이름이 나와야 한다
    return byPrefix || (match === 'exact' && hasRegionEvidence(p, candidate.context, candidate.name));
  });
  if (inArea.length === 0) {
    const others = describePlaces(named.filter(({ p }) => licenseState(p) === 'open').map(({ p }) => p));
    return region?.sigungu
      ? { status: 'not_found', reason: `"${candidate.name}"이 ${region.sido} ${region.sigungu}에 없음. 다른 지역: ${others || '없음'}` }
      : { status: 'ambiguous', reason: `영상에 지역 근거가 없어 확정하지 않음. 후보: ${others || '영업 중인 곳 없음'}` };
  }

  const openNow = inArea.filter(({ p }) => licenseState(p) === 'open');
  if (openNow.length === 0) {
    return { status: 'not_found', reason: `인허가 대장에 영업 중인 기록이 없음: ${describePlaces(inArea.map(({ p }) => p))}` };
  }
  const published = candidate.appearance?.publishedAt.slice(0, 10);
  const open = openNow.filter(({ p }) => !p.licensedOn || !published || p.licensedOn <= published);
  if (open.length === 0) {
    return {
      status: 'ambiguous',
      reason: `영상(${published})보다 늦게 인허가됨. 이전했거나 다른 가게일 수 있음: ${describePlaces(openNow.map(({ p }) => p))}`,
    };
  }
  if (truncated) {
    return { status: 'ambiguous', reason: `검색 결과가 너무 많아 한 곳이라고 확신할 수 없음: ${describePlaces(open.map(({ p }) => p))}` };
  }

  // 이름이 정확히 같은 곳 → 같은 건물 주소 → 원문에 동네 이름이 나오는 곳 순으로 좁힌다
  const exact = open.filter((x) => x.match === 'exact');
  let matches = (exact.length > 0 ? exact : open).map((x) => x.p);
  const narrow = (keep: (p: LicensePlace) => boolean) => {
    const kept = matches.filter(keep);
    if (kept.length > 0) matches = kept;
  };
  const building = candidate.address ? buildingAddress(candidate.address) : '';
  if (building) {
    // 설명란에 건물 주소가 있는데 다른 건물이면 다른 지점이다
    const here = matches.filter((p) => buildingAddress(p.roadAddress) === building);
    if (here.length === 0) {
      return { status: 'ambiguous', reason: `설명란 주소(${candidate.address})에는 없고 다른 곳에 있음: ${describePlaces(matches)}` };
    }
    matches = here;
  }
  if (matches.length > 1) {
    const sigungu = region?.sigungu ?? '';
    const isDong = (t: string) => !/[시군구]$/.test(t) && !sigungu.includes(t);
    const text = withoutName(candidate.context, candidate.name);
    narrow((p) => regionTokens(p).some((t) => isDong(t) && text.includes(t)));
  }

  // 한 가게가 인허가를 여러 건 가진 경우(층별, 일반+휴게, 옆 건물 확장)는 가장 오래된 것 하나로 본다
  if (matches.length > 1 && matches.every((p) => isSameSpot(p, matches[0]!))) {
    matches = [...matches]
      .sort((a, b) => (a.licensedOn ?? '9').localeCompare(b.licensedOn ?? '9') || a.id.localeCompare(b.id))
      .slice(0, 1);
  }
  if (matches.length > 1) return { status: 'ambiguous', reason: `후보 ${matches.length}곳: ${describePlaces(matches)}` };

  const place = matches[0]!;
  if (place.lat === undefined || place.lng === undefined) {
    return { status: 'ambiguous', reason: `인허가 대장에 좌표가 없음. overrides의 pin에 lat·lng를 적으면 확정됨: ${describePlaces([place])}` };
  }
  return { status: 'ok', place };
}

/** 대장의 업태는 대부분 "한식"이라 상호에 드러난 음식을 먼저 본다 */
const NAME_RULES: [Category, RegExp][] = [
  ['국밥·탕', /국밥|순대국|해장국|곰탕|설렁탕|감자탕|추어탕|삼계탕|육개장|닭한마리|소머리/],
  ['면', /국수|냉면|면옥|칼국수|수제비|육칼|소바/],
  ['해산물', /횟집|수산|해물|조개|꼬막|대구탕|아구|아귀|장어|복집|대게|참치/],
  ['고기', /갈비|곱창|막창|대창|삼겹|숯불|고기|족발|보쌈|닭갈비|한우|양꼬치|양다리|정육|식육/],
  ['국밥·탕', /순대/],
  ['중식', /짬뽕|짜장|반점|마라|딤섬/],
  ['일식', /초밥|스시|라멘|우동|돈까스|돈카츠|텐동|갓포|이자카야/],
  ['양식', /버거|피자|파스타|스테이크/],
  ['분식', /떡볶이|김밥|분식/],
  ['카페·디저트', /카페|커피|베이커리|붕어빵|빙수|제과/],
  ['술집', /포차|호프|주점|맥주|안주/],
];

/** 인허가 업태구분명 → 우리 분류 */
const BIZ_RULES: [Category, RegExp][] = [
  ['카페·디저트', /까페|카페|커피|제과|다방|아이스크림/],
  ['술집', /호프|정종|대포집|소주방|주점/],
  ['고기', /식육|숯불|치킨/],
  ['해산물', /횟집|복어/],
  ['국밥·탕', /탕류/],
  ['면', /냉면/],
  ['중식', /중국/],
  ['일식', /일식/],
  ['양식', /경양식|패스트푸드|패밀리/],
  ['분식', /분식|김밥/],
  ['한식', /한식/],
];

export function normalizeCategory(bizType: string, name: string): Category {
  const find = (rules: [Category, RegExp][], value: string) => rules.find(([, re]) => re.test(value))?.[0];
  return find(NAME_RULES, name) ?? find(BIZ_RULES, bizType) ?? '기타';
}

function findPin(candidate: Candidate, overrides: Override[]) {
  return overrides.find(
    (o): o is Extract<Override, { type: 'pin' }> =>
      o.type === 'pin' &&
      normalizeName(o.name) === normalizeName(candidate.name) &&
      (o.videoId === undefined || o.videoId === candidate.appearance.videoId),
  );
}

function needsLookup(candidate: Candidate, cached: GeocodeResult | undefined, overrides: Override[], now: Date) {
  const pin = findPin(candidate, overrides);
  if (pin) {
    return !(
      cached?.status === 'ok' &&
      cached.place.id === pin.licenseId &&
      (pin.lat === undefined || cached.place.lat === pin.lat) &&
      (pin.lng === undefined || cached.place.lng === pin.lng)
    );
  }
  if (!cached) return true;
  if (cached.status === 'ok') return false;
  const ageDays = (now.getTime() - new Date(cached.checkedAt).getTime()) / 86_400_000;
  return ageDays >= RETRY_AFTER_DAYS;
}

/** 대장의 띄어쓰기가 간판과 다를 수 있어 붙여 쓴 이름으로도, 지점명을 뺀 이름으로도 찾는다 */
export function searchNames(name: string): string[] {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  const words = trimmed.split(' ');
  const withoutBranch = words.length > 1 && /점$/.test(words.at(-1)!) ? words.slice(0, -1).join(' ') : trimmed;
  return [...new Set([trimmed, trimmed.replaceAll(' ', ''), withoutBranch])];
}

/** 도로명주소 검색 조건. 지역을 모르면 전국(undefined) */
export function roadFilters(c: Pick<Candidate, 'address' | 'context'>): (string | undefined)[] {
  const region = candidateRegion(c);
  if (region?.sigungu) return [region.sigungu];
  // 충북·전남 등은 정식 이름(충청북도)에 그대로 들어 있지 않아 조건으로 쓸 수 없다
  if (region) return [/^[충전경][북남]$/.test(region.sido) ? undefined : region.sido];
  return [undefined];
}

async function searchAll(queries: LicenseQuery[], services: LicenseService[] = LICENSE_SERVICES) {
  const byId = new Map<string, LicensePlace>();
  let truncated = false;
  for (const query of queries) {
    for (const res of await Promise.all(services.map((service) => searchLicenses(service, query)))) {
      truncated ||= res.truncated;
      for (const p of res.places) byId.set(p.id, p);
    }
  }
  return { places: [...byId.values()], truncated };
}

async function lookup(candidate: Candidate, overrides: Override[], now: string): Promise<GeocodeResult> {
  const pin = findPin(candidate, overrides);
  if (pin) {
    const { places } = await searchAll([{ name: pin.query, road: pin.road }]);
    const found = places.find((p) => p.id === pin.licenseId);
    if (!found) {
      return { status: 'not_found', reason: `pin: "${pin.query}" 검색 결과에 ${pin.licenseId}가 없음`, checkedAt: now };
    }
    const place: LicensePlace = { ...found, lat: pin.lat ?? found.lat, lng: pin.lng ?? found.lng };
    return place.lat === undefined || place.lng === undefined
      ? { status: 'ambiguous', reason: `pin: ${pin.licenseId}에 좌표가 없음. pin에 lat·lng를 적을 것`, checkedAt: now }
      : { status: 'ok', place, checkedAt: now };
  }
  const queries: LicenseQuery[] = searchNames(candidate.name).flatMap((name) =>
    roadFilters(candidate).map((road) => ({ name, road })),
  );
  // "보은 김천식당" → 주소에 "보은"이 있는 "김천식당"
  const split = splitRegionPrefix(candidate.name);
  if (split) queries.push({ name: split.rest, road: split.prefix });
  const building = candidate.address ? buildingAddress(candidate.address).split(' ').slice(-2).join(' ') : '';
  if (building) queries.push({ road: building });
  const found = await searchAll(queries);
  const sigungu = candidateRegion(candidate)?.sigungu;
  if (sigungu && !found.places.some((p) => matchName(p.name, candidate.name) !== 'none')) {
    // 대장에는 "신흥 백곰탕"처럼 띄어 쓴 이름이 많다. 앞 두 글자로 넓게 찾아 이름은 matchName으로 맞춘다
    const prefix = await searchAll([{ name: normalizeName(candidate.name).slice(0, 2), road: sigungu }]);
    found.places.push(...prefix.places);
    found.truncated ||= prefix.truncated;
  }
  if (found.truncated) {
    // 전국 결과가 잘렸으면 "#강남맛집" 같은 해시태그의 동네로 좁힌 결과를 더한다
    const hints = regionHints(candidate.context).slice(0, 2);
    const extra = await searchAll(hints.map((road) => ({ name: candidate.name, road })));
    found.places = [...new Map([...found.places, ...extra.places].map((p) => [p.id, p])).values()];
  }
  return { ...pickPlace(candidate, found.places, found.truncated), checkedAt: now };
}

/** 캐시에 없거나 다시 볼 때가 된 후보만 인허가 대장에서 찾는다. 캐시를 직접 고친다 */
export async function geocodeCandidates(
  candidates: Candidate[],
  cache: Record<string, GeocodeResult>,
  overrides: Override[],
): Promise<{ looked: number }> {
  const now = new Date();
  const todo = candidates.filter((c) => needsLookup(c, cache[c.key], overrides, now));
  await mapLimit(todo, 4, async (c) => {
    cache[c.key] = await lookup(c, overrides, now.toISOString());
  });
  return { looked: todo.length };
}

export function geocodeReviews(candidates: Candidate[], cache: Record<string, GeocodeResult>): ReviewItem[] {
  return candidates.flatMap((c) => {
    const r = cache[c.key];
    if (!r || r.status === 'ok') return [];
    return [{ kind: 'geocode' as const, key: c.key, reason: r.reason, url: c.appearance.url, detail: `${c.name} / ${c.address ?? c.context.split("\n")[0]}` }];
  });
}

/** 화면에 보이는 이름은 등록 상호가 아니라 영상에 나온 상호(간판)를 쓴다 */
function toRestaurant(place: LicensePlace, name: string): Restaurant {
  const address = addressOf(place);
  const { sido, sigungu } = parseRegion(address);
  return {
    id: place.id,
    name,
    category: normalizeCategory(place.bizType, `${name} ${place.name}`),
    bizType: place.bizType,
    sido,
    sigungu: sigungu || sido,
    address,
    lat: place.lat!, // 좌표 없는 업소는 확정되지 않는다 (pickPlace, lookup)
    lng: place.lng!,
    license: { service: place.service, orgCode: place.orgCode, name: place.name, roadAddress: place.roadAddress },
    appearances: [],
  };
}

/**
 * 확정된 후보들로 restaurants.json 전체를 다시 만든다 (같은 입력이면 같은 결과).
 * 폐업 명단에 있는 가게는 넣지 않고, 이전 점검 시각(lastCheckedAt)은 이어받는다.
 */
export function buildRestaurants(
  candidates: Candidate[],
  cache: Record<string, GeocodeResult>,
  closed: ClosedRestaurant[],
  overrides: Override[],
  previous: Restaurant[],
): Restaurant[] {
  const closedIds = new Set(closed.map((r) => r.id));
  const prevById = new Map(previous.map((r) => [r.id, r]));
  const byId = new Map<string, Restaurant>();

  for (const c of candidates) {
    const r = cache[c.key];
    if (r?.status !== 'ok' || closedIds.has(r.place.id)) continue;
    const restaurant = byId.get(r.place.id) ?? toRestaurant(r.place, c.name);
    byId.set(r.place.id, restaurant);
    if (!restaurant.appearances.some((a) => a.url === c.appearance.url)) {
      restaurant.appearances.push(c.appearance);
    }
  }

  for (const restaurant of byId.values()) {
    const prev = prevById.get(restaurant.id);
    if (prev?.lastCheckedAt) restaurant.lastCheckedAt = prev.lastCheckedAt;
    restaurant.appearances.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }
  for (const o of overrides) {
    if (o.type !== 'patch') continue;
    const target = byId.get(o.id);
    if (target) Object.assign(target, o.fields);
  }

  const latest = (r: Restaurant) => r.appearances[0]?.publishedAt ?? '';
  return [...byId.values()].sort(
    (a, b) => latest(b).localeCompare(latest(a)) || a.name.localeCompare(b.name, 'ko'),
  );
}
