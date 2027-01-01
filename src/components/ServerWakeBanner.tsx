import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, RotateCcw, Server } from 'lucide-react';
import { apiUrl, isCrossOriginApi } from '../services/api';

type WakeState = 'hidden' | 'waking' | 'error';

const SHOW_AFTER_MS = 2500;
const HEALTH_TIMEOUT_MS = 75000;

/**
 * When the frontend is hosted separately from the API (Vercel + Render),
 * ping /api/health on load so the backend wakes while the user reads the
 * UI. If it takes a while, show a small non-blocking banner instead of
 * leaving pages looking broken. Same-origin/local dev: renders nothing.
 */
export function ServerWakeBanner() {
  const [state, setState] = useState<WakeState>('hidden');
  const attemptRef = useRef(0);

  const ping = useCallback(async () => {
    if (!isCrossOriginApi()) return;
    const attempt = ++attemptRef.current;
    const showTimer = window.setTimeout(() => {
      if (attemptRef.current === attempt) setState('waking');
    }, SHOW_AFTER_MS);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
    try {
      const res = await fetch(apiUrl('/api/health'), {
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (attemptRef.current === attempt) setState('hidden');
    } catch {
      if (attemptRef.current === attempt) setState('error');
    } finally {
      window.clearTimeout(showTimer);
      window.clearTimeout(timeout);
    }
  }, []);

  useEffect(() => {
    void ping();
  }, [ping]);

  if (state === 'hidden') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border px-4 py-2.5 text-sm shadow-lg"
      style={{
        backgroundColor: 'var(--ef-surface-elevated)',
        borderColor: 'var(--ef-line-strong)',
        color: 'var(--ef-ink)',
      }}
    >
      {state === 'waking' ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--ef-accent)' }} />
          <span>Waking up the server… first load can take a little while.</span>
        </>
      ) : (
        <>
          <Server className="h-4 w-4" style={{ color: 'var(--ef-accent)' }} />
          <span>Server is taking longer than usual to respond.</span>
          <button
            type="button"
            onClick={() => {
              setState('waking');
              void ping();
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--ef-accent)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </>
      )}
    </div>
  );
}
