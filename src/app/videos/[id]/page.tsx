import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { addNoteAction, deleteNoteAction, updatePillarAction } from "@/app/actions";
import { RetentionChart, type RetentionChartPoint } from "@/components/charts";
import { Card, FindingList, Kpi, Notice, PageSkeleton } from "@/components/ui";
import { YtImage } from "@/components/YtImage";
import { missingEnv } from "@/lib/config";
import { fmtDate, fmtDateTime, fmtDec, fmtDuration, fmtInt, fmtPct } from "@/lib/format";
import { engagementRate, subsPer1k, videoFindings, watchAt } from "@/lib/insights";
import { PILLARS, pillarLabel } from "@/lib/pillars";
import { checkDatabase, getChannel, getVideoHistory, getVideoNotes, loadChannelAnalysis } from "@/lib/queries";

export default function VideoDetailPage({ params }: PageProps<"/videos/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VideoDetailView params={params} />
    </Suspense>
  );
}

async function VideoDetailView({ params }: { params: PageProps<"/videos/[id]">["params"] }) {
  await connection();
  const { id } = await params;

  if (missingEnv().length > 0 || !(await checkDatabase()).ok) {
    return (
      <Notice tone="info">
        Database belum siap. Kembali ke{" "}
        <Link href="/" className="font-medium underline">
          halaman setup
        </Link>
        .
      </Notice>
    );
  }

  const channel = await getChannel();
  if (!channel) {
    return (
      <Notice tone="info">
        Channel belum terhubung. Kembali ke{" "}
        <Link href="/" className="font-medium underline">
          Dashboard
        </Link>
        .
      </Notice>
    );
  }

  const [a, notes, history] = await Promise.all([
    loadChannelAnalysis(channel.id),
    getVideoNotes(id),
    getVideoHistory(id),
  ]);

  const video = a.videos.find((v) => v.id === id);
  const raw = a.videoById.get(id);
  if (!video || !raw) notFound();

  const points = a.retentionPoints.get(id) ?? [];
  const ret = a.retention.get(id) ?? null;
  const findings = videoFindings(video, a.benchmarks, ret);

  // Rata-rata kurva retensi channel pada format yang sama (sebagai pembanding di grafik).
  const peerCurves = a.videos
    .filter((v) => v.id !== id && v.format === video.format)
    .map((v) => a.retentionPoints.get(v.id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.length >= 5));

  const chartData: RetentionChartPoint[] = [...points]
    .sort((x, y) => x.ratio - y.ratio)
    .map((p) => {
      const peerAvg =
        peerCurves.length >= 2
          ? (peerCurves.reduce((sum, curve) => sum + watchAt(curve, p.ratio), 0) / peerCurves.length) * 100
          : null;
      return {
        pos: Math.round(p.ratio * 100),
        watch: Math.round(p.watch * 1000) / 10,
        rel: p.rel === null ? null : Math.round(p.rel * 1000) / 10,
        avg: peerAvg === null ? null : Math.round(peerAvg * 10) / 10,
      };
    });

  const dropMarkers = (ret?.drops ?? []).map((d) => ({
    pos: Math.round(d.ratio * 100),
    watch: Math.round(watchAt(points, d.ratio) * 1000) / 10,
    second: d.second,
  }));

  const studioMetric = video.format === "short" ? video.stayedToWatchPct : video.ctrPct;
  const studioLabel = video.format === "short" ? "Stayed to watch" : "CTR thumbnail";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-stone-600">
        <Link href="/" className="hover:text-stone-900">
          ← Kembali ke Dashboard
        </Link>
        <div className="flex items-center gap-4">
          <a
            href={`https://www.youtube.com/watch?v=${video.id}`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-stone-900 hover:underline"
          >
            Tonton di YouTube ↗
          </a>
          <a
            href={`https://studio.youtube.com/video/${video.id}/analytics/tab-overview/period-default`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-stone-900 hover:underline"
          >
            Buka di YouTube Studio ↗
          </a>
        </div>
      </div>

      {/* Header Video & Pilar */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-4">
          <YtImage src={video.thumbnailUrl} label={video.title} className="h-20 w-32 rounded-lg" />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{video.title}</h1>
            <p className="mt-1 text-xs text-stone-500">
              Dipublikasikan {fmtDate(video.publishedAt)} · Durasi {fmtDuration(video.durationSeconds)} ·{" "}
              {video.format === "short" ? "Shorts" : "Video panjang"} · Pilar saat ini:{" "}
              <strong>{pillarLabel(video.pillar)}</strong> ({raw.pillarSource === "manual" ? "manual" : "otomatis"})
            </p>
          </div>
        </div>

        <form action={updatePillarAction} className="flex items-center gap-2 text-sm">
          <input type="hidden" name="videoId" value={video.id} />
          <label htmlFor="pillar-select" className="text-xs text-stone-500">
            Pilar:
          </label>
          <select
            id="pillar-select"
            name="pillar"
            defaultValue={raw.pillarSource === "manual" ? (video.pillar ?? "") : "auto"}
            className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
          >
            <option value="auto">Otomatis dari judul/deskripsi</option>
            {PILLARS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="">Tidak masuk pilar mana pun</option>
          </select>
          <button
            type="submit"
            className="rounded-md bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-700"
          >
            Simpan
          </button>
        </form>
      </div>

      {/* KPI Video vs Median Channel */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi
          label="Views (real-time)"
          value={fmtInt(video.views)}
          hint={
            video.analyticsReady && video.views !== video.analyticsViews
              ? `Analytics: ${fmtInt(video.analyticsViews)} · Median: ${fmtInt(a.benchmarks.medianViews)}`
              : `Median channel: ${fmtInt(a.benchmarks.medianViews)}`
          }
        />
        <Kpi
          label="Rata-rata % ditonton"
          value={video.analyticsReady ? fmtPct(video.avgViewPct) : video.views > 0 ? "Diproses YT" : "–"}
          hint={
            video.analyticsReady
              ? `Durasi rata-rata ${fmtDuration(video.avgViewDurationSec)} (median ${fmtPct(a.benchmarks.medianAvgViewPct)})`
              : "Tersedia 48–72 jam setelah video tayang"
          }
        />
        <Kpi
          label={ret ? `Hook (detik ke-${ret.hookSecond})` : "Hook"}
          value={ret ? fmtPct(ret.hookRetention * 100) : "–"}
          hint={ret ? `Tengah: ${fmtPct(ret.midRetention * 100)} · Akhir: ${fmtPct(ret.endRetention * 100)}` : "Belum ada kurva"}
        />
        <Kpi
          label="Subs bersih / 1k views"
          value={video.analyticsReady ? fmtDec(subsPer1k(video)) : "–"}
          hint={`+${fmtInt(video.subsGained)} / −${fmtInt(video.subsLost)} subs · Engage ${fmtPct(engagementRate(video))}`}
        />
        <Kpi
          label={studioLabel}
          value={fmtPct(studioMetric)}
          hint={
            studioMetric === null ? (
              <Link href="/import" className="underline hover:text-stone-800">
                Import CSV Studio untuk mengisi
              </Link>
            ) : (
              "Dari export CSV YouTube Studio"
            )
          }
        />
      </div>

      {/* Kurva Retensi + Diagnosa */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Kurva Retensi Penonton"
          subtitle="Titik oranye menandai segmen dengan penurunan penonton paling tajam setelah fase hook."
        >
          <RetentionChart
            data={chartData}
            durationSeconds={video.durationSeconds}
            hookSecond={ret?.hookSecond}
            drops={dropMarkers}
          />
          {ret && ret.drops.length > 0 && (
            <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700">
              <div className="font-medium text-stone-900">Titik penurunan terbesar (cek naskah/visual di detik ini):</div>
              <ul className="mt-1.5 flex flex-wrap gap-3">
                {ret.drops.map((d) => (
                  <li key={d.ratio} className="rounded bg-white px-2.5 py-1 shadow-xs">
                    <strong>Detik ke-{d.second}</strong> ({Math.round(d.ratio * 100)}% durasi) — turun{" "}
                    <span className="font-medium text-rose-700">−{fmtDec(d.drop * 100)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card
          className="lg:col-span-5"
          title="Diagnosa & Apa yang Harus Diperbaiki"
          subtitle="Dibandingkan terhadap median channel kamu sendiri dan patokan retensi YouTube."
        >
          <FindingList findings={findings} />
        </Card>
      </div>

      {/* Catatan Evaluasi + Riwayat Snapshot */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-7"
          title="Catatan Evaluasi & Perbaikan"
          subtitle="Catat apa yang kurang dari hook/naskah/visual video ini supaya jadi pelajaran di episode berikutnya."
        >
          <form action={addNoteAction} className="space-y-2">
            <input type="hidden" name="videoId" value={video.id} />
            <textarea
              name="body"
              rows={3}
              required
              placeholder="Contoh: Detik 0–3 terlalu lambat masuk konflik; transisi di detik 38 terlalu panjang…"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700"
            >
              Simpan catatan
            </button>
          </form>

          {notes.length > 0 ? (
            <ul className="mt-4 divide-y divide-stone-100">
              {notes.map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div>
                    <p className="whitespace-pre-wrap text-stone-800">{n.body}</p>
                    <p className="mt-1 text-xs text-stone-400">{fmtDateTime(n.createdAt)}</p>
                  </div>
                  <form action={deleteNoteAction}>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="videoId" value={video.id} />
                    <button type="submit" className="text-xs text-stone-400 hover:text-rose-600">
                      Hapus
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-stone-500">Belum ada catatan untuk video ini.</p>
          )}
        </Card>

        <Card
          className="lg:col-span-5"
          title="Riwayat Snapshot Sync"
          subtitle="Setiap hari kamu menekan Sync, snapshot disimpan agar pertumbuhan video tercatat."
        >
          {history.length > 0 ? (
            <table className="tabular w-full text-sm">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr>
                  <th className="py-2 text-left font-medium">Tanggal</th>
                  <th className="py-2 text-right font-medium">Views</th>
                  <th className="py-2 text-right font-medium">% ditonton</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {history.map((h) => (
                  <tr key={h.date}>
                    <td className="py-2 text-stone-700">{h.date}</td>
                    <td className="py-2 text-right font-medium">{fmtInt(h.views)}</td>
                    <td className="py-2 text-right">{fmtPct(h.avgViewPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-stone-500">Belum ada snapshot metrik.</p>
          )}
        </Card>
      </div>
    </div>
  );
}
