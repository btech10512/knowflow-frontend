import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, Menu, MessageSquarePlus, Pencil, SlidersHorizontal, Trash2, X, FileText } from "lucide-react";
import { api } from "@/lib/api";
import { normalizeDocuments, normalizeMessages, timeAgo } from "@/lib/normalize";
import type { ChatMessage, Conversation } from "@/lib/types";
import MessageBubble from "@/components/MessageBubble";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";

const SUGGESTIONS = [
  "Summarize the key points of my documents",
  "What are the main action items?",
  "List important dates and deadlines",
];

let mid = 0;

export default function ChatPage() {
  const { conversationId } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const toast = useToast();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [limit, setLimit] = useState(5);
  const [threshold, setThreshold] = useState<number | null>(null);
  const [scopeDoc, setScopeDoc] = useState<string>((loc.state as { documentId?: string } | null)?.documentId ?? "");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [toDelete, setToDelete] = useState<Conversation | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const justCreated = useRef<string | null>(null);

  const convs = useQuery({ queryKey: ["conversations"], queryFn: api.listConversations });
  const docsQ = useQuery({ queryKey: ["documents"], queryFn: async () => normalizeDocuments(await api.listDocuments()) });
  const readyDocs = useMemo(() => (docsQ.data ?? []).filter((d) => d.status === "ready"), [docsQ.data]);
  const docName = useCallback((id: string) => docsQ.data?.find((d) => d.id === id)?.name ?? `Doc ${id.slice(0, 6)}`, [docsQ.data]);

  // Load history when the active conversation changes.
  useEffect(() => {
    if (!conversationId) { setMessages([]); return; }
    if (justCreated.current === conversationId) { justCreated.current = null; return; }
    let cancelled = false;
    setLoadingMsgs(true);
    api.getMessages(conversationId)
      .then((d) => !cancelled && setMessages(normalizeMessages(d)))
      .catch((e: Error) => { if (!cancelled) { setMessages([]); toast("error", e.message); } })
      .finally(() => !cancelled && setLoadingMsgs(false));
    return () => { cancelled = true; };
  }, [conversationId, toast]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  }, [input]);

  const send = async (text: string) => {
    const q = text.trim();
    if (!q || sending) return;
    setSending(true);
    setInput("");
    const userMsg: ChatMessage = { id: `l${++mid}`, role: "user", content: q };
    const pendingId = `l${++mid}`;
    setMessages((m) => [...m, userMsg, { id: pendingId, role: "assistant", content: "", pending: true }]);

    try {
      let cid = conversationId;
      if (!cid) {
        const c = await api.createConversation(q.length > 60 ? q.slice(0, 57) + "…" : q);
        cid = c.id;
        justCreated.current = c.id;
        qc.invalidateQueries({ queryKey: ["conversations"] });
        nav(`/chat/${c.id}`, { replace: true, state: { documentId: scopeDoc || undefined } });
      }
      const res = await api.queryConversation(cid, {
        query: q,
        limit,
        document_id: scopeDoc || null,
        score_threshold: threshold,
      });
      setMessages((m) => m.map((x) => x.id === pendingId ? { id: pendingId, role: "assistant", content: res.answer, sources: res.sources, evaluation: res.retrieval_evaluation } : x));
      qc.invalidateQueries({ queryKey: ["conversations"] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong";
      setMessages((m) => m.map((x) => x.id === pendingId ? { id: pendingId, role: "assistant", content: msg, error: true } : x));
    } finally {
      setSending(false);
      taRef.current?.focus();
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); }
  };

  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => api.renameConversation(id, title),
    onSuccess: () => { setRenamingId(null); qc.invalidateQueries({ queryKey: ["conversations"] }); },
    onError: (e: Error) => toast("error", e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onSuccess: (_d, id) => {
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ["conversations"] });
      if (id === conversationId) nav("/chat", { replace: true });
    },
    onError: (e: Error) => toast("error", e.message),
  });

  const sorted = useMemo(() => [...(convs.data ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at)), [convs.data]);
  const active = sorted.find((c) => c.id === conversationId);

  const panel = (
    <div className="flex h-full w-72 flex-col border-r border-slate-200 bg-white">
      <div className="p-3">
        <button className="btn-primary w-full" onClick={() => { nav("/chat"); setDrawer(false); }}><MessageSquarePlus className="h-4 w-4" />New chat</button>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {convs.isLoading && Array.from({ length: 5 }).map((_, i) => <div key={i} className="mx-1 my-2 h-9 animate-pulse rounded-lg bg-slate-100" />)}
        {convs.isSuccess && !sorted.length && <p className="px-3 py-6 text-center text-xs text-slate-400">No conversations yet</p>}
        {sorted.map((c) => (
          <div key={c.id} className={`group flex items-center rounded-lg ${c.id === conversationId ? "bg-brand-50" : "hover:bg-slate-100"}`}>
            {renamingId === c.id ? (
              <form className="flex flex-1 items-center gap-1 p-1.5" onSubmit={(e) => { e.preventDefault(); if (renameVal.trim()) rename.mutate({ id: c.id, title: renameVal.trim() }); }}>
                <input autoFocus className="input !py-1 !text-sm" value={renameVal} maxLength={200} onChange={(e) => setRenameVal(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setRenamingId(null)} />
                <button className="btn-ghost !p-1.5" aria-label="Save"><Check className="h-4 w-4" /></button>
                <button type="button" className="btn-ghost !p-1.5" onClick={() => setRenamingId(null)} aria-label="Cancel"><X className="h-4 w-4" /></button>
              </form>
            ) : (
              <>
                <button className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => { nav(`/chat/${c.id}`); setDrawer(false); }}>
                  <p className={`truncate text-sm ${c.id === conversationId ? "font-medium text-brand-700" : "text-slate-700"}`}>{c.title}</p>
                  <p className="text-[11px] text-slate-400">{timeAgo(c.updated_at)}</p>
                </button>
                <div className="flex pr-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
                  <button className="btn-ghost !p-1.5" aria-label="Rename" onClick={() => { setRenamingId(c.id); setRenameVal(c.title); }}><Pencil className="h-3.5 w-3.5" /></button>
                  <button className="btn-danger !p-1.5" aria-label="Delete" onClick={() => setToDelete(c)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );

  const empty = !messages.length && !loadingMsgs;

  return (
    <div className="flex h-full">
      <div className="hidden lg:block">{panel}</div>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setDrawer(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <div className="relative h-full animate-fade-in" onClick={(e) => e.stopPropagation()}>{panel}</div>
        </div>
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur">
          <button className="btn-ghost !p-2 lg:hidden" onClick={() => setDrawer(true)} aria-label="Conversations"><Menu className="h-5 w-5" /></button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{active?.title ?? "New chat"}</h1>
          {scopeDoc && (
            <span className="hidden items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 sm:inline-flex">
              <FileText className="h-3 w-3" />{docName(scopeDoc)}
              <button onClick={() => setScopeDoc("")} aria-label="Clear scope"><X className="h-3 w-3" /></button>
            </span>
          )}
          <div className="relative">
            <button className={`btn-outline !p-2 ${showSettings ? "!border-brand-500" : ""}`} onClick={() => setShowSettings((v) => !v)} aria-label="Retrieval settings"><SlidersHorizontal className="h-4 w-4" /></button>
            {showSettings && (
              <div className="card absolute right-0 z-20 mt-2 w-72 animate-slide-up space-y-4 p-4 shadow-xl">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">Search in</label>
                  <select className="input !py-2" value={scopeDoc} onChange={(e) => setScopeDoc(e.target.value)}>
                    <option value="">All documents</option>
                    {readyDocs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 flex justify-between text-xs font-semibold text-slate-600">Chunks to retrieve <span className="font-normal text-slate-400">{limit}</span></label>
                  <input type="range" min={1} max={20} value={limit} onChange={(e) => setLimit(+e.target.value)} className="w-full accent-brand-600" />
                </div>
                <div>
                  <label className="mb-1.5 flex justify-between text-xs font-semibold text-slate-600">Min. similarity <span className="font-normal text-slate-400">{threshold == null ? "off" : threshold.toFixed(2)}</span></label>
                  <input type="range" min={0} max={1} step={0.05} value={threshold ?? 0} onChange={(e) => setThreshold(+e.target.value === 0 ? null : +e.target.value)} className="w-full accent-brand-600" />
                </div>
              </div>
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto" onClick={() => showSettings && setShowSettings(false)}>
          <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
            {loadingMsgs && <div className="m-auto text-sm text-slate-400">Loading conversation…</div>}
            {empty && (
              <div className="m-auto max-w-md animate-fade-in text-center">
                <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-violet-500 text-white shadow-lg shadow-brand-500/30"><MessageSquarePlus className="h-6 w-6" /></div>
                <h2 className="text-xl font-semibold tracking-tight">What would you like to know?</h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  {docsQ.isSuccess && !readyDocs.length ? "Upload a document first, then ask questions about it." : "Ask anything about your uploaded documents."}
                </p>
                <div className="mt-6 flex flex-col gap-2">
                  {SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)} disabled={!readyDocs.length} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-sm text-slate-600 shadow-sm transition hover:border-brand-500 hover:text-brand-700 disabled:opacity-50">{s}</button>)}
                </div>
              </div>
            )}
            {messages.map((m) => <MessageBubble key={m.id} message={m} docName={docName} />)}
            <div ref={bottomRef} />
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white/80 p-3 backdrop-blur sm:p-4">
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm transition focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/10">
            <textarea ref={taRef} rows={1} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} placeholder="Ask a question about your documents…" className="max-h-[200px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] outline-none placeholder:text-slate-400" />
            <button onClick={() => send(input)} disabled={!input.trim() || sending} className="btn-primary !h-9 !w-9 !rounded-xl !p-0" aria-label="Send"><ArrowUp className="h-4 w-4" /></button>
          </div>
          <p className="mt-2 text-center text-[11px] text-slate-400">Enter to send · Shift+Enter for a new line</p>
        </div>
      </section>

      <ConfirmDialog open={!!toDelete} title="Delete conversation?" body={`“${toDelete?.title}” will be permanently deleted.`} busy={del.isPending} onCancel={() => setToDelete(null)} onConfirm={() => toDelete && del.mutate(toDelete.id)} />
    </div>
  );
}
