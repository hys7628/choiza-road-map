// 구글 Programmable Search(Custom Search JSON API) 결과의 제목·스니펫·URL만 모은다.
// instagram.com에는 요청을 보내지 않는다 (약관상 자동 수집 금지, 로그인 필요).

import type { InstagramRecord } from '../src/types.ts';
import { requireEnv } from './lib/env.ts';
import { fetchJson } from './lib/http.ts';
import { readData, writeData } from './lib/io.ts';

type SearchResponse = {
  items?: { link: string; title: string; snippet: string }[];
};

/** 검색어 하나당 최대 10페이지(100건)까지. 무료 한도는 하루 100쿼리 */
const QUERIES = ['최자로드', '맛집', '📍'];
const PAGES_PER_QUERY = 3;

export async function collectInstagram(): Promise<{ added: number; total: number }> {
  const key = requireEnv('GOOGLE_CSE_API_KEY');
  const cx = requireEnv('GOOGLE_CSE_ID');
  const handle = requireEnv('INSTAGRAM_HANDLE');

  const existing = readData<InstagramRecord[]>('instagram.json', []);
  const known = new Set(existing.map((r) => r.url));
  const fresh: InstagramRecord[] = [];
  const now = new Date().toISOString();

  for (const keyword of QUERIES) {
    for (let page = 0; page < PAGES_PER_QUERY; page++) {
      const params = new URLSearchParams({
        key,
        cx,
        q: `site:instagram.com/${handle} ${keyword}`,
        start: String(page * 10 + 1),
        num: '10',
      });
      const res = await fetchJson<SearchResponse>(
        `https://www.googleapis.com/customsearch/v1?${params}`,
      );
      const items = res.items ?? [];
      for (const item of items) {
        // 게시글(/p/, /reel/)만. 프로필·태그 페이지는 제외
        if (!/instagram\.com\/(?:[^/]+\/)?(?:p|reel)\//.test(item.link)) continue;
        if (known.has(item.link)) continue;
        known.add(item.link);
        fresh.push({ url: item.link, title: item.title, snippet: item.snippet, foundAt: now });
      }
      if (items.length < 10) break;
    }
  }

  writeData('instagram.json', [...fresh, ...existing]);
  return { added: fresh.length, total: existing.length + fresh.length };
}
