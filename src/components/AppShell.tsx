import { NavLink, Outlet } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileText, LogOut, MessageSquareText } from "lucide-react";
import Logo from "./Logo";
import UploadTray from "./UploadTray";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";

const nav = [
  { to: "/chat", label: "Chat", icon: MessageSquareText },
  { to: "/documents", label: "Documents", icon: FileText },
];

export default function AppShell() {
  const { profile, logout } = useAuth();
  const initials = (profile?.full_name || profile?.email || "?").slice(0, 2).toUpperCase();

  // Surfaces Render cold starts instead of leaving the UI looking broken.
  const health = useQuery({ queryKey: ["health"], queryFn: api.health, retry: 3, retryDelay: 3000, staleTime: 60_000 });

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 md:w-64 md:flex-col md:items-stretch md:justify-start md:gap-6 md:border-r md:border-b-0 md:px-4 md:py-5">
        <Logo />
        <nav className="flex gap-1 md:flex-col">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="md:mt-auto">
          <div className="mb-3 hidden items-center gap-2 text-xs text-slate-500 md:flex">
            <span className={`h-2 w-2 rounded-full ${health.isSuccess ? "bg-emerald-500" : health.isError ? "bg-rose-500" : "animate-pulse bg-amber-400"}`} />
            {health.isSuccess ? "API online" : health.isError ? "API unreachable" : "Waking up the API…"}
          </div>
          <div className="flex items-center gap-2.5 md:rounded-xl md:border md:border-slate-200 md:p-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-violet-500 text-xs font-semibold text-white">{initials}</div>
            <div className="hidden min-w-0 flex-1 md:block">
              {profile?.full_name && <p className="truncate text-sm font-medium text-slate-900">{profile.full_name}</p>}
              <p className="truncate text-xs text-slate-500">{profile?.email}</p>
            </div>
            <button onClick={logout} className="btn-ghost !p-2" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
      <main className="relative min-h-0 min-w-0 flex-1">
        <Outlet />
        <UploadTray />
      </main>
    </div>
  );
}
