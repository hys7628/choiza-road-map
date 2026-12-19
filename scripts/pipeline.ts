// 수집 → 추출 → 장소 확정 → 영업 점검을 순서대로 실행하고 data/를 갱신한다.
//   npm run pipeline                 전체
//   npm run pipeline -- --strict     키가 없으면 건너뛰지 않고 실패 (GitHub Actions용)
//   npm run collect                  수집만 (--only=collect)
// 어느 단계든 실패하면 예외로 끝나고, 그때까지 쓴 파일은 캐시(videos/instagram/geocode-cache)뿐이다.

import type {
  ClosedRestaurant,
  GeocodeResult,
  InstagramRecord,
  Override,
  ResearchEntry,
  Restaurant,
  ReviewItem,
  VideoRecord,
} from '../src/types.ts';
import { CHECK_INTERVAL_DAYS, checkStatus, mergeStatusReviews } from './check-status.ts';
import { collectInstagram } from './collect-instagram.ts';
import { collectYoutube } from './collect-youtube.ts';
import { extractAll } from './extract.ts';
import { buildRestaurants, geocodeCandidates, geocodeReviews } from './geocode.ts';
import { env } from './lib/env.ts';
import { readData, writeData, writeRootFile } from './lib/io.ts';
import { mergeCandidates, researchCandidates, researchedVideoIds } from './research.ts';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const only = args.find((a) => a.startsWith('--only='))?.split('=')[1];

/** 필요한 키가 다 있으면 true. 없으면 strict에서는 실패, 아니면 경고 후 건너뜀 */
function hasKeys(step: string, names: string[], optional = false): boolean {
  const missing = names.filter((n) => !env(n));
  if (missing.length === 0) return true;
  if (strict && !optional) throw new Error(`${step}에 필요한 키 없음: ${missing.join(', ')}`);
  console.warn(`⚠ ${step} 건너뜀: ${missing.join(', ')} 없음`);
  return false;
}

// 1. 수집
console.log('1/4 수집');
if (hasKeys('유튜브 수집', ['YOUTUBE_API_KEY'])) {
  const r = await collectYoutube();
  console.log(`  유튜브: 새 영상 ${r.added}편 (전체 ${r.total})`);
}
// 인스타는 보조 출처라 키가 없어도 strict에서 실패시키지 않는다
if (hasKeys('인스타 수집', ['GOOGLE_CSE_API_KEY', 'GOOGLE_CSE_ID', 'INSTAGRAM_HANDLE'], true)) {
  const r = await collectInstagram();
  console.log(`  인스타(구글 검색): 새 게시글 ${r.added}건 (전체 ${r.total})`);
}
if (only === 'collect') process.exit(0);

// 2. 추출
console.log('2/4 추출');
const overrides = readData<Override[]>('overrides.json', []);
const videos = readData<VideoRecord[]>('videos.json', []);
const research = readData<ResearchEntry[]>('research.json', []);
const extracted = extractAll(videos, readData<InstagramRecord[]>('instagram.json', []), overrides);
const researched = researchCandidates(research, videos);
const extractReviews = [...extracted.reviews, ...researched.reviews];

// 설명란 후보 + 조사 후보 (같은 영상의 같은 가게는 하나로 합침)
const candidates = mergeCandidates(extracted.candidates, researched.candidates, overrides);

// 설명란에도 조사 결과에도 가게가 없는 영상 = 다음에 조사할 목록
const covered = new Set([
  ...candidates.map((c) => c.appearance.videoId),
  ...researchedVideoIds(research),
]);
const todo = videos
  .filter((v) => !covered.has(v.videoId))
  .map((v) => ({ videoId: v.videoId, series: v.series ?? '', publishedAt: v.publishedAt, title: v.title }));
writeData('research-todo.json', todo);
console.log(
  `  후보 ${candidates.length}건 (설명란 ${extracted.candidates.length}, 조사 ${researched.candidates.length}), 추출 검토 ${extractReviews.length}건, 조사 대기 영상 ${todo.length}편`,
);

// 3. 장소 확정
console.log('3/4 장소 확정');
const cache = readData<Record<string, GeocodeResult>>('geocode-cache.json', {});
if (hasKeys('장소 확정', ['DATA_GO_KR_API_KEY'])) {
  const { looked } = await geocodeCandidates(candidates, cache, overrides);
  writeData('geocode-cache.json', cache);
  console.log(`  인허가 검색 ${looked}건`);
}
const previous = readData<Restaurant[]>('restaurants.json', []);
const previousClosed = readData<ClosedRestaurant[]>('closed.json', []);
let restaurants = buildRestaurants(candidates, cache, previousClosed, overrides, previous);

// 4. 영업 점검
console.log('4/4 영업 점검');
const previousQueue = readData<ReviewItem[]>('review-queue.json', []);
let newlyClosed: ClosedRestaurant[] = [];
let statusReviews = previousQueue.filter((q) => q.kind === 'status');
if (hasKeys('영업 점검', ['DATA_GO_KR_API_KEY'])) {
  const result = await checkStatus(restaurants);
  restaurants = result.open;
  newlyClosed = result.closed;
  statusReviews = mergeStatusReviews(previousQueue, result.reviews, result.checkedIds);
  console.log(
    `  ${result.checkedIds.size}곳 점검 (${CHECK_INTERVAL_DAYS}일 주기) — 폐업 ${result.closed.length}, 검토 ${result.reviews.length}, 조회 실패 ${result.unknown}`,
  );
}

// 저장
const reviews = [...extractReviews, ...geocodeReviews(candidates, cache), ...statusReviews];
writeData('restaurants.json', restaurants);
writeData('closed.json', [...newlyClosed, ...previousClosed]);
writeData('review-queue.json', reviews);

const previousIds = new Set(previous.map((r) => r.id));
const added = restaurants.filter((r) => !previousIds.has(r.id)).length;
const summary = `맛집 ${restaurants.length}곳 (추가 ${added}, 폐업 ${newlyClosed.length}, 검토 대기 ${reviews.length})`;
writeRootFile('.pipeline-summary', summary);
console.log(`완료: ${summary}`);
