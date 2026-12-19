import { describe, expect, it } from 'vitest';
import type { LicensePlace, ResearchEntry, VideoRecord } from '../src/types.ts';
import { pickPlace } from './geocode.ts';
import { mergeCandidates, researchCandidates, researchedVideoIds } from './research.ts';

const videos: VideoRecord[] = [
  { videoId: 'v1', title: '토렴식 순대국 EP.1', description: '간판 없는 순대국집', publishedAt: '2023-07-13T00:00:00Z' },
];

const entries: ResearchEntry[] = [
  {
    videoId: 'v1',
    name: '테스트순대국',
    region: '서울 동대문구 신설동',
    confidence: 'high',
    sources: ['https://example.com/blog'],
  },
  { videoId: 'v2', notFound: true, note: '자료 없음' },
  { videoId: 'v3', overseas: true },
  { videoId: 'v4', name: '출처없는집', region: '서울', confidence: 'medium', sources: [] },
];

describe('researchCandidates', () => {
  const { candidates, reviews } = researchCandidates(entries, videos);

  it('조사한 상호를 영상 정보와 묶어 후보로 만든다', () => {
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      key: 'https://www.youtube.com/watch?v=v1#테스트순대국',
      name: '테스트순대국',
      appearance: { videoId: 'v1', title: '토렴식 순대국 EP.1', publishedAt: '2023-07-13T00:00:00Z' },
    });
  });

  it('출처 없는 조사 결과는 후보로 쓰지 않고 검토로 보낸다', () => {
    expect(reviews.map((r) => r.detail)).toEqual(['출처없는집']);
  });

  it('조사한 지역이 장소 확정의 지역 근거가 된다', () => {
    const place: LicensePlace = {
      id: 'p1',
      service: 'general',
      orgCode: '3050000',
      name: '테스트순대국',
      bizType: '한식',
      status: '영업/정상',
      roadAddress: '서울특별시 동대문구 왕산로 1 (신설동)',
      lotAddress: '서울특별시 동대문구 신설동 1',
      lat: 37.5,
      lng: 127,
    };
    const elsewhere = { ...place, id: 'p2', roadAddress: '부산광역시 중구 중앙대로 1', lotAddress: '부산광역시 중구 1' };
    expect(pickPlace(candidates[0]!, [place, elsewhere])).toMatchObject({ status: 'ok', place: { id: 'p1' } });
  });

  it('못 찾음·해외도 조사 완료로 친다', () => {
    expect([...researchedVideoIds(entries)].sort()).toEqual(['v1', 'v2', 'v3', 'v4']);
  });

  it('영상 정보가 아직 없으면 후보를 만들지 않는다 (제목 없는 카드 방지)', () => {
    const only = researchCandidates([{ ...entries[0]!, videoId: 'unknown' } as ResearchEntry], videos);
    expect(only.candidates).toEqual([]);
  });

  it('챕터 시점을 등장 시점으로 쓴다', () => {
    const [c] = researchCandidates([{ ...entries[0]!, timestampSec: 84 } as ResearchEntry], videos).candidates;
    expect(c?.appearance.timestampSec).toBe(84);
  });
});

describe('mergeCandidates', () => {
  const [research] = researchCandidates(
    [{ videoId: 'v1', name: '테스트순대국', region: '서울 동대문구 신설동', address: '서울 동대문구 하정로 1', timestampSec: 84, confidence: 'high', sources: ['https://example.com'] }],
    videos,
  ).candidates;
  const fromDescription = { ...research!, context: '토렴식 순대국 EP.1', appearance: { ...research!.appearance } };
  delete fromDescription.address;
  delete fromDescription.appearance.timestampSec;

  it('같은 가게는 하나로 합치고 조사한 지역·주소·시점을 채운다', () => {
    const merged = mergeCandidates([fromDescription], [research!], []);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.context.split('\n')[0]).toBe('서울 동대문구 신설동');
    expect(merged[0]!.address).toBe('서울 동대문구 하정로 1');
    expect(merged[0]!.appearance.timestampSec).toBe(84);
    // 원본 후보는 바꾸지 않는다
    expect(fromDescription.context).toBe('토렴식 순대국 EP.1');
  });

  it('overrides에서 제외한 가게는 조사 결과로도 들어오지 않는다', () => {
    expect(mergeCandidates([], [research!], [{ type: 'exclude', name: '테스트순대국', reason: '테스트' }])).toEqual([]);
  });
});
