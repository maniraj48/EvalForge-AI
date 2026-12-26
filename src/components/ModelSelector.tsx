import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import type { ProviderStatus, SelectedModel } from '../types';

interface ModelSelectorProps {
  providers: ProviderStatus[];
  selected: SelectedModel[];
  onChange: (next: SelectedModel[]) => void;
  singleSelect?: boolean;
}

export function ModelSelector({
  providers,
  selected,
  onChange,
  singleSelect = false,
}: ModelSelectorProps) {
  const isSelected = (providerId: string, modelId: string) =>
    selected.some((s) => s.providerId === providerId && s.modelId === modelId);

  const toggle = (providerId: ProviderStatus['id'], modelId: string, displayName: string) => {
    if (singleSelect) {
      onChange([{ providerId, modelId, displayName }]);
      return;
    }
    if (isSelected(providerId, modelId)) {
      onChange(selected.filter((s) => !(s.providerId === providerId && s.modelId === modelId)));
    } else {
      onChange([...selected, { providerId, modelId, displayName }]);
    }
  };

  const activeProviders = providers.filter((p) => p.enabled && p.configured);
  const unconfiguredProviders = providers.filter((p) => !p.configured || !p.enabled);

  return (
    <div className="space-y-3">
      {activeProviders.length === 0 ? (
        <div
          className="rounded-xl border px-4 py-3 text-xs leading-relaxed"
          style={{ borderColor: 'var(--ef-warn)', backgroundColor: 'var(--ef-warn-soft)', color: 'var(--ef-ink)' }}
        >
          No AI providers are configured yet. Open{' '}
          <Link to="/providers" className="font-semibold underline">
            AI providers
          </Link>{' '}
          to connect API keys or verify server environment secrets.
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {activeProviders.flatMap((provider) =>
            provider.models.map((model) => {
              const active = isSelected(provider.id, model.id);
              return (
                <button
                  key={`${provider.id}:${model.id}`}
                  type="button"
                  onClick={() => toggle(provider.id, model.id, model.displayName)}
                  className="inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all active:scale-[0.98]"
                  style={
                    active
                      ? {
                          borderColor: 'var(--ef-accent-border)',
                          backgroundColor: 'var(--ef-accent-soft)',
                          color: 'var(--ef-accent)',
                        }
                      : {
                          borderColor: 'var(--ef-line)',
                          backgroundColor: 'var(--ef-surface-elevated)',
                          color: 'var(--ef-ink)',
                        }
                  }
                >
                  {active && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                  <span>{model.displayName}</span>
                  <span className="font-mono-num text-[10px]" style={{ color: active ? 'var(--ef-accent)' : 'var(--ef-ink-subtle)' }}>
                    {provider.id}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {unconfiguredProviders.length > 0 && (
        <p className="text-xs" style={{ color: 'var(--ef-ink-subtle)' }}>
          Not connected: {unconfiguredProviders.map((p) => p.name).join(', ')}.{' '}
          <Link to="/providers" className="underline hover:text-[var(--ef-ink)]">
            Configure providers
          </Link>
        </p>
      )}
    </div>
  );
}
