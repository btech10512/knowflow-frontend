import { useMemo, useRef, useState, type DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, MessageSquareText, RefreshCw, Search, Trash2, UploadCloud, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, normalizeDocuments, timeAgo } from "@/lib/normalize";
import type { DocStatus, DocumentItem } from "@/lib/types";
import { useUploads } from "@/context/UploadContext";
import { useToast } from "@/components/Toast";
import ConfirmDialog from "@/components/ConfirmDialog";

const ACCEPT = ".pdf,.txt,.md,.markdown,.doc,.docx,.csv,.json,.html,.rtf";

function StatusBadge({ status }: { status: DocStatus }) {
  const map = {
    ready: { cls: "bg-emerald-50 text-emerald-700 ring-emerald-600/15", text: "Ready", icon: <CheckCircle2 className="h-3 w-3" /> },
    ingesting: { cls: "bg-brand-50 text-brand-700 ring-brand-600/15", text: "Ingesting", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
    uploaded: { cls: "bg-amber-50 text-amber-700 ring-amber-600/20", text: "Not ingested", icon: <AlertCircle className="h-3 w-3" /> },
    failed: { cls: "bg-rose-50 text-rose-700 ring-rose-600/15", text: "Failed", icon: <AlertCircle className="h-3 w-3" /> },
  }[status];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${map.cls}`}>{map.icon}{map.text}</span>;
}

export default function DocumentsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const { upload, phaseOf, retryIngest } = useUploads();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState("");
  const [toDelete, setToDelete] = useState<DocumentItem | null>(null);

  const docs = useQuery({
    queryKey: ["documents"],
    queryFn: async () => normalizeDocuments(await api.listDocuments()),
    // Poll while anything is mid-ingestion on the server.
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === "ingesting") ? 4000 : false),
  });

  const del = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => {
      toast("success", "Document deleted.");
      setToDelete(null);
      qc.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: (e: Error) => toast("error", e.message),
  });

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) upload([...e.dataTransfer.files]);
  };

  const list = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (docs.data ?? []).filter((d) => !q || d.name.toLowerCase().includes(q));
  }, [docs.data, filter]);

  const effective = (d: DocumentItem): DocStatus => {
    const p = phaseOf(d.id);
    if (p === "uploading" || p === "ingesting") return "ingesting";
    if (p === "failed") return "failed";
    return d.status;
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
          <p className="mt-1 text-sm text-slate-500">Upload files — they’re ingested automatically and become searchable in chat.</p>
        </header>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
            dragging ? "border-brand-500 bg-brand-50" : "border-slate-300 bg-white hover:border-brand-500 hover:bg-brand-50/40"
          }`}
        >
          <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 transition group-hover:scale-105"><UploadCloud className="h-6 w-6" /></div>
          <p className="font-medium">Drop files here or <span className="text-brand-600">browse</span></p>
          <p className="mt-1 text-xs text-slate-500">PDF, DOCX, TXT, MD and more · ingestion starts automatically</p>
          <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { if (e.target.files?.length) upload([...e.target.files]); e.target.value = ""; }} />
        </div>

        <div className="mt-8 mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-700">Your library {docs.data && <span className="font-normal text-slate-400">({docs.data.length})</span>}</h2>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input className="input !w-48 !py-1.5 !pl-9 sm:!w-64" placeholder="Filter documents" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
            <button className="btn-outline !p-2" onClick={() => docs.refetch()} aria-label="Refresh"><RefreshCw className={`h-4 w-4 ${docs.isFetching ? "animate-spin" : ""}`} /></button>
          </div>
        </div>

        <div className="card divide-y divide-slate-100 overflow-hidden">
          {docs.isLoading && Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 p-4"><div className="h-10 w-10 animate-pulse rounded-xl bg-slate-100" /><div className="flex-1 space-y-2"><div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-100" /><div className="h-3 w-1/5 animate-pulse rounded bg-slate-100" /></div></div>
          ))}
          {docs.isError && <div className="p-8 text-center text-sm text-rose-600">{(docs.error as Error).message} <button className="ml-2 underline" onClick={() => docs.refetch()}>Retry</button></div>}
          {docs.isSuccess && list.length === 0 && (
            <div className="p-12 text-center text-sm text-slate-500">{docs.data.length ? "No documents match your filter." : "No documents yet. Upload your first one above."}</div>
          )}
          {list.map((d) => {
            const st = effective(d);
            return (
              <div key={d.id} className="flex items-center gap-4 p-4 transition hover:bg-slate-50/60">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500"><FileText className="h-5 w-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{d.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{[formatBytes(d.size), timeAgo(d.createdAt)].filter(Boolean).join(" · ")}</p>
                </div>
                <StatusBadge status={st} />
                <div className="flex items-center">
                  {(st === "uploaded" || st === "failed") && (
                    <button className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={() => retryIngest(d.id)}><RefreshCw className="h-3.5 w-3.5" />Ingest</button>
                  )}
                  <button className="btn-ghost !p-2" title="Ask about this document" disabled={st !== "ready"} onClick={() => nav("/chat", { state: { documentId: d.id, documentName: d.name } })}><MessageSquareText className="h-4 w-4" /></button>
                  <button className="btn-danger !p-2" title="Delete" onClick={() => setToDelete(d)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete document?"
        body={`“${toDelete?.name}” and its indexed content will be permanently removed.`}
        busy={del.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && del.mutate(toDelete.id)}
      />
    </div>
  );
}
