import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Loader2, RotateCcw, Save, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { api, apiUrl } from '../services/api';
import type { AppSettings } from '../types';

const DEFAULT_RUBRIC_WEIGHTS: AppSettings['rubricWeights'] = {
  relevance: 0.25,
  factualCorrectness: 0.25,
  faithfulness: 0.2,
  completeness: 0.15,
  hallucinationSafety: 0.15,
};

export function SettingsPage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    api
      .getSettings()
      .then((res) => setSettings(res.settings))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load settings.'));
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const res = await api.saveSettings(settings);
      setSettings(res.settings);
      setSavedMsg('Settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    if (!settings) return;
    setSettings({
      ...settings,
      defaultTaskCategory: 'General Q&A',
      maxConcurrency: 4,
      requestTimeoutMs: 45000,
      rubricWeights: { ...DEFAULT_RUBRIC_WEIGHTS },
    });
    setSavedMsg('Defaults restored. Click Save settings to apply.');
    setError(null);
  };

  const handleExportBackup = async () => {
    setError(null);
    try {
      const res = await fetch(apiUrl('/api/session/export'), { credentials: 'include' });
      if (!res.ok) throw new Error('Unable to export session backup.');
      const text = await res.text();
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `evalforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSavedMsg('Session backup downloaded (API keys excluded).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export backup.');
    }
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    setSavedMsg(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const res = await api.importSessionBackup({ ...parsed, mode: 'merge' });
      const fresh = await api.getSettings();
      setSettings(fresh.settings);
      setSavedMsg(
        `Backup imported: ${res.imported.runs} runs, ${res.imported.promptVersions} prompt versions, ${res.imported.experiments} experiments merged.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDeleteWorkspace = async () => {
    setDeleting(true);
    setError(null);
    try {
      await api.deleteWorkspace();
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete workspace.');
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  if (!settings) {
    return (
      <div className="py-12 text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
        Loading settings...
      </div>
    );
  }

  const totalWeight = Object.values(settings.rubricWeights).reduce(
    (sum, v) => sum + (Number.isFinite(v) && v > 0 ? v : 0),
    0
  );

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          Settings
        </h2>
        <p className="mt-1 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
          Configure concurrency limits, deterministic rubric weights, and session defaults.
        </p>
      </div>

      {savedMsg && (
        <div
          className="rounded-md border px-4 py-2.5 text-xs"
          style={{ borderColor: 'var(--ef-pass)', backgroundColor: 'var(--ef-pass-soft)', color: 'var(--ef-ink)' }}
        >
          {savedMsg}
        </div>
      )}
      {error && (
        <div
          className="rounded-md border px-4 py-2.5 text-xs"
          style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)', color: 'var(--ef-ink)' }}
        >
          {error}
        </div>
      )}

      <section className="ef-card space-y-4 rounded-xl p-5">
        <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
          Evaluation engine defaults
        </h3>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
              Default task category
            </label>
            <input
              type="text"
              value={settings.defaultTaskCategory}
              onChange={(e) => setSettings({ ...settings, defaultTaskCategory: e.target.value })}
              className="ef-input w-full rounded-lg px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
              Max concurrent requests
            </label>
            <input
              type="number"
              min={1}
              max={8}
              value={settings.maxConcurrency}
              onChange={(e) => setSettings({ ...settings, maxConcurrency: Number(e.target.value) || 1 })}
              className="ef-input font-mono-num w-full rounded-lg px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
              Request timeout (ms)
            </label>
            <input
              type="number"
              min={5000}
              max={120000}
              step={5000}
              value={settings.requestTimeoutMs}
              onChange={(e) => setSettings({ ...settings, requestTimeoutMs: Number(e.target.value) || 45000 })}
              className="ef-input font-mono-num w-full rounded-lg px-3 py-2 text-xs"
            />
          </div>
        </div>
      </section>

      <section className="ef-card space-y-4 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
              Rubric weights
            </h3>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
              Normalized dynamically over only the metrics scored for a given run. Reference similarity is kept separate from factual quality.
            </p>
          </div>
          <span
            className="font-mono-num shrink-0 rounded-md border px-2 py-1 text-[11px] font-medium"
            style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)', color: 'var(--ef-ink-muted)' }}
          >
            Sum: {totalWeight.toFixed(2)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(
            [
              ['relevance', 'Relevance'],
              ['factualCorrectness', 'Reference overlap'],
              ['faithfulness', 'Faithfulness'],
              ['completeness', 'Completeness'],
              ['hallucinationSafety', 'Hallucination safety (100 - risk)'],
            ] as const
          ).map(([key, label]) => {
            const rawVal = Number.isFinite(settings.rubricWeights[key]) && settings.rubricWeights[key] > 0 ? settings.rubricWeights[key] : 0;
            const pct = totalWeight > 0 ? Math.round((rawVal / totalWeight) * 100) : 0;
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
              >
                <div className="min-w-0">
                  <div style={{ color: 'var(--ef-ink)' }}>{label}</div>
                  <div className="font-mono-num text-[10px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    {pct}% normalized
                  </div>
                </div>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={settings.rubricWeights[key]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      rubricWeights: {
                        ...settings.rubricWeights,
                        [key]: Math.max(0, Number(e.target.value) || 0),
                      },
                    })
                  }
                  className="ef-input font-mono-num w-20 shrink-0 rounded-md px-2 py-1 text-right text-xs"
                />
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="ef-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Save className="h-3.5 w-3.5" strokeWidth={1.75} />}
            <span>Save settings</span>
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors hover:opacity-80"
            style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)', color: 'var(--ef-ink-muted)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Reset defaults</span>
          </button>
        </div>
      </section>

      <section className="ef-card space-y-3 rounded-xl p-5 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
          Session data backup &amp; restore
        </h3>
        <p className="leading-relaxed">
          Export your evaluation history, prompt versions, experiments, and settings as a portable JSON file (API keys are never included). Import merges records into your current session.
        </p>
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Export JSON backup</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportBackup(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="ef-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium disabled:opacity-50"
          >
            {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />}
            <span>{importing ? 'Importing...' : 'Import JSON backup'}</span>
          </button>
        </div>
      </section>

      <section className="ef-card space-y-3 rounded-xl p-5 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Session &amp; privacy architecture
          </h3>
        </div>
        <ul className="space-y-1.5 pl-1 leading-relaxed">
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>Strict BYOK:</strong> Provider requests use only your own API keys—no shared server keys are configured or used.
          </li>
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>Temporary in-memory keys:</strong> Keys are encrypted in RAM with AES-256-GCM and auto-expire after your chosen 15 min to 2 hr window.
          </li>
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>No account needed:</strong> Your anonymous workspace lives in this browser via a cookie. Clearing cookies loses access to it — export a JSON backup above to keep your data.
          </li>
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>What is stored:</strong> Prompts, uploaded documents, and model responses are stored in the server database until the retention period ends or you delete the workspace below. API keys are never stored — they exist only in server RAM until they expire.
          </li>
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>Isolated session data:</strong> Evaluation runs, uploaded documents, prompt versions, and settings are scoped strictly to your browser session.
          </li>
          <li>
            <strong style={{ color: 'var(--ef-ink)' }}>Zero-cost local scoring:</strong> Quality metrics and claim checks run deterministically with no hidden AI judge calls.
          </li>
        </ul>
        <div className="pt-1">
          <Link to="/providers" className="font-medium hover:underline" style={{ color: 'var(--ef-accent)' }}>
            Manage API keys &amp; session expiration
          </Link>
        </div>
      </section>
      <section className="ef-card space-y-3 rounded-xl p-5 text-xs" style={{ color: 'var(--ef-ink-muted)', borderColor: 'var(--ef-fail)' }}>
        <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-fail)' }}>
          Danger zone
        </h3>
        <p className="leading-relaxed">
          Delete this anonymous workspace permanently: evaluation history, uploaded documents, prompt versions, experiments, templates, settings, and any API keys held in server memory. This cannot be undone — export a backup first if you want to keep anything.
        </p>
        {confirmingDelete ? (
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <span style={{ color: 'var(--ef-ink)' }}>Are you sure? This deletes everything in this workspace.</span>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteWorkspace()}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--ef-fail)' }}
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />}
              <span>Yes, delete my workspace</span>
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmingDelete(false)}
              className="ef-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium"
              style={{ borderColor: 'var(--ef-fail)', color: 'var(--ef-fail)' }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Delete my workspace</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
