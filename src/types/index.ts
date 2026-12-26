export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq';
export type EvaluationType = 'live' | 'batch' | 'research' | 'document' | 'experiment';
export type MetricStatus = 'scored' | 'unavailable' | 'inconclusive' | 'error';
export type ClaimVerdict = 'supported' | 'unsupported' | 'contradictory' | 'inconclusive';
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export type MetricKey =
  | 'relevance'
  | 'factualCorrectness'
  | 'faithfulness'
  | 'completeness'
  | 'hallucinationRisk'
  | 'semanticSimilarity';

export interface ProviderCapabilities {
  supportsSystemInstruction: boolean;
  supportsTemperature: boolean;
  supportsMaxTokens: boolean;
  supportsThinkingLevel: boolean;
  supportsSearchGrounding: boolean;
  supportsEmbeddings: boolean;
  supportsModelDiscovery: boolean;
}

export interface ModelDef {
  id: string;
  providerId: ProviderId;
  displayName: string;
  contextWindow?: number;
  inputPricePerMillion: number | null;
  outputPricePerMillion: number | null;
  isDefault?: boolean;
  notes?: string;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  description: string;
  enabled: boolean;
  configured: boolean;
  credentialSource: 'environment' | 'session' | 'none';
  maskedKey: string | null;
  baseUrl?: string | null;
  isManagedExternally?: boolean;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  capabilities: ProviderCapabilities;
  models: ModelDef[];
}

export interface SessionStatus {
  ttlMinutes: number;
  maxTtlMinutes: number;
  allowedTtlMinutes: number[];
  activeKeyCount: number;
  expiresAt: string | null;
  remainingMs: number | null;
}

export interface SelectedModel {
  providerId: ProviderId;
  modelId: string;
  displayName: string;
}

export interface EvidenceSource {
  id: string;
  title: string;
  url?: string;
  snippet: string;
  retrievedAt: string;
  sourceType: 'web_search' | 'document_chunk';
  similarityScore?: number;
  chunkIndex?: number;
  documentName?: string;
  reliabilityNote?: string;
}

export interface ClaimVerification {
  claim: string;
  verdict: ClaimVerdict;
  explanation: string;
  sourceIds: string[];
}

export interface MetricScore {
  key: MetricKey;
  label: string;
  score: number | null;
  status: MetricStatus;
  explanation: string;
  method: 'deterministic_rubric' | 'lexical_cosine' | 'llm_judge' | 'embedding_cosine' | 'unavailable';
}

export interface HumanReview {
  score: number;
  notes: string;
  reviewerLabel: string;
  reviewedAt: string;
}

export interface EvaluationResult {
  overallScore: number | null;
  judgeModel: string | null;
  evaluatedAt: string;
  evidenceBacked: boolean;
  limitations: string[];
  metrics: MetricScore[];
  claims: ClaimVerification[];
  summary: string;
  humanReview?: HumanReview;
}

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimated: boolean;
}

export interface ModelResponseRecord {
  id: string;
  providerId: ProviderId;
  modelId: string;
  displayName: string;
  promptVersionId?: string;
  promptVersionLabel?: string;
  status: 'success' | 'error';
  text: string;
  errorMessage?: string;
  errorCode?: string;
  latencyMs: number;
  usage: TokenUsage;
  estimatedCostUsd: number | null;
  citations: Array<{ title?: string; url: string }>;
  evaluation: EvaluationResult | null;
}

export interface EvaluationRun {
  id: string;
  type: EvaluationType;
  prompt: string;
  taskCategory: string;
  createdAt: string;
  config: {
    enabledMetrics: MetricKey[];
    judgeModelId?: string;
    referenceAnswer?: string;
    systemInstruction?: string;
    maxTokens?: number;
    temperature?: number;
    thinkingLevel?: ThinkingLevel;
    taskCategory?: string;
  };
  evidence: EvidenceSource[];
  documentId?: string;
  documentName?: string;
  experimentId?: string;
  responses: ModelResponseRecord[];
  overallWinnerModelId?: string | null;
  notes?: string;
}

export interface OverviewResponse {
  summary: {
    totalRuns: number;
    totalQueriesEvaluated: number;
    connectedProvidersCount: number;
    connectedModelsCount: number;
    avgQualityScore: number | null;
    avgLatencyMs: number | null;
    totalCostUsd: number;
    bestModel: {
      key: string;
      providerId: ProviderId;
      modelId: string;
      displayName: string;
      runs: number;
      avgScore: number | null;
      avgLatencyMs: number;
      totalCostUsd: number;
    } | null;
  };
  modelComparison: Array<{
    key: string;
    providerId: ProviderId;
    modelId: string;
    displayName: string;
    runs: number;
    avgScore: number | null;
    avgLatencyMs: number;
    totalCostUsd: number;
  }>;
  trends: Array<{
    date: string;
    runs: number;
    avgScore: number | null;
    avgLatencyMs: number | null;
  }>;
  recentRuns: Array<{
    id: string;
    type: EvaluationType;
    prompt: string;
    taskCategory: string;
    createdAt: string;
    modelCount: number;
    overallWinnerModelId: string | null;
    avgScore: number | null;
  }>;
  providers: Array<{
    id: ProviderId;
    name: string;
    configured: boolean;
    enabled: boolean;
    modelCount: number;
    lastTestOk: boolean | null;
  }>;
}

export interface UploadedDocumentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  charCount: number;
  chunkCount: number;
  /** Chunks actually indexed (capped); equals chunkCount. */
  indexedChunkCount?: number;
  /** Chunks the full document would produce without the indexing cap. */
  totalChunkCount?: number;
  /** True when only the first part of the document was indexed. */
  truncated?: boolean;
  embeddingModel: string | null;
  embeddingMode: 'gemini-embedding-2' | 'lexical-fallback';
  preview: string;
}

export interface LeaderboardEntry {
  key: string;
  providerId: ProviderId;
  modelId: string;
  displayName: string;
  sampleCount: number;
  overallScore: number | null;
  relevanceScore: number | null;
  factualCorrectnessScore: number | null;
  faithfulnessScore: number | null;
  completenessScore: number | null;
  hallucinationRiskScore: number | null;
  avgLatencyMs: number | null;
  avgCostUsd: number | null;
  evalTypes: string[];
}

export interface PromptVersion {
  id: string;
  name: string;
  label: string;
  systemInstruction: string;
  templateNotes: string;
  createdAt: string;
}

export interface PromptExperiment {
  id: string;
  title: string;
  query: string;
  modelKey: string;
  providerId: ProviderId;
  modelId: string;
  models?: Array<{ providerId: ProviderId; modelId: string; displayName: string }>;
  createdAt: string;
  runId: string;
  versionIds: string[];
  run: EvaluationRun | null;
}

export interface BatchModelSummary {
  key: string;
  providerId: ProviderId;
  modelId: string;
  displayName: string;
  totalPrompts: number;
  succeeded: number;
  avgScore: number | null;
  avgLatencyMs: number | null;
  totalCostUsd: number;
}

export interface BatchSuiteResponse {
  runs: EvaluationRun[];
  summary: BatchModelSummary[];
  totalPrompts: number;
}

export interface RubricWeights {
  relevance: number;
  factualCorrectness: number;
  faithfulness: number;
  completeness: number;
  hallucinationSafety: number;
}

export interface AppSettings {
  maxConcurrency: number;
  requestTimeoutMs: number;
  defaultTaskCategory: string;
  rubricWeights: RubricWeights;
  humanReviewEnabled: boolean;
  langfuseConfigured: boolean;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  prompt: string;
  systemInstruction?: string;
  referenceAnswer?: string;
  isBuiltIn?: boolean;
  createdAt: string;
  updatedAt: string;
}
