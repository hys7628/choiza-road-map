// 행정안전부 식품 인허가 조회 (공공데이터포털). 상호·주소·좌표·영업상태의 유일한 출처다.
//   일반음식점 https://www.data.go.kr/data/15154916/openapi.do
//   휴게음식점 https://www.data.go.kr/data/15154921/openapi.do (카페·분식 등)
// 이용허락범위 제한이 없어 결과를 저장하고 공개해도 된다.

import proj4 from 'proj4';
import type { LicensePlace, LicenseService } from '../../src/types.ts';
import { requireEnv } from './env.ts';
import { fetchJson } from './http.ts';

const ENDPOINTS: Record<LicenseService, string> = {
  general: 'https://apis.data.go.kr/1741000/general_restaurants/info',
  rest: 'https://apis.data.go.kr/1741000/rest_cafes/info',
};
export const LICENSE_SERVICES = Object.keys(ENDPOINTS) as LicenseService[];

const PAGE_SIZE = 100; // API 최대값
const MAX_PAGES = 5;

/** 응답 항목 중 쓰는 필드 (전체 목록은 위 페이지의 명세) */
export type LicenseRow = {
  MNG_NO: string;
  OPN_ATMY_GRP_CD: string;
  BPLC_NM: string;
  BZSTAT_SE_NM?: string | null;
  SALS_STTS_NM?: string | null;
  DTL_SALS_STTS_NM?: string | null;
  CLSBIZ_YMD?: string | null;
  LCPMT_YMD?: string | null;
  ROAD_NM_ADDR?: string | null;
  LOTNO_ADDR?: string | null;
  CRD_INFO_X?: string | null;
  CRD_INFO_Y?: string | null;
};

type LicenseResponse = {
  response?: {
    header?: { resultCode?: string; resultMsg?: string };
    body?: { totalCount?: number | string; items?: { item?: LicenseRow[] | LicenseRow } | '' | null };
  };
};

// 명세의 "보정계수 안 들어간 Bessel 중부원점TM(EPSG:5174)".
// 서울시 공개 샘플 3곳을 실제 위치와 비교해 확인함 (EPSG:2097로 풀면 서쪽으로 약 250m 어긋난다)
const EPSG_5174 =
  '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m ' +
  '+towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +no_defs';
const toWgs84 = proj4(EPSG_5174, 'WGS84');

/** 중부원점TM 좌표 → 위경도. 비어 있거나 국내가 아니면 undefined */
export function tmToLatLng(x: string | null | undefined, y: string | null | undefined) {
  const tx = Number(x?.trim() || NaN);
  const ty = Number(y?.trim() || NaN);
  // 빈 좌표가 0으로 오면 제주 서쪽 바다로 변환되므로 먼저 거른다
  if (!Number.isFinite(tx) || !Number.isFinite(ty) || tx === 0 || ty === 0) return undefined;
  const [lng, lat] = toWgs84.forward([tx, ty]);
  // 변환 실패(NaN)도 걸러지도록 "범위 안"일 때만 통과시킨다
  if (!(lat >= 32 && lat <= 39.5 && lng >= 124 && lng <= 132.5)) return undefined;
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
}

const text = (v: string | null | undefined) => (v ?? '').trim().replace(/\s+/g, ' ');

/** "20031104", "2003-11-04" → "2003-11-04" */
function toDate(v: string | null | undefined): string | undefined {
  const digits = (v ?? '').replace(/\D/g, '').slice(0, 8);
  return digits.length === 8 ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}` : undefined;
}

export function toLicensePlace(row: LicenseRow, service: LicenseService): LicensePlace {
  const closedOn = toDate(row.CLSBIZ_YMD);
  const licensedOn = toDate(row.LCPMT_YMD);
  return {
    id: text(row.MNG_NO),
    service,
    orgCode: text(row.OPN_ATMY_GRP_CD),
    name: text(row.BPLC_NM),
    bizType: text(row.BZSTAT_SE_NM),
    status: text(row.SALS_STTS_NM) || text(row.DTL_SALS_STTS_NM),
    roadAddress: text(row.ROAD_NM_ADDR),
    lotAddress: text(row.LOTNO_ADDR),
    ...tmToLatLng(row.CRD_INFO_X, row.CRD_INFO_Y),
    ...(closedOn && { closedOn }),
    ...(licensedOn && { licensedOn }),
  };
}

export type LicenseState = 'open' | 'closed' | 'other';

/** 영업상태명 → 판정. 휴업은 폐업이 아니다. 취소·말소·정지 등 나머지는 other */
export function licenseState(p: Pick<LicensePlace, 'status' | 'closedOn'>): LicenseState {
  if (p.status.includes('폐업')) return 'closed';
  if (p.status.startsWith('영업') || p.status.includes('휴업')) return 'open';
  if (!p.status && p.closedOn) return 'closed';
  return 'other';
}

/** 응답에서 항목 배열과 전체 건수를 꺼낸다. 오류 응답이면 예외 (빈 결과와 섞이면 폐업으로 오해할 수 있다) */
export function parseLicenseResponse(res: LicenseResponse): { rows: LicenseRow[]; total: number } {
  const body = res.response?.body;
  const total = Number(body?.totalCount);
  if (!body || body.totalCount === undefined || !Number.isFinite(total)) {
    const header = res.response?.header;
    throw new Error(`인허가 API 응답 오류: ${header?.resultCode ?? '?'} ${header?.resultMsg ?? '알 수 없는 형식'}`);
  }
  const item = body.items ? body.items.item : undefined;
  const rows = Array.isArray(item) ? item : item ? [item] : [];
  if (total > 0 && rows.length === 0) throw new Error(`인허가 API 응답 오류: ${total}건인데 항목이 비어 있음`);
  return { rows, total };
}

/** 포털의 "인코딩" 키를 넣어도 되도록 풀어 둔다 (URLSearchParams가 다시 인코딩함) */
function serviceKey(): string {
  const key = requireEnv('DATA_GO_KR_API_KEY');
  return /%[0-9A-Fa-f]{2}/.test(key) ? decodeURIComponent(key) : key;
}

export type LicenseQuery = {
  /** 사업장명에 포함된 말 */
  name?: string;
  /** 도로명주소에 포함된 말 */
  road?: string;
  orgCode?: string;
};

/** 조건에 맞는 인허가를 최대 500건까지 받는다. 더 있으면 truncated */
export async function searchLicenses(
  service: LicenseService,
  query: LicenseQuery,
): Promise<{ places: LicensePlace[]; truncated: boolean }> {
  const places: LicensePlace[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams({
      serviceKey: serviceKey(),
      pageNo: String(page),
      numOfRows: String(PAGE_SIZE),
      returnType: 'json',
    });
    if (query.name) params.set('cond[BPLC_NM::LIKE]', query.name);
    if (query.road) params.set('cond[ROAD_NM_ADDR::LIKE]', query.road);
    if (query.orgCode) params.set('cond[OPN_ATMY_GRP_CD::EQ]', query.orgCode);
    const { rows, total } = parseLicenseResponse(await fetchJson<LicenseResponse>(`${ENDPOINTS[service]}?${params}`));
    places.push(...rows.map((r) => toLicensePlace(r, service)));
    if (page * PAGE_SIZE >= total) return { places, truncated: false };
  }
  return { places, truncated: true };
}
