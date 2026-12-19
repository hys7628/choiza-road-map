// 웹앱과 수집 스크립트가 함께 쓰는 타입. data/*.json의 형태를 정의한다.

export type Source = 'youtube' | 'instagram';

/** 가게가 등장한 근거 하나 (영상 한 편 또는 게시글 하나) */
export type Appearance = {
  source: Source;
  url: string;
  videoId?: string;
  title: string;
  publishedAt: string;
  /** 설명란 챕터에서 찾은 등장 시점(초) */
  timestampSec?: number;
};

/** 지도에 표시하는 영업 중인 가게 (data/restaurants.json) */
export type Restaurant = {
  /** 인허가 관리번호 (예: 3000000-101-2007-00202) */
  id: string;
  name: string;
  /** 정규화한 음식 종류 (CATEGORIES 중 하나) */
  category: Category;
  /** 인허가 원본 업태구분명 (예: 한식, 경양식) */
  bizType: string;
  sido: string;
  sigungu: string;
  address: string;
  lat: number;
  lng: number;
  /** 영업 점검 때 인허가 대장에서 다시 찾는 데 쓰는 값 */
  license: { service: LicenseService; orgCode: string; name: string; roadAddress: string };
  appearances: Appearance[];
  /** 마지막 영업 점검 시각. 아직 점검 전이면 없음 */
  lastCheckedAt?: string;
};

/** 폐업 명단 (data/closed.json). 여기 있는 id는 다시 추가하지 않는다 */
export type ClosedRestaurant = Restaurant & {
  closedAt: string;
  /** 인허가 대장의 영업상태와 폐업일자 */
  evidence: { status: string; closedOn?: string };
};

export const CATEGORIES = [
  '고기',
  '국밥·탕',
  '한식',
  '면',
  '일식',
  '중식',
  '양식',
  '해산물',
  '분식',
  '술집',
  '카페·디저트',
  '기타',
] as const;
export type Category = (typeof CATEGORIES)[number];

// ---- 파이프라인 내부 데이터 ----

/** data/videos.json 항목 */
export type VideoRecord = {
  videoId: string;
  title: string;
  description: string;
  publishedAt: string;
  /** 영상이 담긴 최자로드 채널 재생목록 이름 (예: "최자로드 온더웨이") */
  series?: string;
  /** 영상 소유 채널. 시즌1~9는 라꼰즈(옛 더밥스튜디오) 채널 영상이다 */
  channelId?: string;
  /** 업로더가 단 태그 (예: "을지로맛집"). 지역 근거로 쓴다 */
  tags?: string[];
};

/** data/instagram.json 항목 (구글 검색 결과 스니펫만) */
export type InstagramRecord = {
  url: string;
  title: string;
  snippet: string;
  foundAt: string;
};

/** 영상 설명·스니펫에서 뽑은 가게 후보 */
export type Candidate = {
  /** `${url}#${정규화한 상호}` */
  key: string;
  name: string;
  address?: string;
  /** 주소가 없을 때 지역 근거로 쓰는 원문 (제목·설명·태그) */
  context: string;
  appearance: Appearance;
};

/** general: 일반음식점, rest: 휴게음식점 */
export type LicenseService = 'general' | 'rest';

/** 행정안전부 인허가 대장의 업소 하나 (scripts/lib/license.ts가 만든다) */
export type LicensePlace = {
  /** 관리번호 */
  id: string;
  service: LicenseService;
  /** 개방자치단체코드 */
  orgCode: string;
  name: string;
  bizType: string;
  /** 영업상태명 (영업/정상, 휴업, 폐업 …) */
  status: string;
  roadAddress: string;
  lotAddress: string;
  /** 대장에 좌표가 비어 있는 곳도 있다 */
  lat?: number;
  lng?: number;
  closedOn?: string;
  licensedOn?: string;
};

/** data/geocode-cache.json 값. 후보 key → 인허가 업소 확정 결과 */
export type GeocodeResult =
  | { status: 'ok'; place: LicensePlace; checkedAt: string }
  | { status: 'ambiguous' | 'not_found'; reason: string; checkedAt: string };

/** data/overrides.json 항목. 자동 수집 결과보다 항상 우선한다 */
export type Override =
  /** 이 후보는 넣지 않음 (해외편, 잘못 추출된 문구 등). videoId 없으면 모든 출처에서 제외 */
  | { type: 'exclude'; name: string; videoId?: string; reason: string }
  /** 이 후보를 특정 인허가 업소로 확정. 사업장명 query(결과가 너무 많으면 도로명 road도)로 검색해서 관리번호가 licenseId인 결과를 쓴다. 대장에 좌표가 없으면 lat·lng를 적는다 */
  | { type: 'pin'; name: string; videoId?: string; query: string; road?: string; licenseId: string; lat?: number; lng?: number }
  /** 확정된 가게의 값을 고침 */
  | {
      type: 'patch';
      id: string;
      fields: Partial<Pick<Restaurant, 'name' | 'category' | 'address' | 'lat' | 'lng'>>;
    };

/**
 * data/research.json 항목. 설명란에 상호가 없는 회차(시즌1~8 본편, 최자맛집 쇼츠 등)를
 * 웹 자료(블로그·기사·위키)로 조사한 결과. 모든 상호에는 출처 URL이 있어야 한다.
 */
export type ResearchEntry =
  | {
      videoId: string;
      name: string;
      /** 지역 근거 (예: "서울 동대문구 신설동"). 장소 확정 때 이 지역과 맞는 곳만 채택 */
      region: string;
      address?: string;
      /** 영상에서 이 가게가 나오는 시점 (챕터에서 확인한 경우) */
      timestampSec?: number;
      /** high: 영상(제목·챕터·자막·설명란)에 상호가 나옴 / medium: 외부 자료가 지목하고 영상의 지역·메뉴와 맞음 */
      confidence: 'high' | 'medium';
      sources: string[];
      note?: string;
    }
  | { videoId: string; notFound: true; note?: string }
  | { videoId: string; overseas: true; note?: string };

export type ReviewKind = 'extract' | 'geocode' | 'status';

/** data/review-queue.json 항목. 자동으로 확정하지 못한 것 */
export type ReviewItem = {
  kind: ReviewKind;
  key: string;
  reason: string;
  url?: string;
  detail?: string;
};
