export interface TokenPair {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
}

export interface User {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
}

export type DocStatus = "uploaded" | "ingesting" | "ready" | "failed";

export interface DocumentItem {
  id: string;
  name: string;
  size?: number;
  createdAt?: string;
  /** Backend status string if it provides one (normalised in `status`). */
  rawStatus?: string;
  status: DocStatus;
  raw: Record<string, unknown>;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ContextSource {
  document_id: string;
  chunk_index: number;
  score: number;
}

export interface ChunkEvaluation {
  chunk_position: number;
  is_relevant: boolean;
  reason: string;
}

export interface RetrievalEvaluationSummary {
  total_chunks: number;
  relevant_chunks: number;
  rejected_chunks: number;
  evaluations: ChunkEvaluation[];
}

export interface RAGRequest {
  query: string;
  limit?: number;
  document_id?: string | null;
  score_threshold?: number | null;
}

export interface RAGResponse {
  query: string;
  answer: string;
  sources: ContextSource[];
  total_sources: number;
  retrieval_evaluation?: RetrievalEvaluationSummary | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt?: string;
  sources?: ContextSource[];
  evaluation?: RetrievalEvaluationSummary | null;
  pending?: boolean;
  error?: boolean;
}
