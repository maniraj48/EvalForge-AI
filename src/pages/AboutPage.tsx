import { Link } from 'react-router-dom';
import { Lock, Scale, ShieldCheck, Zap } from 'lucide-react';

const PRINCIPLES = [
  {
    icon: Lock,
    title: 'Strict BYOK — zero stored keys',
    description:
      'EvalForge never uses shared server API keys. Credentials you provide are encrypted with AES-256-GCM in temporary server RAM only, scoped to an HttpOnly session cookie, never written to disk, and wiped automatically when your chosen timer expires (15 min to 2 hr).',
  },
  {
    icon: Zap,
    title: 'Zero hidden AI judge costs',
    description:
      'Many evaluation tools silently call a second paid model to grade outputs. EvalForge uses fast, transparent deterministic scoring locally so you only pay providers for the exact candidate responses you request.',
  },
  {
    icon: ShieldCheck,
    title: 'Anonymous, per-session data isolation',
    description:
      'No login or sign-up: your evaluation history, uploaded documents, prompt versions, experiments, and settings live in an anonymous workspace tied to this browser. Clearing cookies loses it, so export a portable JSON backup to keep it. Prompts, documents, and responses are stored in the server database until retention ends or you delete the workspace in Settings; API keys stay only in server RAM.',
  },
  {
    icon: Scale,
    title: 'Honest benchmarks & limitations',
    description:
      'Every run starts from real recorded evaluations with zero fabricated baseline numbers. Automated lexical scores are meant as consistent relative signals—pair them with human review and reference answers for critical decisions.',
  },
];

const PROVIDERS = [
  {
    name: 'Google Gemini',
    detail: 'Supports system instructions, thinking level controls, max tokens, and live model discovery.',
  },
  {
    name: 'OpenAI',
    detail: 'Supports system instructions, temperature, max tokens, and live chat model discovery.',
  },
  {
    name: 'Anthropic Claude',
    detail: 'Supports system instructions, temperature, max tokens, and Messages API evaluation.',
  },
  {
    name: 'Groq',
    detail: 'Ultra-fast inference on open-weight chat models with automatic filtering of non-chat endpoints.',
  },
];

export function AboutPage() {
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em]" style={{ color: 'var(--ef-ink)' }}>
          About EvalForge AI
        </h2>
        <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
          EvalForge AI is a lightweight, privacy-first workbench built to help developers, researchers, and product teams compare LLM outputs objectively across latency, token usage, estimated cost, and rule-based quality signals.
        </p>
      </div>

      {/* Core principles */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {PRINCIPLES.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="ef-card space-y-2.5 rounded-2xl p-5">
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
              <h3 className="font-display text-[15px] font-semibold" style={{ color: 'var(--ef-ink)' }}>
                {item.title}
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                {item.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Supported providers */}
      <section className="ef-card space-y-4 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Supported AI providers
          </h3>
          <Link to="/providers" className="text-xs font-medium hover:underline" style={{ color: 'var(--ef-accent)' }}>
            Manage keys
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PROVIDERS.map((p) => (
            <div
              key={p.name}
              className="rounded-xl border px-3.5 py-3 text-xs"
              style={{ borderColor: 'var(--ef-line)', backgroundColor: 'var(--ef-rail)' }}
            >
              <div className="font-semibold" style={{ color: 'var(--ef-ink)' }}>
                {p.name}
              </div>
              <p className="mt-1 leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
                {p.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick actions */}
      <section className="ef-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="space-y-1">
          <h3 className="font-display text-sm font-semibold" style={{ color: 'var(--ef-ink)' }}>
            Ready to benchmark your models?
          </h3>
          <p className="text-xs" style={{ color: 'var(--ef-ink-muted)' }}>
            Read the walkthrough or launch your first side-by-side comparison.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/how-it-works" className="ef-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium">
            How it works
          </Link>
          <Link to="/compare" className="ef-btn-primary rounded-lg px-4 py-2 text-xs font-semibold">
            Start comparing
          </Link>
        </div>
      </section>
    </div>
  );
}
