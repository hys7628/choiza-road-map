// "실제 형식" 사례는 최자로드 채널 설명란에서 가게 정보 줄만 옮긴 것이다 (2026-12 확인).

import { describe, expect, it } from 'vitest';
import type { VideoRecord } from '../src/types.ts';
import {
  cleanName,
  extractDiscoveries,
  extractFromVideo,
  extractPairs,
  extractPins,
  extractTitleName,
  isOverseasTitle,
  parseChapters,
  parsePinText,
  toSeconds,
} from './extract.ts';

const video = (description: string, title = '테스트 회차', tags: string[] = []): VideoRecord => ({
  videoId: 'abc123',
  title,
  description,
  publishedAt: '2026-01-01T00:00:00Z',
  tags,
});

describe('toSeconds / parseChapters', () => {
  it('분:초와 시:분:초를 초로 바꾼다', () => {
    expect(toSeconds('12:34')).toBe(754);
    expect(toSeconds('1:02:03')).toBe(3723);
  });

  it('타임스탬프 줄만 챕터로 읽는다', () => {
    expect(parseChapters('00:00 인트로\n아무 말\n03:10 테스트식당')).toEqual([
      { sec: 0, text: '인트로' },
      { sec: 190, text: '테스트식당' },
    ]);
  });
});

describe('cleanName', () => {
  it('이모지·라벨·괄호를 걷어낸다', () => {
    expect(cleanName('📍 테스트식당 :')).toBe('테스트식당');
    expect(cleanName('상호 : 테스트식당')).toBe('테스트식당');
    expect(cleanName('[테스트식당]')).toBe('테스트식당');
    expect(cleanName('1. 테스트식당')).toBe('테스트식당');
  });
});

describe('📍 형식 (실제 형식)', () => {
  it('온더웨이: 해시태그 상호', () => {
    expect(extractPins('📍 #도쿄멘친테이혼포\n🍴 #아부라소바 #라멘집')).toEqual([{ name: '도쿄멘친테이혼포' }]);
  });

  it('다시 쓰는 최자로드: 지역이 붙은 상호', () => {
    expect(extractPins('📍압구정 초원 도산대로점\n🍴통 우설')).toEqual([{ name: '압구정 초원 도산대로점' }]);
  });

  it('로컬콜링: 타임스탬프 + 쉼표로 여러 곳', () => {
    expect(extractPins('00:41 📍 월정교, 술빚는 윤주모 ')).toEqual([
      { name: '월정교', timestampSec: 41 },
      { name: '술빚는 윤주모', timestampSec: 41 },
    ]);
  });

  it('로컬콜링: 네이버 링크·괄호 설명·따옴표', () => {
    expect(parsePinText('동락재 (최부자아카데미) https://naver.me/GG7gfd6O')).toEqual([{ name: '동락재' }]);
    expect(parsePinText("김포금쌀 맛집 '외갓집'")).toEqual([{ name: '외갓집' }]);
  });

  it('온더웨이: 요일과 해외 지명은 상호가 아니다', () => {
    expect(extractPins('📍 월요일, 현대닭내장\n📍 수요일, 산동만두').map((f) => f.name)).toEqual(['현대닭내장', '산동만두']);
    expect(extractPins('📍도쿄')).toEqual([]);
  });

  it('📍 줄에 주소가 같이 있으면 주소도', () => {
    expect(parsePinText('테스트식당 : 서울 중구 동호로7길 14 1층')).toEqual([
      { name: '테스트식당', address: '서울 중구 동호로7길 14 1층' },
    ]);
  });
});

describe('발견 [상호] 형식 (실제 형식)', () => {
  it('시즌9', () => {
    expect(extractDiscoveries('🔍 최자로드 시즌9 | 첫번째 발견 [덕정 뒷고기]\n\n[최자로드 시즌 9]')).toEqual([
      { name: '덕정 뒷고기' },
    ]);
  });

  it('강원특별자치도 특별편 "EP1 [상호]"', () => {
    const description = '🔍 최자로드 강원특별자치도 특별편 | EP1 [정선면옥] \n\n산을 보고, 산을 오르고, 산을 맛볼 수 있는\n강원특별자치도 정선!';
    expect(extractDiscoveries(description)).toEqual([{ name: '정선면옥' }]);
    // 회차 제목 줄의 "강원특별자치도 …"를 주소로 읽어 "최자로드"를 상호로 만들면 안 된다
    expect(extractFromVideo(video(description)).candidates.map((c) => c.name)).toEqual(['정선면옥']);
  });
});

describe('"상호 - 주소" 줄 (최자맛집 쇼츠, 실제 형식)', () => {
  it('상호와 도로명 주소', () => {
    expect(extractPairs('구수한 인테리어\n\n김불시대 - 서울특별시 용산구 한강대로15길 23\n\n#최자맛집 #용산역').pairs).toEqual([
      { name: '김불시대', address: '서울특별시 용산구 한강대로15길 23' },
    ]);
  });
});

describe('주소 줄 형식', () => {
  it('같은 줄에 상호와 주소', () => {
    const { pairs } = extractPairs('테스트식당 : 서울 중구 동호로7길 14 1층 02-123-4567');
    expect(pairs).toEqual([{ name: '테스트식당', address: '서울 중구 동호로7길 14 1층' }]);
  });

  it('상호 줄 다음에 주소 줄', () => {
    const { pairs } = extractPairs('상호: 테스트국밥\n주소: 부산광역시 해운대구 테스트로 12');
    expect(pairs).toEqual([{ name: '테스트국밥', address: '부산광역시 해운대구 테스트로 12' }]);
  });

  it('숫자 없는 지역 언급은 주소로 보지 않는다', () => {
    expect(extractPairs('오늘은 서울 중구 맛집 투어').pairs).toEqual([]);
  });

  it('최자맛집 쇼츠: 상호 없이 주소만 있으면 unnamed (실제 형식)', () => {
    const r = extractPairs('주소 : 제주특별자치도 제주시 무근성7길 16');
    expect(r.pairs).toEqual([]);
    expect(r.unnamed).toEqual(['제주특별자치도 제주시 무근성7길 16']);
  });

  it('통도사 행사 위치처럼 시·도로 시작하지 않는 주소는 무시 (실제 형식)', () => {
    expect(extractPairs('- 위치: 양산시 하북면 통도사로 108, 통도사 경내')).toEqual({ pairs: [], unnamed: [] });
  });
});

describe('제목 = 설명란 첫 줄 형식 (최자맛집 쇼츠, 실제 형식)', () => {
  it('제목과 첫 줄이 같은 짧은 이름이면 상호', () => {
    expect(extractTitleName('하동진', '하동진\n시큰달큰한 간장 소스 위에 담겨 나오는 쫄깃한 꼬리찜')).toBe('하동진');
    expect(extractTitleName('문배동 육칼', '문배동 육칼\n육개장 칼국수')).toBe('문배동 육칼');
  });

  it('제목 뒤 게스트 표기와 보이지 않는 문자는 무시', () => {
    expect(extractTitleName('202호 \u200b\u2060w/ @haeriporter', '202호\n\u200b위치를 알아도 비밀번호를 모르면')).toBe('202호');
  });

  it('긴 문장 제목이나 첫 줄이 다르면 상호로 보지 않음', () => {
    expect(extractTitleName('가장 제주스러운 음식', '가장 제주스러운 음식\n각재기국')).toBeUndefined();
    expect(extractTitleName('하영슈퍼', "동대문 닭한마리의 추가 옵션\n가맥집 '하영슈퍼'")).toBeUndefined();
    expect(extractTitleName('서촌 중국', '')).toBeUndefined();
  });

  it('extractFromVideo는 다른 형식이 없을 때만 제목 상호를 쓴다', () => {
    expect(extractFromVideo(video('팔공\n11시 20분 오픈', '팔공')).candidates.map((c) => c.name)).toEqual(['팔공']);
    expect(
      extractFromVideo(video('📍 을지갈매기\n을지갈매기', '을지갈매기')).candidates.map((c) => c.name),
    ).toEqual(['을지갈매기']);
  });
});

describe('extractFromVideo', () => {
  it('타임스탬프 줄과 목록 줄에 같은 가게가 나오면 하나로 합친다', () => {
    const { candidates } = extractFromVideo(
      video('04:43 📍 경주교동법주\n\n📍 경주교동법주 https://naver.me/5jJNkrI9\n📍 교리김밥 https://naver.me/x'),
    );
    expect(candidates.map((c) => [c.name, c.appearance.timestampSec])).toEqual([
      ['경주교동법주', 283],
      ['교리김밥', undefined],
    ]);
  });

  it('챕터에서 등장 시점을 찾고, 지역 근거용 원문을 남긴다', () => {
    const { candidates } = extractFromVideo(
      video('05:30 테스트식당 등장\n\n📍 테스트식당', '신사동 편', ['신사동맛집']),
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.appearance.timestampSec).toBe(330);
    expect(candidates[0]!.key).toBe('https://www.youtube.com/watch?v=abc123#테스트식당');
    expect(candidates[0]!.context).toContain('신사동맛집');
  });

  it('상호가 없는 본편 설명란에서는 아무것도 뽑지 않는다 (시즌8 실제 형식)', () => {
    const r = extractFromVideo(video('신설동에 진짜 잘하는 순댓국 집인데 두 개가 없어.\n#더밥스튜디오 #최자로드 #최자로드8'));
    expect(r).toEqual({ candidates: [], reviews: [] });
  });

  it('해외 편은 건너뛴다', () => {
    expect(isOverseasTitle('최자로드 도쿄 편')).toBe(true);
    expect(isOverseasTitle('도쿄에서 요즘 엄청 핫하다는 Tea 베이스 칵테일 바. CHA 恵比寿')).toBe(true);
    expect(isOverseasTitle('최자로드 서울 편')).toBe(false);
    expect(extractFromVideo(video('📍 테스트식당', '오사카 3박 4일')).candidates).toEqual([]);
  });
});
