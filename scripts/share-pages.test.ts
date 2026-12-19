import { describe, expect, it } from 'vitest';
import restaurants from '../data/restaurants.json';
import { shopIdFromPath, shopPath, shopUrl } from '../src/lib/share.ts';
import type { Restaurant } from '../src/types.ts';
import { shopPage, withShareTags } from './share-pages.ts';

const all = restaurants as Restaurant[];

describe('가게 공유 주소', () => {
  it('모든 가게의 주소에서 같은 관리번호를 되찾는다', () => {
    for (const r of all) {
      expect(shopIdFromPath(new URL(shopUrl(r.id)).pathname)).toBe(r.id);
      expect(shopIdFromPath(`/${shopPath(r.id)}`)).toBe(r.id);
    }
  });
  it('첫 화면 주소에는 가게가 없다', () => {
    expect(shopIdFromPath('/choiza-road-map/')).toBeNull();
    expect(shopIdFromPath('/')).toBeNull();
  });
});

describe('미리보기 태그', () => {
  const html = '<head><title>최자로드 맛집 지도</title></head>';
  it('가게 이름·주소·공유 주소를 넣는다', () => {
    const out = withShareTags(html, shopPage(all[0]!));
    expect(out).toContain(`<meta property="og:title" content="${all[0]!.name} | 최자로드 맛집 지도" />`);
    expect(out).toContain(all[0]!.address);
    expect(out).toContain(`<meta property="og:url" content="${shopUrl(all[0]!.id)}" />`);
    expect(out.match(/<title>/g)).toHaveLength(1);
  });
  it('영상 제목의 특수문자가 태그를 깨지 않는다', () => {
    const out = withShareTags(html, { title: 'a "b" <c> $& d', description: 'x & y', url: 'https://example.com/' });
    expect(out).toContain('content="a &quot;b&quot; &lt;c&gt; $&amp; d"');
    expect(out).toContain('content="x &amp; y"');
  });
  it('title이 없으면 조용히 넘어가지 않는다', () => {
    expect(() => withShareTags('<head></head>', shopPage(all[0]!))).toThrow();
  });
});
