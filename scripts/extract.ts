// 영상 설명란·인스타 스니펫에서 가게 후보를 뽑는다.
// 실제 설명란에서 확인한 형식 (2026-12 기준, extract.test.ts에 사례):
//   온더웨이·다시 쓰는 최자로드:  "📍 상호" / "📍 #상호" / "📍압구정 초원 도산대로점"
//   로컬콜링:                     "00:41 📍 월정교, 술빚는 윤주모" / "📍 상호 https://naver.me/…" / "📍 김포금쌀 맛집 '외갓집'"
//   시즌9:                        "🔍 최자로드 시즌9 | 첫번째 발견 [덕정 뒷고기]"
//   강원특별자치도 특별편:          "🔍 최자로드 강원특별자치도 특별편 | EP1 [정선면옥]"
//   최자맛집(쇼츠) 일부:           "주소 : 제주특별자치도 제주시 …" / "김불시대 - 서울특별시 용산구 …" / 제목 = 설명란 첫 줄
//   시즌1~8 본편·대부분의 쇼츠:     설명란에 상호가 없음 → 여기서는 뽑지 못한다
// 확실하지 않으면 추측하지 말고 ReviewItem으로 돌려보낸다.

import type {
  Appearance,
  Candidate,
  InstagramRecord,
  Override,
  ReviewItem,
  VideoRecord,
} from '../src/types.ts';
import { namesMatch, normalizeName, SIDO_NAMES } from './lib/normalize.ts';

const SIDO_PATTERN = SIDO_NAMES.join('|');
/** 시·도로 시작하고, 뒤에 숫자(번지·건물번호)가 있는 국내 주소 */
const ADDRESS_RE = new RegExp(`(?<![가-힣])(${SIDO_PATTERN})\\s+[가-힣0-9]+[^\\n]*?\\d+[^\\n]*`);
const PHONE_RE = /(?:☎|tel|TEL|전화)?\s*:?\s*0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/;
const TIMESTAMP = '(?:\\d{1,2}:)?\\d{1,2}:\\d{2}';
const TIMESTAMP_LINE_RE = new RegExp(`^\\s*(${TIMESTAMP})\\s+(.+)$`);
const PIN_LINE_RE = new RegExp(`^\\s*(?:(${TIMESTAMP})\\s*)?📍\\s*(.+)$`);
const DISCOVERY_RE = /(?:발견|EP\.?\s*\d+)\s*\[([^\]\n]{1,30})\]/g;
const URL_RE = /https?:\/\/\S+/g;
const QUOTED_RE = /['‘’"“”]([^'‘’"“”]{1,30})['‘’"“”]/;
const LABEL_RE = /^(?:상호명?|가게명?|식당명?|매장명?|주소|위치|장소|place|address)\s*[:：-]?\s*/i;

/** 해외 편 제목에 흔히 나오는 지역명. 이런 영상은 통째로 건너뛴다 */
const OVERSEAS_KEYWORDS = [
  '일본', '도쿄', '오사카', '후쿠오카', '교토', '삿포로', '오키나와', '나고야', '恵比寿',
  '대만', '타이베이', '홍콩', '마카오', '중국', '상하이', '베이징',
  '태국', '방콕', '베트남', '다낭', '하노이', '호치민', '싱가포르', '필리핀',
  '미국', '뉴욕', 'LA', '하와이', '프랑스', '파리', '이탈리아', '스페인', '런던',
];

export function isOverseasTitle(title: string): boolean {
  return OVERSEAS_KEYWORDS.some((k) =>
    /^[A-Z]+$/.test(k) ? new RegExp(`\\b${k}\\b`).test(title) : title.includes(k),
  );
}

/** "12:34" / "1:02:03" → 초 */
export function toSeconds(stamp: string): number {
  return stamp.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function parseChapters(description: string): { sec: number; text: string }[] {
  return description.split('\n').flatMap((line) => {
    const m = TIMESTAMP_LINE_RE.exec(line);
    return m ? [{ sec: toSeconds(m[1]!), text: m[2]!.trim() }] : [];
  });
}

/** 줄 앞뒤의 이모지·기호·괄호·라벨을 걷어내 상호만 남긴다 */
export function cleanName(raw: string): string {
  return raw
    .replace(/\p{Extended_Pictographic}|️/gu, '')
    .replace(/^[\s\-–—•·▶►▷*#>]+/, '')
    .replace(LABEL_RE, '')
    .replace(/^[[【(「『<]+|[\]】)」』>]+$/g, '')
    .replace(/^\d+\s*[.)]\s*/, '')
    .replace(/[\s:：\-–—|/]+$/, '')
    .trim();
}

function cleanAddress(raw: string): string {
  return raw
    .split(PHONE_RE)[0]!
    .split(/\s[|/]\s|☎|\s{2,}|https?:/)[0]!
    .replace(/[\s,.)\]]+$/, '')
    .trim();
}

/** 📍 줄에 상호와 나란히 적히는 요일("월요일, 현대닭내장")과 해외 지명("📍도쿄"). "중국"은 실제 상호라 남긴다 */
function isNotAName(name: string): boolean {
  return /^[월화수목금토일]요일$/.test(name) || (name !== '중국' && OVERSEAS_KEYWORDS.includes(name));
}

function isPlausibleName(name: string): boolean {
  return (
    !isNotAName(name) &&
    name.length >= 1 &&
    name.length <= 30 &&
    !/https?:|www\.|#/.test(name) &&
    !/^\d+$/.test(name) &&
    !TIMESTAMP_LINE_RE.test(name) &&
    !PHONE_RE.test(name)
  );
}

type Found = { name: string; address?: string; timestampSec?: number };

/**
 * "📍" 뒤의 글에서 상호를 뽑는다.
 * 링크·해시(#)·괄호 설명을 지우고, 따옴표가 있으면 따옴표 안을, 쉼표로 여러 곳이면 각각을 상호로 본다.
 */
export function parsePinText(text: string): Found[] {
  let rest = text.replace(URL_RE, ' ').replace(/#/g, '').trim();
  const address = ADDRESS_RE.exec(rest);
  if (address) {
    const name = cleanName(rest.slice(0, address.index));
    return name && isPlausibleName(name) ? [{ name, address: cleanAddress(address[0]) }] : [];
  }
  const quoted = QUOTED_RE.exec(rest);
  if (quoted) rest = quoted[1]!;
  return rest
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s*,\s*/)
    .map((part) => cleanName(part.replace(/\s+/g, ' ')))
    .filter(isPlausibleName)
    .map((name) => ({ name }));
}

/** 설명란의 "📍" 줄 전부. 타임스탬프가 붙은 줄이면 등장 시점도 */
export function extractPins(text: string): Found[] {
  return text.split('\n').flatMap((line) => {
    const m = PIN_LINE_RE.exec(line);
    if (!m) return [];
    const sec = m[1] ? toSeconds(m[1]) : undefined;
    return parsePinText(m[2]!).map((f) => (sec === undefined ? f : { ...f, timestampSec: sec }));
  });
}

/** 시즌9 형식: "첫번째 발견 [덕정 뒷고기]" */
export function extractDiscoveries(text: string): Found[] {
  return [...text.matchAll(DISCOVERY_RE)]
    .map((m) => cleanName(m[1]!))
    .filter(isPlausibleName)
    .map((name) => ({ name }));
}

/** 주소 줄에서 상호가 안 보이면 바로 위 몇 줄에서 찾는다 */
const DISCOVERY_LINE_RE = new RegExp(DISCOVERY_RE.source);

function nameFromPreviousLines(lines: string[], index: number): string {
  for (let i = index - 1; i >= Math.max(0, index - 3); i--) {
    const line = lines[i]!.trim();
    if (!line || PHONE_RE.test(line) || /https?:/.test(line) || TIMESTAMP_LINE_RE.test(line)) continue;
    if (ADDRESS_RE.test(line)) return '';
    const name = cleanName(line);
    if (name) return name;
  }
  return '';
}

/** "📍"가 없는 줄에서 { 상호, 주소 } 쌍. 상호를 확정하지 못한 주소는 unnamed로 */
export function extractPairs(text: string): { pairs: Found[]; unnamed: string[] } {
  const lines = text.split('\n');
  const pairs: Found[] = [];
  const unnamed: string[] = [];
  lines.forEach((line, i) => {
    if (PIN_LINE_RE.test(line) || DISCOVERY_LINE_RE.test(line)) return;
    const m = ADDRESS_RE.exec(line);
    if (!m) return;
    const address = cleanAddress(m[0]);
    const before = cleanName(line.slice(0, m.index));
    const name = before || nameFromPreviousLines(lines, i);
    if (name && isPlausibleName(name)) pairs.push({ name, address });
    else unnamed.push(address);
  });
  return { pairs, unnamed };
}

export const makeKey = (url: string, name: string) => `${url}#${normalizeName(name)}`;

export function isExcluded(name: string, videoId: string | undefined, overrides: Override[]): boolean {
  return overrides.some(
    (o) =>
      o.type === 'exclude' &&
      normalizeName(o.name) === normalizeName(name) &&
      (o.videoId === undefined || o.videoId === videoId),
  );
}

const INVISIBLE_RE = /[\u200b-\u200f\u2060\ufeff]/g;

/**
 * 최자맛집 쇼츠 형식: 제목이 상호이고 설명란 첫 줄에 같은 상호만 한 줄로 쓴다.
 *   제목 "하동진" / 설명란 "하동진\n시큰달큰한 간장 소스 위에…"
 * 제목 끝의 " w/ @게스트"는 떼고 비교한다. 긴 문장 제목("가장 제주스러운 음식")은 상호가 아니므로 10자까지만.
 */
export function extractTitleName(title: string, description: string): string | undefined {
  const core = title.replace(INVISIBLE_RE, '').replace(/\s+w\/.*$/, '').trim();
  const first = description
    .split('\n')
    .map((line) => line.replace(INVISIBLE_RE, '').trim())
    .find(Boolean);
  if (!core || first !== core || core.length > 10) return undefined;
  return isPlausibleName(core) ? core : undefined;
}

export function extractFromVideo(video: VideoRecord): { candidates: Candidate[]; reviews: ReviewItem[] } {
  const url = `https://www.youtube.com/watch?v=${video.videoId}`;
  if (isOverseasTitle(video.title)) return { candidates: [], reviews: [] };

  const text = video.description;
  const { pairs, unnamed } = extractPairs(text);
  const found = [...extractPins(text), ...extractDiscoveries(text), ...pairs];
  const titleName = found.length === 0 ? extractTitleName(video.title, text) : undefined;
  if (titleName) found.push({ name: titleName });
  const chapters = parseChapters(text);
  const context = [video.title, text, ...(video.tags ?? [])].join('\n');

  const candidates = new Map<string, Candidate>();
  for (const f of found) {
    const key = makeKey(url, f.name);
    const timestampSec = f.timestampSec ?? chapters.find((c) => namesMatch(c.text, f.name))?.sec;
    const prev = candidates.get(key);
    // 같은 가게가 타임스탬프 줄과 목록 줄에 두 번 나오면 하나로 합친다
    if (prev) {
      if (prev.appearance.timestampSec === undefined && timestampSec !== undefined) {
        prev.appearance.timestampSec = timestampSec;
      }
      if (!prev.address && f.address) prev.address = f.address;
      continue;
    }
    const appearance: Appearance = {
      source: 'youtube',
      url,
      videoId: video.videoId,
      title: video.title,
      publishedAt: video.publishedAt,
      ...(timestampSec !== undefined ? { timestampSec } : {}),
    };
    candidates.set(key, { key, name: f.name, ...(f.address ? { address: f.address } : {}), context, appearance });
  }

  const reviews: ReviewItem[] = unnamed.map((address) => ({
    kind: 'extract',
    key: `${url}#${address}`,
    reason: '주소는 찾았지만 상호를 확정하지 못함',
    url,
    detail: `${video.title} / ${address}`,
  }));
  return { candidates: [...candidates.values()], reviews };
}

export function extractFromInstagram(post: InstagramRecord): Candidate[] {
  // 스니펫은 잘려 있어 "📍 상호"나 상호·주소가 한 줄에 있는 경우만 믿는다
  const text = `${post.title}\n${post.snippet}`;
  const found = [...extractPins(text), ...extractPairs(text).pairs];
  return found.map(({ name, address }) => ({
    key: makeKey(post.url, name),
    name,
    ...(address ? { address } : {}),
    context: text,
    appearance: {
      source: 'instagram',
      url: post.url,
      title: post.title,
      publishedAt: post.foundAt,
    },
  }));
}

export function extractAll(
  videos: VideoRecord[],
  posts: InstagramRecord[],
  overrides: Override[],
): { candidates: Candidate[]; reviews: ReviewItem[]; videosWithout: number } {
  const candidates: Candidate[] = [];
  const reviews: ReviewItem[] = [];
  let videosWithout = 0;
  for (const video of videos) {
    const r = extractFromVideo(video);
    if (r.candidates.length === 0) videosWithout++;
    candidates.push(...r.candidates);
    reviews.push(...r.reviews);
  }
  for (const post of posts) candidates.push(...extractFromInstagram(post));

  const seen = new Set<string>();
  const kept = candidates.filter((c) => {
    if (seen.has(c.key)) return false;
    seen.add(c.key);
    return !isExcluded(c.name, c.appearance.videoId, overrides);
  });
  return { candidates: kept, reviews, videosWithout };
}
