import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, Copy, FileText, Sparkles } from "lucide-react";
import Markdown from "./Markdown";
import type { ChatMessage } from "@/lib/types";

interface Props {
  message: ChatMessage;
  docName: (id: string) => string;
}

export default function MessageBubble({ message: m, docName }: Props) {
  const [copied, setCopied] = useState(false);
  const [showEval, setShowEval] = useState(false);

  if (m.role === "user") {
    return (
      <div className="flex animate-slide-up justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-white shadow-sm">{m.content}</div>
      </div>
    );
  }

  const ev = m.evaluation;
  return (
    <div className="flex animate-slide-up gap-3">
      <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-white"><Sparkles className="h-4 w-4" /></div>
      <div className="min-w-0 flex-1">
        {m.pending ? (
          <div className="flex items-center gap-1.5 py-2.5" aria-label="Thinking">
            {[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-slate-300" style={{ animationDelay: `${i * 0.15}s` }} />)}
          </div>
        ) : m.error ? (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{m.content}</div>
        ) : (
          <>
            <Markdown text={m.content} />
            {!!m.sources?.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {m.sources.map((s, i) => (
                  <span key={i} title={`Chunk ${s.chunk_index} · similarity ${(s.score * 100).toFixed(1)}%`} className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600">
                    <FileText className="h-3 w-3 shrink-0 text-brand-500" />
                    <span className="truncate">{docName(s.document_id)}</span>
                    <span className="text-slate-400">#{s.chunk_index}</span>
                    <span className="rounded bg-brand-50 px-1 font-medium text-brand-700">{Math.round(s.score * 100)}%</span>
                  </span>
                ))}
              </div>
            )}
            {ev && (
              <div className="mt-2">
                <button onClick={() => setShowEval((v) => !v)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700">
                  Retrieval check: {ev.relevant_chunks}/{ev.total_chunks} chunks relevant
                  <ChevronDown className={`h-3 w-3 transition ${showEval ? "rotate-180" : ""}`} />
                </button>
                {showEval && (
                  <ul className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                    {ev.evaluations.map((e) => (
                      <li key={e.chunk_position} className="flex gap-2">
                        <span className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${e.is_relevant ? "bg-emerald-500" : "bg-rose-400"}`} />
                        <span><b className="font-medium text-slate-700">Chunk {e.chunk_position}:</b> <span className="text-slate-500">{e.reason}</span></span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <button
              onClick={() => { navigator.clipboard.writeText(m.content); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
              className="mt-2 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{copied ? "Copied" : "Copy"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
