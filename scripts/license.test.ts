import { describe, expect, it } from 'vitest';
// 앞의 두 건은 "은주정" 실제 응답(2026-12-19, 전화번호만 지움).
// 뒤의 두 건(폐업, 좌표 없음)은 서울시 공개 샘플 값을 같은 구조로 옮긴 것으로, 인허가일자와 빈 좌표는 예시다.
import fixture from './__fixtures__/license-info.json' with { type: 'json' };
import { licenseState, parseLicenseResponse, tmToLatLng, toLicensePlace } from './lib/license.ts';
import { matchName } from './lib/normalize.ts';

describe('인허가 응답 해석', () => {
  const { rows, total } = parseLicenseResponse(fixture);
  const [open, , closed, noCoord] = rows.map((r) => toLicensePlace(r, 'general'));

  it('업소 정보를 꺼낸다', () => {
    expect(total).toBe(4);
    expect(open).toMatchObject({ id: '3010000-101-2016-00418', orgCode: '3010000', name: '은주정황금관', bizType: '한식', status: '영업/정상', licensedOn: '2016-12-30' });
    expect(open).not.toHaveProperty('closedOn');
    expect(closed).toMatchObject({ status: '폐업', closedOn: '2003-11-04' });
    expect(noCoord).not.toHaveProperty('lat');
  });

  it('한 건이면 배열이 아닐 수 있고, 0건은 빈 배열', () => {
    expect(parseLicenseResponse({ response: { body: { totalCount: 1, items: { item: rows[0]! } } } }).rows).toHaveLength(1);
    expect(parseLicenseResponse({ response: { body: { totalCount: 0, items: '' } } }).rows).toEqual([]);
  });

  it('오류 응답은 빈 결과로 보지 않고 예외를 던진다', () => {
    expect(() => parseLicenseResponse({ response: { header: { resultCode: '22', resultMsg: '한도 초과' } } })).toThrow('한도 초과');
    expect(() => parseLicenseResponse({})).toThrow();
    expect(() => parseLicenseResponse({ response: { body: { totalCount: 5, items: '' } } })).toThrow();
  });
});

describe('tmToLatLng', () => {
  it('EPSG:5174로 변환하면 실제 위치(OpenStreetMap)와 100m 안에서 맞는다', () => {
    const p = tmToLatLng('197559.48834131     ', '448114.416092885    ')!;
    expect(Math.abs(p.lat - 37.53499)).toBeLessThan(0.001);
    expect(Math.abs(p.lng - 126.9727)).toBeLessThan(0.001);
  });
  it('비었거나 국내가 아닌 좌표는 버린다', () => {
    expect(tmToLatLng('', null)).toBeUndefined();
    expect(tmToLatLng('0', '0')).toBeUndefined();
    expect(tmToLatLng('99999999', '1')).toBeUndefined();
  });
});

describe('licenseState', () => {
  it.each([
    ['영업/정상', 'open'],
    ['휴업', 'open'],
    ['폐업', 'closed'],
    ['취소/말소/만료/정지/중지', 'other'],
    ['', 'other'],
  ])('%s → %s', (status, expected) => {
    expect(licenseState({ status })).toBe(expected);
  });
});

describe('matchName', () => {
  it.each([
    ['문배동육칼', '문배동 육칼', 'exact'],
    ['(주)은주정', '은주정', 'exact'],
    ['초원 도산대로점', '초원', 'exact'],
    ['중국반점', '중국', 'none'],
    ['미우만두', '미우', 'none'],
    ['원조 함경도찹쌀순대', '함경도찹쌀순대', 'partial'],
    ['', '미우', 'none'],
  ])('%s ~ %s → %s', (a, b, expected) => {
    expect(matchName(a, b)).toBe(expected);
  });
});
