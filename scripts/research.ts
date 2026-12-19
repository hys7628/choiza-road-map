// data/research.json(웹 조사 결과)을 가게 후보로 바꾼다.
// 설명란에서 뽑은 후보와 같은 key를 쓰므로, 같은 가게가 양쪽에 있으면 하나로 합쳐진다.

import type { Candidate, Override, ResearchEntry, ReviewItem, VideoRecord } from '../src/types.ts';
import { isExcluded, makeKey } from './extract.ts';

type Named = Extract<ResearchEntry, { name: string }>;
const isNamed = (e: ResearchEntry): e is Named => 'name' in e;

export function researchCandidates(
  entries: ResearchEntry[],
  videos: VideoRecord[],
): { candidates: Candidate[]; reviews: ReviewItem[] } {
  const byId = new Map(videos.map((v) => [v.videoId, v]));
  const candidates: Candidate[] = [];
  const reviews: ReviewItem[] = [];

  for (const entry of entries.filter(isNamed)) {
    const url = `https://www.youtube.com/watch?v=${entry.videoId}`;
    if (entry.sources.length === 0) {
      reviews.push({ kind: 'extract', key: `research:${url}#${entry.name}`, reason: '조사 결과에 출처가 없음', url, detail: entry.name });
      continue;
    }
    const video = byId.get(entry.videoId);
    // 영상 정보가 아직 수집되지 않았으면 다음 실행 때 다시 본다 (제목·날짜 없는 카드를 만들지 않음)
    if (!video) continue;
    candidates.push({
      key: makeKey(url, entry.name),
      name: entry.name,
      ...(entry.address ? { address: entry.address } : {}),
      // 조사한 지역을 맨 앞에 둬서 장소 확정의 지역 근거가 되게 한다
      context: [entry.region, video.title, video.description, ...(video.tags ?? [])].join('\n'),
      appearance: {
        source: 'youtube',
        url,
        videoId: entry.videoId,
        title: video.title,
        publishedAt: video.publishedAt,
        ...(entry.timestampSec !== undefined ? { timestampSec: entry.timestampSec } : {}),
      },
    });
  }
  return { candidates, reviews };
}

/**
 * 설명란 후보와 조사 후보를 합친다. 같은 영상의 같은 가게(같은 key)는 하나로 만들고,
 * 설명란 쪽에 없는 지역·주소·타임스탬프를 조사 결과에서 채운다.
 */
export function mergeCandidates(extracted: Candidate[], researched: Candidate[], overrides: Override[]): Candidate[] {
  const byKey = new Map(extracted.map((c) => [c.key, { ...c, appearance: { ...c.appearance } }]));
  for (const r of researched) {
    if (isExcluded(r.name, r.appearance.videoId, overrides)) continue;
    const prev = byKey.get(r.key);
    if (!prev) {
      byKey.set(r.key, r);
      continue;
    }
    prev.context = `${r.context.split('\n')[0]}\n${prev.context}`;
    if (!prev.address && r.address) prev.address = r.address;
    if (prev.appearance.timestampSec === undefined && r.appearance.timestampSec !== undefined) {
      prev.appearance.timestampSec = r.appearance.timestampSec;
    }
  }
  return [...byKey.values()];
}

/** 조사가 끝난 영상 (상호를 찾았거나, 못 찾았거나, 해외라서 뺀 것) */
export function researchedVideoIds(entries: ResearchEntry[]): Set<string> {
  return new Set(entries.map((e) => e.videoId).filter(Boolean));
}
