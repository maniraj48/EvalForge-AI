import { Info } from 'lucide-react';

/**
 * Small methodology note shown wherever overall scores / "Leader" badges /
 * rankings appear. Scores are deterministic lexical heuristics, not an AI
 * judge — without a reference answer they mainly reflect relevance and
 * completeness, so they must not read as a factual-quality verdict.
 */
export function HeuristicScoreNote({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className="flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-[11px] leading-relaxed"
      style={{
        borderColor: 'var(--ef-line)',
        backgroundColor: 'var(--ef-surface-muted)',
        color: 'var(--ef-ink-muted)',
      }}
      role="note"
    >
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ef-ink-subtle)' }} />
      <span>
        <strong style={{ color: 'var(--ef-ink)' }}>Heuristic scores:</strong> overall scores and the
        “Leader” badge come from deterministic lexical checks (relevance, completeness, reference
        overlap), not an AI judge.
        {!compact &&
          ' Without a reference answer they mainly reflect relevance and completeness, not factual correctness — use human review for a quality verdict.'}
      </span>
    </div>
  );
}
