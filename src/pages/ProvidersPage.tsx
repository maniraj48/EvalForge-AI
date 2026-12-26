import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, RefreshCw, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { api } from '../services/api';
import type { ProviderId, ProviderStatus, SessionStatus } from '../types';

const PROVIDER_BADGE: Record<ProviderId, string> = {
  gemini: 'GM',
  openai: 'OA',
  anthropic: 'AN',
  groq: 'GQ',
};

const TTL_LABELS: Record<number, string> = {
  15: '15 min',
  30: '30 min',
  60: '1 hr',
  120: '2 hr',
};

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function ProvidersPage() {
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [selectedTtl, setSelectedTtl] = useState<number>(60);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; message: string } | null>(null);

  const applySessionState = useCallback((next: SessionStatus) => {
    const now = Date.now();
    setSession(next);
    setSelectedTtl(next.ttlMinutes);
    setNowMs(now);
    if (next.activeKeyCount > 0 && typeof next.remainingMs === 'number') {
      setDeadlineMs(now + next.remainingMs);
    } else if (next.activeKeyCount > 0 && next.expiresAt) {
      setDeadlineMs(new Date(next.expiresAt).getTime());
    } else {
      setDeadlineMs(null);
    }
    window.dispatchEvent(new CustomEvent('ef-session-updated', { detail: next }));
  }, []);

  const load = useCallback(async (discover = false) => {
    setLoading(true);
    try {
      const res = await api.getProviders(discover);
      setProviders(res.providers);
      if (res.session) {
        applySessionState(res.session);
      }
    } finally {
      setLoading(false);
    }
  }, [applySessionState]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  // Live 1-second countdown while keys are active; auto-refresh when timer hits 0.
  useEffect(() => {
    if (deadlineMs === null || !session || session.activeKeyCount === 0) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= deadlineMs) {
        window.clearInterval(id);
        setDeadlineMs(null);
        load(false).catch(() => {});
        setFeedback({ type: 'ok', message: 'Your session timer expired and all temporary API keys were cleared from server memory.' });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadlineMs, session?.activeKeyCount, load]);

  const remainingMs =
    deadlineMs !== null && session && session.activeKeyCount > 0
      ? Math.max(0, deadlineMs - nowMs)
      : null;

  const handleSelectTtl = async (ttlMinutes: number) => {
    setSelectedTtl(ttlMinutes);
    setSessionBusy(true);
    setFeedback(null);
    try {
      const res = await api.setSessionTtl(ttlMinutes);
      applySessionState(res.session);
      if (res.session.activeKeyCount > 0) {
        setFeedback({
          type: 'ok',
          message: `Session expiration updated — active keys will be cleared in ${TTL_LABELS[ttlMinutes] ?? `${ttlMinutes} min`}.`,
        });
      }
    } catch (err) {
      setFeedback({ type: 'err', message: err instanceof Error ? err.message : 'Failed to update session timer.' });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleClearAll = async () => {
    setSessionBusy(true);
    setFeedback(null);
    try {
      const res = await api.clearAllSessionKeys();
      setProviders(res.providers);
      applySessionState(res.session);
      setFeedback({ type: 'ok', message: 'All session API keys cleared immediately from server memory.' });
    } catch (err) {
      setFeedback({ type: 'err', message: err instanceof Error ? err.message : 'Failed to clear session keys.' });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleSave = async (provider: ProviderStatus) => {
    const raw = (inputs[provider.id] ?? '').trim();
    if (!raw) return;
    setBusyId(provider.id);
    setFeedback(null);
    try {
      const res = await api.saveProviderCredential(provider.id, {
        apiKey: raw,
        ttlMinutes: selectedTtl,
      });
      setProviders((prev) => prev.map((p) => (p.id === provider.id ? res.provider : p)));
      if (res.session) {
        applySessionState(res.session);
      }
      setInputs((prev) => ({ ...prev, [provider.id]: '' }));
      setFeedback({
        type: 'ok',
        message: `${provider.name} API key saved in temporary encrypted memory (${TTL_LABELS[selectedTtl] ?? `${selectedTtl} min`}).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', message: err instanceof Error ? err.message : 'Failed to save API key.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async (provider: ProviderStatus) => {
    setBusyId(provider.id);
    setFeedback(null);
    try {
      const res = await api.clearProviderCredential(provider.id);
      setProviders((prev) => prev.map((p) => (p.id === provider.id ? res.provider : p)));
      if (res.session) {
        applySessionState(res.session);
      }
      setFeedback({ type: 'ok', message: `Session credential cleared for ${provider.name}.` });
    } catch (err) {
      setFeedback({ type: 'err', message: err instanceof Error ? err.message : 'Failed to clear credential.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (id: ProviderId, enabled: boolean) => {
    setBusyId(id);
    try {
      const res = await api.toggleProvider(id, enabled);
      setProviders((prev) => prev.map((p) => (p.id === id ? res.provider : p)));
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (provider: ProviderStatus) => {
    setBusyId(provider.id);
    setFeedback(null);
    try {
      const res = await api.testProvider(provider.id);
      setProviders((prev) => prev.map((p) => (p.id === provider.id ? res.provider : p)));
      setFeedback({
        type: res.result.ok ? 'ok' : 'err',
        message: `${provider.name}: ${res.result.message}`,
      });
    } catch (err) {
      setFeedback({ type: 'err', message: err instanceof Error ? err.message : 'Connection test failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const allowedTtls = session?.allowedTtlMinutes ?? [15, 30, 60, 120];
  const hasActiveKeys = (session?.activeKeyCount ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
            AI providers
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
            Connect, test, and toggle Google Gemini, OpenAI, Anthropic, and Groq using your own session API keys.
          </p>
        </div>

        <button
          type="button"
          onClick={() => load(true)}
          disabled={loading}
          className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          <span>Refresh models</span>
        </button>
      </div>

      {/* Temporary key session controls */}
      <section className="ef-card rounded-2xl p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
              style={{
                backgroundColor: hasActiveKeys ? 'var(--ef-accent-soft)' : 'var(--ef-rail)',
                borderColor: hasActiveKeys ? 'var(--ef-accent-border)' : 'var(--ef-line)',
                color: hasActiveKeys ? 'var(--ef-accent)' : 'var(--ef-ink-subtle)',
              }}
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Temporary key session
                </h3>
                {hasActiveKeys && remainingMs !== null && (
                  <span
                    className="font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium"
                    style={{
                      borderColor: 'var(--ef-accent-border)',
                      backgroundColor: 'var(--ef-accent-soft)',
                      color: 'var(--ef-accent)',
                    }}
                  >
                    <Clock className="h-3 w-3" strokeWidth={1.6} />
                    <span>Expires in {formatCountdown(remainingMs)}</span>
                  </span>
                )}
              </div>
              <p className="mt-1 max-w-[66ch] text-[11px] leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                Encrypted in temporary server memory only — never saved to disk or logged, and automatically wiped when your timer ends (hard server cap: {session?.maxTtlMinutes ?? 120} min).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border p-0.5"
              style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
              role="group"
              aria-label="Session duration"
            >
              {allowedTtls.map((mins) => {
                const active = selectedTtl === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={active}
                    disabled={sessionBusy}
                    onClick={() => handleSelectTtl(mins)}
                    className={`rounded-md px-2.5 py-1 text-[11px] transition-all disabled:opacity-50 ${
                      active ? 'font-semibold' : 'font-medium hover:opacity-80'
                    }`}
                    style={{
                      backgroundColor: active ? 'var(--ef-accent)' : 'transparent',
                      color: active ? '#ffffff' : 'var(--ef-ink-muted)',
                      boxShadow: active ? '0 1px 4px rgba(37, 99, 235, 0.35)' : 'none',
                    }}
                  >
                    {TTL_LABELS[mins] ?? `${mins}m`}
                  </button>
                );
              })}
            </div>

            {hasActiveKeys && (
              <>
                <button
                  type="button"
                  disabled={sessionBusy}
                  onClick={() => handleSelectTtl(selectedTtl)}
                  className="ef-btn-secondary rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                >
                  Extend
                </button>
                <button
                  type="button"
                  disabled={sessionBusy}
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50"
                  style={{
                    borderColor: 'var(--ef-fail)',
                    backgroundColor: 'var(--ef-fail-soft)',
                    color: 'var(--ef-fail)',
                  }}
                >
                  <Trash2 className="h-3 w-3" strokeWidth={1.6} />
                  <span>Clear all keys</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className="rounded-xl border px-4 py-3 text-xs font-medium"
          style={{
            borderColor: feedback.type === 'ok' ? 'var(--ef-accent-border)' : 'var(--ef-fail)',
            backgroundColor: feedback.type === 'ok' ? 'var(--ef-pass-soft)' : 'var(--ef-fail-soft)',
            color: 'var(--ef-ink)',
          }}
        >
          {feedback.message}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {providers.map((provider) => {
          const busy = busyId === provider.id;
          return (
            <section
              key={provider.id}
              className="ef-card ef-card-interactive flex flex-col space-y-5 rounded-2xl p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className="font-mono-num flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-semibold"
                    style={{
                      backgroundColor: provider.configured ? 'var(--ef-accent-soft)' : 'var(--ef-rail)',
                      borderColor: provider.configured ? 'var(--ef-accent-border)' : 'var(--ef-line)',
                      color: provider.configured ? 'var(--ef-accent)' : 'var(--ef-ink-subtle)',
                    }}
                  >
                    {PROVIDER_BADGE[provider.id]}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-semibold" style={{ color: 'var(--ef-ink)' }}>
                        {provider.name}
                      </h3>
                      <span
                        className="text-xs font-medium"
                        style={{ color: provider.configured ? 'var(--ef-pass)' : 'var(--ef-ink-subtle)' }}
                      >
                        {provider.configured ? 'Connected' : 'Not configured'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                      {provider.description}
                    </p>
                  </div>
                </div>

                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
                  <input
                    type="checkbox"
                    checked={provider.enabled}
                    disabled={busy}
                    onChange={(e) => handleToggle(provider.id, e.target.checked)}
                  />
                  <span>Enabled</span>
                </label>
              </div>

              <div className="space-y-2">
                {provider.maskedKey && (
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: 'var(--ef-ink-muted)' }}>
                      Active ({provider.credentialSource}):{' '}
                      <span className="font-mono-num" style={{ color: 'var(--ef-ink)' }}>
                        {provider.maskedKey}
                      </span>
                    </span>
                    {provider.credentialSource === 'session' && (
                      <button
                        type="button"
                        onClick={() => handleClear(provider)}
                        disabled={busy}
                        className="inline-flex items-center gap-1 text-[11px] hover:underline"
                        style={{ color: 'var(--ef-fail)' }}
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={inputs[provider.id] ?? ''}
                    onChange={(e) => setInputs((prev) => ({ ...prev, [provider.id]: e.target.value }))}
                    placeholder={`Enter ${provider.name} API key for this session`}
                    className="ef-input min-w-0 flex-1 rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !(inputs[provider.id] ?? '').trim()}
                    onClick={() => handleSave(provider)}
                    className="ef-btn-primary shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    Save key
                  </button>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                  Held encrypted in temporary memory for {TTL_LABELS[selectedTtl] ?? `${selectedTtl} min`}. Automatically cleared on expiration.
                </p>
              </div>

              <div className="border-t pt-4" style={{ borderColor: 'var(--ef-line)' }}>
                <div className="mb-2 text-[11px] font-medium" style={{ color: 'var(--ef-ink-subtle)' }}>
                  Available models ({provider.models.length})
                </div>
                {provider.models.length === 0 ? (
                  <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    Connect an API key above to load available models.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {provider.models.map((m) => (
                      <span
                        key={m.id}
                        className="font-mono-num rounded-md border px-2 py-1 text-[11px]"
                        style={{
                          borderColor: 'var(--ef-line)',
                          backgroundColor: 'var(--ef-rail)',
                          color: 'var(--ef-ink-muted)',
                        }}
                      >
                        {m.displayName}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-4" style={{ borderColor: 'var(--ef-line)' }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleTest(provider)}
                  className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />}
                  <span>Test connection</span>
                </button>

                {provider.lastTestOk !== null && (
                  <div
                    className="inline-flex items-center gap-1.5 text-[11px]"
                    style={{ color: provider.lastTestOk ? 'var(--ef-pass)' : 'var(--ef-fail)' }}
                  >
                    {provider.lastTestOk ? (
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                    <span className="max-w-[230px] truncate">{provider.lastTestMessage}</span>
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
