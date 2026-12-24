import { openAsBlob } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAccessToken, ReauthRequiredError } from "@/lib/google/auth";
import { uploadThumbnailToYouTube } from "@/lib/google/upload";
import { getChannel } from "@/lib/queries";
import { resolveSafeReadyFolder } from "@/lib/ready-queue";
import { errorMessage } from "@/lib/sync";

const IMAGE_MIMES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

/** Pasang / perbarui custom thumbnail untuk video yang sudah ada di YouTube. */
export async function POST(request: Request) {
  try {
    const channel = await getChannel();
    if (!channel || !channel.refreshToken) {
      return NextResponse.json({ ok: false, error: "Channel belum terhubung.", reauth: true }, { status: 401 });
    }

    const body = (await request.json()) as {
      videoId?: string;
      folderName?: string;
      thumbnailFileName?: string;
    };
    const videoId = String(body.videoId ?? "").trim();
    const folderName = String(body.folderName ?? "").trim();
    const thumbnailFileName = String(body.thumbnailFileName ?? "").trim();

    if (!videoId || !folderName || !thumbnailFileName || thumbnailFileName.includes("/") || thumbnailFileName.includes("\\")) {
      return NextResponse.json({ ok: false, error: "Parameter videoId / file thumbnail tidak lengkap." }, { status: 400 });
    }

    const folderPath = resolveSafeReadyFolder(folderName);
    const thumbPath = path.resolve(folderPath, thumbnailFileName);
    if (path.dirname(thumbPath) !== folderPath) {
      return NextResponse.json({ ok: false, error: "Path thumbnail ditolak." }, { status: 403 });
    }

    await fs.access(thumbPath);
    const mime = IMAGE_MIMES[path.extname(thumbnailFileName).toLowerCase()] ?? "image/png";
    const blob = await openAsBlob(thumbPath, { type: mime });

    const token = await getAccessToken(channel.id);
    const res = await uploadThumbnailToYouTube(token, videoId, blob, mime, { waitForProcessing: true });

    if (!res.processingReady) {
      return NextResponse.json(
        {
          ok: false,
          error: "Video masih selesai diproses (encoding) di server YouTube. Coba klik lagi dalam 30–60 detik.",
        },
        { status: 409 },
      );
    }

    if (res.thumbnailUrl) {
      await db
        .update(schema.videos)
        .set({ thumbnailUrl: `${res.thumbnailUrl}${res.thumbnailUrl.includes("?") ? "&" : "?"}t=${Date.now()}` })
        .where(eq(schema.videos.id, videoId));
    }
    revalidatePath("/", "layout");

    return NextResponse.json({ ok: true, thumbnailUrl: res.thumbnailUrl });
  } catch (error) {
    if (error instanceof ReauthRequiredError) {
      return NextResponse.json({ ok: false, error: error.message, reauth: true }, { status: 401 });
    }
    return NextResponse.json({ ok: false, error: errorMessage(error) }, { status: 400 });
  }
}
