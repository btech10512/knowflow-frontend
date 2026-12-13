import type { ReactNode } from "react";
import { FileSearch, ShieldCheck, Sparkles } from "lucide-react";
import Logo from "./Logo";

const points = [
  { icon: FileSearch, title: "Grounded answers", text: "Every answer cites the exact chunks it came from." },
  { icon: Sparkles, title: "Auto-ingestion", text: "Upload a document and it's searchable in seconds." },
  { icon: ShieldCheck, title: "Private by default", text: "Your documents are only visible to you." },
];

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -top-32 -right-24 h-96 w-96 rounded-full bg-brand-600/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-violet-600/30 blur-3xl" />
        <div className="relative [&_span]:!text-white"><Logo size={36} /></div>
        <div className="relative max-w-md">
          <h2 className="text-4xl leading-tight font-semibold tracking-tight">Ask your documents anything.</h2>
          <p className="mt-4 text-slate-300">KnowFlow turns your files into a private knowledge base you can chat with.</p>
          <ul className="mt-10 space-y-6">
            {points.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15"><Icon className="h-5 w-5 text-brand-200" /></div>
                <div><p className="font-medium">{title}</p><p className="text-sm text-slate-400">{text}</p></div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} KnowFlow AI</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-fade-in">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 mb-8 text-sm text-slate-500">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
