import { describe, expect, it } from 'vitest';
import type { Candidate, ClosedRestaurant, GeocodeResult, LicensePlace, Override } from '../src/types.ts';
import {
  buildingAddress,
  buildRestaurants,
  normalizeCategory,
  pickPlace,
  regionHints,
  regionTokens,
  roadFilters,
  searchNames,
} from './geocode.ts';
import { parseRegion } from './lib/normalize.ts';

const place = (over: Partial<LicensePlace> = {}): LicensePlace => ({
  id: '1',
  service: 'general',
  orgCode: '3010000',
  name: '테스트식당',
  bizType: '한식',
  status: '영업/정상',
  roadAddress: '서울특별시 중구 테스트로 1 (신당동)',
  lotAddress: '서울특별시 중구 신당동 1',
  lat: 37.5,
  lng: 127,
  licensedOn: '2010-01-01',
  ...over,
});

const candidate = (over: Partial<Candidate> = {}): Candidate => ({
  key: 'https://www.youtube.com/watch?v=v1#테스트식당',
  name: '테스트식당',
  address: '서울특별시 중구 테스트로 1',
  context: '',
  appearance: {
    source: 'youtube',
    url: 'https://www.youtube.com/watch?v=v1',
    videoId: 'v1',
    title: '1화',
    publishedAt: '2026-01-01T00:00:00Z',
  },
  ...over,
});

describe('parseRegion', () => {
  it('시·도 이름을 짧은 형태로 맞춘다', () => {
    expect(parseRegion('서울특별시 중구 테스트로 1')).toEqual({ sido: '서울', sigungu: '중구' });
    expect(parseRegion('경기 성남시 분당구 테스트로 1')).toEqual({ sido: '경기', sigungu: '성남시 분당구' });
    expect(parseRegion('전남광주통합특별시 광산구 평동로 425')).toEqual({ sido: '광주', sigungu: '광산구' });
    expect(parseRegion('전남광주통합특별시 여수시 하멜로 8')).toEqual({ sido: '전남', sigungu: '여수시' });
    expect(parseRegion('세종특별자치시 테스트로 1')).toEqual({ sido: '세종', sigungu: '' });
  });
});

describe('pickPlace', () => {
  it('이름·지역이 맞는 곳이 하나면 확정', () => {
    expect(pickPlace(candidate(), [place(), place({ id: '2', name: '딴집' })])).toMatchObject({ status: 'ok', place: { id: '1' } });
  });

  it('다른 지역의 같은 이름은 고르지 않는다 (구 이름이 같아도)', () => {
    const busan = place({ roadAddress: '부산광역시 중구 테스트로 1', lotAddress: '부산광역시 중구 1' });
    expect(pickPlace(candidate(), [busan]).status).toBe('not_found');
  });

  it('여러 개면 건물 주소로 좁히고, 그래도 여럿이면 확정하지 않는다', () => {
    const other = place({ id: '2', roadAddress: '서울특별시 중구 다른로 5', lat: 37.56 });
    expect(pickPlace(candidate(), [other, place()])).toMatchObject({ status: 'ok', place: { id: '1' } });
    const noNumber = candidate({ address: '서울 중구' });
    expect(pickPlace(noNumber, [other, place()]).status).toBe('ambiguous');
  });

  it('설명란 주소와 다른 건물의 지점은 확정하지 않는다 (광화문국밥)', () => {
    const branch = place({ roadAddress: '서울특별시 중구 퇴계로 77, 13층 (충무로1가)' });
    expect(pickPlace(candidate(), [branch]).status).toBe('ambiguous');
  });

  it('영상보다 늦게 생긴 지점은 빼고 고른다 (일억조, 동화가든)', () => {
    const newer = place({ id: '2', name: '테스트식당 공항점', roadAddress: '서울특별시 중구 다른로 5', lat: 37.56, licensedOn: '2026-06-01' });
    const c = candidate({ address: undefined, context: '서울 중구' });
    expect(pickPlace(c, [newer, place()])).toMatchObject({ status: 'ok', place: { id: '1' } });
  });

  it('바로 옆 건물까지 쓰는 같은 이름은 한 곳으로 본다 (남영돈)', () => {
    const c = candidate({ address: undefined, context: '서울 중구 신당동' });
    const next = place({ id: '2', roadAddress: '서울특별시 중구 테스트로 3', lat: 37.5002, licensedOn: '2020-01-01' });
    expect(pickPlace(c, [next, place()])).toMatchObject({ status: 'ok', place: { id: '1' } });
  });

  it('같은 건물에 인허가가 여러 건이면 가장 오래된 것', () => {
    const upstairs = place({ id: '2', roadAddress: '서울특별시 중구 테스트로 1, 2층 (신당동)', licensedOn: '2015-01-01' });
    expect(pickPlace(candidate(), [upstairs, place()])).toMatchObject({ status: 'ok', place: { id: '1' } });
  });

  it('폐업한 기록은 고르지 않고, 폐업만 있으면 이유에 남긴다', () => {
    const closed = place({ id: '0', status: '폐업', closedOn: '2020-05-01' });
    expect(pickPlace(candidate(), [closed, place()])).toMatchObject({ status: 'ok', place: { id: '1' } });
    const r = pickPlace(candidate(), [closed]);
    expect(r).toMatchObject({ status: 'not_found', reason: expect.stringContaining('폐업 2020-05-01') });
  });

  it('영상보다 늦게 인허가된 곳, 좌표 없는 곳, 결과가 잘린 검색은 검토로', () => {
    expect(pickPlace(candidate(), [place({ licensedOn: '2026-06-01' })]).status).toBe('ambiguous');
    expect(pickPlace(candidate(), [place({ lat: undefined, lng: undefined })]).status).toBe('ambiguous');
    expect(pickPlace(candidate(), [place()], true).status).toBe('ambiguous');
  });
});

describe('pickPlace — 주소 없는 후보 (📍 상호만 있는 영상)', () => {
  const noAddress = (context: string, name = '초원') => candidate({ name, address: undefined, context });
  const gangnam = place({
    id: 'g',
    name: '초원 도산대로점',
    roadAddress: '서울특별시 강남구 도산대로 1 (신사동)',
    lotAddress: '서울특별시 강남구 신사동 1-1',
  });
  const busan = place({
    id: 'b',
    name: '초원',
    roadAddress: '부산광역시 해운대구 해운대로 1 (우동)',
    lotAddress: '부산광역시 해운대구 우동 1',
  });

  it('영상 원문에 그 가게의 지역 이름이 있으면 확정', () => {
    expect(pickPlace(noAddress('#강남맛집 #한우'), [gangnam, busan])).toMatchObject({ status: 'ok', place: { id: 'g' } });
    expect(pickPlace(noAddress('신사동에서'), [gangnam, busan])).toMatchObject({ status: 'ok', place: { id: 'g' } });
  });

  it('후보가 하나뿐이어도 지역 근거가 없으면 확정하지 않는다', () => {
    expect(pickPlace(noAddress('오늘도 맛있게'), [busan]).status).toBe('ambiguous');
  });

  it('상호에 든 지명은 지역 근거가 아니다 (여수식당, 영동식당)', () => {
    const yeosu = place({ name: '여수식당', roadAddress: '전남광주통합특별시 여수시 하멜로 8 (고소동)', lotAddress: '' });
    expect(pickPlace(noAddress('여수식당\n경리단 골목', '여수식당'), [yeosu]).status).toBe('ambiguous');
    expect(pickPlace(noAddress('여수식당\n여수 밤바다', '여수식당'), [yeosu])).toMatchObject({ status: 'ok' });
  });

  it('상호 앞에 붙은 실제 지역은 떼고 맞춘다 (보은 김천식당)', () => {
    const boeun = place({ name: '김천식당', roadAddress: '충청북도 보은군 보은읍 삼산로 1', lotAddress: '' });
    expect(pickPlace(noAddress('맛집', '보은 김천식당'), [boeun])).toMatchObject({ status: 'ok' });
    const other = place({ name: '김천식당', roadAddress: '서울특별시 중구 테스트로 1', lotAddress: '' });
    expect(pickPlace(noAddress('맛집', '보은 김천식당'), [other]).status).not.toBe('ok');
  });

  it('조사한 region이 시·도뿐이면 동네 이름 근거가 더 필요하다', () => {
    expect(pickPlace(noAddress('서울\n맛있는 집'), [gangnam]).status).toBe('ambiguous');
    expect(pickPlace(noAddress('서울\n신사동 맛집'), [gangnam])).toMatchObject({ status: 'ok' });
  });

  it('같은 구에 둘이면 동 이름으로 좁힌다', () => {
    const cheongdam = place({ id: 'c', name: '초원', roadAddress: '서울특별시 강남구 삼성로 9 (청담동)', lotAddress: '서울특별시 강남구 청담동 9', lat: 37.52 });
    expect(pickPlace(noAddress('서울 강남구 청담동\n한우'), [gangnam, cheongdam])).toMatchObject({ status: 'ok', place: { id: 'c' } });
    expect(pickPlace(noAddress('서울 강남구\n한우'), [gangnam, cheongdam]).status).toBe('ambiguous');
  });

  it('일부만 같은 상호는 시·군·구를 알 때만 확정', () => {
    const p = place({ name: '원조 함경도찹쌀순대' });
    expect(pickPlace(noAddress('서울 중구 신당동', '함경도찹쌀순대'), [p])).toMatchObject({ status: 'ok' });
    expect(pickPlace(noAddress('신당동 순대', '함경도찹쌀순대'), [p]).status).toBe('ambiguous');
  });
});

describe('검색 조건', () => {
  it('띄어쓰기와 지점명을 바꿔 가며 찾는다', () => {
    expect(searchNames('문배동 육칼')).toEqual(['문배동 육칼', '문배동육칼']);
    expect(searchNames('산지해장국 노형직영점')).toEqual(['산지해장국 노형직영점', '산지해장국노형직영점', '산지해장국']);
  });

  it('아는 지역까지만 주소 조건으로 쓴다', () => {
    const c = (context: string, address?: string) => ({ context, address });
    expect(roadFilters(c('서울 용산구 삼각지\n…'))).toEqual(['용산구']);
    expect(roadFilters(c('', '경기도 성남시 분당구 테스트로 1'))).toEqual(['성남시 분당구']);
    expect(roadFilters(c('서울'))).toEqual(['서울']);
    expect(roadFilters(c('전남'))).toEqual([undefined]);
    expect(roadFilters(c('#강남맛집'))).toEqual([undefined]);
  });

  it('건물 주소만 뽑는다', () => {
    expect(buildingAddress('서울특별시 용산구 원효로89길 23, 2층 (원효로1가)')).toBe('서울 용산구 원효로89길 23');
    expect(buildingAddress('서울 중구')).toBe('');
  });
});

describe('regionTokens / regionHints', () => {
  it('주소에서 구·동·도로 이름을 뽑는다', () => {
    const tokens = regionTokens(
      place({ lotAddress: '서울특별시 중구 을지로3가 1 무슨빌딩', roadAddress: '서울특별시 중구 충무로7길 1, 2층 (을지로3가)' }),
    );
    expect(tokens).toEqual(expect.arrayContaining(['중구', '을지로3가', '을지로', '충무로']));
    expect(regionTokens(place({ lotAddress: '서울특별시 중구 명동2가 1' }))).toContain('명동');
    expect(tokens).not.toContain('중');
    expect(tokens).not.toContain('무슨빌딩');
  });

  it('지역 해시태그를 검색어 보조로 뽑고 해외 지명은 뺀다', () => {
    expect(regionHints('🍴 #아부라소바 #라멘집 #일식 #도쿄맛집 #강남맛집')).toEqual(['강남']);
  });
});

describe('normalizeCategory', () => {
  it.each([
    ['한식', '한우촌', '고기'],
    ['한식', '동백횟집', '해산물'],
    ['한식', '시장국밥', '국밥·탕'],
    ['한식', '농민백암순대', '국밥·탕'],
    ['한식', '신림순대곱창볶음', '고기'],
    ['한식', '명랑막국수', '면'],
    ['식육(숯불구이)', '남영돈', '고기'],
    ['중국식', '띵호와', '중식'],
    ['호프/통닭', '생활맥주', '술집'],
    ['까페', '아무집', '카페·디저트'],
    ['한식', '은주정', '한식'],
    ['뷔페식', '아무집', '기타'],
  ])('%s / %s → %s', (bizType, name, expected) => {
    expect(normalizeCategory(bizType, name)).toBe(expected);
  });
});

describe('buildRestaurants', () => {
  const ok = (p: LicensePlace): GeocodeResult => ({ status: 'ok', place: p, checkedAt: '2026-01-01T00:00:00Z' });

  it('같은 가게의 여러 회차를 하나로 묶고, 폐업 명단은 뺀다', () => {
    const c1 = candidate();
    const c2 = candidate({
      key: 'https://www.youtube.com/watch?v=v2#테스트식당',
      appearance: { ...c1.appearance, url: 'https://www.youtube.com/watch?v=v2', videoId: 'v2', publishedAt: '2026-02-01T00:00:00Z' },
    });
    const c3 = candidate({ key: 'x#폐업집', name: '폐업집' });
    const cache = { [c1.key]: ok(place()), [c2.key]: ok(place()), [c3.key]: ok(place({ id: '9' })) };
    const closed = [{ id: '9' } as ClosedRestaurant];

    const result = buildRestaurants([c1, c2, c3], cache, closed, [], []);
    expect(result).toHaveLength(1);
    expect(result[0]!.appearances.map((a) => a.videoId)).toEqual(['v2', 'v1']);
    expect(result[0]).toMatchObject({ sido: '서울', sigungu: '중구', lat: 37.5, lng: 127 });
  });

  it('이름은 영상에 나온 상호를 쓰고, 등록 상호는 점검용으로 남긴다', () => {
    const c = candidate();
    const [r] = buildRestaurants([c], { [c.key]: ok(place({ name: '(주)테스트식당' })) }, [], [], []);
    expect(r).toMatchObject({ name: '테스트식당', license: { name: '(주)테스트식당', orgCode: '3010000' } });
  });

  it('patch 오버라이드와 이전 점검 시각을 반영한다', () => {
    const c = candidate();
    const overrides: Override[] = [{ type: 'patch', id: '1', fields: { name: '고친이름' } }];
    const previous = [{ id: '1', lastCheckedAt: '2026-03-01' }] as never;
    const [r] = buildRestaurants([c], { [c.key]: ok(place()) }, [], overrides, previous);
    expect(r).toMatchObject({ name: '고친이름', lastCheckedAt: '2026-03-01' });
  });
});
