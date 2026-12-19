import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { SITE_NAME, SITE_URL, shopPath, shopUrl } from '../src/lib/share.ts';
import type { Restaurant } from '../src/types.ts';

type Page = { title: string; description: string; url: string };

const escapeHtml = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const TITLE = /<title>[^<]*<\/title>/;

/** 카카오톡 등은 스크립트를 실행하지 않으므로 미리보기 태그를 HTML에 직접 넣는다 */
export function withShareTags(html: string, page: Page): string {
  if (!TITLE.test(html)) throw new Error('index.html에 <title>이 없어 미리보기 태그를 넣을 수 없습니다.');
  const og = (name: string, value: string) => `<meta property="og:${name}" content="${escapeHtml(value)}" />`;
  const tags = [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(page.url)}" />`,
    og('type', 'website'),
    og('locale', 'ko_KR'),
    og('site_name', SITE_NAME),
    og('title', page.title),
    og('description', page.description),
    og('url', page.url),
    og('image', `${SITE_URL}og.jpg`),
    og('image:width', '1200'),
    og('image:height', '630'),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  return html.replace(TITLE, () => tags.join('\n    '));
}

export const homePage = (count: number): Page => ({
  title: SITE_NAME,
  description: `최자로드에 나온 국내 맛집 ${count}곳을 3D 지도에서 찾아보세요. 팬이 만든 비공식 지도예요.`,
  url: SITE_URL,
});

export const shopPage = (r: Restaurant): Page => ({
  title: `${r.name} | ${SITE_NAME}`,
  description: `${r.category} · ${r.address} · 나온 영상: ${r.appearances.map((a) => a.title).join(', ')}`,
  url: shopUrl(r.id),
});

/** 빌드가 끝나면 첫 화면, 가게별 페이지, 404 페이지를 만든다. 모두 같은 앱이고 미리보기 태그만 다르다 */
export function sharePages(restaurants: Restaurant[]): Plugin {
  let outDir = 'dist';
  return {
    name: 'share-pages',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    async closeBundle() {
      const html = await readFile(join(outDir, 'index.html'), 'utf8');
      const home = withShareTags(html, homePage(restaurants.length));
      await writeFile(join(outDir, 'index.html'), home);
      // 폐업해 사라진 가게의 공유 링크도 지도로 이어지게 한다
      await writeFile(join(outDir, '404.html'), home);
      await Promise.all(
        restaurants.map(async (r) => {
          const dir = join(outDir, shopPath(r.id));
          await mkdir(dir, { recursive: true });
          await writeFile(join(dir, 'index.html'), withShareTags(html, shopPage(r)));
        }),
      );
    },
  };
}
