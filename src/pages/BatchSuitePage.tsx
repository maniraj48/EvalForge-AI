import { useEffect, useRef, useState } from 'react';
import { BookTemplate, Download, Layers, Loader2, Play, Upload } from 'lucide-react';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { ModelSelector } from '../components/ModelSelector';
import { api } from '../services/api';
import { exportAllRunsCsv } from '../utils/exportReport';
import type { BatchSuiteResponse, PromptTemplate, ProviderStatus, SelectedModel } from '../types';

interface ParsedItem {
  prompt: string;
  referenceAnswer?: string;
}

function parseBatchText(raw: string): ParsedItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // JSON array support
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => {
            if (typeof item === 'string') return { prompt: item.trim() };
            if (item && typeof item === 'object' && typeof item.prompt === 'string') {
              return {
                prompt: item.prompt.trim(),
                referenceAnswer: typeof item.referenceAnswer === 'string' ? item.referenceAnswer.trim() : undefined,
              };
            }
            return null;
          })
          .filter((x): x is ParsedItem => Boolean(x && x.prompt))
          .slice(0, 15);
      }
    } catch {
      // Fall through to line-based parsing
    }
  }

  // Line-by-line (optional pipe separator: prompt | expected reference answer)
  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^prompt\s*,/i.test(line))
    .map((line) => {
      const pipeIdx = line.indexOf('|');
      if (pipeIdx > 0) {
        return {
          prompt: line.slice(0, pipeIdx).trim(),
          referenceAnswer: line.slice(pipeIdx + 1).trim() || undefined,
        };
      }
      return { prompt: line };
    })
    .filter((x) => x.prompt)
    .slice(0, 15);
}

function parseCsvFile(text: string): ParsedItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const startIdx = /^"?prompt"?/i.test(lines[0]) ? 1 : 0;
  return lines
    .slice(startIdx)
    .map((line) => {
      const match = line.match(/^("(?:[^"]|"")*"|[^,]*)(?:,("(?:[^"]|"")*"|.*))?$/);
      if (!match) return { prompt: line };
      const unquote = (v?: string) => (v ?? '').trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim();
      return {
        prompt: unquote(match[1]),
        referenceAnswer: unquote(match[2]) || undefined,
      };
    })
    .filter((item) => item.prompt)
    .slice(0, 15);
}

export function BatchSuitePage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [selectedModels, setSelectedModels] = useState<SelectedModel[]>([]);
  const [rawInput, setRawInput] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [maxTokens, setMaxTokens] = useState(2048);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BatchSuiteResponse | null>(null);

  useEffect(() => {
    api
      .getProviders()
      .then((res) => {
        setProviders(res.providers);
        const defaults: SelectedModel[] = [];
        for (const p of res.providers) {
          if (!p.configured || !p.enabled) continue;
          const m = p.models.find((x) => x.isDefault) ?? p.models[0];
          if (m && defaults.length < 2) {
            defaults.push({ providerId: p.id, modelId: m.id, displayName: m.displayName });
          }
        }
        if (defaults.length > 0) setSelectedModels(defaults);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleApply = (event: Event) => {
      const tpl = (event as CustomEvent<PromptTemplate>).detail;
      if (!tpl) return;
      const singleLinePrompt = tpl.prompt.replace(/\r?\n/g, ' ').trim();
      const singleLineRef = tpl.referenceAnswer?.replace(/\r?\n/g, ' ').trim();
      const line = singleLineRef ? `${singleLinePrompt} | ${singleLineRef}` : singleLinePrompt;
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
      if (tpl.systemInstruction) {
        setSystemInstruction((prev) => (prev.trim() ? prev : tpl.systemInstruction ?? ''));
      }
    };
    window.addEventListener('ef-apply-template', handleApply);
    return () => window.removeEventListener('ef-apply-template', handleApply);
  }, []);

  const parsedItems = parseBatchText(rawInput);

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const items = file.name.toLowerCase().endsWith('.json')
        ? parseBatchText(text)
        : file.name.toLowerCase().endsWith('.csv')
          ? parseCsvFile(text)
          : parseBatchText(text);
      if (items.length === 0) {
        setError('No valid prompts found in the uploaded file.');
        return;
      }
      setRawInput(
        items
          .map((i) => (i.referenceAnswer ? `${i.prompt} | ${i.referenceAnswer}` : i.prompt))
          .join('\n')
      );
    } catch {
      setError('Could not read the uploaded file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRunBatch = async () => {
    if (parsedItems.length === 0 || selectedModels.length === 0) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.runBatchSuite({
        items: parsedItems,
        models: selectedModels.slice(0, 4),
        systemInstruction: systemInstruction.trim() || undefined,
        maxTokens,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch evaluation failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
            Batch test suites
          </h2>
          <p className="mt-1.5 max-w-[65ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
            Benchmark up to 15 prompts at once across 1–4 models. Paste prompts (one per line, or JSON) or import a CSV/JSON file.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json,.txt"
            className="hidden"
            onChange={(e) => void handleImportFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Import CSV / JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('ef-open-templates'))}
            className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium"
          >
            <BookTemplate className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Templates</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setRawInput(
                [
                  'Explain the difference between TCP and UDP in 3 bullets. | TCP is connection-oriented and reliable; UDP is connectionless and lower latency.',
                  'Write a Python function to check if a string is a palindrome. | Ignore case and non-alphanumeric characters and compare with reverse.',
                  'Summarize the key trade-offs of microservices vs monoliths. | Microservices improve scaling and team autonomy but add network and ops complexity.',
                ].join('\n')
              )
            }
            className="ef-btn-secondary rounded-lg px-3 py-2 text-xs font-medium"
          >
            Load sample suite
          </button>
        </div>
      </div>

      <section className="ef-card space-y-4 rounded-2xl p-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="batch-prompts" className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
              Prompts ({parsedItems.length} / 15 ready)
            </label>
            <span style={{ color: 'var(--ef-ink-subtle)' }}>
              Optional reference: <code className="font-mono-num">prompt | expected answer</code>
            </span>
          </div>
          <textarea
            id="batch-prompts"
            rows={6}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder={'One prompt per line, or paste a JSON array like [{"prompt": "...", "referenceAnswer": "..."}]'}
            className="ef-input font-mono-num w-full rounded-lg px-3.5 py-2.5 text-xs leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
              Shared system instruction (optional)
            </label>
            <input
              type="text"
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="e.g., Answer accurately and concisely."
              className="ef-input w-full rounded-lg px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
              Max tokens
            </label>
            <div className="flex gap-1.5">
              {[1024, 2048, 4096].map((preset) => {
                const active = maxTokens === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMaxTokens(preset)}
                    className="font-mono-num flex-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--ef-accent)' : 'var(--ef-rail)',
                      borderColor: active ? 'var(--ef-accent)' : 'var(--ef-line)',
                      color: active ? '#ffffff' : 'var(--ef-ink-muted)',
                    }}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Models to benchmark ({selectedModels.length} / 4)
          </div>
          <ModelSelector
            providers={providers}
            selected={selectedModels}
            onChange={(next) => setSelectedModels(next.slice(0, 4))}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={running || parsedItems.length === 0 || selectedModels.length === 0}
            onClick={handleRunBatch}
            className="ef-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Play className="h-3.5 w-3.5" strokeWidth={1.75} />}
            <span>
              {running
                ? `Running ${parsedItems.length} prompts × ${selectedModels.length} models...`
                : `Run batch (${parsedItems.length * selectedModels.length} calls)`}
            </span>
          </button>

          {result && (
            <button
              type="button"
              onClick={() => exportAllRunsCsv(result.runs)}
              className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Export results CSV</span>
            </button>
          )}
        </div>

        {error && (
          <div
            className="rounded-lg border px-4 py-2.5 text-xs"
            style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)', color: 'var(--ef-ink)' }}
          >
            {error}
          </div>
        )}
      </section>

      {result && (
        <section className="space-y-5">
          <HeuristicScoreNote />
          {/* Aggregate summary */}
          <div className="ef-card overflow-hidden rounded-2xl">
            <div className="flex items-center gap-2 border-b px-5 py-3.5" style={{ borderColor: 'var(--ef-line)' }}>
              <Layers className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Suite summary ({result.totalPrompts} prompts)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Model</th>
                    <th className="px-3 py-2.5 text-right font-medium">Avg score</th>
                    <th className="px-3 py-2.5 text-right font-medium">Succeeded</th>
                    <th className="px-3 py-2.5 text-right font-medium">Avg latency</th>
                    <th className="px-4 py-2.5 text-right font-medium">Total est. cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                  {result.summary.map((s) => (
                    <tr key={s.key} style={{ borderColor: 'var(--ef-line)' }}>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold" style={{ color: 'var(--ef-ink)' }}>{s.displayName}</div>
                        <div className="font-mono-num text-[10px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                          {s.providerId} / {s.modelId}
                        </div>
                      </td>
                      <td className="font-mono-num px-3 py-2.5 text-right font-semibold" style={{ color: 'var(--ef-accent)' }}>
                        {s.avgScore !== null ? `${s.avgScore}` : '—'}
                      </td>
                      <td className="font-mono-num px-3 py-2.5 text-right" style={{ color: 'var(--ef-ink)' }}>
                        {s.succeeded} / {s.totalPrompts}
                      </td>
                      <td className="font-mono-num px-3 py-2.5 text-right" style={{ color: 'var(--ef-ink)' }}>
                        {s.avgLatencyMs !== null ? `${s.avgLatencyMs} ms` : '—'}
                      </td>
                      <td className="font-mono-num px-4 py-2.5 text-right" style={{ color: 'var(--ef-ink)' }}>
                        ${s.totalCostUsd.toFixed(5)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Per-prompt matrix */}
          <div className="ef-card overflow-hidden rounded-2xl">
            <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--ef-line)' }}>
              <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Per-prompt score matrix
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Prompt</th>
                    {result.summary.map((s) => (
                      <th key={s.key} className="px-3 py-2.5 text-right font-medium whitespace-nowrap">
                        {s.displayName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                  {result.runs.map((run) => (
                    <tr key={run.id} style={{ borderColor: 'var(--ef-line)' }}>
                      <td className="max-w-md truncate px-4 py-2.5 font-medium" style={{ color: 'var(--ef-ink)' }}>
                        {run.prompt}
                      </td>
                      {result.summary.map((s) => {
                        const resp = run.responses.find((r) => `${r.providerId}:${r.modelId}` === s.key);
                        const score = resp?.evaluation?.overallScore;
                        const isWinner = run.overallWinnerModelId === s.key;
                        return (
                          <td
                            key={s.key}
                            className="font-mono-num px-3 py-2.5 text-right font-semibold"
                            style={{
                              color: resp?.status === 'error' ? 'var(--ef-fail)' : isWinner ? 'var(--ef-pass)' : 'var(--ef-ink)',
                            }}
                          >
                            {resp?.status === 'error' ? 'ERR' : score !== null && score !== undefined ? score : '—'}
                          </td>
                        );
                      })}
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
