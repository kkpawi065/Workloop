const ACCESS_TOKEN_MAX_AGE_MS = 50 * 60 * 1000;

/**
 * Checks synchronously whether localStorage holds a non-expired OAuth access token.
 * Matches the freshness window in src/lib/firebase.ts so unauthenticated visits can
 * skip the boot loader completely and show the sign-in screen immediately.
 */
export function hasFreshCachedSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const token = localStorage.getItem('workloop_access_token');
    const at = Number(localStorage.getItem('workloop_access_token_at') || 0);
    return Boolean(token && at > 0 && Date.now() - at < ACCESS_TOKEN_MAX_AGE_MS);
  } catch {
    return false;
  }
}

export function isBootSplashVisible(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById('wl-boot-splash');
  return Boolean(el && !el.dataset.dismissed);
}

/** Smoothly fades out and removes the single pre-paint boot splash overlay (if present). */
export function dismissBootSplash(): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('wl-boot-splash');
  if (!el || el.dataset.dismissed) return;
  el.dataset.dismissed = '1';
  el.style.pointerEvents = 'none';
  el.style.opacity = '0';
  window.setTimeout(() => {
    el.remove();
  }, 240);
}
