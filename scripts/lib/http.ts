export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * JSON API 호출. 429·5xx·네트워크 오류는 최대 3번 재시도한다.
 * 에러 메시지에 URL 쿼리(키 포함 가능)를 남기지 않는다.
 */
export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const label = new URL(url).origin + new URL(url).pathname;
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
      if (res.ok) return (await res.json()) as T;
      const body = (await res.text()).slice(0, 300);
      lastError = new HttpError(res.status, `${label} → ${res.status} ${body}`);
      if (res.status !== 429 && res.status < 500) break;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** 동시에 limit개씩만 실행 */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}
