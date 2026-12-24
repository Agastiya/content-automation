import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Notice, PageSkeleton } from "@/components/ui";
import { UploadWorkspace } from "@/components/UploadWorkspace";
import { missingEnv } from "@/lib/config";
import { checkChannelPermissions } from "@/lib/google/auth";
import { checkDatabase, getChannel } from "@/lib/queries";
import { scanReadyQueue } from "@/lib/ready-queue";

export default function UploadPage({ searchParams }: PageProps<"/upload">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <UploadView searchParams={searchParams} />
    </Suspense>
  );
}

async function UploadView({ searchParams }: { searchParams: PageProps<"/upload">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const flashError = typeof sp.error === "string" ? sp.error : null;
  const flashMessage = typeof sp.message === "string" ? sp.message : null;

  if (missingEnv().length > 0 || !(await checkDatabase()).ok) {
    return (
      <Notice tone="info">
        Selesaikan konfigurasi database dan Google OAuth terlebih dulu di{" "}
        <Link href="/" className="font-medium underline">
          halaman utama
        </Link>
        .
      </Notice>
    );
  }

  const channel = await getChannel();
  if (!channel || !channel.refreshToken) {
    return (
      <Notice tone="info">
        Hubungkan channel YouTube kamu terlebih dulu di{" "}
        <Link href="/" className="font-medium underline">
          Dashboard
        </Link>
        .
      </Notice>
    );
  }

  const [existingVideos, perms] = await Promise.all([
    db
      .select()
      .from(schema.videos)
      .where(eq(schema.videos.channelId, channel.id))
      .orderBy(desc(schema.videos.publishedAt)),
    checkChannelPermissions(channel.id),
  ]);

  const queue = await scanReadyQueue(existingVideos);

  return (
    <div className="space-y-5">
      {flashError && <Notice tone="error">{flashError}</Notice>}
      {flashMessage && <Notice tone="success">{flashMessage}</Notice>}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Upload &amp; Jadwalkan ke YouTube</h1>
          <p className="mt-1 text-sm text-stone-600">
            Otomatis membaca antrean paket episode dari folder <code>ready-to-upload</code> lengkap dengan judul,
            deskripsi, tags, jadwal 19.00 WIB, dan komentar pertama untuk channel <strong>{channel.title}</strong>.
          </p>
        </div>
        {perms.canUpload && (
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-800">
            ✓ Izin Upload Aktif
          </span>
        )}
      </div>

      <UploadWorkspace
        queueDir={queue.dir}
        dirExists={queue.dirExists}
        items={queue.items}
        canUpload={perms.canUpload}
        canComment={perms.canComment}
      />
    </div>
  );
}
