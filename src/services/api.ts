import type {
  AppSettings,
  BatchSuiteResponse,
  EvaluationRun,
  LeaderboardEntry,
  MetricKey,
  OverviewResponse,
  PromptExperiment,
  PromptTemplate,
  PromptVersion,
  ProviderId,
  ProviderStatus,
  SelectedModel,
  SessionStatus,
  ThinkingLevel,
  UploadedDocumentMeta,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/** True when the frontend is hosted on a different origin than the API
 *  (e.g. Vercel frontend + Render backend). Same-origin/local dev: false. */
export function isCrossOriginApi(): boolean {
  if (!API_BASE || typeof window === 'undefined') return false;
  try {
    return new URL(API_BASE).origin !== window.location.origin;
  } catch {
    return false;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(text.slice(0, 200) || `HTTP ${res.status}`);
    }
  }
  if (!res.ok) {
    const errObj = json as { error?: string };
    throw new Error(errObj?.error || `Request failed with status ${res.status}`);
  }
  return json as T;
}

export const api = {
  getOverview: (days: string = '30') =>
    request<OverviewResponse>(`/api/overview?days=${encodeURIComponent(days)}`),

  getSession: () => request<{ session: SessionStatus }>('/api/session'),

  setSessionTtl: (ttlMinutes: number) =>
    request<{ session: SessionStatus }>('/api/session/ttl', {
      method: 'PUT',
      body: JSON.stringify({ ttlMinutes }),
    }),

  deleteWorkspace: () =>
    request<{ ok: boolean; deleted: boolean }>('/api/workspace', { method: 'DELETE' }),

  clearAllSessionKeys: () =>
    request<{ ok: boolean; session: SessionStatus; providers: ProviderStatus[] }>(
      '/api/session/keys',
      { method: 'DELETE' }
    ),

  getProviders: (discover = false) =>
    request<{ providers: ProviderStatus[]; session?: SessionStatus }>(
      `/api/providers${discover ? '?discover=true' : ''}`
    ),

  saveProviderCredential: (id: ProviderId, payload: { apiKey: string; ttlMinutes?: number }) =>
    request<{ provider: ProviderStatus; session?: SessionStatus }>(
      `/api/providers/${id}/credential`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  clearProviderCredential: (id: ProviderId) =>
    request<{ provider: ProviderStatus; session?: SessionStatus }>(
      `/api/providers/${id}/credential`,
      {
        method: 'DELETE',
      }
    ),

  toggleProvider: (id: ProviderId, enabled: boolean) =>
    request<{ provider: ProviderStatus }>(`/api/providers/${id}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  testProvider: (id: ProviderId) =>
    request<{
      result: { ok: boolean; message: string; modelCount?: number };
      provider: ProviderStatus;
    }>(`/api/providers/${id}/test`, { method: 'POST' }),

  runComparison: (payload: {
    prompt: string;
    models: SelectedModel[];
    systemInstruction?: string;
    referenceAnswer?: string;
    taskCategory?: string;
    temperature?: number;
    maxTokens?: number;
    thinkingLevel?: ThinkingLevel;
    enabledMetrics?: MetricKey[];
  }) =>
    request<{ run: EvaluationRun }>('/api/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDocuments: () => request<{ documents: UploadedDocumentMeta[] }>('/api/documents'),

  uploadDocument: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ document: UploadedDocumentMeta }>('/api/documents/upload', {
      method: 'POST',
      body: fd,
    });
  },

  deleteDocument: (id: string) =>
    request<{ ok: boolean }>(`/api/documents/${id}`, { method: 'DELETE' }),

  evaluateDocument: (
    id: string,
    payload: { prompt: string; models: SelectedModel[]; topK?: number }
  ) =>
    request<{ run: EvaluationRun }>(`/api/documents/${id}/evaluate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLeaderboard: (params: { provider?: string; type?: string; search?: string; days?: string }) => {
    const qs = new URLSearchParams();
    if (params.provider) qs.set('provider', params.provider);
    if (params.type) qs.set('type', params.type);
    if (params.search) qs.set('search', params.search);
    if (params.days) qs.set('days', params.days);
    return request<{
      entries: LeaderboardEntry[];
      mixedEvaluationTypes: boolean;
      totalRunsConsidered: number;
      methodologyNote: string;
    }>(`/api/leaderboard?${qs.toString()}`);
  },

  getPromptVersions: () => request<{ promptVersions: PromptVersion[] }>('/api/prompt-versions'),

  createPromptVersion: (payload: {
    name: string;
    label: string;
    systemInstruction: string;
    templateNotes?: string;
  }) =>
    request<{ promptVersion: PromptVersion }>('/api/prompt-versions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deletePromptVersion: (id: string) =>
    request<{ ok: boolean }>(`/api/prompt-versions/${id}`, { method: 'DELETE' }),

  getExperiments: () => request<{ experiments: PromptExperiment[] }>('/api/experiments'),

  runBatchSuite: (payload: {
    items: Array<{ prompt: string; referenceAnswer?: string }>;
    models: SelectedModel[];
    systemInstruction?: string;
    taskCategory?: string;
    maxTokens?: number;
    temperature?: number;
  }) =>
    request<BatchSuiteResponse>('/api/batch/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runExperiment: (payload: {
    title: string;
    query: string;
    models: SelectedModel[];
    versionIds: string[];
    referenceAnswer?: string;
  }) =>
    request<{ experiment: PromptExperiment }>('/api/experiments/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHistory: (params?: {
    search?: string;
    type?: string;
    model?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.type) qs.set('type', params.type);
    if (params?.model) qs.set('model', params.model);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    return request<{
      runs: EvaluationRun[];
      total: number;
      limit: number;
      offset: number;
      hasMore: boolean;
    }>(`/api/history?${qs.toString()}`);
  },

  deleteRun: (id: string) =>
    request<{ ok: boolean }>(`/api/history/${id}`, { method: 'DELETE' }),

  clearHistory: () => request<{ ok: boolean }>('/api/history', { method: 'DELETE' }),

  saveHumanReview: (
    runId: string,
    responseId: string,
    payload: { score: number; notes?: string; reviewerLabel?: string }
  ) =>
    request<{ run: EvaluationRun }>(`/api/history/${runId}/responses/${responseId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSettings: () => request<{ settings: AppSettings }>('/api/settings'),

  saveSettings: (payload: Partial<AppSettings>) =>
    request<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  importSessionBackup: (payload: unknown) =>
    request<{ ok: boolean; imported: { runs: number; promptVersions: number; experiments: number } }>(
      '/api/session/import',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getTemplates: () => request<{ templates: PromptTemplate[] }>('/api/templates'),

  createTemplate: (payload: {
    title: string;
    category: string;
    prompt: string;
    systemInstruction?: string;
    referenceAnswer?: string;
  }) =>
    request<{ template: PromptTemplate }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTemplate: (
    id: string,
    payload: {
      title?: string;
      category?: string;
      prompt?: string;
      systemInstruction?: string;
      referenceAnswer?: string;
    }
  ) =>
    request<{ template: PromptTemplate }>(`/api/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/templates/${id}`, { method: 'DELETE' }),

  resetTemplates: () =>
    request<{ templates: PromptTemplate[] }>('/api/templates/reset', { method: 'POST' }),
};
