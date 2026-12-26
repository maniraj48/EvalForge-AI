import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Command,
  CornerDownLeft,
  Loader2,
  Play,
  Plus,
  SearchCheck,
  SlidersHorizontal,
  Sparkles,
  Braces,
  Zap,
} from 'lucide-react';
import { ResponseCard } from '../components/ResponseCard';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { api } from '../services/api';
import type {
  EvaluationRun,
  OverviewResponse,
  ProviderId,
  ProviderStatus,
  SelectedModel,
} from '../types';

const STARTER_PRESETS = [
  {
    id: 'reasoning',
    label: 'Compare reasoning speed',
    icon: Zap,
    prompt:
      'A bat and a ball cost $1.10 total. The bat costs $1.00 more than the ball. Explain step-by-step how much the ball costs and why intuition often fails.',
  },
  {
    id: 'tradeoffs',
    label: 'Compare trade-offs',
    icon: SearchCheck,
    prompt:
      'Compare the current HTTP/3 adoption trade-offs versus HTTP/2 in production CDNs, explicitly flagging any facts you are uncertain about.',
  },
  {
    id: 'json',
    label: 'Extract JSON schema',
    icon: Braces,
    prompt:
      'Extract a strict JSON object with keys {company, role, salaryRange, remote, requiredSkills[]} from: "Acme AI is hiring a Senior ML Engineer ($180k–$220k, hybrid NYC) skilled in PyTorch, CUDA, and TypeScript." Return JSON only.',
  },
] as const;

const PREVIEW_BARS = [
  { id: 'gemini', label: 'Gemini', score: 91.4, latency: '640ms', cost: '$0.0012' },
  { id: 'anthropic', label: 'Claude', score: 89.2, latency: '890ms', cost: '$0.0031' },
  { id: 'openai', label: 'GPT', score: 87.6, latency: '720ms', cost: '$0.0024' },
  { id: 'groq', label: 'Groq', score: 82.8, latency: '210ms', cost: '$0.0004' },
];

const SHORT_PROVIDER_LABELS: Record<ProviderId, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  groq: 'Groq',
};

function ProviderGlyph({ id }: { id: ProviderId }) {
  if (id === 'gemini') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M8 1.5C8.3 5.2 10.8 7.7 14.5 8C10.8 8.3 8.3 10.8 8 14.5C7.7 10.8 5.2 8.3 1.5 8C5.2 7.7 7.7 5.2 8 1.5Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  if (id === 'openai') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5 8H11M8 5V11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === 'anthropic') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 13L7.2 3H8.8L13 13M5.1 9.5H10.9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M9.5 1.8L3.5 9H8L6.5 14.2L12.5 7H8L9.5 1.8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

export function OverviewPage() {
  const { refreshKey } = useWorkspace();
  const [days, setDays] = useState<'7' | '30' | '90' | 'all'>('30');
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Command Composer state
  const [quickPrompt, setQuickPrompt] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [latestRun, setLatestRun] = useState<EvaluationRun | null>(null);

  // Interactive preview hover state
  const [hoveredBarId, setHoveredBarId] = useState<string | null>('gemini');
  const [togglingProviderId, setTogglingProviderId] = useState<ProviderId | null>(null);

  const loadOverview = useCallback(async (range: '7' | '30' | '90' | 'all') => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getOverview(range);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProviders = useCallback(async (autoSelect = false) => {
    try {
      const res = await api.getProviders();
      setProviders(res.providers);
      if (autoSelect) {
        const defaults: string[] = [];
        for (const p of res.providers) {
          if (!p.configured || !p.enabled) continue;
          const preferred = p.models.find((m) => m.isDefault) ?? p.models[0];
          if (preferred) defaults.push(`${p.id}:${preferred.id}`);
        }
        setSelectedKeys(defaults.slice(0, 3));
      }
    } catch {
      // Non-blocking fallback
    }
  }, []);

  useEffect(() => {
    void loadOverview(days);
  }, [days, refreshKey, loadOverview]);

  useEffect(() => {
    void loadProviders(refreshKey === 0);
  }, [refreshKey, loadProviders]);

  // All connected models available to run right now
  const connectedModels = useMemo<SelectedModel[]>(() => {
    const list: SelectedModel[] = [];
    for (const p of providers) {
      if (!p.configured || !p.enabled) continue;
      for (const m of p.models) {
        list.push({
          providerId: p.id,
          modelId: m.id,
          displayName: m.displayName,
        });
      }
    }
    return list;
  }, [providers]);

  // Composer model pills: all available models for connected providers + connect links for others
  const composerPills = useMemo(() => {
    const pills: Array<{
      key: string;
      providerId: ProviderStatus['id'];
      label: string;
      connected: boolean;
      selected: boolean;
    }> = [];
    for (const p of providers) {
      if (p.configured && p.enabled && p.models.length > 0) {
        for (const m of p.models) {
          const key = `${p.id}:${m.id}`;
          pills.push({
            key,
            providerId: p.id,
            label: m.displayName,
            connected: true,
            selected: selectedKeys.includes(key),
          });
        }
      } else {
        pills.push({
          key: p.id,
          providerId: p.id,
          label: SHORT_PROVIDER_LABELS[p.id],
          connected: false,
          selected: false,
        });
      }
    }
    return pills;
  }, [providers, selectedKeys]);

  const selectedModels = useMemo<SelectedModel[]>(
    () => connectedModels.filter((m) => selectedKeys.includes(`${m.providerId}:${m.modelId}`)),
    [connectedModels, selectedKeys]
  );

  const toggleModelKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key].slice(0, 4)
    );
  };

  const handleToggleProvider = async (provider: ProviderStatus) => {
    setTogglingProviderId(provider.id);
    try {
      const { provider: updated } = await api.toggleProvider(provider.id, !provider.enabled);
      setProviders((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      // Keep composer selection synchronized
      const preferred = updated.models.find((m) => m.isDefault) ?? updated.models[0];
      setSelectedKeys((prev) => {
        if (updated.configured && updated.enabled && preferred) {
          const hasProviderModel = prev.some((k) => k.startsWith(`${updated.id}:`));
          if (hasProviderModel) return prev;
          return [...prev, `${updated.id}:${preferred.id}`].slice(0, 4);
        }
        return prev.filter((k) => !k.startsWith(`${updated.id}:`));
      });
      await loadOverview(days);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Unable to toggle provider.');
    } finally {
      setTogglingProviderId(null);
    }
  };

  const executeRun = async (promptToRun: string) => {
    const trimmed = promptToRun.trim();
    if (!trimmed) {
      setRunError('Enter a prompt or pick a starter preset to run.');
      return;
    }
    if (selectedModels.length === 0) {
      setRunError('Connect at least one AI provider to execute live evaluations.');
      return;
    }
    setRunning(true);
    setRunError(null);
    try {
      const { run } = await api.runComparison({
        prompt: trimmed,
        models: selectedModels,
        taskCategory: 'General reasoning',
      });
      setLatestRun(run);
      await loadOverview(days);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handlePresetClick = (prompt: string) => {
    setQuickPrompt(prompt);
    setRunError(null);
    if (selectedModels.length > 0) {
      void executeRun(prompt);
    }
  };

  const handleDemoRun = () => {
    const prompt = STARTER_PRESETS[0].prompt;
    setQuickPrompt(prompt);
    void executeRun(prompt);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void executeRun(quickPrompt);
    }
  };

  const handleSaveHumanReview = async (responseId: string, score: number, notes: string) => {
    if (!latestRun) return;
    const { run } = await api.saveHumanReview(latestRun.id, responseId, { score, notes });
    setLatestRun(run);
  };

  const summary = data?.summary;
  const hasRuns = (summary?.totalRuns ?? 0) > 0;
  const hasConnectedModels = connectedModels.length > 0;
  const activePreviewBar =
    PREVIEW_BARS.find((b) => b.id === hoveredBarId) ?? PREVIEW_BARS[0];

  return (
    <div className="relative space-y-6">
      {/* Compact Workspace Header */}
      <div className="relative flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            className="font-display text-[22px] font-semibold tracking-[-0.025em]"
            style={{ color: 'var(--ef-ink)' }}
          >
            Command Workspace
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
            Compare models side-by-side with zero-cost rule-based scoring, latency tracking, and token usage.
          </p>
        </div>

        <Link
          to="/compare"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:text-[var(--ef-ink)]"
          style={{ color: 'var(--ef-ink-muted)' }}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Advanced studio</span>
        </Link>
      </div>

      {/* Raycast / v0 Interactive Command Composer */}
      <section className="relative space-y-2.5" aria-label="Interactive command composer">
        <div className="ef-composer overflow-hidden rounded-2xl">
          <div className="px-4 pt-3.5 pb-2">
            <textarea
              rows={3}
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything to benchmark responses across Gemini, Claude, GPT, and Groq..."
              className="w-full resize-none bg-transparent text-[14px] leading-relaxed outline-none placeholder:text-[var(--ef-ink-subtle)]"
              style={{ color: 'var(--ef-ink)' }}
              disabled={running}
            />
          </div>

          {/* Embedded bottom toolbar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2.5 border-t px-3.5 py-2.5"
            style={{
              borderColor: 'var(--ef-line)',
              backgroundColor: 'var(--ef-rail)',
            }}
          >
            {/* Model selector pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {composerPills.map((pill) =>
                pill.connected ? (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => toggleModelKey(pill.key)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-150 active:scale-[0.98]"
                    style={
                      pill.selected
                        ? {
                            borderColor: 'var(--ef-accent-border)',
                            backgroundColor: 'var(--ef-accent-soft)',
                            color: 'var(--ef-ink)',
                          }
                        : {
                            borderColor: 'var(--ef-line)',
                            backgroundColor: 'var(--ef-surface)',
                            color: 'var(--ef-ink-muted)',
                          }
                    }
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: pill.selected
                          ? 'var(--ef-accent)'
                          : 'var(--ef-ink-subtle)',
                        boxShadow: pill.selected
                          ? '0 0 8px rgba(59, 130, 246, 0.55)'
                          : undefined,
                      }}
                    />
                    <span className="max-w-[130px] truncate">{pill.label}</span>
                  </button>
                ) : (
                  <Link
                    key={pill.key}
                    to="/providers"
                    title={`Configure ${SHORT_PROVIDER_LABELS[pill.providerId]} API key`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-2.5 py-1 text-[11px] font-medium transition-colors hover:border-[var(--ef-line-strong)] hover:text-[var(--ef-ink-muted)]"
                    style={{
                      borderColor: 'var(--ef-line)',
                      color: 'var(--ef-ink-subtle)',
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full opacity-50"
                      style={{ backgroundColor: 'var(--ef-ink-subtle)' }}
                    />
                    <span className="max-w-[120px] truncate">{SHORT_PROVIDER_LABELS[pill.providerId]}</span>
                  </Link>
                )
              )}

              <Link
                to="/providers"
                className="inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition-colors hover:border-[var(--ef-line-strong)] hover:text-[var(--ef-ink)]"
                style={{
                  borderColor: 'var(--ef-line)',
                  color: 'var(--ef-ink-subtle)',
                }}
              >
                <Plus className="h-3 w-3" strokeWidth={1.75} />
                <span>Add</span>
              </Link>
            </div>

            {/* Keycap + Run */}
            <div className="ml-auto flex items-center gap-2.5">
              <kbd className="ef-keycap hidden items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] sm:inline-flex">
                <Command className="h-2.5 w-2.5" strokeWidth={1.5} />
                <CornerDownLeft className="h-2.5 w-2.5" strokeWidth={1.5} />
              </kbd>

              <button
                type="button"
                disabled={running || !quickPrompt.trim() || selectedModels.length === 0}
                onClick={() => void executeRun(quickPrompt)}
                className="ef-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {running ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                    <span>Running</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" strokeWidth={1.5} />
                    <span>Evaluate</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* One-Click Starter Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="text-[11px] font-medium" style={{ color: 'var(--ef-ink-subtle)' }}>
            Try:
          </span>
          {STARTER_PRESETS.map((preset) => {
            const Icon = preset.icon;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={running}
                onClick={() => handlePresetClick(preset.prompt)}
                className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium disabled:opacity-50"
              >
                <Icon className="h-3 w-3" strokeWidth={1.5} style={{ color: 'var(--ef-accent)' }} />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {runError && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
            style={{
              borderColor: 'var(--ef-fail)',
              backgroundColor: 'var(--ef-fail-soft)',
              color: 'var(--ef-ink)',
            }}
          >
            <span>{runError}</span>
            {!hasConnectedModels && (
              <Link
                to="/providers"
                className="inline-flex items-center gap-1 font-semibold underline"
                style={{ color: 'var(--ef-accent)' }}
              >
                <span>Connect API key</span>
                <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Inline Latest Run Output */}
      {latestRun && (
        <section className="space-y-3" aria-label="Latest evaluation results">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Latest evaluation results
              </h3>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <Link to="/history" className="font-medium hover:underline" style={{ color: 'var(--ef-accent)' }}>
                Open history
              </Link>
              <button
                type="button"
                onClick={() => setLatestRun(null)}
                style={{ color: 'var(--ef-ink-subtle)' }}
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {latestRun.responses.map((res) => (
              <ResponseCard
                key={res.id}
                response={res}
                isWinner={latestRun.overallWinnerModelId === `${res.providerId}:${res.modelId}`}
                onSaveHumanReview={handleSaveHumanReview}
              />
            ))}
          </div>
        </section>
      )}

      {error && (
        <div
          className="rounded-xl border px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)' }}
        >
          {error}
        </div>
      )}

      {/* 65 / 35 Asymmetric Bento Grid */}
      <section className="relative grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 65% Primary Telemetry Card (integrated KPI header — no 4-col row) */}
        <div className="ef-card flex flex-col justify-between overflow-hidden rounded-2xl lg:col-span-8">
          {/* Integrated KPI header bar */}
          <div
            className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4"
            style={{ borderColor: 'var(--ef-line)' }}
          >
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {[
                { label: 'Runs', value: loading ? '…' : String(summary?.totalRuns ?? 0), accent: false },
                {
                  label: 'Quality',
                  value:
                    loading
                      ? '…'
                      : summary?.avgQualityScore !== null && summary?.avgQualityScore !== undefined
                        ? `${summary.avgQualityScore}%`
                        : '—',
                  accent: (summary?.avgQualityScore ?? 0) > 0,
                },
                {
                  label: 'Latency',
                  value:
                    loading
                      ? '…'
                      : summary?.avgLatencyMs !== null && summary?.avgLatencyMs !== undefined
                        ? `${summary.avgLatencyMs}ms`
                        : '—',
                  accent: false,
                },
                {
                  label: 'Spend',
                  value: loading ? '…' : `$${(summary?.totalCostUsd ?? 0).toFixed(4)}`,
                  accent: false,
                },
              ].map((stat) => (
                <div key={stat.label}>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    {stat.label}
                  </div>
                  <div
                    className="font-mono-num text-[17px] font-semibold tracking-tight"
                    style={{ color: stat.accent ? 'var(--ef-accent)' : 'var(--ef-ink)' }}
                  >
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            <div
              className="inline-flex rounded-lg border p-0.5 text-[11px]"
              style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
              role="group"
              aria-label="Date range filter"
            >
              {(
                [
                  ['7', '7d'],
                  ['30', '30d'],
                  ['90', '90d'],
                  ['all', 'All'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDays(val)}
                  className="rounded-md px-2 py-0.5 font-medium transition-colors"
                  style={
                    days === val
                      ? { backgroundColor: 'var(--ef-surface-elevated)', color: 'var(--ef-ink)', boxShadow: 'var(--ef-card-shadow)' }
                      : { color: 'var(--ef-ink-subtle)' }
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Preview OR Live Benchmark Chart */}
          {!loading && !hasRuns ? (
            <div className="flex flex-1 flex-col justify-between p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                      Benchmark preview
                    </h3>
                    <span
                      className="rounded-md border px-1.5 py-0.5 text-[10px] font-medium"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-rail)',
                        color: 'var(--ef-ink-subtle)',
                      }}
                    >
                      Illustrative · Hover bars
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
                    Preview telemetry only — no fabricated records are saved.
                  </p>
                </div>

                {/* Live glassmorphic tooltip readout */}
                <div className="ef-glass-panel font-mono-num flex items-center gap-2 rounded-lg px-3 py-1.5 text-[11px]">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--ef-accent)' }} />
                  <span className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    {activePreviewBar.label}
                  </span>
                  <span style={{ color: 'var(--ef-ink-subtle)' }}>·</span>
                  <span style={{ color: 'var(--ef-accent)' }}>{activePreviewBar.score}%</span>
                  <span style={{ color: 'var(--ef-ink-subtle)' }}>·</span>
                  <span style={{ color: 'var(--ef-ink-muted)' }}>{activePreviewBar.latency}</span>
                  <span style={{ color: 'var(--ef-ink-subtle)' }}>·</span>
                  <span style={{ color: 'var(--ef-ink-muted)' }}>{activePreviewBar.cost}</span>
                </div>
              </div>

              {/* Hover-interactive preview bars */}
              <div
                className="mt-6 flex h-44 items-end justify-around gap-5 border-b px-4 sm:px-8"
                style={{ borderColor: 'var(--ef-line)' }}
              >
                {PREVIEW_BARS.map((bar) => {
                  const isActive = activePreviewBar.id === bar.id;
                  return (
                    <button
                      key={bar.id}
                      type="button"
                      onMouseEnter={() => setHoveredBarId(bar.id)}
                      onFocus={() => setHoveredBarId(bar.id)}
                      className="group relative flex h-full flex-1 flex-col items-center justify-end outline-none"
                      aria-label={`${bar.label} preview: ${bar.score}%, ${bar.latency}, ${bar.cost}`}
                    >
                      <div
                        className="w-full max-w-[68px] rounded-t-lg border border-b-0 transition-all duration-200"
                        style={{
                          height: `${bar.score - 12}%`,
                          borderColor: isActive ? 'var(--ef-accent-border)' : 'var(--ef-line)',
                          background: isActive
                            ? 'linear-gradient(180deg, rgba(59,130,246,0.75) 0%, rgba(59,130,246,0.12) 100%)'
                            : 'linear-gradient(180deg, rgba(59,130,246,0.28) 0%, rgba(59,130,246,0.05) 100%)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-around px-4 text-[11px] font-medium sm:px-8">
                {PREVIEW_BARS.map((bar) => (
                  <span
                    key={bar.id}
                    style={{
                      color: activePreviewBar.id === bar.id ? 'var(--ef-ink)' : 'var(--ef-ink-subtle)',
                    }}
                  >
                    {bar.label}
                  </span>
                ))}
              </div>

              {/* Dual action bar */}
              <div
                className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
                style={{ borderColor: 'var(--ef-line)' }}
              >
                <span className="text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
                  Replace this preview with real benchmark scores from your own prompts.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/providers"
                    className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    <span>Connect API key</span>
                  </Link>
                  <button
                    type="button"
                    disabled={running || !hasConnectedModels}
                    onClick={handleDemoRun}
                    className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-45"
                  >
                    {running ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
                    ) : (
                      <Play className="h-3 w-3" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
                    )}
                    <span>Try instant demo run</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    Model quality comparison
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    Average overall score across evaluated runs
                  </p>
                </div>
                {summary?.bestModel && (
                  <div
                    className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]"
                    style={{
                      borderColor: 'var(--ef-accent-border)',
                      backgroundColor: 'var(--ef-accent-soft)',
                      color: 'var(--ef-accent)',
                    }}
                  >
                    <Award className="h-3 w-3" strokeWidth={1.75} />
                    <span className="truncate font-medium">{summary.bestModel.displayName}</span>
                  </div>
                )}
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.modelComparison ?? []} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ef-line)" vertical={false} />
                    <XAxis
                      dataKey="displayName"
                      tick={{ fill: 'var(--ef-ink-subtle)', fontSize: 11 }}
                      axisLine={{ stroke: 'var(--ef-line)' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: 'var(--ef-ink-subtle)', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--ef-surface-elevated)',
                        border: '1px solid var(--ef-line-strong)',
                        borderRadius: 10,
                        fontSize: 12,
                        color: 'var(--ef-ink)',
                      }}
                    />
                    <Bar dataKey="avgScore" name="Avg score" fill="var(--ef-accent)" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>

        {/* 35% Right Bento Column: Provider Readiness with icons & toggles */}
        <div className="ef-card flex flex-col justify-between overflow-hidden rounded-2xl lg:col-span-4">
          <div>
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--ef-line)' }}
            >
              <div>
                <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Provider readiness
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                  Toggle providers on or off for runs
                </p>
              </div>
              <Link
                to="/providers"
                className="text-xs font-medium hover:underline"
                style={{ color: 'var(--ef-accent)' }}
              >
                Manage
              </Link>
            </div>

            <ul className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
              {providers.map((p) => {
                const isReady = p.configured && p.enabled;
                const isBusy = togglingProviderId === p.id;
                return (
                  <li
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--ef-surface-muted)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          borderColor: isReady ? 'var(--ef-accent-border)' : 'var(--ef-line)',
                          backgroundColor: isReady ? 'var(--ef-accent-soft)' : 'var(--ef-rail)',
                          color: isReady ? 'var(--ef-accent)' : 'var(--ef-ink-muted)',
                        }}
                      >
                        <ProviderGlyph id={p.id} />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                          {SHORT_PROVIDER_LABELS[p.id]}
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                          {isReady ? (
                            <span style={{ color: 'var(--ef-pass)' }}>Ready · {p.models.length} models</span>
                          ) : !p.configured ? (
                            <Link to="/providers" className="hover:underline" style={{ color: 'var(--ef-ink-muted)' }}>
                              Needs API key
                            </Link>
                          ) : (
                            <span>Disabled</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Tactile toggle switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={p.enabled}
                      aria-label={`Toggle ${SHORT_PROVIDER_LABELS[p.id]}`}
                      disabled={isBusy}
                      onClick={() => void handleToggleProvider(p)}
                      className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-150 disabled:opacity-50"
                      style={{
                        backgroundColor: !p.enabled
                          ? 'var(--ef-surface-hover)'
                          : p.configured
                            ? 'var(--ef-pass)'
                            : 'var(--ef-accent)',
                        borderColor: !p.enabled
                          ? 'var(--ef-line-strong)'
                          : p.configured
                            ? 'var(--ef-pass)'
                            : 'var(--ef-accent)',
                        boxShadow: !p.enabled
                          ? 'none'
                          : p.configured
                            ? '0 0 0 2px var(--ef-pass-soft)'
                            : '0 0 0 2px var(--ef-accent-soft)',
                      }}
                    >
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150"
                        style={{
                          transform: p.enabled ? 'translateX(17px)' : 'translateX(2px)',
                          opacity: p.enabled ? 1 : 0.85,
                        }}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div
            className="flex items-center justify-between border-t px-5 py-3 text-[11px]"
            style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
          >
            <span style={{ color: 'var(--ef-ink-subtle)' }}>
              {summary?.connectedProvidersCount ?? 0} of {providers.length || 4} active
            </span>
            <Link
              to="/providers"
              className="inline-flex items-center gap-1 font-medium hover:underline"
              style={{ color: 'var(--ef-ink-muted)' }}
            >
              <span>API keys</span>
              <ArrowRight className="h-3 w-3" strokeWidth={1.5} />
            </Link>
          </div>
        </div>
      </section>

      {/* Secondary Trend & Recent Activity row (shown when live runs exist) */}
      {hasRuns && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="ef-card rounded-2xl p-5 lg:col-span-5">
            <div className="mb-4">
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Quality trend
              </h3>
              <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                Daily average score across runs
              </p>
            </div>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.trends ?? []} margin={{ top: 8, right: 8, left: -18, bottom: 4 }}>
                  <defs>
                    <linearGradient id="efIndigoGlow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ef-accent)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--ef-accent)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ef-line)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: 'var(--ef-ink-subtle)', fontSize: 11 }}
                    axisLine={{ stroke: 'var(--ef-line)' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: 'var(--ef-ink-subtle)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--ef-surface-elevated)',
                      border: '1px solid var(--ef-line-strong)',
                      borderRadius: 10,
                      fontSize: 12,
                      color: 'var(--ef-ink)',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="avgScore"
                    name="Avg score"
                    stroke="var(--ef-accent)"
                    strokeWidth={2}
                    fill="url(#efIndigoGlow)"
                    dot={{ r: 3, fill: 'var(--ef-accent)' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="ef-card overflow-hidden rounded-2xl lg:col-span-7">
            <div
              className="flex items-center justify-between border-b px-5 py-3.5"
              style={{ borderColor: 'var(--ef-line)' }}
            >
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Recent evaluation activity
              </h3>
              <Link to="/history" className="text-xs font-medium hover:underline" style={{ color: 'var(--ef-accent)' }}>
                View all
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead style={{ backgroundColor: 'var(--ef-rail)', color: 'var(--ef-ink-subtle)' }}>
                  <tr>
                    <th className="px-5 py-2 font-medium">Question</th>
                    <th className="px-3 py-2 font-medium">Type</th>
                    <th className="px-3 py-2 text-right font-medium">Models</th>
                    <th className="px-5 py-2 text-right font-medium">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                  {data?.recentRuns.map((run) => (
                    <tr
                      key={run.id}
                      className="transition-colors hover:bg-[var(--ef-surface-muted)]"
                      style={{ borderColor: 'var(--ef-line)' }}
                    >
                      <td className="max-w-[260px] truncate px-5 py-2.5 font-medium" style={{ color: 'var(--ef-ink)' }}>
                        {run.prompt}
                      </td>
                      <td className="px-3 py-2.5 capitalize" style={{ color: 'var(--ef-ink-muted)' }}>
                        {run.type}
                      </td>
                      <td className="font-mono-num px-3 py-2.5 text-right" style={{ color: 'var(--ef-ink-muted)' }}>
                        {run.modelCount}
                      </td>
                      <td className="font-mono-num px-5 py-2.5 text-right font-semibold" style={{ color: 'var(--ef-accent)' }}>
                        {run.avgScore !== null ? `${run.avgScore}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
