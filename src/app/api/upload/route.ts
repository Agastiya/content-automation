import { openAsBlob } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getAccessToken, ReauthRequiredError } from "@/lib/google/auth";
import {
  postTopLevelComment,
  uploadThumbnailToYouTube,
  uploadVideoToYouTube,
  type UploadVisibility,
} from "@/lib/google/upload";
import { getChannel } from "@/lib/queries";
import { resolveSafeReadyFolder } from "@/lib/ready-queue";
import { errorMessage, upsertUploadedVideo } from "@/lib/sync";

const VALID_VISIBILITIES = new Set<UploadVisibility>(["scheduled", "private", "unlisted", "public"]);

const IMAGE_MIMES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const VIDEO_MIMES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
};

export async function POST(request: Request) {
  try {
    const channel = await getChannel();
    if (!channel || !channel.refreshToken) {
      return NextResponse.json({ ok: false, error: "Channel belum terhubung ke Google.", reauth: true }, { status: 401 });
    }

    const form = await request.formData();
    const mode = String(form.get("mode") ?? "queue");
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "").trim();
    const tagsRaw = String(form.get("tags") ?? "");
    const tags = tagsRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const categoryId = String(form.get("categoryId") ?? "27").trim() || "27";
    const defaultLanguage = String(form.get("defaultLanguage") ?? "id").trim() || "id";
    const defaultAudioLanguage = String(form.get("defaultAudioLanguage") ?? "id").trim() || "id";
    const madeForKids = form.get("madeForKids") === "1";
    const pillar = String(form.get("pillar") ?? "").trim() || null;
    const rawVisibility = String(form.get("visibility") ?? "scheduled") as UploadVisibility;
    const visibility: UploadVisibility = VALID_VISIBILITIES.has(rawVisibility) ? rawVisibility : "private";
    const scheduleWib = String(form.get("scheduleWib") ?? "").trim();
    const containsSyntheticMedia = form.get("containsSyntheticMedia") === "1";
    const wantThumbnail = form.get("uploadThumbnail") === "1";
    const wantComment = form.get("postComment") === "1";
    const firstComment = String(form.get("firstComment") ?? "").trim();

    let publishAtIso: string | undefined;
    if (visibility === "scheduled") {
      if (!scheduleWib) {
        return NextResponse.json(
          { ok: false, error: "Isi tanggal & jam tayang (WIB) untuk mode Terjadwal." },
          { status: 400 },
        );
      }
      // scheduleWib berformat "YYYY-MM-DDTHH:mm" dalam zona waktu WIB (+07:00)
      const withZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduleWib)
        ? `${scheduleWib}:00+07:00`
        : scheduleWib;
      const parsedDate = new Date(withZone);
      if (Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json({ ok: false, error: "Format jadwal tayang tidak valid." }, { status: 400 });
      }
      publishAtIso = parsedDate.toISOString();
    }

    let videoBlob: Blob;
    let videoMime = "video/mp4";
    let thumbBlob: Blob | null = null;
    let thumbMime = "image/png";

    if (mode === "queue") {
      const folderName = String(form.get("folderName") ?? "");
      const videoFileName = String(form.get("videoFileName") ?? "");
      const thumbnailFileName = String(form.get("thumbnailFileName") ?? "");

      if (!folderName || !videoFileName || videoFileName.includes("/") || videoFileName.includes("\\")) {
        return NextResponse.json({ ok: false, error: "File video antrean tidak valid." }, { status: 400 });
      }

      const folderPath = resolveSafeReadyFolder(folderName);
      const videoPath = path.resolve(folderPath, videoFileName);
      if (path.dirname(videoPath) !== folderPath) {
        return NextResponse.json({ ok: false, error: "Path video tidak diizinkan." }, { status: 403 });
      }
      await fs.access(videoPath);
      videoMime = VIDEO_MIMES[path.extname(videoFileName).toLowerCase()] ?? "video/mp4";
      videoBlob = await openAsBlob(videoPath, { type: videoMime });

      if (wantThumbnail && thumbnailFileName && !thumbnailFileName.includes("/") && !thumbnailFileName.includes("\\")) {
        const thumbPath = path.resolve(folderPath, thumbnailFileName);
        if (path.dirname(thumbPath) === folderPath) {
          try {
            await fs.access(thumbPath);
            thumbMime = IMAGE_MIMES[path.extname(thumbnailFileName).toLowerCase()] ?? "image/png";
            thumbBlob = await openAsBlob(thumbPath, { type: thumbMime });
          } catch {
            thumbBlob = null;
          }
        }
      }
    } else {
      const file = form.get("videoFile");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ ok: false, error: "Pilih file video (.mp4) terlebih dulu." }, { status: 400 });
      }
      videoBlob = file;
      videoMime = file.type || "video/mp4";

      const tFile = form.get("thumbnailFile");
      if (wantThumbnail && tFile instanceof File && tFile.size > 0) {
        thumbBlob = tFile;
        thumbMime = tFile.type || "image/png";
      }
    }

    const token = await getAccessToken(channel.id);
    const uploaded = await uploadVideoToYouTube(token, videoBlob, videoMime, {
      title,
      description,
      tags,
      categoryId,
      defaultLanguage,
      defaultAudioLanguage,
      visibility,
      publishAt: publishAtIso,
      madeForKids,
      containsSyntheticMedia,
    });

    const warnings: string[] = [];
    let thumbnailApplied = false;

    if (wantThumbnail && thumbBlob) {
      try {
        const thumbRes = await uploadThumbnailToYouTube(token, uploaded.id, thumbBlob, thumbMime, {
          waitForProcessing: true,
        });
        thumbnailApplied = thumbRes.processingReady;
        if (!thumbRes.processingReady) {
          warnings.push(
            "Encoding video di YouTube memakan waktu > 75 detik. Jika thumbnail Shorts tertimpa frame otomatis, klik tombol 'Pasang Thumbnail ke YouTube' 1 menit lagi.",
          );
        }
      } catch (err) {
        warnings.push(`Thumbnail belum terpasang (${errorMessage(err)}). Video tetap berhasil ter-upload.`);
      }
    }

    let commentPosted = false;
    if (wantComment && firstComment) {
      try {
        await postTopLevelComment(token, uploaded.id, firstComment);
        commentPosted = true;
      } catch (err) {
        warnings.push(
          `Komentar pertama belum bisa diposting otomatis karena video baru/terjadwal (${errorMessage(err)}). Kamu bisa salin komentarnya dari kartu di bawah.`,
        );
      }
    }

    await upsertUploadedVideo(token, channel.id, uploaded.id, {
      title,
      description,
      tags,
      privacyStatus: visibility,
      publishedAt: publishAtIso ? new Date(publishAtIso) : new Date(),
      pillar,
    });

    revalidatePath("/", "layout");

    return NextResponse.json({
      ok: true,
      videoId: uploaded.id,
      watchUrl: `https://www.youtube.com/watch?v=${uploaded.id}`,
      studioUrl: `https://studio.youtube.com/video/${uploaded.id}/edit`,
      thumbnailApplied,
      commentPosted,
      warnings,
    });
  } catch (error) {
    if (error instanceof ReauthRequiredError) {
      return NextResponse.json({ ok: false, error: error.message, reauth: true }, { status: 401 });
    }
    const msg = errorMessage(error);
    const needsScope = msg.includes("Perbarui Izin Google");
    return NextResponse.json({ ok: false, error: msg, reauth: needsScope }, { status: needsScope ? 403 : 400 });
  }
}
