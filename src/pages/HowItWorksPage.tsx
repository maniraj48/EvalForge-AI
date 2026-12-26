import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  FileText,
  FlaskConical,
  GitCompare,
  KeyRound,
  Layers,
  ShieldCheck,
} from 'lucide-react';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Connect temporary API keys',
    description:
      'Add your own keys for Google Gemini, OpenAI, Anthropic Claude, or Groq in AI providers. Choose a session expiry (15 min, 30 min, 1 hr, or 2 hr) and watch the live countdown in the top header.',
    linkLabel: 'Open AI providers',
    linkTo: '/providers',
    icon: KeyRound,
  },
  {
    step: '02',
    title: 'Run evaluations across models',
    description:
      'Use Live comparison for single prompts side-by-side, Batch suites for up to 15 prompts at once (paste, CSV, or JSON), or Document evaluation to score answers strictly against uploaded files.',
    linkLabel: 'Open Live comparison',
    linkTo: '/compare',
    icon: GitCompare,
  },
  {
    step: '03',
    title: 'Test prompt versions across any number of models',
    description:
      'Save reusable system instructions (V1, V2, V3...) in Experiments and run them across 1, 2, or N models simultaneously to inspect a Model × Version score matrix and full outputs.',
    linkLabel: 'Open Experiments',
    linkTo: '/experiments',
    icon: FlaskConical,
  },
  {
    step: '04',
    title: 'Benchmark, review, and export',
    description:
      'Compare historical averages and Quality vs. Latency on the Model leaderboard, add manual human review scores in History, re-run past prompts with one click, and export CSV/PDF reports or JSON backups.',
    linkLabel: 'Open Leaderboard',
    linkTo: '/leaderboard',
    icon: BarChart3,
  },
];

const METRICS = [
  {
    name: 'Relevance',
    detail: 'Checks how thoroughly the answer addresses key terms and concepts from your prompt.',
  },
  {
    name: 'Completeness',
    detail: 'Measures response coverage, requested item counts, and flags likely truncation.',
  },
  {
    name: 'Reference overlap',
    detail: 'Token F1 and numeric agreement scored against your optional expected answer or document excerpts.',
  },
  {
    name: 'Faithfulness',
    detail: 'Lexical grounding ratio measuring whether claims stay supported by retrieved document passages.',
  },
  {
    name: 'Hallucination risk',
    detail: 'Highlights ungrounded terms or numbers not present in the source context (lower is better).',
  },
  {
    name: 'Reference similarity',
    detail: 'Local unigram/bigram TF cosine similarity kept separate from factual quality scoring.',
  },
];

export function HowItWorksPage() {
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          How it works
        </h2>
        <p className="mt-1.5 max-w-[65ch] text-sm" style={{ color: 'var(--ef-ink-muted)' }}>
          A step-by-step guide to evaluating, benchmarking, and comparing LLMs safely with your own API keys and zero hidden judge costs.
        </p>
      </div>

      {/* 4-step workflow */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {WORKFLOW_STEPS.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.step} className="ef-card flex flex-col justify-between gap-4 rounded-2xl p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl border"
                    style={{
                      borderColor: 'var(--ef-accent-border)',
                      backgroundColor: 'var(--ef-accent-soft)',
                      color: 'var(--ef-accent)',
                    }}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} />
                  </div>
                  <span className="font-mono-num text-[11px] font-semibold" style={{ color: 'var(--ef-ink-subtle)' }}>
                    STEP {item.step}
                  </span>
                </div>
                <div>
                  <h3 className="font-display text-[15px] font-semibold" style={{ color: 'var(--ef-ink)' }}>
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                    {item.description}
                  </p>
                </div>
              </div>
              <Link
                to={item.linkTo}
                className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                style={{ color: 'var(--ef-accent)' }}
              >
                <span>{item.linkLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          );
        })}
      </section>

      {/* Modes at a glance */}
      <section className="ef-card space-y-4 rounded-2xl p-6">
        <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
          Evaluation modes at a glance
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-xs">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ef-ink)' }}>
              <GitCompare className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
              <span>Live comparison</span>
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
              Test one prompt across multiple models in parallel with Markdown/table formatting, token presets (1024 / 2048 / 4096), Copy/Raw toggles, and instant cost estimates.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ef-ink)' }}>
              <Layers className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
              <span>Batch suites</span>
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
              Paste prompts line-by-line (optionally <code className="font-mono-num">prompt | reference</code>) or upload CSV/JSON files to score up to 15 prompts across models in one pass.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ef-ink)' }}>
              <FileText className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
              <span>Document RAG</span>
            </div>
            <p className="leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
              Upload PDF, DOCX, TXT, or MD files (up to 10 MB). Passages are chunked and retrieved cleanly so you can measure faithfulness directly against source excerpts.
            </p>
          </div>
        </div>
      </section>

      {/* Zero-cost deterministic scoring */}
      <section className="ef-card space-y-4 rounded-2xl p-6">
        <div>
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Zero-cost deterministic scoring
          </h3>
          <p className="mt-1 text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
            EvalForge does not invoke any hidden LLM-as-a-Judge model. All automated scores run locally with transparent rule-based metrics whose weights you can tune in Settings.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {METRICS.map((m) => (
            <div
              key={m.name}
              className="rounded-xl border px-3.5 py-3 text-xs"
              style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
            >
              <div className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                {m.name}
              </div>
              <p className="mt-1 leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                {m.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Security reminder */}
      <section
        className="flex items-start gap-3 rounded-2xl border px-5 py-4 text-xs"
        style={{
          borderColor: 'var(--ef-accent-border)',
          backgroundColor: 'var(--ef-accent-soft)',
          color: 'var(--ef-ink)',
        }}
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ef-accent)' }} />
        <p className="leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
          <strong style={{ color: 'var(--ef-ink)' }}>Tip:</strong> Because API keys live only in temporary encrypted server memory and history is isolated per browser session, use{' '}
          <Link to="/settings" className="font-medium underline" style={{ color: 'var(--ef-accent)' }}>
            Settings → Export JSON backup
          </Link>{' '}
          anytime you want to move your saved runs, prompt versions, or rubric settings to another device or browser.
        </p>
      </section>
    </div>
  );
}
