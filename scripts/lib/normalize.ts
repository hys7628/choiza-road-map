/** 상호 비교용: 공백·기호 제거, 소문자 */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

/** 한쪽이 다른 쪽을 포함하는지. 챕터 제목에서 상호를 찾을 때 쓴다 (장소 확정은 더 엄격한 matchName) */
export function namesMatch(a: string, b: string): boolean {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return false;
  return x.includes(y) || y.includes(x);
}

const BRANCH_RE = /^(본점|직영점|본관|별관|신관|.{1,8}점)$/;
const NOT_BRANCH_RE = /(반점|주점|음식점|제과점|전문점|백화점)$/;

/** 법인 표기와 괄호를 뺀 상호. "(주)은주정 (본점)" → "은주정" */
function coreName(name: string): string {
  return normalizeName(name.replace(/\([^)]*\)|㈜|주식회사/g, ' ')) || normalizeName(name);
}

/**
 * 두 상호가 얼마나 같은지.
 * exact: 같거나 지점명만 다름 (초원 = 초원 도산대로점) / partial: 4자 이상이 통째로 포함됨 / none
 * 짧은 이름이 우연히 포함된 경우(미우 ⊂ 미우만두)는 none
 */
export function matchName(a: string, b: string): 'exact' | 'partial' | 'none' {
  const [short, long] = [coreName(a), coreName(b)].sort((x, y) => x.length - y.length) as [string, string];
  if (!short) return 'none';
  if (short === long) return 'exact';
  if (long.startsWith(short)) {
    const rest = long.slice(short.length);
    if (short.length >= 2 && BRANCH_RE.test(rest) && !NOT_BRANCH_RE.test(rest)) return 'exact';
  }
  return short.length >= 4 && long.includes(short) ? 'partial' : 'none';
}

const SIDO_ALIASES: Record<string, string> = {
  서울특별시: '서울', 서울시: '서울',
  부산광역시: '부산', 부산시: '부산',
  대구광역시: '대구', 대구시: '대구',
  인천광역시: '인천', 인천시: '인천',
  광주광역시: '광주',
  대전광역시: '대전', 대전시: '대전',
  울산광역시: '울산', 울산시: '울산',
  세종특별자치시: '세종', 세종시: '세종',
  경기도: '경기',
  강원특별자치도: '강원', 강원도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북', 전라북도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주', 제주도: '제주',
};

export const SIDO_NAMES = [
  '전남광주통합특별시',
  ...Object.keys(SIDO_ALIASES),
  ...new Set(Object.values(SIDO_ALIASES)),
].sort((a, b) => b.length - a.length);

export function normalizeSido(token: string): string {
  return SIDO_ALIASES[token] ?? token;
}

/** "서울 중구 동호로7길 14" → { sido: '서울', sigungu: '중구' }. "경기 성남시 분당구 …" → sigungu '성남시 분당구' */
export function parseRegion(address: string): { sido: string; sigungu: string } {
  const tokens = address.trim().split(/\s+/);
  const t1 = tokens[1] ?? '';
  // 2026년 대장부터 광주·전남이 "전남광주통합특별시"로 합쳐져 있다. 구는 옛 광주, 시·군은 옛 전남이다
  const sido = tokens[0] === '전남광주통합특별시' ? (t1.endsWith('구') ? '광주' : '전남') : normalizeSido(tokens[0] ?? '');
  const t2 = tokens[2] ?? '';
  if (!/[시군구]$/.test(t1)) return { sido, sigungu: '' };
  if (t1.endsWith('시') && t2.endsWith('구')) return { sido, sigungu: `${t1} ${t2}` };
  return { sido, sigungu: t1 };
}
