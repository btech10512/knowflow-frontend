import { AlertCircle, CheckCircle2, Loader2, RotateCw, X } from "lucide-react";
import { useUploads } from "@/context/UploadContext";

const label = { uploading: "Uploading…", ingesting: "Ingesting…", done: "Ready", failed: "Failed" } as const;

/** Floating progress panel: visible on every page so uploads never "disappear". */
export default function UploadTray() {
  const { items, retry, dismiss } = useUploads();
  if (!items.length) return null;
  return (
    <div className="fixed bottom-4 left-4 z-40 w-[min(92vw,340px)] animate-slide-up overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl md:left-auto md:right-4 md:bottom-4" style={{ marginBottom: 0 }}>
      <div className="border-b border-slate-100 px-4 py-2.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">Uploads</div>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-3 px-4 py-3">
            {i.phase === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : i.phase === "failed" ? <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" /> : <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-600" />}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-800">{i.fileName}</p>
              <p className={`truncate text-xs ${i.phase === "failed" ? "text-rose-600" : "text-slate-500"}`}>
                {i.phase === "failed" ? i.error : label[i.phase]}
                {i.phase === "uploading" || i.phase === "ingesting" ? (i.phase === "uploading" ? " (step 1/2)" : " (step 2/2)") : ""}
              </p>
            </div>
            {i.phase === "failed" && (
              <button className="btn-ghost !p-1.5" onClick={() => retry(i.key)} aria-label="Retry"><RotateCw className="h-4 w-4" /></button>
            )}
            {(i.phase === "failed" || i.phase === "done") && (
              <button className="btn-ghost !p-1.5" onClick={() => dismiss(i.key)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
