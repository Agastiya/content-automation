import { GoogleApiError } from "@/lib/google/api";

export type UploadVisibility = "scheduled" | "private" | "unlisted" | "public";

export type YouTubeUploadMetadata = {
  title: string;
  description: string;
  tags: string[];
  categoryId?: string;
  defaultLanguage?: string;
  defaultAudioLanguage?: string;
  visibility: UploadVisibility;
  /** ISO-8601 timestamp (wajib saat visibility === "scheduled"). */
  publishAt?: string;
  madeForKids?: boolean;
  containsSyntheticMedia?: boolean;
};

export type UploadedVideoResponse = {
  id: string;
  snippet?: { title?: string; publishedAt?: string };
  status?: { privacyStatus?: string; publishAt?: string; uploadStatus?: string };
};

export const YOUTUBE_CATEGORIES = [
  { id: "27", label: "Education (Edukasi)" },
  { id: "28", label: "Science & Technology (Sains & Teknologi)" },
  { id: "24", label: "Entertainment (Hiburan)" },
  { id: "22", label: "People & Blogs" },
] as const;

/**
 * YouTube Data API v3 menolak karakter `<` dan `>` mentah di title/description dengan error 400.
 * Ganti dengan karakter kutip sudut unicode yang aman dibaca manusia.
 */
export function sanitizeYouTubeText(text: string): string {
  return text.replace(/</g, "‹").replace(/>/g, "›");
}

/** Batasi total karakter gabungan tags <= 480 karakter agar tidak ditolak YouTube (limit resmi 500). */
export function normalizeYouTubeTags(rawTags: string[]): string[] {
  const result: string[] = [];
  let totalLen = 0;
  for (const raw of rawTags) {
    const cleaned = sanitizeYouTubeText(raw.trim().replace(/^#/, ""));
    if (!cleaned) continue;
    if (result.some((t) => t.toLowerCase() === cleaned.toLowerCase())) continue;
    // YouTube menghitung kutip tambahan untuk tag yang mengandung spasi.
    const cost = cleaned.includes(" ") ? cleaned.length + 2 : cleaned.length;
    if (totalLen + cost + (result.length > 0 ? 1 : 0) > 480) break;
    result.push(cleaned);
    totalLen += cost + (result.length > 0 ? 1 : 0);
  }
  return result;
}

async function parseGoogleError(res: Response): Promise<GoogleApiError> {
  let message = `${res.status} ${res.statusText}`;
  let reason: string | undefined;
  try {
    const body = (await res.json()) as {
      error?: { message?: string; errors?: { reason?: string; message?: string }[] };
    };
    message = body.error?.message ?? body.error?.errors?.[0]?.message ?? message;
    reason = body.error?.errors?.[0]?.reason;
  } catch {
    // bukan JSON
  }
  return new GoogleApiError(res.status, message, reason);
}

/**
 * Upload video memakai YouTube Data API v3 Resumable Upload protocol (1.600 quota units).
 * Menerima Blob/File sehingga file dari disk (`fs.openAsBlob`) maupun FormData tidak memakan RAM penuh.
 */
export async function uploadVideoToYouTube(
  token: string,
  videoBlob: Blob,
  mimeType: string,
  meta: YouTubeUploadMetadata,
): Promise<UploadedVideoResponse> {
  const title = sanitizeYouTubeText(meta.title.trim()).slice(0, 100);
  if (!title) throw new Error("Judul video wajib diisi.");
  if (videoBlob.size <= 0) throw new Error("File video kosong.");

  const description = sanitizeYouTubeText(meta.description.trim()).slice(0, 4950);
  const tags = normalizeYouTubeTags(meta.tags);

  let privacyStatus: "private" | "unlisted" | "public" =
    meta.visibility === "scheduled" ? "private" : meta.visibility;
  let publishAt: string | undefined;

  if (meta.visibility === "scheduled") {
    if (!meta.publishAt) throw new Error("Tanggal & jam tayang wajib diisi untuk mode Terjadwal (Scheduled).");
    const scheduledDate = new Date(meta.publishAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      throw new Error("Format tanggal jadwal tayang tidak valid.");
    }
    if (scheduledDate.getTime() <= Date.now() + 2 * 60_000) {
      throw new Error("Jadwal tayang harus minimal beberapa menit di masa depan.");
    }
    privacyStatus = "private";
    publishAt = scheduledDate.toISOString();
  }

  const initUrl = new URL("https://www.googleapis.com/upload/youtube/v3/videos");
  initUrl.searchParams.set("uploadType", "resumable");
  initUrl.searchParams.set("part", "snippet,status");

  const initBody = {
    snippet: {
      title,
      description,
      tags: tags.length > 0 ? tags : undefined,
      categoryId: meta.categoryId || "27",
      defaultLanguage: meta.defaultLanguage || "id",
      defaultAudioLanguage: meta.defaultAudioLanguage || "id",
    },
    status: {
      privacyStatus,
      publishAt,
      selfDeclaredMadeForKids: Boolean(meta.madeForKids ?? false),
      containsSyntheticMedia: Boolean(meta.containsSyntheticMedia ?? false),
    },
  };

  // 1. Inisiasi sesi resumable upload
  const initRes = await fetch(initUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(videoBlob.size),
      "X-Upload-Content-Type": mimeType || "video/mp4",
    },
    body: JSON.stringify(initBody),
  });

  if (!initRes.ok) {
    throw await parseGoogleError(initRes);
  }

  const uploadLocation = initRes.headers.get("location");
  if (!uploadLocation) {
    throw new Error("YouTube tidak mengembalikan URL sesi resumable upload.");
  }

  // 2. Kirim stream byte video ke sesi Location
  const putRes = await fetch(uploadLocation, {
    method: "PUT",
    headers: {
      "Content-Length": String(videoBlob.size),
      "Content-Type": mimeType || "video/mp4",
    },
    body: videoBlob,
  });

  if (!putRes.ok) {
    throw await parseGoogleError(putRes);
  }

  return (await putRes.json()) as UploadedVideoResponse;
}

export type ProcessingWaitResult = {
  ready: boolean;
  status: string;
};

/**
 * YouTube Shorts WAJIB selesai encoding (`processingDetails.processingStatus === "succeeded"`)
 * sebelum `thumbnails.set` dipanggil — kalau dipanggil saat masih "processing", backend YouTube
 * akan menimpa thumbnail custom dengan frame otomatis begitu encoding selesai.
 */
export async function waitForVideoProcessing(
  token: string,
  videoId: string,
  timeoutMs = 75_000,
): Promise<ProcessingWaitResult> {
  const deadline = Date.now() + timeoutMs;
  let lastStatus = "processing";

  while (Date.now() < deadline) {
    const url = new URL("https://www.googleapis.com/youtube/v3/videos");
    url.searchParams.set("part", "processingDetails");
    url.searchParams.set("id", videoId);

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    });

    if (res.ok) {
      const data = (await res.json()) as {
        items?: { processingDetails?: { processingStatus?: string } }[];
      };
      const st = data.items?.[0]?.processingDetails?.processingStatus;
      if (st) lastStatus = st;
      if (st === "succeeded") return { ready: true, status: st };
      if (st === "failed" || st === "terminated") return { ready: false, status: st };
    }

    await new Promise((r) => setTimeout(r, 4_000));
  }

  return { ready: false, status: lastStatus };
}

/** Upload custom thumbnail (maks 2 MB di YouTube API, 50 quota units). */
export async function uploadThumbnailToYouTube(
  token: string,
  videoId: string,
  thumbBlob: Blob,
  mimeType: string,
  opts: { waitForProcessing?: boolean } = {},
): Promise<{ thumbnailUrl: string | null; processingReady: boolean }> {
  if (thumbBlob.size > 2 * 1024 * 1024) {
    throw new Error(`Ukuran thumbnail (${(thumbBlob.size / 1024 / 1024).toFixed(1)} MB) melebihi batas 2 MB YouTube API.`);
  }

  let processingReady = true;
  if (opts.waitForProcessing !== false) {
    const proc = await waitForVideoProcessing(token, videoId);
    processingReady = proc.ready;
  }

  const bytes = new Uint8Array(await thumbBlob.arrayBuffer());
  const url = new URL("https://www.googleapis.com/upload/youtube/v3/thumbnails/set");
  url.searchParams.set("videoId", videoId);
  url.searchParams.set("uploadType", "media");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": mimeType || "image/png",
      "Content-Length": String(bytes.byteLength),
    },
    body: bytes,
  });

  if (!res.ok) {
    throw await parseGoogleError(res);
  }

  const data = (await res.json()) as {
    items?: { medium?: { url?: string }; high?: { url?: string }; default?: { url?: string } }[];
  };
  const item = data.items?.[0];
  const thumbnailUrl = item?.medium?.url ?? item?.high?.url ?? item?.default?.url ?? null;
  return { thumbnailUrl, processingReady };
}

/** Posting komentar tingkat atas pada video (50 quota units, butuh scope youtube.force-ssl). */
export async function postTopLevelComment(token: string, videoId: string, commentText: string): Promise<string> {
  const cleaned = commentText.trim();
  if (!cleaned) throw new Error("Isi komentar kosong.");

  const url = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
  url.searchParams.set("part", "snippet");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      snippet: {
        videoId,
        topLevelComment: {
          snippet: { textOriginal: cleaned },
        },
      },
    }),
  });

  if (!res.ok) {
    throw await parseGoogleError(res);
  }
  const data = (await res.json()) as { id?: string };
  return data.id ?? "";
}
