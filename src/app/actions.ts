"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getChannel } from "@/lib/queries";
import { ReauthRequiredError } from "@/lib/google/auth";
import { errorMessage, syncChannel } from "@/lib/sync";
import { isPillarId } from "@/lib/pillars";
import { parseStudioCsv } from "@/lib/studio-csv";

export type ActionState = { ok: boolean; message: string; reauth?: boolean } | null;

export async function syncNowAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const channel = await getChannel();
  if (!channel) return { ok: false, message: "Belum ada channel yang terhubung." };
  try {
    const r = await syncChannel(channel.id, { forceRetention: formData.get("force") === "1" });
    revalidatePath("/", "layout");
    const warn = r.warnings.length ? ` ${r.warnings.length} peringatan (lihat di bawah).` : "";
    return {
      ok: true,
      message: `Sync selesai: ${r.videos} video, ${r.metricRows} metrik, ${r.dailyRows} hari, ${r.retentionFetched} kurva retensi.${warn}`,
    };
  } catch (error) {
    if (error instanceof ReauthRequiredError) return { ok: false, message: error.message, reauth: true };
    const message = errorMessage(error);
    await db.update(schema.channels).set({ lastSyncError: message }).where(eq(schema.channels.id, channel.id));
    return { ok: false, message };
  }
}

export async function updatePillarAction(formData: FormData) {
  const videoId = String(formData.get("videoId") ?? "");
  const pillar = String(formData.get("pillar") ?? "");
  if (!videoId) return;
  await db
    .update(schema.videos)
    .set(
      pillar === "auto"
        ? { pillarSource: "auto" } // tebakan otomatis diisi ulang saat sync berikutnya
        : { pillar: isPillarId(pillar) ? pillar : null, pillarSource: "manual" },
    )
    .where(eq(schema.videos.id, videoId));
  revalidatePath("/", "layout");
}

export async function addNoteAction(formData: FormData) {
  const videoId = String(formData.get("videoId") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!videoId || !body) return;
  await db.insert(schema.videoNotes).values({ videoId, body: body.slice(0, 4000) });
  revalidatePath(`/videos/${videoId}`);
}

export async function deleteNoteAction(formData: FormData) {
  const id = Number(formData.get("id"));
  const videoId = String(formData.get("videoId") ?? "");
  if (!Number.isInteger(id)) return;
  await db
    .delete(schema.videoNotes)
    .where(and(eq(schema.videoNotes.id, id), eq(schema.videoNotes.videoId, videoId)));
  revalidatePath(`/videos/${videoId}`);
}

export async function importStudioCsvAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Pilih file CSV terlebih dulu." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, message: "File terlalu besar (maks 5 MB)." };

  const { rows, columns } = parseStudioCsv(await file.text());
  if (!columns.id) {
    return { ok: false, message: "Kolom ID video (Content/Konten) tidak ditemukan. Gunakan file “Table data.csv”." };
  }
  if (!columns.impressions && !columns.ctr && !columns.stayedToWatch) {
    return {
      ok: false,
      message: "Tidak ada kolom Impressions, CTR, atau Stayed to watch. Tambahkan metrik itu di Advanced mode sebelum export.",
    };
  }
  if (rows.length === 0) return { ok: false, message: "Tidak ada baris video di file ini." };

  const known = await db
    .select({ id: schema.videos.id })
    .from(schema.videos)
    .where(
      inArray(
        schema.videos.id,
        rows.map((r) => r.videoId),
      ),
    );
  const knownIds = new Set(known.map((k) => k.id));
  const matched = rows.filter((r) => knownIds.has(r.videoId));

  if (matched.length > 0) {
    await db
      .insert(schema.studioMetrics)
      .values(matched.map((r) => ({ ...r, sourceFile: file.name, importedAt: new Date() })))
      .onConflictDoUpdate({
        target: schema.studioMetrics.videoId,
        set: {
          // Kolom yang tidak ada di file ini tidak menghapus data dari import sebelumnya.
          impressions: sql`coalesce(excluded.impressions, ${schema.studioMetrics.impressions})`,
          ctrPct: sql`coalesce(excluded.ctr_pct, ${schema.studioMetrics.ctrPct})`,
          stayedToWatchPct: sql`coalesce(excluded.stayed_to_watch_pct, ${schema.studioMetrics.stayedToWatchPct})`,
          sourceFile: sql`excluded.source_file`,
          importedAt: sql`excluded.imported_at`,
        },
      });
  }
  revalidatePath("/", "layout");

  const found = [columns.impressions, columns.ctr, columns.stayedToWatch].filter(Boolean).join(", ");
  const skipped = rows.length - matched.length;
  return {
    ok: matched.length > 0,
    message: `${matched.length} video diperbarui (kolom: ${found}).${skipped ? ` ${skipped} baris dilewati karena videonya belum ada di database — jalankan sync dulu.` : ""}`,
  };
}
