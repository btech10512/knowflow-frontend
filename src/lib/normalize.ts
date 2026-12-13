import type { ChatMessage, DocStatus, DocumentItem } from "./types";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

/** Pull an array out of `[...]` or `{ documents|items|data|results|messages: [...] }`. */
export function toArray(data: unknown, keys: string[] = []): Rec[] {
  if (Array.isArray(data)) return data.filter(isRec);
  if (isRec(data)) {
    for (const k of [...keys, "items", "data", "results"]) {
      const v = data[k];
      if (Array.isArray(v)) return v.filter(isRec);
    }
  }
  return [];
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

export function extractId(data: unknown): string | undefined {
  if (!isRec(data)) return undefined;
  const direct = str(data.id) ?? str(data.document_id);
  if (direct) return direct;
  for (const k of ["document", "data", "result"]) {
    const nested = data[k];
    if (isRec(nested)) {
      const id = extractId(nested);
      if (id) return id;
    }
  }
  return undefined;
}

function mapStatus(raw: Rec): { status: DocStatus; rawStatus?: string } {
  const rawStatus = str(raw.status) ?? str(raw.ingestion_status) ?? str(raw.state);
  const s = rawStatus?.toLowerCase();
  if (s) {
    if (/(fail|error)/.test(s)) return { status: "failed", rawStatus };
    if (/(ingested|ready|complete|done|processed|indexed|success)/.test(s)) return { status: "ready", rawStatus };
    if (/(ingesting|processing|pending|running|queue)/.test(s)) return { status: "ingesting", rawStatus };
    if (/(upload|new|created)/.test(s)) return { status: "uploaded", rawStatus };
  }
  if (raw.is_ingested === true || raw.ingested === true || raw.is_processed === true) return { status: "ready" };
  if (raw.is_ingested === false || raw.ingested === false) return { status: "uploaded" };
  // Backend gives no signal: treat as ready (we ingest automatically on upload).
  return { status: "ready", rawStatus };
}

export function normalizeDocument(raw: Rec): DocumentItem {
  const id = extractId(raw) ?? "";
  const name =
    str(raw.filename) ?? str(raw.file_name) ?? str(raw.name) ?? str(raw.original_filename) ?? str(raw.title) ?? `Document ${id.slice(0, 8)}`;
  return {
    id,
    name,
    size: num(raw.size) ?? num(raw.file_size) ?? num(raw.size_bytes),
    createdAt: str(raw.created_at) ?? str(raw.uploaded_at) ?? str(raw.createdAt),
    ...mapStatus(raw),
    raw,
  };
}

export function normalizeDocuments(data: unknown): DocumentItem[] {
  return toArray(data, ["documents"])
    .map(normalizeDocument)
    .filter((d) => d.id)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export function normalizeMessages(data: unknown): ChatMessage[] {
  return toArray(data, ["messages"]).map((m, i) => {
    const roleRaw = (str(m.role) ?? str(m.sender) ?? str(m.type) ?? "assistant").toLowerCase();
    const role: ChatMessage["role"] = /user|human/.test(roleRaw) ? "user" : "assistant";
    const content = str(m.content) ?? str(m.text) ?? str(m.message) ?? str(m.answer) ?? str(m.query) ?? "";
    const meta = isRec(m.metadata) ? m.metadata : isRec(m.meta) ? m.meta : {};
    const sources = (Array.isArray(m.sources) ? m.sources : Array.isArray(meta.sources) ? meta.sources : undefined) as ChatMessage["sources"];
    const evaluation = (isRec(m.retrieval_evaluation) ? m.retrieval_evaluation : isRec(meta.retrieval_evaluation) ? meta.retrieval_evaluation : undefined) as ChatMessage["evaluation"];
    return {
      id: str(m.id) ?? `m-${i}`,
      role,
      content,
      createdAt: str(m.created_at) ?? str(m.createdAt),
      sources,
      evaluation,
    };
  });
}

export function formatBytes(n?: number): string {
  if (n == null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

export function timeAgo(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString();
}
