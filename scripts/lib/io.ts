import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT } from './env.ts';

const dataPath = (name: string) => `${ROOT}data/${name}`;

export function readData<T>(name: string, fallback: T): T {
  const path = dataPath(name);
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** 사람이 diff를 읽기 쉽도록 2칸 들여쓰기 + 끝 줄바꿈으로 저장 */
export function writeData(name: string, value: unknown): void {
  writeFileSync(dataPath(name), `${JSON.stringify(value, null, 2)}\n`);
}

export function writeRootFile(name: string, text: string): void {
  writeFileSync(`${ROOT}${name}`, text);
}
