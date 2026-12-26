import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, History, RotateCcw, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { ResponseCard } from '../components/ResponseCard';
import { api } from '../services/api';
import { exportAllRunsCsv, exportRunCsv, exportRunPdf } from '../utils/exportReport';
import type { EvaluationRun } from '../types';

const PAGE_SIZE = 25;

export function HistoryPage() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selectedRun, setSelectedRun] = useState<EvaluationRun | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleRerun = (run: EvaluationRun) => {
    navigate('/compare', {
      state: {
        rerun: {
          prompt: run.prompt,
          systemInstruction: run.config?.systemInstruction ?? '',
          referenceAnswer: run.config?.referenceAnswer ?? '',
          taskCategory: run.taskCategory || 'General Q&A',
          maxTokens: run.config?.maxTokens ?? 2048,
          temperature: run.config?.temperature ?? 0.3,
          thinkingLevel: run.config?.thinkingLevel ?? 'low',
        },
      },
    });
  };

  const loadRuns = async () => {
    setLoading(true);
    try {
      const res = await api.getHistory({ search, type, limit: PAGE_SIZE, offset: 0 });
      setRuns(res.runs);
      setTotal(res.total);
      setHasMore(res.hasMore);
      if (selectedRun && !res.runs.some((r) => r.id === selectedRun.id)) {
        setSelectedRun(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await api.getHistory({ search, type, limit: PAGE_SIZE, offset: runs.length });
      setRuns((prev) => [...prev, ...res.runs.filter((r) => !prev.some((p) => p.id === r.id))]);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadRuns().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, type]);

  const handleDelete = async (id: string) => {
    await api.deleteRun(id);
    setRuns((prev) => prev.filter((r) => r.id !== id));
    setTotal((prev) => Math.max(0, prev - 1));
    if (selectedRun?.id === id) setSelectedRun(null);
  };

  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearing) setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmClearOpen, clearing]);

  const handleClearAll = async () => {
    setClearing(true);
    try {
      await api.clearHistory();
      setRuns([]);
      setTotal(0);
      setHasMore(false);
      setSelectedRun(null);
      setConfirmClearOpen(false);
    } finally {
      setClearing(false);
    }
  };

  const handleHumanReview = async (responseId: string, score: number, notes: string) => {
    if (!selectedRun) return;
    const res = await api.saveHumanReview(selectedRun.id, responseId, { score, notes });
    setSelectedRun(res.run);
    setRuns((prev) => prev.map((r) => (r.id === res.run.id ? res.run : r)));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
            Evaluation history
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
            Search, inspect, review, export, or remove previous evaluation runs.
          </p>
        </div>

        {runs.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportAllRunsCsv(runs)}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export loaded CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--ef-fail)', color: 'var(--ef-fail)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear history</span>
            </button>
          </div>
        )}
      </div>

      <div className="ef-card flex flex-wrap items-center gap-3 rounded-2xl p-4 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search questions or categories..."
          className="min-w-[220px] flex-1 rounded-md border px-3 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        />
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-md border px-2.5 py-1.5"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
        >
          <option value="all">All types</option>
          <option value="live">Live comparison</option>
          <option value="batch">Batch suite</option>
          <option value="research">Web-grounded (legacy)</option>
          <option value="document">Document RAG</option>
          <option value="experiment">Prompt experiments</option>
        </select>
      </div>

      {!loading && runs.length === 0 ? (
        <EmptyState
          icon={History}
          title="No historical runs found"
          description="Every live comparison, document query, and prompt experiment you run is saved here automatically."
          actionLabel="Run a comparison"
          actionTo="/compare"
        />
      ) : (
        <div className="space-y-6">
          <div
            className="overflow-hidden rounded-lg border"
            style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                  <tr>
                    <th className="px-4 py-3 font-medium">Question</th>
                    <th className="px-3 py-3 font-medium">Type</th>
                    <th className="px-3 py-3 font-medium">Date</th>
                    <th className="px-3 py-3 font-medium text-right">Models</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                  {runs.map((run) => {
                    const active = selectedRun?.id === run.id;
                    return (
                      <tr
                        key={run.id}
                        style={{
                          borderColor: 'var(--ef-line)',
                          backgroundColor: active ? 'var(--ef-accent-soft)' : undefined,
                        }}
                      >
                        <td className="max-w-md px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setSelectedRun(run)}
                            className="truncate block w-full text-left font-medium hover:underline"
                            style={{ color: 'var(--ef-ink)' }}
                          >
                            {run.prompt}
                          </button>
                        </td>
                        <td className="px-3 py-3 capitalize" style={{ color: 'var(--ef-ink-muted)' }}>
                          {run.type}
                        </td>
                        <td className="font-mono-num px-3 py-3 whitespace-nowrap" style={{ color: 'var(--ef-ink-subtle)' }}>
                          {new Date(run.createdAt).toLocaleString()}
                        </td>
                        <td className="font-mono-num px-3 py-3 text-right" style={{ color: 'var(--ef-ink)' }}>
                          {run.responses.length}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRerun(run)}
                              aria-label="Re-run in Live comparison"
                              title="Re-run in Live comparison"
                              className="rounded p-1 hover:bg-[var(--ef-accent-soft)]"
                              style={{ color: 'var(--ef-accent)' }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(run.id)}
                              aria-label="Delete run"
                              className="rounded p-1 hover:bg-[var(--ef-fail-soft)]"
                              style={{ color: 'var(--ef-ink-subtle)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
            <span>
              Showing {runs.length} of {total} run{total === 1 ? '' : 's'}
            </span>
            {hasMore && (
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="rounded-md border px-3 py-1.5 font-medium disabled:opacity-50"
                style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
              >
                {loadingMore ? 'Loading...' : 'Load more'}
              </button>
            )}
          </div>

          {selectedRun && (
            <section className="space-y-4">
              <HeuristicScoreNote compact />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    Run details
                  </h3>
                  <p className="font-mono-num text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
                    {selectedRun.id}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRerun(selectedRun)}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:opacity-85"
                    style={{
                      borderColor: 'var(--ef-accent-border)',
                      backgroundColor: 'var(--ef-accent-soft)',
                      color: 'var(--ef-accent)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Re-run</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRunCsv(selectedRun)}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
                    style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRunPdf(selectedRun)}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium"
                    style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              <div
                className="grid grid-cols-1 gap-4"
                style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}
              >
                {selectedRun.responses.map((resp) => (
                  <ResponseCard
                    key={resp.id}
                    response={resp}
                    isWinner={selectedRun.overallWinnerModelId === `${resp.providerId}:${resp.modelId}`}
                    onSaveHumanReview={handleHumanReview}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(10, 14, 23, 0.55)', backdropFilter: 'blur(4px)' }}
          onClick={() => !clearing && setConfirmClearOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-history-title"
        >
          <div
            className="ef-card w-full max-w-md space-y-4 rounded-2xl p-6 shadow-xl"
            style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--ef-fail-soft)', color: 'var(--ef-fail)' }}
                >
                  <AlertTriangle className="h-4.5 w-4.5" strokeWidth={1.75} />
                </div>
                <h3 id="clear-history-title" className="font-display text-base font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Clear all history?
                </h3>
              </div>
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmClearOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 hover:opacity-80 disabled:opacity-50"
                style={{ color: 'var(--ef-ink-subtle)' }}
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
              This will permanently delete all <strong style={{ color: 'var(--ef-ink)' }}>{total}</strong> saved evaluation{' '}
              {total === 1 ? 'run' : 'runs'} in your current session. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-lg border px-3.5 py-2 text-xs font-medium hover:opacity-80 disabled:opacity-50"
                style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={handleClearAll}
                className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--ef-fail)' }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{clearing ? 'Deleting...' : 'Delete all'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
