import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import restaurants from './data/restaurants.json' with { type: 'json' };
import { sharePages } from './scripts/share-pages.ts';
import { SITE_URL } from './src/lib/share.ts';
import type { Restaurant } from './src/types.ts';

export default defineConfig(({ command, isPreview }) => ({
  plugins: [react(), sharePages(restaurants as Restaurant[])],
  // 가게별 페이지(/s/관리번호/)도 같은 파일을 쓰므로 배포 경로(/저장소이름/)를 절대 경로로 쓴다
  base: command === 'build' || isPreview ? new URL(SITE_URL).pathname : '/',
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
}));
