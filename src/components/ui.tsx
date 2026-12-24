import type { ReactNode } from "react";
import type { Finding, Severity } from "@/lib/insights";

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-stone-200 bg-white p-5 shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            {title && <h2 className="font-semibold tracking-tight">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-stone-500">{hint}</div>}
    </div>
  );
}

const SEVERITY_STYLE: Record<Severity, { box: string; dot: string; label: string }> = {
  good: { box: "border-emerald-200 bg-emerald-50", dot: "bg-emerald-500", label: "Bagus" },
  warn: { box: "border-amber-200 bg-amber-50", dot: "bg-amber-500", label: "Perhatikan" },
  bad: { box: "border-rose-200 bg-rose-50", dot: "bg-rose-500", label: "Perbaiki" },
  info: { box: "border-sky-200 bg-sky-50", dot: "bg-sky-500", label: "Info" },
};

const SEVERITY_ORDER: Record<Severity, number> = { bad: 0, warn: 1, info: 2, good: 3 };

export function FindingList({ findings, empty = "Belum ada temuan." }: { findings: Finding[]; empty?: string }) {
  if (findings.length === 0) return <p className="text-sm text-stone-500">{empty}</p>;
  const sorted = [...findings].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return (
    <ul className="space-y-2">
      {sorted.map((f, i) => {
        const s = SEVERITY_STYLE[f.severity];
        return (
          <li key={i} className={`rounded-lg border px-3 py-2.5 text-sm ${s.box}`}>
            <div className="flex items-center gap-2 font-medium">
              <span className={`size-2 shrink-0 rounded-full ${s.dot}`} aria-hidden />
              <span className="sr-only">{s.label}:</span>
              {f.title}
            </div>
            <p className="mt-1 pl-4 text-stone-700">{f.detail}</p>
            {f.action && <p className="mt-1 pl-4 text-stone-900">→ {f.action}</p>}
          </li>
        );
      })}
    </ul>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const style = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    error: "border-rose-200 bg-rose-50 text-rose-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tone];
  return <div className={`rounded-lg border px-4 py-3 text-sm ${style}`}>{children}</div>;
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[0.85em] text-stone-800">{children}</code>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-stone-200/70 ${className}`} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-72" />
      <Skeleton className="h-96" />
    </div>
  );
}
