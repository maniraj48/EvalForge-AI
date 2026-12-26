import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BookTemplate, FlaskConical, Loader2, Plus, Trash2 } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { ModelSelector } from '../components/ModelSelector';
import { ResponseCard } from '../components/ResponseCard';
import { api } from '../services/api';
import type { PromptExperiment, PromptTemplate, PromptVersion, ProviderStatus, SelectedModel } from '../types';

export function ExperimentsPage() {
  const [versions, setVersions] = useState<PromptVersion[]>([]);
  const [experiments, setExperiments] = useState<PromptExperiment[]>([]);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [selectedModels, setSelectedModels] = useState<SelectedModel[]>([]);
  const [selectedVersionIds, setSelectedVersionIds] = useState<string[]>([]);

  // Create version form
  const [label, setLabel] = useState('V1');
  const [name, setName] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');
  const [templateNotes, setTemplateNotes] = useState('');

  // Run experiment form
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [referenceAnswer, setReferenceAnswer] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeExperiment, setActiveExperiment] = useState<PromptExperiment | null>(null);

  const loadAll = async () => {
    const [pvRes, expRes, prRes] = await Promise.all([
      api.getPromptVersions(),
      api.getExperiments(),
      api.getProviders(),
    ]);
    setVersions(pvRes.promptVersions);
    setExperiments(expRes.experiments);
    setProviders(prRes.providers);
    if (selectedModels.length === 0) {
      const defaults: SelectedModel[] = [];
      for (const p of prRes.providers) {
        if (!p.configured || !p.enabled) continue;
        const m = p.models.find((x) => x.isDefault) ?? p.models[0];
        if (m && defaults.length < 2) {
          defaults.push({ providerId: p.id, modelId: m.id, displayName: m.displayName });
        }
      }
      if (defaults.length > 0) setSelectedModels(defaults);
    }
    if (!activeExperiment && expRes.experiments.length > 0) {
      setActiveExperiment(expRes.experiments[0]);
    }
  };

  useEffect(() => {
    loadAll().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleApply = (event: Event) => {
      const tpl = (event as CustomEvent<PromptTemplate>).detail;
      if (!tpl) return;
      setTitle((prev) => (prev.trim() ? prev : tpl.title));
      setQuery(tpl.prompt);
      setReferenceAnswer(tpl.referenceAnswer ?? '');
      if (tpl.systemInstruction) {
        setSystemInstruction((prev) => (prev.trim() ? prev : tpl.systemInstruction ?? ''));
      }
    };
    window.addEventListener('ef-apply-template', handleApply);
    return () => window.removeEventListener('ef-apply-template', handleApply);
  }, []);

  const handleCreateVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !name.trim() || !systemInstruction.trim()) return;
    setError(null);
    try {
      const res = await api.createPromptVersion({
        label,
        name,
        systemInstruction,
        templateNotes,
      });
      setVersions((prev) => [res.promptVersion, ...prev]);
      setSelectedVersionIds((prev) => [...prev, res.promptVersion.id]);
      setLabel(`V${versions.length + 2}`);
      setName('');
      setSystemInstruction('');
      setTemplateNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save prompt version.');
    }
  };

  const handleDeleteVersion = async (id: string) => {
    await api.deletePromptVersion(id);
    setVersions((prev) => prev.filter((v) => v.id !== id));
    setSelectedVersionIds((prev) => prev.filter((x) => x !== id));
  };

  const toggleVersion = (id: string) => {
    setSelectedVersionIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRunExperiment = async () => {
    const totalCombos = selectedModels.length * selectedVersionIds.length;
    if (!title.trim() || !query.trim() || totalCombos < 2) {
      return;
    }
    if (totalCombos > 60) {
      setError('Please keep experiments to 60 total model × version combinations per run.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await api.runExperiment({
        title: title.trim(),
        query: query.trim(),
        models: selectedModels,
        versionIds: selectedVersionIds,
        referenceAnswer: referenceAnswer.trim() || undefined,
      });
      setExperiments((prev) => [res.experiment, ...prev]);
      setActiveExperiment(res.experiment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Experiment failed.');
    } finally {
      setRunning(false);
    }
  };

  const activeResponses = activeExperiment?.run?.responses ?? [];
  const uniqueVersionLabels = Array.from(
    new Set(activeResponses.map((r) => r.promptVersionLabel || r.displayName))
  );
  const uniqueModels = Array.from(
    new Map(
      activeResponses.map((r) => {
        const key = `${r.providerId}:${r.modelId}`;
        const baseName = r.displayName.replace(/\s*\([^)]+\)\s*$/, '') || r.modelId;
        return [key, { key, name: baseName, providerId: r.providerId, modelId: r.modelId }];
      })
    ).values()
  );

  const chartData = activeResponses.map((r) => ({
    label: uniqueModels.length > 1 ? r.displayName : r.promptVersionLabel || r.displayName,
    score: r.evaluation?.overallScore ?? 0,
    latency: r.latencyMs,
  }));

  const comboCount = selectedModels.length * selectedVersionIds.length;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          Prompt experiments
        </h2>
        <p className="mt-1.5 max-w-[65ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
          Version system instructions (V1, V2, V3) and compare how prompt edits perform across one or multiple models simultaneously.
        </p>
      </div>

      {error && (
        <div
          className="rounded-md border px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)' }}
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Prompt version creator */}
        <section className="ef-card space-y-4 rounded-2xl p-6">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Create prompt version
          </h3>
          <form onSubmit={handleCreateVersion} className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                  Version label
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="V1"
                  required
                  className="font-mono-num w-full rounded-md border px-2.5 py-1.5 text-xs"
                  style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                  Short title
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Basic instruction vs structured reasoning"
                  required
                  className="w-full rounded-md border px-2.5 py-1.5 text-xs"
                  style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                System instruction
              </label>
              <textarea
                rows={3}
                value={systemInstruction}
                onChange={(e) => setSystemInstruction(e.target.value)}
                required
                placeholder="Write the exact system instruction for this version..."
                className="w-full rounded-md border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-[var(--ef-surface-muted)]"
              style={{ borderColor: 'var(--ef-line)', color: 'var(--ef-ink)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save prompt version</span>
            </button>
          </form>

          {versions.length > 0 && (
            <div className="border-t pt-4 space-y-2" style={{ borderColor: 'var(--ef-line)' }}>
              <div className="text-xs font-medium" style={{ color: 'var(--ef-ink-subtle)' }}>
                Select 1+ versions (or 2+ when testing a single model)
              </div>
              {versions.map((pv) => {
                const checked = selectedVersionIds.includes(pv.id);
                return (
                  <div
                    key={pv.id}
                    className="flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                    style={{
                      borderColor: checked ? 'var(--ef-accent)' : 'var(--ef-line)',
                      backgroundColor: checked ? 'var(--ef-accent-soft)' : 'var(--ef-canvas)',
                    }}
                  >
                    <label className="flex flex-1 cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleVersion(pv.id)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                          {pv.label} — {pv.name}
                        </span>
                        <span className="mt-0.5 block line-clamp-2" style={{ color: 'var(--ef-ink-muted)' }}>
                          {pv.systemInstruction}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Delete ${pv.label}`}
                      onClick={() => handleDeleteVersion(pv.id)}
                      className="rounded p-1 hover:bg-[var(--ef-fail-soft)]"
                      style={{ color: 'var(--ef-ink-subtle)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Experiment runner */}
        <section
          className="rounded-lg border p-5 space-y-4"
          style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
        >
          <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Run experiment
          </h3>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                Experiment title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Technical explanation rubric test"
                className="w-full rounded-md border px-3 py-1.5 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="exp-query" className="block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                  Test query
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
                id="exp-query"
                rows={3}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter the prompt to test across all selected prompt versions..."
                className="w-full rounded-md border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                Reference answer (optional)
              </label>
              <textarea
                rows={2}
                value={referenceAnswer}
                onChange={(e) => setReferenceAnswer(e.target.value)}
                placeholder="Optional expected answer for factual & semantic scoring..."
                className="w-full rounded-md border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                <span>Target models ({selectedModels.length} selected)</span>
                <span className="font-mono-num text-[11px]" style={{ color: comboCount > 60 ? 'var(--ef-fail)' : 'var(--ef-ink-subtle)' }}>
                  {selectedModels.length} model{selectedModels.length === 1 ? '' : 's'} × {selectedVersionIds.length} version{selectedVersionIds.length === 1 ? '' : 's'} = {comboCount} runs
                </span>
              </div>
              <ModelSelector
                providers={providers}
                selected={selectedModels}
                onChange={setSelectedModels}
              />
            </div>

            <button
              type="button"
              disabled={running || !title.trim() || !query.trim() || comboCount < 2 || comboCount > 60}
              onClick={handleRunExperiment}
              className="ef-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />}
              <span>{running ? `Running ${comboCount} combinations...` : 'Run experiment'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Results */}
      {experiments.length === 0 ? (
        <EmptyState
          icon={FlaskConical}
          title="No experiments executed yet"
          description="Save at least two prompt versions above, select them, enter a test question, and run your first side-by-side prompt regression check."
        />
      ) : activeExperiment?.run && (
        <section className="space-y-5">
          <HeuristicScoreNote />
          <div
            className="rounded-lg border p-5"
            style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  {activeExperiment.title}
                </h3>
                <p className="text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
                  {uniqueModels.length > 1
                    ? `${uniqueModels.length} models × ${uniqueVersionLabels.length} prompt versions`
                    : `Model: ${activeExperiment.providerId}/${activeExperiment.modelId}`}
                </p>
              </div>
              <select
                value={activeExperiment.id}
                onChange={(e) => {
                  const found = experiments.find((x) => x.id === e.target.value);
                  if (found) setActiveExperiment(found);
                }}
                className="rounded-md border px-2.5 py-1.5 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)', color: 'var(--ef-ink)' }}
              >
                {experiments.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.title}
                  </option>
                ))}
              </select>
            </div>

            {uniqueModels.length > 1 && uniqueVersionLabels.length >= 1 && (
              <div className="mb-5 overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--ef-line)' }}>
                <table className="w-full text-left text-xs">
                  <thead style={{ backgroundColor: 'var(--ef-surface-muted)', color: 'var(--ef-ink-subtle)' }}>
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Model</th>
                      {uniqueVersionLabels.map((vl) => (
                        <th key={vl} className="px-3 py-2.5 text-right font-medium">
                          {vl}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--ef-line)' }}>
                    {uniqueModels.map((m) => (
                      <tr key={m.key} style={{ borderColor: 'var(--ef-line)' }}>
                        <td className="px-3.5 py-2.5 font-medium" style={{ color: 'var(--ef-ink)' }}>
                          {m.name}
                        </td>
                        {uniqueVersionLabels.map((vl) => {
                          const match = activeResponses.find(
                            (r) => `${r.providerId}:${r.modelId}` === m.key && (r.promptVersionLabel || r.displayName) === vl
                          );
                          const score = match?.evaluation?.overallScore;
                          const isTop = match && activeExperiment.run?.overallWinnerModelId === m.key && score !== null && score !== undefined;
                          return (
                            <td
                              key={vl}
                              className="font-mono-num px-3 py-2.5 text-right font-semibold"
                              style={{ color: match?.status === 'error' ? 'var(--ef-fail)' : isTop ? 'var(--ef-pass)' : 'var(--ef-accent)' }}
                            >
                              {match?.status === 'error' ? 'ERR' : score !== null && score !== undefined ? score : '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ef-line)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--ef-ink-muted)', fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: 'var(--ef-ink-muted)', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--ef-surface)',
                      border: '1px solid var(--ef-line)',
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="score" name="Overall score" fill="var(--ef-accent)" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div
            className="grid grid-cols-1 gap-4"
            style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}
          >
            {activeExperiment.run.responses.map((resp) => (
              <ResponseCard
                key={resp.id}
                response={resp}
                isWinner={activeExperiment.run?.overallWinnerModelId === `${resp.providerId}:${resp.modelId}`}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
