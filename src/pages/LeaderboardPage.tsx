import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, BarChart3, Info } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { EmptyState } from '../components/EmptyState';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { api } from '../services/api';
import type { LeaderboardEntry } from '../types';

const PROVIDER_COLORS: Record<string, string> = {
  gemini: '#2563eb',
  openai: '#10b981',
  anthropic: '#f59e0b',
  groq: '#ef4444',
};

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  groq: 'Groq',
};

interface ScatterPoint {
  name: string;
  providerId: string;
  modelId: string;
  latency: number;
  score: number;
  samples: number;
  avgCostUsd: number | null;
  color: string;
}

function ScatterTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ScatterPoint }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div
      className="rounded-xl border px-3.5 py-2.5 text-xs shadow-lg"
      style={{
        backgroundColor: 'var(--ef-surface)',
        borderColor: 'var(--ef-line-strong)',
        color: 'var(--ef-ink)',
      }}
    >
      <div className="flex items-center gap-2 font-semibold">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: point.color }} />
        <span>{point.name}</span>
      </div>
      <div className="mt-0.5 text-[10px]" style={{ color: 'var(--ef-ink-subtle)' }}>
        {PROVIDER_LABELS[point.providerId] ?? point.providerId} / {point.modelId}
      </div>
      <div className="font-mono-num mt-2 space-y-0.5 text-[11px]">
        <div>Score: <strong>{point.score}</strong> / 100</div>
        <div>Avg. latency: <strong>{point.latency} ms</strong></div>
        {point.avgCostUsd !== null && <div>Avg. cost: <strong>${point.avgCostUsd.toFixed(5)}</strong></div>}
        <div>Samples: <strong>n={point.samples}</strong></div>
      </div>
    </div>
  );
}

type SortKey =
  | 'overallScore'
  | 'relevanceScore'
  | 'factualCorrectnessScore'
  | 'faithfulnessScore'
  | 'avgLatencyMs'
  | 'avgCostUsd'
  | 'sampleCount';

export function LeaderboardPage() {
  const [provider, setProvider] = useState('all');
  const [type, setType] = useState('all');
  const [days, setDays] = useState('all');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('overallScore');
  const [sortAsc, setSortAsc] = useState(false);

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [mixed, setMixed] = useState(false);
  const [methodologyNote, setMethodologyNote] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getLeaderboard({ provider, type, search, days })
      .then((res) => {
        if (!active) return;
        setEntries(res.entries);
        setMixed(res.mixedEvaluationTypes);
        setMethodologyNote(res.methodologyNote);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [provider, type, search, days]);

  const sorted = useMemo(() => {
    const copy = [...entries];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortAsc ? av - bv : bv - av;
    });
    return copy;
  }, [entries, sortKey, sortAsc]);

  const scatterData = useMemo<ScatterPoint[]>(() => {
    return sorted
      .filter((e): e is LeaderboardEntry & { overallScore: number; avgLatencyMs: number } =>
        e.overallScore !== null && e.avgLatencyMs !== null
      )
      .map((e) => ({
        name: e.displayName,
        providerId: e.providerId,
        modelId: e.modelId,
        latency: e.avgLatencyMs,
        score: e.overallScore,
        samples: e.sampleCount,
        avgCostUsd: e.avgCostUsd,
        color: PROVIDER_COLORS[e.providerId] ?? '#3b82f6',
      }));
  }, [sorted]);

  const activeProviders = useMemo(() => {
    return Array.from(new Set(scatterData.map((d) => d.providerId)));
  }, [scatterData]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(key === 'avgLatencyMs' || key === 'avgCostUsd');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          Model leaderboard
        </h2>
        <p className="mt-1.5 max-w-[60ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
          Aggregated heuristic scores computed strictly from your recorded evaluations — not an AI-judge quality ranking. Filter by evaluation type for comparable rankings.
        </p>
      </div>

      <HeuristicScoreNote />

      {/* Filters */}
      <div className="ef-card flex flex-wrap items-center gap-3 rounded-2xl p-4 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search model..."
          className="rounded-md border px-3 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        />

        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded-md border px-2.5 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        >
          <option value="all">All providers</option>
          <option value="gemini">Google Gemini</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
          <option value="groq">Groq</option>
        </select>

        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-md border px-2.5 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        >
          <option value="all">All evaluation types</option>
          <option value="live">Live comparison</option>
          <option value="batch">Batch suite</option>
          <option value="research">Web-grounded (legacy)</option>
          <option value="document">Document RAG</option>
          <option value="experiment">Prompt experiments</option>
        </select>

        <select
          value={days}
          onChange={(e) => setDays(e.target.value)}
          className="rounded-md border px-2.5 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        >
          <option value="all">All time</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option>
        </select>
      </div>

      {mixed && (
        <div
          className="flex items-start gap-2.5 rounded-md border px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ef-warn)', backgroundColor: 'var(--ef-warn-soft)', color: 'var(--ef-ink)' }}
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--ef-warn)' }} />
          <span>
            Showing mixed evaluation types (e.g., live queries combined with document RAG or legacy web-grounded runs). Select a single evaluation type above for strictly comparable scores.
          </span>
        </div>
      )}

      {!loading && sorted.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No model rankings yet"
          description="Leaderboard rankings appear automatically once you run real evaluations matching these filters."
          actionLabel="Run a comparison"
          actionTo="/compare"
        />
      ) : (
        <div className="space-y-5">
          {scatterData.length > 0 && (
            <section className="ef-card rounded-2xl p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    Quality vs. latency
                  </h3>
                  <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    Top-left = faster &amp; higher scoring. Bubble size reflects sample count.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--ef-ink-muted)' }}>
                  {activeProviders.map((prov) => (
                    <span key={prov} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: PROVIDER_COLORS[prov] ?? '#3b82f6' }}
                      />
                      <span>{PROVIDER_LABELS[prov] ?? prov}</span>
                    </span>
                  ))}
                </div>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 12, right: 20, bottom: 16, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--ef-line)" />
                    <XAxis
                      type="number"
                      dataKey="latency"
                      name="Avg. latency"
                      unit=" ms"
                      tick={{ fontSize: 11, fill: 'var(--ef-ink-subtle)' }}
                      axisLine={{ stroke: 'var(--ef-line)' }}
                      tickLine={{ stroke: 'var(--ef-line)' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="score"
                      name="Overall score"
                      domain={[0, 100]}
                      tick={{ fontSize: 11, fill: 'var(--ef-ink-subtle)' }}
                      axisLine={{ stroke: 'var(--ef-line)' }}
                      tickLine={{ stroke: 'var(--ef-line)' }}
                      width={36}
                    />
                    <ZAxis type="number" dataKey="samples" range={[70, 260]} />
                    <Tooltip cursor={{ strokeDasharray: '3 3', stroke: 'var(--ef-line-strong)' }} content={<ScatterTooltip />} />
                    <Scatter name="Models" data={scatterData}>
                      {scatterData.map((point) => (
                        <Cell
                          key={`${point.providerId}:${point.modelId}`}
                          fill={point.color}
                          fillOpacity={0.85}
                          stroke={point.color}
                          strokeWidth={1.5}
                        />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <div className="ef-card overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                <tr>
                  <th className="px-4 py-3 font-medium">Model</th>
                  {(
                    [
                      ['overallScore', 'Overall'],
                      ['relevanceScore', 'Relevance'],
                      ['factualCorrectnessScore', 'Factuality'],
                      ['faithfulnessScore', 'Faithfulness'],
                      ['avgLatencyMs', 'Avg. latency'],
                      ['avgCostUsd', 'Avg. cost'],
                      ['sampleCount', 'Samples (n)'],
                    ] as Array<[SortKey, string]>
                  ).map(([key, label]) => (
                    <th key={key} className="px-3 py-3 font-medium text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort(key)}
                        className="inline-flex items-center gap-1 hover:text-[var(--ef-ink)]"
                      >
                        <span>{label}</span>
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                {sorted.map((entry) => (
                  <tr key={entry.key} style={{ borderColor: 'var(--ef-line)' }}>
                    <td className="px-4 py-3">
                      <div className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                        {entry.displayName}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                        {entry.providerId} / {entry.modelId}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right font-semibold" style={{ color: 'var(--ef-accent)' }}>
                      {entry.overallScore !== null ? entry.overallScore : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                      {entry.relevanceScore !== null ? entry.relevanceScore : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                      {entry.factualCorrectnessScore !== null ? entry.factualCorrectnessScore : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                      {entry.faithfulnessScore !== null ? entry.faithfulnessScore : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                      {entry.avgLatencyMs !== null ? `${entry.avgLatencyMs} ms` : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                      {entry.avgCostUsd !== null ? `$${entry.avgCostUsd.toFixed(5)}` : '—'}
                    </td>
                    <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink-muted)' }}>
                      {entry.sampleCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {methodologyNote && (
            <div
              className="border-t px-4 py-2.5 text-[11px]"
              style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink-subtle)' }}
            >
              {methodologyNote}
            </div>
          )}
        </div>
        </div>
      )}
    </div>
  );
}
