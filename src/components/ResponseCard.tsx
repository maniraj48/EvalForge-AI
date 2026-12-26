import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  HelpCircle,
  MessageSquarePlus,
  XCircle,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ClaimVerdict, MetricScore, ModelResponseRecord } from '../types';

interface ResponseCardProps {
  response: ModelResponseRecord;
  isWinner?: boolean;
  onSaveHumanReview?: (responseId: string, score: number, notes: string) => Promise<void>;
}

function scoreColor(score: number | null, invert = false): string {
  if (score === null) return 'var(--ef-ink-subtle)';
  const effective = invert ? 100 - score : score;
  if (effective >= 75) return 'var(--ef-pass)';
  if (effective >= 50) return 'var(--ef-warn)';
  return 'var(--ef-fail)';
}

function ScoreRing({ score }: { score: number }) {
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.max(0, Math.min(100, score)) / 100) * circumference;
  const color = scoreColor(score);

  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center" aria-label={`Overall score ${score} out of 100`}>
      <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={radius} fill="none" stroke="var(--ef-line-strong)" strokeWidth="2.5" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="font-mono-num absolute text-[11px] font-semibold" style={{ color: 'var(--ef-ink)' }}>
        {score}
      </span>
    </div>
  );
}

function verdictStyle(verdict: ClaimVerdict): { color: string; icon: typeof CheckCircle2 } {
  switch (verdict) {
    case 'supported':
      return { color: 'var(--ef-pass)', icon: CheckCircle2 };
    case 'contradictory':
      return { color: 'var(--ef-fail)', icon: XCircle };
    case 'unsupported':
      return { color: 'var(--ef-warn)', icon: AlertTriangle };
    default:
      return { color: 'var(--ef-ink-muted)', icon: HelpCircle };
  }
}

function MetricRow({ metric }: { metric: MetricScore }) {
  const isRisk = metric.key === 'hallucinationRisk';
  const color = metric.status === 'scored' ? scoreColor(metric.score, isRisk) : 'var(--ef-ink-subtle)';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium" style={{ color: 'var(--ef-ink)' }}>
          {metric.label}
          {isRisk && (
            <span className="ml-1 font-normal" style={{ color: 'var(--ef-ink-subtle)' }}>
              (lower is better)
            </span>
          )}
        </span>
        <span className="font-mono-num text-[11px] font-semibold" style={{ color }}>
          {metric.status === 'scored' && metric.score !== null ? `${metric.score}` : metric.status}
        </span>
      </div>
      {metric.status === 'scored' && metric.score !== null && (
        <div className="h-1 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--ef-surface-muted)' }}>
          <div className="h-full rounded-full transition-all" style={{ width: `${metric.score}%`, backgroundColor: color }} />
        </div>
      )}
      <p className="text-[11px] leading-snug" style={{ color: 'var(--ef-ink-subtle)' }}>
        {metric.explanation}
      </p>
    </div>
  );
}

export function ResponseCard({ response, isWinner, onSaveHumanReview }: ResponseCardProps) {
  const [showClaims, setShowClaims] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewScore, setReviewScore] = useState<string>(
    response.evaluation?.humanReview?.score !== undefined ? String(response.evaluation.humanReview.score) : ''
  );
  const [reviewNotes, setReviewNotes] = useState(response.evaluation?.humanReview?.notes ?? '');
  const [savingReview, setSavingReview] = useState(false);

  const handleCopy = async () => {
    if (!response.text) return;
    try {
      await navigator.clipboard.writeText(response.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const handleReviewSubmit = async () => {
    if (!onSaveHumanReview) return;
    const numeric = Number(reviewScore);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) return;
    setSavingReview(true);
    try {
      await onSaveHumanReview(response.id, numeric, reviewNotes);
      setShowReviewForm(false);
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <article
      className="ef-card flex min-w-0 flex-col overflow-hidden rounded-2xl"
      style={{
        borderColor: isWinner ? 'var(--ef-accent-border)' : 'var(--ef-line)',
        backgroundImage: isWinner
          ? 'radial-gradient(ellipse 90% 35% at 50% 0%, var(--ef-accent-soft), transparent 70%)'
          : undefined,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 border-b px-5 py-4"
        style={{ borderColor: 'var(--ef-line)' }}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display truncate text-[15px] font-semibold" style={{ color: 'var(--ef-ink)' }}>
              {response.displayName}
            </h3>
            {isWinner && (
              <span
                title="Highest heuristic (lexical) score in this run — not an AI-judge quality verdict"
                className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  color: 'var(--ef-accent)',
                  backgroundColor: 'var(--ef-accent-soft)',
                  borderColor: 'var(--ef-accent-border)',
                }}
              >
                <Award className="h-3 w-3" strokeWidth={1.75} />
                <span>Leader</span>
              </span>
            )}
          </div>
          <p className="font-mono-num mt-0.5 text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            {response.providerId}/{response.modelId}
          </p>
        </div>

        <div className="shrink-0">
          {response.status === 'error' ? (
            <span className="text-xs font-semibold" style={{ color: 'var(--ef-fail)' }}>
              Error
            </span>
          ) : response.evaluation?.overallScore !== null && response.evaluation?.overallScore !== undefined ? (
            <ScoreRing score={response.evaluation.overallScore} />
          ) : (
            <span className="text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
              —
            </span>
          )}
        </div>
      </div>

      {/* Telemetry ledger */}
      <div
        className="grid grid-cols-3 divide-x border-b text-xs"
        style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
      >
        <div className="px-4 py-2.5" style={{ borderColor: 'var(--ef-line)' }}>
          <div className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            Latency
          </div>
          <div className="font-mono-num mt-0.5 text-[12px] font-medium" style={{ color: 'var(--ef-ink)' }}>
            {response.status === 'success' ? `${response.latencyMs}ms` : '—'}
          </div>
        </div>
        <div className="px-4 py-2.5" style={{ borderColor: 'var(--ef-line)' }}>
          <div className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            Tokens{response.usage.estimated ? ' (est)' : ''}
          </div>
          <div className="font-mono-num mt-0.5 text-[12px] font-medium" style={{ color: 'var(--ef-ink)' }}>
            {response.usage.totalTokens ?? '—'}
          </div>
        </div>
        <div className="px-4 py-2.5" style={{ borderColor: 'var(--ef-line)' }}>
          <div className="text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            Est. cost
          </div>
          <div className="font-mono-num mt-0.5 text-[12px] font-medium" style={{ color: 'var(--ef-ink)' }}>
            {response.estimatedCostUsd !== null ? `$${response.estimatedCostUsd.toFixed(5)}` : '—'}
          </div>
        </div>
      </div>

      {/* Answer body */}
      <div className="flex-1 px-5 py-5">
        {response.status === 'error' ? (
          <div
            className="rounded-xl border px-3.5 py-3 text-xs leading-relaxed"
            style={{ borderColor: 'var(--ef-fail)', backgroundColor: 'var(--ef-fail-soft)', color: 'var(--ef-ink)' }}
          >
            {response.errorMessage || 'Provider request failed.'}
          </div>
        ) : showRaw ? (
          <div className="max-w-[65ch] whitespace-pre-wrap font-mono-num text-[12.5px] leading-[1.6]" style={{ color: 'var(--ef-ink)' }}>
            {response.text || 'Model returned an empty response.'}
          </div>
        ) : response.text ? (
          <div className="max-w-[65ch] space-y-3 text-[13.5px] leading-[1.65]" style={{ color: 'var(--ef-ink)' }}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h1 className="font-display mt-4 mb-1.5 text-[17px] font-semibold tracking-tight first:mt-0" style={{ color: 'var(--ef-ink)' }}>
                    {children}
                  </h1>
                ),
                h2: ({ children }) => (
                  <h2 className="font-display mt-4 mb-1.5 text-[15px] font-semibold tracking-tight first:mt-0" style={{ color: 'var(--ef-ink)' }}>
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="font-display mt-3 mb-1 text-[14px] font-semibold first:mt-0" style={{ color: 'var(--ef-ink)' }}>
                    {children}
                  </h3>
                ),
                p: ({ children }) => <p className="leading-[1.65]">{children}</p>,
                ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
                ol: ({ children }) => <ol className="list-decimal space-y-1 pl-5">{children}</ol>,
                li: ({ children }) => <li className="leading-[1.55]">{children}</li>,
                hr: () => <hr className="my-3 border-t" style={{ borderColor: 'var(--ef-line)' }} />,
                blockquote: ({ children }) => (
                  <blockquote
                    className="border-l-2 pl-3 italic"
                    style={{ borderColor: 'var(--ef-accent-border)', color: 'var(--ef-ink-muted)' }}
                  >
                    {children}
                  </blockquote>
                ),
                a: ({ href, children }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline hover:opacity-80"
                    style={{ color: 'var(--ef-accent)' }}
                  >
                    {children}
                  </a>
                ),
                code: ({ className, children }) => {
                  const isBlock = Boolean(className) || String(children).includes('\n');
                  if (isBlock) {
                    return (
                      <code className="font-mono-num text-[12px] leading-relaxed" style={{ color: 'var(--ef-ink)' }}>
                        {children}
                      </code>
                    );
                  }
                  return (
                    <code
                      className="font-mono-num rounded border px-1 py-0.5 text-[12px]"
                      style={{
                        borderColor: 'var(--ef-line)',
                        backgroundColor: 'var(--ef-rail)',
                        color: 'var(--ef-ink)',
                      }}
                    >
                      {children}
                    </code>
                  );
                },
                pre: ({ children }) => (
                  <pre
                    className="overflow-x-auto rounded-lg border p-3 text-[12px]"
                    style={{
                      borderColor: 'var(--ef-line)',
                      backgroundColor: 'var(--ef-rail)',
                    }}
                  >
                    {children}
                  </pre>
                ),
                table: ({ children }) => (
                  <div className="overflow-x-auto rounded-lg border" style={{ borderColor: 'var(--ef-line)' }}>
                    <table className="w-full border-collapse text-left text-[12px]">{children}</table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead style={{ backgroundColor: 'var(--ef-rail)', color: 'var(--ef-ink)' }}>
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="border-b px-2.5 py-1.5 font-semibold" style={{ borderColor: 'var(--ef-line)' }}>
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="border-t px-2.5 py-1.5 align-top" style={{ borderColor: 'var(--ef-line)' }}>
                    {children}
                  </td>
                ),
                strong: ({ children }) => (
                  <strong className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    {children}
                  </strong>
                ),
              }}
            >
              {response.text}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="text-[13px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            Model returned an empty response.
          </div>
        )}

        {response.citations.length > 0 && (
          <div className="mt-5 border-t pt-3" style={{ borderColor: 'var(--ef-line)' }}>
            <div className="mb-1.5 text-[11px] font-medium" style={{ color: 'var(--ef-ink-subtle)' }}>
              Citations
            </div>
            <ul className="space-y-1">
              {response.citations.map((cit) => (
                <li key={cit.url}>
                  <a
                    href={cit.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 text-xs hover:underline"
                    style={{ color: 'var(--ef-accent)' }}
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                    <span className="truncate">{cit.title || cit.url}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {response.status === 'success' && (
          <div className="font-mono-num mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ef-ink-subtle)' }}>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>in {response.usage.inputTokens ?? '—'}</span>
              <span>out {response.usage.outputTokens ?? '—'}</span>
              {response.evaluation && <span>rule-based · no AI judge</span>}
            </div>
            {response.text && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:opacity-80"
                  style={{
                    borderColor: copied ? 'var(--ef-pass)' : 'var(--ef-line)',
                    backgroundColor: copied ? 'var(--ef-pass-soft)' : 'var(--ef-rail)',
                    color: copied ? 'var(--ef-pass)' : 'var(--ef-ink-muted)',
                  }}
                >
                  {copied ? <Check className="h-3 w-3" strokeWidth={2} /> : <Copy className="h-3 w-3" strokeWidth={1.75} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRaw((v) => !v)}
                  className="rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:opacity-80"
                  style={{
                    borderColor: 'var(--ef-line)',
                    backgroundColor: 'var(--ef-rail)',
                    color: 'var(--ef-ink-muted)',
                  }}
                >
                  {showRaw ? 'Formatted' : 'Raw'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rubric breakdown */}
      {response.evaluation && (
        <div
          className="space-y-4 border-t px-5 py-4"
          style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
        >
          {response.evaluation.summary && (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
              {response.evaluation.summary}
            </p>
          )}

          {response.evaluation.metrics.length > 0 && (
            <div className="space-y-3">
              {response.evaluation.metrics.map((metric) => (
                <MetricRow key={metric.key} metric={metric} />
              ))}
            </div>
          )}

          {response.evaluation.claims.length > 0 && (
            <div className="border-t pt-3" style={{ borderColor: 'var(--ef-line)' }}>
              <button
                type="button"
                onClick={() => setShowClaims((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium"
                style={{ color: 'var(--ef-ink)' }}
              >
                <span>Claim verification ({response.evaluation.claims.length})</span>
                {showClaims ? <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} /> : <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />}
              </button>
              {showClaims && (
                <ul className="mt-2.5 space-y-2">
                  {response.evaluation.claims.map((claim, idx) => {
                    const style = verdictStyle(claim.verdict);
                    const Icon = style.icon;
                    return (
                      <li
                        key={idx}
                        className="rounded-lg border px-3 py-2 text-[11px]"
                        style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-surface)' }}
                      >
                        <div className="flex items-start gap-2">
                          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} style={{ color: style.color }} />
                          <div className="min-w-0">
                            <div className="font-medium" style={{ color: 'var(--ef-ink)' }}>
                              {claim.claim}
                            </div>
                            <div className="mt-0.5" style={{ color: 'var(--ef-ink-muted)' }}>
                              <span className="font-semibold capitalize" style={{ color: style.color }}>
                                {claim.verdict}
                              </span>
                              {': '}
                              {claim.explanation}
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {response.evaluation.humanReview && !showReviewForm && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{ borderColor: 'var(--ef-accent-border)', backgroundColor: 'var(--ef-accent-soft)' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{ color: 'var(--ef-accent)' }}>
                  Human review
                </span>
                <span className="font-mono-num font-semibold" style={{ color: 'var(--ef-accent)' }}>
                  {response.evaluation.humanReview.score}/100
                </span>
              </div>
              {response.evaluation.humanReview.notes && (
                <p className="mt-1" style={{ color: 'var(--ef-ink)' }}>
                  {response.evaluation.humanReview.notes}
                </p>
              )}
            </div>
          )}

          {onSaveHumanReview && (
            <div>
              {!showReviewForm ? (
                <button
                  type="button"
                  onClick={() => setShowReviewForm(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                  style={{ color: 'var(--ef-accent)' }}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{response.evaluation.humanReview ? 'Edit human review' : 'Add human review'}</span>
                </button>
              ) : (
                <div
                  className="space-y-2.5 rounded-xl border p-3"
                  style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-surface)' }}
                >
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium" style={{ color: 'var(--ef-ink)' }}>
                      Score (0–100)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={reviewScore}
                      onChange={(e) => setReviewScore(e.target.value)}
                      className="ef-input font-mono-num w-20 rounded-lg px-2 py-1 text-xs"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Reviewer observations or corrections..."
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    className="ef-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingReview || reviewScore === ''}
                      onClick={handleReviewSubmit}
                      className="ef-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      {savingReview ? 'Saving...' : 'Save review'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReviewForm(false)}
                      className="rounded-lg px-2.5 py-1.5 text-xs"
                      style={{ color: 'var(--ef-ink-muted)' }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
