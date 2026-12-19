/** 공개 주소. 공유 링크와 미리보기 태그는 절대 주소여야 한다 */
export const SITE_URL = 'https://hys7628.github.io/choiza-road-map/';
export const SITE_NAME = '최자로드 맛집 지도';
/** 제보는 만든 사람의 인스타그램 DM으로 받는다 */
export const REPORT_URL = 'https://ig.me/m/gaebaeksiu';

/** 가게마다 빌드 때 만드는 페이지 (scripts/share-pages.ts) */
export const shopPath = (id: string) => `s/${id}/`;
export const shopUrl = (id: string) => SITE_URL + shopPath(id);

/** 주소에서 공유된 가게의 관리번호를 읽는다 */
export const shopIdFromPath = (pathname: string): string | null =>
  /\/s\/([\w-]+)\/?(?:index\.html)?$/.exec(pathname)?.[1] ?? null;
