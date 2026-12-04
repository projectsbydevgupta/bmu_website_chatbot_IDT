export type LlmProvider = "groq" | "local";

export type UserRole = "applicant" | "student" | "faculty" | "admin";

export interface UniversityUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  authMethod: "google-sso" | "bmu-oauth2" | "guest";
  signedInAt: string;
}

export interface RolePermissions {
  label: string;
  shortLabel: string;
  badgeClass: string;
  canViewBenchmark: boolean;
  canViewArchitecture: boolean;
  canAccessPhoenixAdmin: boolean;
  canToggleGuardrails: boolean;
  canSwitchLlmProvider: boolean;
  canInspectTrace: boolean;
  canViewAuditTrail: boolean;
}

export interface RankedUrl {
  url: string;
  score: number;
}

export interface GuardrailMeta {
  status: "passed" | "blocked" | "flagged" | "bypassed" | string;
  action: "allow" | "block" | "flag_disclaimer" | "retrieval_gated" | "disabled" | string;
  reason: string;
  engine: string;
  input_checks?: Record<string, unknown>;
  output_checks?: Record<string, unknown>;
}

export interface AgentTraceStep {
  agent: string;
  latency_ms?: number;
  details?: Record<string, unknown>;
}

export interface AskRequest {
  query: string;
  llm_provider: LlmProvider;
  enable_guardrails: boolean;
}

export interface AskResponse {
  query: string;
  answer: string;
  top_results: RankedUrl[];
  vetted_context?: string | null;
  guardrail?: GuardrailMeta | null;
  agent_trace?: AgentTraceStep[] | null;
  llm_provider: string;
  guardrails_enabled: boolean;
}

export interface MessageFeedback {
  helpful: "up" | "down";
  rating?: number;
  submittedAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  queryText?: string;
  sources?: RankedUrl[];
  guardrail?: GuardrailMeta | null;
  agentTrace?: AgentTraceStep[];
  vettedContext?: string | null;
  llmProvider?: string;
  guardrailsEnabled?: boolean;
  isError?: boolean;
  bookmarked?: boolean;
  feedback?: MessageFeedback;
}

export interface ContextMemoryState {
  summary: string;
  topics: string[];
  turnCount: number;
  estimatedRawTokens: number;
  compressedTokens: number;
  compressionRatio: number;
  updatedAt: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  contextMemory?: ContextMemoryState;
}

export interface BookmarkedQuery {
  id: string;
  sessionId: string;
  messageId: string;
  query: string;
  answer: string;
  sources: RankedUrl[];
  savedAt: string;
  savedByRole: UserRole;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userEmail: string;
  userRole: UserRole;
  query: string;
  llmProvider: string;
  guardrailsEnabled: boolean;
  guardrailStatus: string;
  latencyMs: number;
  feedback?: "up" | "down";
  contextCompressed: boolean;
}

export interface HealthStatus {
  status: string;
  retrieval_service?: string;
  local_llm_reachable?: boolean;
}

export interface PhoenixStatus {
  status: "online" | "offline" | string;
  port: number;
  http_status?: number;
  message?: string;
  note?: string;
  error?: string;
}

export interface AgentInfo {
  name: string;
  role: string;
  model?: string;
  key_configured?: boolean;
  type?: string;
  endpoint?: string;
}

export interface AgentsStatus {
  status: string;
  orchestrator: string;
  supported_llm_providers: string[];
  local_llm: {
    url: string;
    model: string;
    reachable: boolean;
  };
  agents: AgentInfo[];
}

export interface GuardrailsStatus {
  status: string;
  has_live_jev_client: boolean;
  engine: string;
  active_guardrails: string[];
}

export interface ProviderSummary {
  total_evaluated?: number;
  total_errors?: number;
  avg_final_score?: number;
  avg_final_percentage?: number;
  avg_relevance?: number;
  avg_faithfulness?: number;
  avg_completeness?: number;
  avg_conciseness?: number;
  avg_correctness?: number;
  avg_key_facts_coverage?: number;
  guardrail_accuracy?: number;
  retrieval_hit_rate?: number;
  latency_median_ms?: number;
  latency_p95_ms?: number;
  latency_mean_ms?: number;
  category_scores?: Record<string, number>;
}

export interface EvaluationSummary {
  metadata?: {
    evaluation_timestamp?: string;
    total_questions?: number;
    backend_url?: string;
    groq_model?: string;
    local_model?: string;
  };
  groq_summary?: ProviderSummary;
  local_summary?: ProviderSummary;
}

export interface ProviderEvalEntry {
  answer?: string;
  final_score?: number;
  relevance?: number;
  faithfulness?: number;
  completeness?: number;
  conciseness?: number;
  correctness?: number;
  guardrail_status?: string;
  guardrail_action?: string;
  latency_ms?: number;
  top_results?: RankedUrl[];
  error?: string | null;
}

export interface EvaluationResultRow {
  id?: string | number;
  question_id?: string | number;
  category?: string;
  difficulty?: string;
  question?: string;
  expected_answer?: string;
  groq?: ProviderEvalEntry;
  local?: ProviderEvalEntry;
}

export type BackendTarget = "local-proxy" | "ec2-prod" | "custom";

