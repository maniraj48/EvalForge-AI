import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BookTemplate,
  Check,
  Copy,
  Edit3,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type { PromptTemplate } from '../types';

const DEFAULT_CATEGORIES = [
  'General Q&A',
  'Coding',
  'Reasoning',
  'Summarization',
  'Document RAG',
  'Math & Science',
  'Custom',
];

const EVAL_PATHS = new Set(['/compare', '/batch', '/documents', '/experiments']);

interface TemplateLibraryDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface EditorDraft {
  id?: string;
  title: string;
  category: string;
  prompt: string;
  systemInstruction: string;
  referenceAnswer: string;
}

const EMPTY_DRAFT: EditorDraft = {
  title: '',
  category: 'General Q&A',
  prompt: '',
  systemInstruction: '',
  referenceAnswer: '',
};

export function TemplateLibraryDrawer({ open, onClose }: TemplateLibraryDrawerProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create / Edit state
  const [editing, setEditing] = useState<EditorDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadTemplates = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getTemplates();
      setTemplates(res.templates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load templates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadTemplates();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editing) setEditing(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, editing, onClose]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All', ...DEFAULT_CATEGORIES]);
    for (const t of templates) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set);
  }, [templates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (activeCategory !== 'All' && t.category !== activeCategory) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.prompt.toLowerCase().includes(q) ||
        (t.systemInstruction ?? '').toLowerCase().includes(q)
      );
    });
  }, [templates, search, activeCategory]);

  const isOnEvalPage = EVAL_PATHS.has(location.pathname);

  const applyLabel =
    location.pathname === '/batch'
      ? 'Append to batch'
      : location.pathname === '/documents'
        ? 'Use question'
        : location.pathname === '/experiments'
          ? 'Apply to experiment'
          : isOnEvalPage
            ? 'Apply here'
            : 'Use in Compare';

  const handleApply = (tpl: PromptTemplate) => {
    if (isOnEvalPage) {
      window.dispatchEvent(new CustomEvent('ef-apply-template', { detail: tpl }));
      onClose();
    } else {
      navigate('/compare', {
        state: {
          rerun: {
            prompt: tpl.prompt,
            systemInstruction: tpl.systemInstruction ?? '',
            referenceAnswer: tpl.referenceAnswer ?? '',
            taskCategory: tpl.category || 'General Q&A',
          },
        },
      });
      onClose();
    }
  };

  const handleCopy = async (tpl: PromptTemplate) => {
    try {
      await navigator.clipboard.writeText(tpl.prompt);
      setCopiedId(tpl.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === tpl.id ? null : prev)), 1600);
    } catch {
      // Clipboard may be restricted in some environments
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim() || !editing.prompt.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: editing.title.trim(),
        category: editing.category.trim() || 'Custom',
        prompt: editing.prompt.trim(),
        systemInstruction: editing.systemInstruction.trim(),
        referenceAnswer: editing.referenceAnswer.trim(),
      };
      if (editing.id) {
        const res = await api.updateTemplate(editing.id, payload);
        setTemplates((prev) => prev.map((t) => (t.id === res.template.id ? res.template : t)));
      } else {
        const res = await api.createTemplate(payload);
        setTemplates((prev) => [res.template, ...prev]);
      }
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl: PromptTemplate) => {
    setError(null);
    try {
      const res = await api.createTemplate({
        title: `${tpl.title} (copy)`,
        category: tpl.category,
        prompt: tpl.prompt,
        systemInstruction: tpl.systemInstruction,
        referenceAnswer: tpl.referenceAnswer,
      });
      setTemplates((prev) => [res.template, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate template.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete template.');
    }
  };

  const handleResetDefaults = async () => {
    setResetting(true);
    setError(null);
    try {
      const res = await api.resetTemplates();
      setTemplates(res.templates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore defaults.');
    } finally {
      setResetting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="tpl-drawer-title">
      <button
        type="button"
        aria-label="Close template library"
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside
        className="relative z-10 flex h-full w-full max-w-lg flex-col border-l shadow-2xl"
        style={{
          backgroundColor: 'var(--ef-surface)',
          borderColor: 'var(--ef-line-strong)',
        }}
      >
        {/* Drawer header */}
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg border"
              style={{
                borderColor: 'var(--ef-accent-border)',
                backgroundColor: 'var(--ef-accent-soft)',
                color: 'var(--ef-accent)',
              }}
            >
              <BookTemplate className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 id="tpl-drawer-title" className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Prompt template library
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                {templates.length} reusable evaluation templates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!editing && (
              <button
                type="button"
                onClick={() => setEditing({ ...EMPTY_DRAFT })}
                className="ef-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                <span>New</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg p-1.5 hover:bg-[var(--ef-surface-muted)]"
              style={{ color: 'var(--ef-ink-muted)' }}
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div
            className="mx-5 mt-3 rounded-lg border px-3 py-2 text-xs"
            style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)', color: 'var(--ef-ink)' }}
          >
            {error}
          </div>
        )}

        {editing ? (
          <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                {editing.id ? 'Edit template' : 'Create new template'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-xs hover:underline"
                style={{ color: 'var(--ef-ink-subtle)' }}
              >
                Back to library
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  placeholder="e.g., API Security Review"
                  className="ef-input w-full rounded-lg px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                  Category
                </label>
                <select
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="ef-input w-full rounded-lg px-2.5 py-2 text-xs"
                >
                  {DEFAULT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                Prompt
              </label>
              <textarea
                rows={5}
                required
                value={editing.prompt}
                onChange={(e) => setEditing({ ...editing, prompt: e.target.value })}
                placeholder="Write the reusable evaluation prompt..."
                className="ef-input w-full rounded-lg px-3 py-2 text-xs leading-relaxed"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                System instruction (optional)
              </label>
              <textarea
                rows={2}
                value={editing.systemInstruction}
                onChange={(e) => setEditing({ ...editing, systemInstruction: e.target.value })}
                placeholder="Optional tone, role, or output format instruction..."
                className="ef-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                Reference answer (optional)
              </label>
              <textarea
                rows={2}
                value={editing.referenceAnswer}
                onChange={(e) => setEditing({ ...editing, referenceAnswer: e.target.value })}
                placeholder="Optional expected answer for reference overlap scoring..."
                className="ef-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="ef-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !editing.title.trim() || !editing.prompt.trim()}
                className="ef-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{editing.id ? 'Save changes' : 'Create template'}</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* Search & categories */}
            <div className="shrink-0 space-y-3 border-b px-5 py-3.5" style={{ borderColor: 'var(--ef-line)' }}>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  strokeWidth={1.6}
                  style={{ color: 'var(--ef-ink-subtle)' }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search templates by title, category, or prompt..."
                  className="ef-input w-full rounded-lg py-1.5 pl-8 pr-3 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const active = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className="rounded-md border px-2 py-1 text-[11px] font-medium transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--ef-accent)' : 'var(--ef-rail)',
                        borderColor: active ? 'var(--ef-accent)' : 'var(--ef-line)',
                        color: active ? '#ffffff' : 'var(--ef-ink-muted)',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Template list */}
            <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading templates...</span>
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                    No matching templates
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                    Try clearing your filter or create a new custom template.
                  </p>
                </div>
              ) : (
                filtered.map((tpl) => {
                  const isConfirming = confirmDeleteId === tpl.id;
                  const isCopied = copiedId === tpl.id;
                  return (
                    <article
                      key={tpl.id}
                      className="rounded-xl border p-4 space-y-2.5 transition-colors"
                      style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                              {tpl.title}
                            </h3>
                            <span
                              className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
                              style={{
                                borderColor: 'var(--ef-line)',
                                backgroundColor: 'var(--ef-surface)',
                                color: 'var(--ef-ink-muted)',
                              }}
                            >
                              {tpl.category}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleCopy(tpl)}
                            title="Copy prompt"
                            aria-label={`Copy ${tpl.title}`}
                            className="rounded p-1 hover:bg-[var(--ef-surface-muted)]"
                            style={{ color: isCopied ? 'var(--ef-pass)' : 'var(--ef-ink-subtle)' }}
                          >
                            {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditing({
                                id: tpl.id,
                                title: tpl.title,
                                category: tpl.category,
                                prompt: tpl.prompt,
                                systemInstruction: tpl.systemInstruction ?? '',
                                referenceAnswer: tpl.referenceAnswer ?? '',
                              })
                            }
                            title="Edit template"
                            aria-label={`Edit ${tpl.title}`}
                            className="rounded p-1 hover:bg-[var(--ef-surface-muted)]"
                            style={{ color: 'var(--ef-ink-subtle)' }}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(tpl.id)}
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
                                style={{ backgroundColor: 'var(--ef-fail)' }}
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded px-1 py-0.5 text-[10px]"
                                style={{ color: 'var(--ef-ink-subtle)' }}
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tpl.id)}
                              title="Delete template"
                              aria-label={`Delete ${tpl.title}`}
                              className="rounded p-1 hover:bg-[var(--ef-fail-soft)]"
                              style={{ color: 'var(--ef-ink-subtle)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="line-clamp-3 whitespace-pre-wrap text-[11.5px] leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                        {tpl.prompt}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                          {tpl.systemInstruction && <span>+ system</span>}
                          {tpl.referenceAnswer && <span>+ reference</span>}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDuplicate(tpl)}
                            className="rounded-md border px-2 py-1 text-[11px] font-medium hover:opacity-85"
                            style={{
                              borderColor: 'var(--ef-line)',
                              backgroundColor: 'var(--ef-surface)',
                              color: 'var(--ef-ink-muted)',
                            }}
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApply(tpl)}
                            className="ef-btn-primary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                          >
                            <span>{applyLabel}</span>
                            <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div
              className="flex shrink-0 items-center justify-between border-t px-5 py-3 text-[11px]"
              style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)', color: 'var(--ef-ink-subtle)' }}
            >
              <span>Saved to your session (included in JSON backups).</span>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleResetDefaults()}
                className="inline-flex items-center gap-1 font-medium hover:underline disabled:opacity-50"
                style={{ color: 'var(--ef-accent)' }}
              >
                <RotateCcw className="h-3 w-3" />
                <span>{resetting ? 'Restoring...' : 'Restore defaults'}</span>
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
