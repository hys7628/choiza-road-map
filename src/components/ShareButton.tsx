import { useState } from 'react';
import { SITE_NAME, shopUrl } from '../lib/share.ts';
import type { Restaurant } from '../types.ts';

/** 휴대폰에서는 카카오톡 등이 뜨는 공유 창을, 없는 환경에서는 주소 복사를 쓴다 */
export function ShareButton({ restaurant: r }: { restaurant: Restaurant }) {
  const [copied, setCopied] = useState(false);

  const share = async () => {
    const url = shopUrl(r.id);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${r.name} | ${SITE_NAME}`, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return; // 사용자가 공유 창을 닫음
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt('아래 주소를 복사해 공유하세요.', url);
    }
  };

  return (
    <button type="button" onClick={() => void share()} aria-live="polite">
      {copied ? '주소 복사됨' : '공유하기'}
    </button>
  );
}
