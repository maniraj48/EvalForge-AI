import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="ef-card flex flex-col items-start justify-center rounded-2xl px-6 py-8 sm:px-8 sm:py-10">
      <div
        className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border"
        style={{
          backgroundColor: 'var(--ef-surface-elevated)',
          borderColor: 'var(--ef-line-strong)',
          color: 'var(--ef-accent)',
          boxShadow: 'var(--ef-card-shadow)',
        }}
      >
        <Icon className="h-4.5 w-4.5" strokeWidth={1.5} />
      </div>
      <h3 className="font-display text-lg font-semibold" style={{ color: 'var(--ef-ink)' }}>
        {title}
      </h3>
      <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed" style={{ color: 'var(--ef-ink-muted)' }}>
        {description}
      </p>
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="ef-btn-primary mt-5 inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && !actionTo && (
        <button
          type="button"
          onClick={onAction}
          className="ef-btn-primary mt-5 inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
