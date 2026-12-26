import { useEffect, useRef, useState } from 'react';
import { BookTemplate, Download, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { HeuristicScoreNote } from '../components/HeuristicScoreNote';
import { ModelSelector } from '../components/ModelSelector';
import { ResponseCard } from '../components/ResponseCard';
import { api, apiUrl } from '../services/api';
import type { EvaluationRun, PromptTemplate, ProviderStatus, SelectedModel, UploadedDocumentMeta } from '../types';

export function DocumentEvaluationPage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [docs, setDocs] = useState<UploadedDocumentMeta[]>([]);
  const [activeDocId, setActiveDocId] = useState<string>('');
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [selectedModels, setSelectedModels] = useState<SelectedModel[]>([]);
  const [prompt, setPrompt] = useState('');
  const [topK, setTopK] = useState(3);
  const [uploading, setUploading] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<EvaluationRun | null>(null);

  const loadDocs = async () => {
    const res = await api.getDocuments();
    setDocs(res.documents);
    if (!activeDocId && res.documents.length > 0) {
      setActiveDocId(res.documents[0].id);
    }
  };

  useEffect(() => {
    loadDocs().catch(() => {});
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleApply = (event: Event) => {
      const tpl = (event as CustomEvent<PromptTemplate>).detail;
      if (!tpl) return;
      setPrompt(tpl.prompt);
    };
    window.addEventListener('ef-apply-template', handleApply);
    return () => window.removeEventListener('ef-apply-template', handleApply);
  }, []);

  const handleUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadDocument(file);
      await loadDocs();
      setActiveDocId(res.document.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDownloadSample = async () => {
    setError(null);
    try {
      const res = await fetch(apiUrl('/api/documents/sample/ai-concepts'), { credentials: 'include' });
      if (!res.ok) {
        throw new Error(`Unable to download sample file (${res.status}).`);
      }
      const text = await res.text();
      if (/^\s*<!doctype html/i.test(text)) {
        throw new Error('Server returned HTML instead of plain text.');
      }
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai-concepts-50-qa.txt';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download sample document.');
    }
  };

  const handleDelete = async (id: string) => {
    await api.deleteDocument(id);
    const next = docs.filter((d) => d.id !== id);
    setDocs(next);
    if (activeDocId === id) {
      setActiveDocId(next[0]?.id ?? '');
    }
  };

  const handleEvaluate = async () => {
    if (!activeDocId || !prompt.trim() || selectedModels.length === 0) return;
    setEvaluating(true);
    setError(null);
    try {
      const res = await api.evaluateDocument(activeDocId, {
        prompt: prompt.trim(),
        models: selectedModels,
        topK,
      });
      setRun(res.run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
            Document evaluation
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
            Upload PDF, DOCX, TXT, or Markdown files to chunk, embed, retrieve relevant passages, and score model faithfulness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadSample()}
            className="ef-btn-secondary inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
            <span>Sample (AI Concepts · 50 Q&amp;A)</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="ef-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} /> : <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />}
            <span>{uploading ? 'Processing file...' : 'Upload document'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          className="rounded-md border px-4 py-3 text-xs"
          style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)' }}
        >
          {error}
        </div>
      )}

      {docs.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No documents uploaded yet"
          description="Upload a PDF, DOCX, TXT, or Markdown file (up to 10 MB). EvalForge extracts text safely, splits it into overlapping chunks, builds embeddings with gemini-embedding-2, and measures answer faithfulness strictly against retrieved passages."
          actionLabel="Choose a document"
          onAction={() => fileRef.current?.click()}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Document library */}
            <section
              className="rounded-lg border p-4 space-y-2"
              style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
            >
              <h3 className="mb-2 text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                Uploaded documents ({docs.length})
              </h3>
              <ul className="space-y-2">
                {docs.map((doc) => {
                  const active = doc.id === activeDocId;
                  return (
                    <li
                      key={doc.id}
                      className="rounded-md border p-3 transition-colors"
                      style={
                        active
                          ? { borderColor: 'var(--ef-accent)', backgroundColor: 'var(--ef-accent-soft)' }
                          : { borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)' }
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveDocId(doc.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                            {doc.name}
                          </div>
                          <div className="mt-0.5 font-mono-num text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
                            {doc.chunkCount} chunks · {(doc.sizeBytes / 1024).toFixed(1)} KB
                          </div>
                          <div className="mt-1 text-[11px]" style={{ color: 'var(--ef-ink-muted)' }}>
                            Index: {doc.embeddingMode}
                          </div>
                          {doc.truncated && (
                            <div
                              className="mt-1.5 rounded-md border px-2 py-1 text-[11px] leading-snug"
                              style={{
                                borderColor: 'var(--ef-warn)',
                                backgroundColor: 'var(--ef-warn-soft)',
                                color: 'var(--ef-ink)',
                              }}
                              role="alert"
                            >
                              Only the first {doc.indexedChunkCount ?? doc.chunkCount} of{' '}
                              {doc.totalChunkCount ?? doc.chunkCount} chunks were indexed — answers
                              may miss content later in this document.
                            </div>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${doc.name}`}
                          onClick={() => handleDelete(doc.id)}
                          className="rounded p-1 hover:bg-[var(--ef-fail-soft)]"
                          style={{ color: 'var(--ef-ink-subtle)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Query runner */}
            <section
              className="rounded-lg border p-5 space-y-4 lg:col-span-2"
              style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="doc-query" className="block text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    Question about selected document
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
                  id="doc-query"
                  rows={3}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask a question that should be answered strictly from the uploaded document..."
                  className="w-full rounded-md border px-3.5 py-2.5 text-sm"
                  style={{
                    borderColor: 'var(--ef-line)',
                    backgroundColor: 'var(--ef-canvas)',
                    color: 'var(--ef-ink)',
                  }}
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Models to evaluate
                </div>
                <ModelSelector providers={providers} selected={selectedModels} onChange={setSelectedModels} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <label htmlFor="top-k" style={{ color: 'var(--ef-ink-muted)' }}>
                    Passages to retrieve:
                  </label>
                  <select
                    id="top-k"
                    value={topK}
                    onChange={(e) => setTopK(Number(e.target.value))}
                    className="font-mono-num rounded border px-2 py-1 text-xs"
                    style={{
                      borderColor: 'var(--ef-line)',
                      backgroundColor: 'var(--ef-canvas)',
                      color: 'var(--ef-ink)',
                    }}
                  >
                    {[2, 3, 4, 6].map((k) => (
                      <option key={k} value={k}>
                        Top {k}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={evaluating || !activeDocId || !prompt.trim() || selectedModels.length === 0}
                  onClick={handleEvaluate}
                  className="inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--ef-accent)' }}
                >
                  {evaluating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{evaluating ? 'Retrieving & scoring...' : 'Evaluate against document'}</span>
                </button>
              </div>
            </section>
          </div>

          {run && (
            <div className="space-y-5">
              <HeuristicScoreNote />
              {/* Supporting passages */}
              <section
                className="rounded-lg border p-5 space-y-3"
                style={{ backgroundColor: 'var(--ef-surface)', borderColor: 'var(--ef-line)' }}
              >
                <h3 className="text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
                  Retrieved supporting passages ({run.evidence.length})
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {run.evidence.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-md border p-3 text-xs"
                      style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-canvas)' }}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                          {ev.title}
                        </span>
                        {ev.similarityScore !== undefined && (
                          <span className="font-mono-num text-[11px]" style={{ color: 'var(--ef-accent)' }}>
                            sim {ev.similarityScore.toFixed(3)}
                          </span>
                        )}
                      </div>
                      <p className="line-clamp-5 whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                        {ev.snippet}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <div
                className="grid grid-cols-1 gap-4"
                style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))' }}
              >
                {run.responses.map((resp) => (
                  <ResponseCard
                    key={resp.id}
                    response={resp}
                    isWinner={run.overallWinnerModelId === `${resp.providerId}:${resp.modelId}`}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
