import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { BookTemplate, ChevronDown, ChevronUp, Download, Loader2, Play, SlidersHorizontal } from 'lucide-react';
import { ModelSelector } from '../components/ModelSelector';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { ResponseCard } from '../components/ResponseCard';
import { api } from '../services/api';
import { exportRunCsv, exportRunPdf } from '../utils/exportReport';
import type {
  EvaluationRun,
  MetricKey,
  PromptTemplate,
  ProviderStatus,
  SelectedModel,
  ThinkingLevel,
} from '../types';

const METRIC_OPTIONS: Array<{ key: MetricKey; label: string; note: string }> = [
  { key: 'relevance', label: 'Relevance', note: 'Prompt keyword coverage' },
  { key: 'completeness', label: 'Completeness', note: 'Item count & truncation check' },
  { key: 'factualCorrectness', label: 'Reference overlap', note: 'Token F1 vs reference/evidence' },
  { key: 'faithfulness', label: 'Faithfulness', note: 'Needs retrieved context' },
  { key: 'hallucinationRisk', label: 'Hallucination risk', note: 'Ungrounded terms vs source' },
  { key: 'semanticSimilarity', label: 'Reference similarity', note: 'Local cosine vs reference' },
];

export function LiveComparisonPage() {
  const location = useLocation();
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [selectedModels, setSelectedModels] = useState<SelectedModel[]>([]);
  const [prompt, setPrompt] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [referenceAnswer, setReferenceAnswer] = useState('');
  const [taskCategory, setTaskCategory] = useState('General Q&A');
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>('low');
  const [maxTokens, setMaxTokens] = useState<number>(2048);
  const [temperature, setTemperature] = useState<number>(0.3);
  const [enabledMetrics, setEnabledMetrics] = useState<MetricKey[]>([
    'relevance',
    'completeness',
    'factualCorrectness',
    'hallucinationRisk',
    'semanticSimilarity',
  ]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<EvaluationRun | null>(null);

  useEffect(() => {
    const rerun = (location.state as {
      rerun?: {
        prompt?: string;
        systemInstruction?: string;
        referenceAnswer?: string;
        taskCategory?: string;
        maxTokens?: number;
        temperature?: number;
        thinkingLevel?: ThinkingLevel;
      };
    } | null)?.rerun;
    if (!rerun) return;
    if (rerun.prompt) setPrompt(rerun.prompt);
    if (typeof rerun.systemInstruction === 'string') setSystemInstruction(rerun.systemInstruction);
    if (typeof rerun.referenceAnswer === 'string') setReferenceAnswer(rerun.referenceAnswer);
    if (rerun.taskCategory) setTaskCategory(rerun.taskCategory);
    if (typeof rerun.maxTokens === 'number') setMaxTokens(rerun.maxTokens);
    if (typeof rerun.temperature === 'number') setTemperature(rerun.temperature);
    if (rerun.thinkingLevel) setThinkingLevel(rerun.thinkingLevel);
    if (rerun.systemInstruction || rerun.referenceAnswer) setShowAdvanced(true);
  }, [location.state]);

  useEffect(() => {
    const allowedCategories = new Set([
      'General Q&A',
      'Coding',
      'Reasoning',
      'Summarization',
      'Math & Science',
    ]);
    const handleApply = (event: Event) => {
      const tpl = (event as CustomEvent<PromptTemplate>).detail;
      if (!tpl) return;
      setPrompt(tpl.prompt);
      setSystemInstruction(tpl.systemInstruction ?? '');
      setReferenceAnswer(tpl.referenceAnswer ?? '');
      if (tpl.category && allowedCategories.has(tpl.category)) {
        setTaskCategory(tpl.category);
      }
      if (tpl.systemInstruction || tpl.referenceAnswer) {
        setShowAdvanced(true);
      }
    };
    window.addEventListener('ef-apply-template', handleApply);
    return () => window.removeEventListener('ef-apply-template', handleApply);
  }, []);

  useEffect(() => {
    api
      .getProviders()
      .then((res) => {
        setProviders(res.providers);
        const defaults: SelectedModel[] = [];
        for (const p of res.providers) {
          if (!p.configured || !p.enabled) continue;
          for (const m of p.models) {
            if (m.isDefault && defaults.length < 2) {
              defaults.push({ providerId: p.id, modelId: m.id, displayName: m.displayName });
            }
          }
        }
        if (defaults.length > 0) setSelectedModels(defaults);
      })
      .catch(() => {});
  }, []);

  const toggleMetric = (key: MetricKey) => {
    setEnabledMetrics((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleRun = async () => {
    if (!prompt.trim() || selectedModels.length === 0) return;
    setRunning(true);
    setError(null);
    try {
      const res = await api.runComparison({
        prompt: prompt.trim(),
        models: selectedModels,
        systemInstruction: systemInstruction.trim() || undefined,
        referenceAnswer: referenceAnswer.trim() || undefined,
        taskCategory,
        thinkingLevel,
        maxTokens,
        temperature,
        enabledMetrics,
      });
      setRun(res.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleHumanReview = async (responseId: string, score: number, notes: string) => {
    if (!run) return;
    const res = await api.saveHumanReview(run.id, responseId, { score, notes });
    setRun(res.run);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          Live comparison
        </h2>
        <p className="mt-1.5 max-w-[60ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
          Send one prompt to multiple models in parallel and compare quality scores, latency, token usage, and estimated cost.
        </p>
      </div>

      {/* Composer */}
      <section className="ef-card rounded-2xl p-6 space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="live-prompt" className="block text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
              Prompt
            </label>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('ef-open-templates'))}
              className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium"
            >
              <BookTemplate className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>Templates</span>
            </button>
          </div>
          <textarea
            id="live-prompt"
            rows={4}
            placeholder="Ask a technical question, request a code review, or test reasoning accuracy..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            className="w-full rounded-md border px-3.5 py-2.5 text-sm leading-relaxed"
            style={{
              borderColor: 'var(--ef-line)',
              backgroundColor: 'var(--ef-canvas)',
              color: 'var(--ef-ink)',
            }}
          />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Models to compare ({selectedModels.length} selected)
          </div>
          <ModelSelector
            providers={providers}
            selected={selectedModels}
            onChange={setSelectedModels}
          />
        </div>

        {/* Advanced configuration toggle */}
        <div className="border-t pt-4" style={{ borderColor: 'var(--ef-line)' }}>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-medium"
            style={{ color: 'var(--ef-ink-muted)' }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>System instruction, parameters, and rubric</span>
            {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showAdvanced && (
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                    System instruction (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={systemInstruction}
                    onChange={(e) => setSystemInstruction(e.target.value)}
                    placeholder="e.g., Answer concisely with structured bullet points."
                    className="w-full rounded-md border px-3 py-2 text-xs"
                    style={{
                      borderColor: 'var(--ef-line)',
                      backgroundColor: 'var(--ef-canvas)',
                      color: 'var(--ef-ink)',
                    }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                    Reference answer (optional, enables reference overlap, hallucination &amp; cosine similarity)
                  </label>
                  <textarea
                    rows={3}
                    value={referenceAnswer}
                    onChange={(e) => setReferenceAnswer(e.target.value)}
                    placeholder="Paste a gold-standard answer to compare responses against..."
                    className="w-full rounded-md border px-3 py-2 text-xs"
                    style={{
                      borderColor: 'var(--ef-line)',
                      backgroundColor: 'var(--ef-canvas)',
                      color: 'var(--ef-ink)',
                    }}
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                      Category
                    </label>
                    <select
                      value={taskCategory}
                      onChange={(e) => setTaskCategory(e.target.value)}
                      className="w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-canvas)',
                        color: 'var(--ef-ink)',
                      }}
                    >
                      <option>General Q&amp;A</option>
                      <option>Coding</option>
                      <option>Reasoning</option>
                      <option>Summarization</option>
                      <option>Math &amp; Science</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                      Thinking
                    </label>
                    <select
                      value={thinkingLevel}
                      onChange={(e) => setThinkingLevel(e.target.value as ThinkingLevel)}
                      className="w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-canvas)',
                        color: 'var(--ef-ink)',
                      }}
                    >
                      <option value="minimal">Minimal</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                      Max tokens
                    </label>
                    <input
                      type="number"
                      min={128}
                      max={8192}
                      value={maxTokens}
                      onChange={(e) => setMaxTokens(Number(e.target.value) || 2048)}
                      className="font-mono-num w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-canvas)',
                        color: 'var(--ef-ink)',
                      }}
                    />
                    <div className="mt-1.5 flex gap-1">
                      {[1024, 2048, 4096].map((preset) => {
                        const active = maxTokens === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setMaxTokens(preset)}
                            className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] transition-colors ${
                              active ? 'font-semibold' : 'font-medium hover:opacity-80'
                            }`}
                            style={{
                              backgroundColor: active ? 'var(--ef-accent)' : 'var(--ef-rail)',
                              color: active ? '#ffffff' : 'var(--ef-ink-subtle)',
                              border: `1px solid ${active ? 'var(--ef-accent)' : 'var(--ef-line)'}`,
                            }}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                      Temperature
                    </label>
                    <input
                      type="number"
                      step={0.1}
                      min={0}
                      max={1.5}
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value))}
                      className="font-mono-num w-full rounded-md border px-2 py-1.5 text-xs"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-canvas)',
                        color: 'var(--ef-ink)',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                    Evaluation metrics
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {METRIC_OPTIONS.map((m) => (
                      <label
                        key={m.key}
                        className="flex items-start gap-2 rounded border px-2.5 py-2 text-xs cursor-pointer"
                        style={{
                          borderColor: 'var(--ef-line)',
                          backgroundColor: 'var(--ef-canvas)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={enabledMetrics.includes(m.key)}
                          onChange={() => toggleMetric(m.key)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="block font-medium" style={{ color: 'var(--ef-ink)' }}>
                            {m.label}
                          </span>
                          <span className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                            {m.note}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={running || !prompt.trim() || selectedModels.length === 0}
            onClick={handleRun}
            className="ef-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Play className="h-3.5 w-3.5" strokeWidth={1.75} />}
            <span>{running ? 'Running models & scoring...' : 'Run comparison'}</span>
          </button>

          {run && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportRunCsv(run)}
                className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportRunPdf(run)}
                className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>PDF report</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <div
            className="rounded-xl border px-4 py-3 text-xs"
            style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)' }}
          >
            {error}
          </div>
        )}
      </section>

      {/* Side-by-side results */}
      {run && (
        <section className="space-y-4">
          <HeuristicScoreNote />
          <div
            className="grid grid-cols-1 gap-4"
            style={{
              gridTemplateColumns:
                run.responses.length === 1
                  ? 'minmax(0, 1fr)'
                  : run.responses.length === 2
                    ? 'repeat(auto-fit, minmax(360px, 1fr))'
                    : 'repeat(auto-fit, minmax(320px, 1fr))',
            }}
          >
            {run.responses.map((resp) => (
              <ResponseCard
                key={resp.id}
                response={resp}
                isWinner={run.overallWinnerModelId === `${resp.providerId}:${resp.modelId}`}
                onSaveHumanReview={handleHumanReview}
              />
            ))}
          </div>

          {run.responses.some((r) => (r.evaluation?.limitations.length ?? 0) > 0) && (
            <div
              className="rounded-lg border px-4 py-3 text-xs"
              style={{
                borderColor: 'var(--ef-line)',
                backgroundColor: 'var(--ef-surface-muted)',
                color: 'var(--ef-ink-muted)',
              }}
            >
              <div className="mb-1 font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Evaluation methodology notes
              </div>
              <ul className="list-disc space-y-0.5 pl-4">
                {Array.from(
                  new Set(run.responses.flatMap((r) => r.evaluation?.limitations ?? []))
                ).map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
