import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ImportCsvForm } from "@/components/ImportCsvForm";
import { Card, Code, Notice, PageSkeleton } from "@/components/ui";
import { missingEnv } from "@/lib/config";
import { fmtDateTime, fmtInt, fmtPct } from "@/lib/format";
import { checkDatabase } from "@/lib/queries";

export default function ImportPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ImportView />
    </Suspense>
  );
}

async function ImportView() {
  await connection();

  if (missingEnv().includes("DATABASE_URL") || !(await checkDatabase()).ok) {
    return (
      <Notice tone="info">
        Siapkan koneksi PostgreSQL terlebih dulu di{" "}
        <Link href="/" className="font-medium underline">
          halaman utama
        </Link>
        .
      </Notice>
    );
  }

  const imported = await db
    .select({
      videoId: schema.studioMetrics.videoId,
      title: schema.videos.title,
      impressions: schema.studioMetrics.impressions,
      ctrPct: schema.studioMetrics.ctrPct,
      stayedToWatchPct: schema.studioMetrics.stayedToWatchPct,
      importedAt: schema.studioMetrics.importedAt,
    })
    .from(schema.studioMetrics)
    .innerJoin(schema.videos, eq(schema.studioMetrics.videoId, schema.videos.id))
    .orderBy(desc(schema.studioMetrics.importedAt));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Import CSV YouTube Studio</h1>
        <p className="mt-1 text-sm text-stone-600">
          YouTube Analytics API resmi belum membuka metrik <strong>Impressions</strong>, <strong>CTR</strong>, dan{" "}
          <strong>Stayed to watch (vs. swiped away)</strong>. Kamu bisa melengkapinya lewat export CSV dari YouTube
          Studio (opsional).
        </p>
      </div>

      <Card title="Cara export dari YouTube Studio (1 menit)">
        <ol className="list-decimal space-y-2 pl-5 text-sm text-stone-700">
          <li>
            Buka <strong>YouTube Studio → Analytics → Advanced mode (Mode lanjutan)</strong> di pojok kanan atas.
          </li>
          <li>
            Pada tab <strong>Content (Konten)</strong>, klik tombol <strong>+</strong> di tabel untuk menambahkan kolom{" "}
            <strong>Impressions</strong>, <strong>Impressions click-through rate</strong>, dan/atau{" "}
            <strong>Viewed (vs. swiped away)</strong>.
          </li>
          <li>
            Klik ikon <strong>Export current view (↓)</strong> di kanan atas → pilih{" "}
            <strong>Comma-separated values (.csv)</strong> → ekstrak ZIP-nya.
          </li>
          <li>
            Pilih file <Code>Table data.csv</Code> di form bawah (pastikan kamu sudah klik <strong>Sync sekarang</strong>{" "}
            di Dashboard lebih dulu agar daftar video sudah ada di database).
          </li>
        </ol>
        <div className="mt-5 border-t border-stone-200 pt-4">
          <ImportCsvForm />
        </div>
      </Card>

      <Card title={`Data Studio tersimpan (${imported.length} video)`}>
        {imported.length === 0 ? (
          <p className="text-sm text-stone-500">Belum ada data CSV yang diimpor.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead className="border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr>
                  <th className="py-2 text-left font-medium">Video</th>
                  <th className="py-2 text-right font-medium">Impressions</th>
                  <th className="py-2 text-right font-medium">CTR</th>
                  <th className="py-2 text-right font-medium">Stayed to watch</th>
                  <th className="py-2 text-right font-medium">Diimpor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {imported.map((r) => (
                  <tr key={r.videoId} className="hover:bg-stone-50">
                    <td className="py-2 pr-4">
                      <Link href={`/videos/${r.videoId}`} className="font-medium text-stone-900 hover:underline">
                        {r.title}
                      </Link>
                    </td>
                    <td className="py-2 text-right">{fmtInt(r.impressions)}</td>
                    <td className="py-2 text-right">{fmtPct(r.ctrPct)}</td>
                    <td className="py-2 text-right">{fmtPct(r.stayedToWatchPct)}</td>
                    <td className="py-2 text-right text-xs text-stone-500">{fmtDateTime(r.importedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
