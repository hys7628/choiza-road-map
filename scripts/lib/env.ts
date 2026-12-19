import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

if (existsSync(`${ROOT}.env`)) process.loadEnvFile(`${ROOT}.env`);

export function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export function requireEnv(name: string): string {
  const value = env(name);
  if (!value) throw new Error(`환경변수 ${name}가 비어 있습니다. .env.example을 참고하세요.`);
  return value;
}

/** `tsx scripts/x.ts`로 직접 실행됐는지 (다른 스크립트에서 import된 게 아닌지) */
export function isMain(importMetaUrl: string): boolean {
  const entry = process.argv[1];
  return entry !== undefined && pathToFileURL(entry).href === importMetaUrl;
}
