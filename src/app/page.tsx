import { Suspense } from "react";
import { DailyViewsChart, GroupBarChart } from "@/components/charts";
import { SetupCard } from "@/components/SetupCard";
import { SyncButton } from "@/components/SyncButton";
import { Card, FindingList, Kpi, Notice, PageSkeleton } from "@/components/ui";
import { VideoTable, type TableVideo } from "@/components/VideoTable";
import { YtImage } from "@/components/YtImage";
import { missingEnv } from "@/lib/config";
import { fmtCompact, fmtDate, fmtDateTime, fmtDec, fmtInt, fmtPct, trafficLabel } from "@/lib/format";
import { engagementRate, subsPer1k } from "@/lib/insights";
import { pillarLabel } from "@/lib/pillars";
import { checkDatabase, getChannel, loadChannelAnalysis } from "@/lib/queries";
import { connection } from "next/server";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardView searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardView({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const flashError = typeof sp.error === "string" ? sp.error : null;
  const flashMessage = typeof sp.message === "string" ? sp.message : null;

  const missing = missingEnv();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || "http://localhost:3000/api/auth/callback";
  const dbStatus = missing.includes("DATABASE_URL") ? null : await checkDatabase();

  if (missing.length > 0 || !dbStatus?.ok) {
    return (
      <div className="space-y-4">
        {flashError && <Notice tone="error">{flashError}</Notice>}
        <SetupCard missing={missing} dbStatus={dbStatus} redirectUri={redirectUri} />
      </div>
    );
  }

  const channel = await getChannel();
  if (!channel || !channel.refreshToken) {
    return (
      <div className="space-y-4">
        {flashError && <Notice tone="error">{flashError}</Notice>}
        <SetupCard missing={missing} dbStatus={dbStatus} redirectUri={redirectUri} />
      </div>
    );
  }

  const a = await loadChannelAnalysis(channel.id);

  const viewsDeltaPct =
    a.totals28.viewsPrev28 > 0
      ? Math.round(((a.totals28.views - a.totals28.viewsPrev28) / a.totals28.viewsPrev28) * 100)
      : null;

  const tableVideos: TableVideo[] = a.videos.map((v) => ({
    id: v.id,
    title: v.title,
    publishedAt: v.publishedAt,
    publishedLabel: fmtDate(v.publishedAt),
    durationSeconds: v.durationSeconds,
    format: v.format,
    pillar: v.pillar,
    views: v.views,
    analyticsViews: v.analyticsViews,
    analyticsReady: v.analyticsReady,
    avgViewPct: v.avgViewPct,
    avgViewDurationSec: v.avgViewDurationSec,
    subsPer1k: subsPer1k(v),
    engagement: engagementRate(v),
    hook: a.retention.get(v.id)?.hookRetention ?? null,
    stayedToWatchPct: v.stayedToWatchPct,
    ctrPct: v.ctrPct,
    thumbnailUrl: v.thumbnailUrl,
    privacyStatus: v.privacyStatus,
    badCount: v.badCount,
    warnCount: v.warnCount,
  }));

  const dailyChart = a.daily.map((d) => ({
    date: d.date,
    views: d.views,
    subsNet: d.subsGained - d.subsLost,
  }));

  const pillarChart = a.pillarStats.map((p) => ({
    label: pillarLabel(p.key),
    medianViews: p.medianViews,
    medianAvgViewPct: p.medianAvgViewPct,
  }));

  const durationChart = a.durationStats.map((d) => ({
    label: d.key,
    medianViews: d.medianViews,
    medianAvgViewPct: d.medianAvgViewPct,
  }));

  const totalTrafficViews = (channel.trafficSources ?? []).reduce((s, t) => s + t.views, 0) || 1;

  return (
    <div className="space-y-6">
      {flashError && <Notice tone="error">{flashError}</Notice>}
      {flashMessage && <Notice tone="success">{flashMessage}</Notice>}

      {/* Header Channel */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-4">
          <YtImage src={channel.thumbnailUrl} label={channel.title} variant="avatar" className="size-14 rounded-full" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">{channel.title}</h1>
              {channel.customUrl && <span className="text-sm text-stone-500">{channel.customUrl}</span>}
            </div>
            <p className="mt-0.5 text-xs text-stone-500">
              {fmtInt(channel.subscriberCount)} subscriber · {fmtInt(a.videos.length)} video tersimpan · Sync terakhir:{" "}
              {fmtDateTime(channel.lastSyncedAt)} ·{" "}
              <a href="/api/auth/google" className="underline hover:text-stone-800">
                Ganti / hubungkan ulang akun
              </a>
            </p>
          </div>
        </div>
        <SyncButton />
      </div>

      {channel.lastSyncError && (
        <Notice tone="info">
          <strong>Catatan sync terakhir:</strong> {channel.lastSyncError}
        </Notice>
      )}

      {/* KPI Utama */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi
          label="Views (28 hari)"
          value={fmtCompact(a.totals28.views)}
          hint={
            viewsDeltaPct === null
              ? a.totals28.recentPendingViews > 0
                ? `Termasuk +${fmtInt(a.totals28.recentPendingViews)} views 48–72 jam terakhir`
                : `${fmtInt(a.totals28.views)} views`
              : `${viewsDeltaPct >= 0 ? "+" : ""}${viewsDeltaPct}% vs 28 hari sebelumnya`
          }
        />
        <Kpi
          label="Watch time (28 hari)"
          value={`${fmtDec(a.totals28.watchMinutes / 60)} jam`}
          hint={`${fmtInt(a.totals28.watchMinutes)} menit ditonton`}
        />
        <Kpi
          label="Subs bersih (28 hari)"
          value={`${a.totals28.subsNet >= 0 ? "+" : ""}${fmtInt(a.totals28.subsNet)}`}
          hint="Gained dikurangi lost"
        />
        <Kpi
          label="Median % ditonton"
          value={a.benchmarks.analyticsCount > 0 ? fmtPct(a.benchmarks.medianAvgViewPct) : "–"}
          hint={`Dari ${a.benchmarks.analyticsCount} video yang retensinya sudah terproses`}
        />
        <Kpi
          label="Median subs / 1k views"
          value={fmtDec(a.benchmarks.medianSubsPer1k)}
          hint={`Median views/video: ${fmtInt(a.benchmarks.medianViews)}`}
        />
      </div>

      {/* Diagnosa Channel + Tren Harian */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-5"
          title="Evaluasi & Kekurangan Channel"
          subtitle="Temuan otomatis dari pola retensi, konsistensi upload, dan perbandingan antar pilar."
        >
          <FindingList findings={a.findings} empty="Belum ada cukup data untuk evaluasi channel." />
        </Card>

        <Card
          className="lg:col-span-7"
          title="Tren Views Harian (90 hari terakhir)"
          subtitle="Data YouTube Analytics biasanya memiliki jeda 2–3 hari untuk angka terbaru."
        >
          <DailyViewsChart data={dailyChart} />
        </Card>
      </div>

      {/* Perbandingan Pilar, Durasi, dan Sumber Traffic */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Performa per Pilar Konten" subtitle="Median views (merah) & median % ditonton (merah muda).">
          <GroupBarChart data={pillarChart} />
        </Card>

        <Card title="Performa per Durasi Video" subtitle="Cari titik durasi dengan retensi paling tinggi.">
          <GroupBarChart data={durationChart} />
        </Card>

        <Card title="Sumber Traffic (28 hari)" subtitle="Dari mana penonton menemukan channel kamu.">
          {channel.trafficSources && channel.trafficSources.length > 0 ? (
            <ul className="space-y-2.5 text-sm">
              {channel.trafficSources.slice(0, 7).map((t) => {
                const share = (t.views / totalTrafficViews) * 100;
                return (
                  <li key={t.source}>
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-stone-700">{trafficLabel(t.source)}</span>
                      <span className="tabular shrink-0 text-stone-500">
                        {fmtInt(t.views)} ({fmtPct(share)})
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-100">
                      <div className="h-full rounded-full bg-rose-500" style={{ width: `${Math.min(100, share)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-stone-500">Belum ada data sumber traffic.</p>
          )}
        </Card>
      </div>

      {/* Tabel Scorecard Semua Video */}
      <Card
        title="Scorecard Video"
        subtitle="Klik judul video untuk melihat kurva retensi detik demi detik, titik penonton kabur, dan catatan perbaikan."
      >
        <VideoTable videos={tableVideos} medianAvgViewPct={a.benchmarks.medianAvgViewPct} />
      </Card>
    </div>
  );
}
