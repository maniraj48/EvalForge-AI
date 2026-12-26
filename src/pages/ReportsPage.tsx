import { useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { api } from '../services/api';
import { exportAllRunsCsv, exportRunCsv, exportRunPdf } from '../utils/exportReport';
import type { EvaluationRun } from '../types';

export function ReportsPage() {
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getHistory()
      .then((res) => {
        setRuns(res.runs);
        if (res.runs.length > 0) setSelectedId(res.runs[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  const selectedRun = runs.find((r) => r.id === selectedId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
            Reports
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
            Generate downloadable PDF and CSV audit reports including prompts, model outputs, metric breakdowns, latency, estimated costs, evidence, and methodology limitations.
          </p>
        </div>

        {runs.length > 0 && (
          <button
            type="button"
            onClick={() => exportAllRunsCsv(runs)}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium"
            style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export full CSV archive</span>
          </button>
        )}
      </div>

      {!loading && runs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reports available yet"
          description="Complete an evaluation run first to generate structured PDF and CSV reports."
          actionLabel="Open live comparison"
          actionTo="/compare"
        />
      ) : (
        selectedRun && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Run selector */}
            <aside
              className="rounded-lg border p-4 space-y-2"
              style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
            >
              <div className="mb-2 text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Select evaluation run
              </div>
              <ul className="max-h-[480px] space-y-1.5 overflow-y-auto">
                {runs.map((r) => {
                  const active = r.id === selectedRun.id;
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(r.id)}
                        className="w-full rounded-md border px-3 py-2 text-left text-xs transition-colors"
                        style={
                          active
                            ? { borderColor: 'var(--ef-accent)', backgroundColor: 'var(--ef-accent-soft)' }
                            : { borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)' }
                        }
                      >
                        <div className="truncate font-medium" style={{ color: 'var(--ef-ink)' }}>
                          {r.prompt}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                          <span className="capitalize">{r.type}</span>
                          <span className="font-mono-num">{r.createdAt.slice(0, 10)}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* Report preview */}
            <section
              className="rounded-lg border p-6 space-y-5 lg:col-span-2"
              style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
            >
              <HeuristicScoreNote compact />
              <div
                className="flex flex-wrap items-start justify-between gap-4 border-b pb-4"
                style={{ borderColor: 'var(--ef-line)' }}
              >
                <div>
                  <h3 className="text-base font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    Report preview
                  </h3>
                  <p className="font-mono-num mt-0.5 text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
                    Run {selectedRun.id.slice(0, 8)} · {new Date(selectedRun.createdAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportRunCsv(selectedRun)}
                    className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>Download CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportRunPdf(selectedRun)}
                    className="ef-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Original question
                </div>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                  {selectedRun.prompt}
                </p>
              </div>

              <div className="overflow-x-auto rounded-md border" style={{ borderColor: 'var(--ef-line)' }}>
                <table className="w-full text-left text-xs">
                  <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                    <tr>
                      <th className="px-3 py-2 font-medium">Model</th>
                      <th className="px-3 py-2 font-medium text-right">Overall</th>
                      <th className="px-3 py-2 font-medium text-right">Latency</th>
                      <th className="px-3 py-2 font-medium text-right">Tokens</th>
                      <th className="px-3 py-2 font-medium text-right">Est. cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                    {selectedRun.responses.map((r) => (
                      <tr key={r.id} style={{ borderColor: 'var(--ef-line)' }}>
                        <td className="px-3 py-2 font-medium" style={{ color: 'var(--ef-ink)' }}>
                          {r.displayName}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right" style={{ color: 'var(--ef-accent)' }}>
                          {r.evaluation?.overallScore ?? '—'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right" style={{ color: 'var(--ef-ink)' }}>
                          {r.status === 'success' ? `${r.latencyMs} ms` : 'error'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right" style={{ color: 'var(--ef-ink)' }}>
                          {r.usage.totalTokens ?? '—'}
                        </td>
                        <td className="font-mono-num px-3 py-2 text-right" style={{ color: 'var(--ef-ink)' }}>
                          {r.estimatedCostUsd !== null ? `$${r.estimatedCostUsd.toFixed(5)}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-md border px-4 py-3 text-xs" style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink-muted)' }}>
                <div className="mb-1 font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Included limitations
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {Array.from(
                    new Set(selectedRun.responses.flatMap((r) => r.evaluation?.limitations ?? []))
                  ).map((lim, idx) => (
                    <li key={idx}>{lim}</li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        )
      )}
    </div>
  );
}
