import { jwtExpiryMs, tokenStore } from "./tokens";
import type {
  Conversation,
  RAGRequest,
  RAGResponse,
  TokenPair,
  User,
} from "./types";

const PROD_URL = (
  import.meta.env.VITE_API_URL || "https://knowflow-l88s.onrender.com"
).replace(/\/+$/, "");
/** In dev we go through the Vite proxy (/api) so CORS never gets in the way. */
export const API_BASE = import.meta.env.DEV ? "/api" : PROD_URL;

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

/** Fired when the session can no longer be recovered (refresh failed). */
export const SESSION_EXPIRED_EVENT = "kf:session-expired";

function extractMessage(data: unknown, fallback: string): string {
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const d = (data as { detail?: unknown; message?: unknown }).detail ??
      (data as { message?: unknown }).message;
    if (typeof d === "string") return d;
    if (Array.isArray(d)) {
      return d
        .map((e) => (typeof e === "object" && e && "msg" in e ? String((e as { msg: unknown }).msg) : String(e)))
        .join(", ");
    }
  }
  return fallback;
}

async function parse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function rawFetch(
  path: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException("Timeout", "TimeoutError")), timeoutMs);
  externalSignal?.addEventListener("abort", () => ctrl.abort(externalSignal.reason));
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") {
      throw new ApiError("The server took too long to respond. It may be waking up — please retry.", 0);
    }
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------ token refresh ----------------------------- */

let refreshInFlight: Promise<string | null> | null = null;

/**
 * Exchanges the refresh token for a new pair. Single-flight so concurrent
 * 401s share one request. Only a definitive rejection (401/403/422) ends the
 * session; network errors / 5xx (e.g. Render cold start) keep it alive.
 */
export function refreshSession(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;
  const refresh = tokenStore.getRefresh();
  if (!refresh) return Promise.resolve(null);

  refreshInFlight = (async () => {
    try {
      const res = await rawFetch(
        "/auth/refresh",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refresh }),
        },
        45_000,
      );
      if (res.ok) {
        const data = (await parse(res)) as TokenPair;
        if (!data?.access_token) return null;
        // Rotating refresh tokens: keep the new one, else keep the old.
        tokenStore.set(data.access_token, data.refresh_token ?? refresh);
        return data.access_token;
      }
      if (res.status === 401 || res.status === 403 || res.status === 422) {
        tokenStore.clear();
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
        return null;
      }
      throw new ApiError("Could not refresh session", res.status);
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function getValidAccessToken(): Promise<string | null> {
  const access = tokenStore.getAccess();
  const exp = jwtExpiryMs(access);
  // Refresh proactively when < 60s left.
  if (access && exp && exp - Date.now() < 60_000 && tokenStore.getRefresh()) {
    try {
      return (await refreshSession()) ?? access;
    } catch {
      return access;
    }
  }
  return access;
}

/* --------------------------------- request -------------------------------- */

interface ReqOpts {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  json?: unknown;
  form?: FormData;
  auth?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function request<T = unknown>(path: string, opts: ReqOpts = {}): Promise<T> {
  const { method = "GET", json, form, auth = true, timeoutMs = 60_000, signal } = opts;

  const build = (token: string | null): RequestInit => {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: BodyInit | undefined;
    if (form) body = form;
    else if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }
    return { method, headers, body };
  };

  let token = auth ? await getValidAccessToken() : null;
  let res = await rawFetch(path, build(token), timeoutMs, signal);

  if (auth && res.status === 401 && tokenStore.getRefresh()) {
    const fresh = await refreshSession().catch(() => null);
    if (fresh) {
      token = fresh;
      res = await rawFetch(path, build(token), timeoutMs, signal);
    }
  }

  const data = await parse(res);
  if (!res.ok) {
    if (res.status === 401 && auth) {
      tokenStore.clear();
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(extractMessage(data, `Request failed (${res.status})`), res.status, data);
  }
  return data as T;
}

/* ------------------------------- endpoints -------------------------------- */

export const api = {
  health: () => request("/health", { auth: false, timeoutMs: 90_000 }),

  register: (b: { full_name: string; email: string; password: string }) =>
    request<User>("/auth/register", { method: "POST", json: b, auth: false, timeoutMs: 90_000 }),
  login: (b: { email: string; password: string }) =>
    request<TokenPair>("/auth/login", { method: "POST", json: b, auth: false, timeoutMs: 90_000 }),

  uploadDocument: (file: File, signal?: AbortSignal) => {
    const form = new FormData();
    form.append("file", file);
    return request<unknown>("/documents/upload", { method: "POST", form, timeoutMs: 180_000, signal });
  },
  listDocuments: () => request<unknown>("/documents/"),
  getDocument: (id: string) => request<unknown>(`/documents/${id}`),
  deleteDocument: (id: string) => request<unknown>(`/documents/${id}`, { method: "DELETE" }),
  ingestDocument: (id: string) =>
    request<unknown>(`/documents/${id}/ingest`, { method: "POST", timeoutMs: 300_000 }),

  query: (b: RAGRequest) =>
    request<RAGResponse>("/rag/query", { method: "POST", json: b, timeoutMs: 180_000 }),
  queryConversation: (id: string, b: RAGRequest) =>
    request<RAGResponse>(`/rag/conversations/${id}/query`, { method: "POST", json: b, timeoutMs: 180_000 }),

  listConversations: () => request<Conversation[]>("/conversations/"),
  createConversation: (title?: string) =>
    request<Conversation>("/conversations/", { method: "POST", json: title ? { title } : {} }),
  getConversation: (id: string) => request<Conversation>(`/conversations/${id}`),
  renameConversation: (id: string, title: string) =>
    request<Conversation>(`/conversations/${id}`, { method: "PATCH", json: { title } }),
  deleteConversation: (id: string) => request<unknown>(`/conversations/${id}`, { method: "DELETE" }),
  getMessages: (id: string) => request<unknown>(`/conversations/${id}/messages`),
};
