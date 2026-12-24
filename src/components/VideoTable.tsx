"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { YtImage } from "@/components/YtImage";
import { PILLARS, pillarLabel } from "@/lib/pillars";

export type TableVideo = {
  id: string;
  title: string;
  publishedAt: string;
  publishedLabel: string;
  durationSeconds: number;
  format: "short" | "long";
  pillar: string | null;
  views: number;
  analyticsViews: number;
  analyticsReady: boolean;
  avgViewPct: number;
  avgViewDurationSec: number;
  subsPer1k: number;
  engagement: number;
  hook: number | null;
  stayedToWatchPct: number | null;
  ctrPct: number | null;
  thumbnailUrl: string | null;
  privacyStatus: string | null;
  badCount: number;
  warnCount: number;
};

type SortKey =
  | "publishedAt"
  | "views"
  | "avgViewPct"
  | "avgViewDurationSec"
  | "hook"
  | "subsPer1k"
  | "engagement"
  | "durationSeconds";

const nf = new Intl.NumberFormat("id-ID");
const dec = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const dur = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

export function VideoTable({ videos, medianAvgViewPct }: { videos: TableVideo[]; medianAvgViewPct: number }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "publishedAt", dir: -1 });
  const [format, setFormat] = useState<"all" | "short" | "long">("all");
  const [pillar, setPillar] = useState("all");
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos
      .filter((v) => format === "all" || v.format === format)
      .filter((v) => pillar === "all" || (pillar === "none" ? !v.pillar : v.pillar === pillar))
      .filter((v) => !q || v.title.toLowerCase().includes(q))
      .sort((a, b) => {
        const av = a[sort.key] ?? -Infinity;
        const bv = b[sort.key] ?? -Infinity;
        return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir;
      });
  }, [videos, format, pillar, query, sort]);

  const header = (key: SortKey, label: string, align: "left" | "right" = "right") => (
    <th className={`px-3 py-2 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : -1 }))}
        className="inline-flex items-center gap-1 hover:text-stone-900"
      >
        {label}
        {sort.key === key && <span aria-hidden>{sort.dir === -1 ? "↓" : "↑"}</span>}
      </button>
    </th>
  );

  const select = "rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari judul…"
          className={`${select} w-56`}
        />
        <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)} className={select}>
          <option value="all">Semua format</option>
          <option value="short">Shorts</option>
          <option value="long">Video panjang</option>
        </select>
        <select value={pillar} onChange={(e) => setPillar(e.target.value)} className={select}>
          <option value="all">Semua pilar</option>
          {PILLARS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          <option value="none">Belum ditentukan</option>
        </select>
        <span className="ml-auto text-xs text-stone-500">{rows.length} video</span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-stone-200">
        <table className="tabular w-full min-w-[960px] text-sm">
          <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
            <tr>
              {header("publishedAt", "Video", "left")}
              <th className="px-3 py-2 text-left font-medium">Pilar</th>
              {header("durationSeconds", "Durasi")}
              {header("views", "Views")}
              {header("avgViewPct", "% ditonton")}
              {header("avgViewDurationSec", "Rata² durasi")}
              {header("hook", "Hook")}
              {header("subsPer1k", "Subs/1k")}
              {header("engagement", "Engage")}
              <th className="px-3 py-2 text-right font-medium" title="Stayed to watch (Shorts) atau CTR (video panjang) dari CSV Studio">
                Stayed/CTR
              </th>
              <th className="px-3 py-2 text-right font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {rows.map((v) => {
              const pctTone =
                medianAvgViewPct > 0 && v.analyticsReady
                  ? v.avgViewPct >= medianAvgViewPct * 1.15
                    ? "text-emerald-700"
                    : v.avgViewPct <= medianAvgViewPct * 0.85
                      ? "text-rose-700"
                      : ""
                  : "";
              const studio = v.format === "short" ? v.stayedToWatchPct : v.ctrPct;
              const viewsTooltip =
                v.analyticsReady && v.views !== v.analyticsViews
                  ? `Real-time (Data API): ${nf.format(v.views)} · Laporan Analytics (jeda 2–3 hari): ${nf.format(v.analyticsViews)}`
                  : undefined;
              return (
                <tr key={v.id} className="hover:bg-stone-50">
                  <td className="px-3 py-2">
                    <Link href={`/videos/${v.id}`} className="flex items-center gap-3">
                      <YtImage src={v.thumbnailUrl} label={v.title} className="h-10 w-16 rounded" />
                      <div className="min-w-0">
                        <div className="line-clamp-1 max-w-xs font-medium text-stone-900 hover:underline">{v.title}</div>
                        <div className="text-xs text-stone-500">
                          {v.publishedLabel} · {v.format === "short" ? "Shorts" : "Panjang"}
                          {v.privacyStatus && v.privacyStatus !== "public" && ` · ${v.privacyStatus}`}
                        </div>
                      </div>
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-xs text-stone-600">{pillarLabel(v.pillar)}</td>
                  <td className="px-3 py-2 text-right">{dur(v.durationSeconds)}</td>
                  <td className="px-3 py-2 text-right font-medium" title={viewsTooltip}>
                    {nf.format(v.views)}
                  </td>
                  <td className={`px-3 py-2 text-right ${pctTone}`}>
                    {v.analyticsReady ? (
                      `${dec.format(v.avgViewPct)}%`
                    ) : v.views > 0 ? (
                      <span
                        className="text-xs text-stone-400"
                        title="YouTube Analytics API memproses data retensi 48–72 jam setelah publikasi"
                      >
                        Diproses
                      </span>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">{v.analyticsReady ? dur(v.avgViewDurationSec) : "–"}</td>
                  <td className="px-3 py-2 text-right">{v.hook === null ? "–" : `${Math.round(v.hook * 100)}%`}</td>
                  <td className="px-3 py-2 text-right">{v.analyticsReady ? dec.format(v.subsPer1k) : "–"}</td>
                  <td className="px-3 py-2 text-right">{v.views > 0 ? `${dec.format(v.engagement)}%` : "–"}</td>
                  <td className="px-3 py-2 text-right">{studio === null ? "–" : `${dec.format(studio)}%`}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-1">
                      {v.badCount > 0 && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                          {v.badCount} perbaiki
                        </span>
                      )}
                      {v.warnCount > 0 && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
                          {v.warnCount} cek
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-3 py-8 text-center text-stone-500">
                  Tidak ada video yang cocok dengan filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
