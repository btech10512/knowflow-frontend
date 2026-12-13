import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { extractId, normalizeDocuments } from "@/lib/normalize";
import { useToast } from "@/components/Toast";

export type UploadPhase = "uploading" | "ingesting" | "done" | "failed";

export interface UploadItem {
  key: string;
  fileName: string;
  size: number;
  phase: UploadPhase;
  documentId?: string;
  error?: string;
  /** which step failed, so retry resumes from there */
  failedAt?: "upload" | "ingest";
}

interface UploadCtx {
  items: UploadItem[];
  upload: (files: File[]) => void;
  retry: (key: string) => void;
  retryIngest: (documentId: string) => void;
  dismiss: (key: string) => void;
  /** ingest state for a document id (while this session is working on it) */
  phaseOf: (documentId: string) => UploadPhase | undefined;
}

const Ctx = createContext<UploadCtx | null>(null);
let seq = 0;

export function UploadProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [items, setItems] = useState<UploadItem[]>([]);
  const files = useRef(new Map<string, File>());

  const patch = useCallback((key: string, p: Partial<UploadItem>) => {
    setItems((all) => all.map((i) => (i.key === key ? { ...i, ...p } : i)));
  }, []);

  const refresh = () => qc.invalidateQueries({ queryKey: ["documents"] });

  const ingest = useCallback(
    async (key: string, documentId: string, fileName: string) => {
      patch(key, { phase: "ingesting", documentId, error: undefined, failedAt: undefined });
      try {
        await api.ingestDocument(documentId);
        patch(key, { phase: "done" });
        toast("success", `“${fileName}” is ingested and ready to query.`);
        files.current.delete(key);
        setTimeout(() => setItems((all) => all.filter((i) => i.key !== key)), 4000);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Ingestion failed";
        patch(key, { phase: "failed", failedAt: "ingest", error: msg });
        toast("error", `Ingestion failed for “${fileName}”: ${msg}`);
      } finally {
        refresh();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, toast],
  );

  const run = useCallback(
    async (key: string) => {
      const file = files.current.get(key);
      if (!file) return;
      patch(key, { phase: "uploading", error: undefined, failedAt: undefined });
      let documentId: string | undefined;
      try {
        // Snapshot ids so we can still identify the new doc if upload returns no id.
        const before = new Set(normalizeDocuments(await api.listDocuments().catch(() => [])).map((d) => d.id));
        const res = await api.uploadDocument(file);
        documentId = extractId(res);
        if (!documentId) {
          const after = normalizeDocuments(await api.listDocuments());
          documentId = after.find((d) => !before.has(d.id))?.id ?? after.find((d) => d.name === file.name)?.id;
        }
        if (!documentId) throw new Error("Upload succeeded but the document id could not be determined.");
        refresh();
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Upload failed";
        patch(key, { phase: "failed", failedAt: "upload", error: msg });
        toast("error", `Upload failed for “${file.name}”: ${msg}`);
        return;
      }
      await ingest(key, documentId, file.name); // ← automatic ingestion
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patch, ingest, toast],
  );

  const upload = useCallback(
    (list: File[]) => {
      for (const f of list) {
        const key = `u${++seq}`;
        files.current.set(key, f);
        setItems((all) => [{ key, fileName: f.name, size: f.size, phase: "uploading" }, ...all]);
        void run(key);
      }
    },
    [run],
  );

  const retry = useCallback(
    (key: string) => {
      const it = items.find((i) => i.key === key);
      if (!it) return;
      if (it.failedAt === "ingest" && it.documentId) void ingest(key, it.documentId, it.fileName);
      else void run(key);
    },
    [items, ingest, run],
  );

  const retryIngest = useCallback(
    (documentId: string) => {
      const key = `r${++seq}`;
      const name = "document";
      setItems((all) => [{ key, fileName: name, size: 0, phase: "ingesting", documentId }, ...all]);
      void ingest(key, documentId, name);
    },
    [ingest],
  );

  const dismiss = useCallback((key: string) => setItems((all) => all.filter((i) => i.key !== key)), []);
  const phaseOf = useCallback((id: string) => items.find((i) => i.documentId === id)?.phase, [items]);

  return <Ctx.Provider value={{ items, upload, retry, retryIngest, dismiss, phaseOf }}>{children}</Ctx.Provider>;
}

export function useUploads() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useUploads must be used within UploadProvider");
  return v;
}
