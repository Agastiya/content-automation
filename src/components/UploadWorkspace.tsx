"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { UploadVisibility } from "@/lib/google/upload";
import { PILLARS, pillarLabel } from "@/lib/pillars";
import type { ReadyQueueItem } from "@/lib/ready-queue";

const CATEGORIES = [
  { id: "27", label: "Education (Edukasi)" },
  { id: "28", label: "Science & Technology (Sains & Teknologi)" },
  { id: "24", label: "Entertainment (Hiburan)" },
  { id: "22", label: "People & Blogs" },
] as const;

type UploadResult = {
  ok: boolean;
  videoId?: string;
  watchUrl?: string;
  studioUrl?: string;
  thumbnailApplied?: boolean;
  commentPosted?: boolean;
  warnings?: string[];
  error?: string;
  reauth?: boolean;
};

function defaultTomorrow19Wib(): string {
  const tomorrow = new Date(Date.now() + 86_400_000 + 7 * 3_600_000);
  return `${tomorrow.toISOString().slice(0, 10)}T19:00`;
}

function isPastWib(scheduleWib: string): boolean {
  if (!scheduleWib) return false;
  const d = new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduleWib) ? `${scheduleWib}:00+07:00` : scheduleWib);
  return !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() + 2 * 60_000;
}

export function UploadWorkspace({
  queueDir,
  dirExists,
  items,
  canUpload,
  canComment,
}: {
  queueDir: string;
  dirExists: boolean;
  items: ReadyQueueItem[];
  canUpload: boolean;
  canComment: boolean;
}) {
  const [tab, setTab] = useState<"queue" | "manual">(dirExists && items.length > 0 ? "queue" : "manual");
  const [filter, setFilter] = useState<"pending" | "all" | "uploaded">("pending");

  const pendingCount = useMemo(() => items.filter((i) => !i.matchedVideo).length, [items]);
  const uploadedCount = items.length - pendingCount;
  const jsonCount = useMemo(() => items.filter((i) => i.packageFormat === "json").length, [items]);

  const filteredItems = useMemo(() => {
    if (filter === "pending") return items.filter((i) => !i.matchedVideo);
    if (filter === "uploaded") return items.filter((i) => Boolean(i.matchedVideo));
    return items;
  }, [items, filter]);

  const [selectedFolder, setSelectedFolder] = useState<string | null>(() => {
    // Utamakan episode JSON yang belum ter-upload atau episode belum ter-upload paling dekat
    const firstJsonPending = items.find((i) => !i.matchedVideo && i.packageFormat === "json");
    const firstPending = items.find((i) => !i.matchedVideo);
    return (firstJsonPending ?? firstPending ?? items[0])?.folderName ?? null;
  });

  const activeItem = useMemo(
    () => filteredItems.find((i) => i.folderName === selectedFolder) ?? filteredItems[0] ?? null,
    [filteredItems, selectedFolder],
  );

  return (
    <div className="space-y-6">
      {!canUpload && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-950">
          <div>
            <div className="font-semibold">Izin Upload YouTube Belum Aktif di Sesi Lama</div>
            <p className="mt-0.5 text-amber-900">
              Saat pertama login kemarin, aplikasi hanya meminta izin baca analitik. Klik tombol di kanan satu kali untuk
              menyetujui izin <strong>Upload Video &amp; Komentar</strong>.
            </p>
          </div>
          <a
            href="/api/auth/google?next=/upload"
            className="shrink-0 rounded-lg bg-rose-600 px-4 py-2.5 font-medium text-white hover:bg-rose-700"
          >
            Perbarui Izin Google
          </a>
        </div>
      )}

      {/* Switcher Tab */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("queue")}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              tab === "queue"
                ? "bg-stone-900 text-white"
                : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            Antrean ready-to-upload ({pendingCount} siap · {jsonCount} JSON)
          </button>
          <button
            type="button"
            onClick={() => setTab("manual")}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              tab === "manual"
                ? "bg-stone-900 text-white"
                : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            Upload File Manual
          </button>
        </div>
        <p className="text-xs text-stone-500">
          Kuota gratis YouTube API: maks ~5 upload video/hari (1.600 unit per upload).
        </p>
      </div>

      {tab === "queue" ? (
        !dirExists ? (
          <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-600">
            Folder antrean <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">{queueDir}</code> tidak
            ditemukan. Sesuaikan{" "}
            <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">READY_TO_UPLOAD_DIR</code> di{" "}
            <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs">.env.local</code> atau gunakan tab{" "}
            <strong>Upload File Manual</strong>.
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Daftar Folder Antrean */}
            <div className="space-y-3 lg:col-span-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-lg border border-stone-200 bg-white p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setFilter("pending")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      filter === "pending" ? "bg-stone-900 text-white" : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Belum ({pendingCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter("uploaded")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      filter === "uploaded" ? "bg-stone-900 text-white" : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Sudah ({uploadedCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      filter === "all" ? "bg-stone-900 text-white" : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    Semua ({items.length})
                  </button>
                </div>
              </div>

              <div className="max-h-[760px] space-y-2 overflow-y-auto pr-1">
                {filteredItems.map((item) => {
                  const selected = activeItem?.folderName === item.folderName;
                  return (
                    <button
                      key={item.folderName}
                      type="button"
                      onClick={() => setSelectedFolder(item.folderName)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-rose-500 bg-rose-50/50 shadow-xs"
                          : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-mono text-stone-500">
                          {item.parsed.scheduleDay ? `${item.parsed.scheduleDay}, ` : ""}
                          {item.folderDate ?? "Tanpa tanggal"}
                          <span
                            className={`rounded px-1.5 py-0.2 text-[10px] font-sans font-semibold uppercase ${
                              item.packageFormat === "json"
                                ? "bg-violet-100 text-violet-800"
                                : "bg-stone-100 text-stone-600"
                            }`}
                          >
                            {item.packageFormat}
                          </span>
                        </span>
                        {item.parseError ? (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800">
                            JSON error
                          </span>
                        ) : item.matchedVideo ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">
                            {item.matchedVideo.privacyStatus === "scheduled" ? "Terjadwal YT" : "Sudah di YT"}
                          </span>
                        ) : item.videoFileName ? (
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800">
                            Siap upload
                          </span>
                        ) : (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800">
                            Tanpa MP4
                          </span>
                        )}
                      </div>
                      <div className="mt-1 line-clamp-2 text-sm font-medium text-stone-900">{item.parsed.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
                        <span>{pillarLabel(item.parsed.pillar)}</span>
                        {item.parsed.durationSeconds !== null && <span>· {item.parsed.durationSeconds} dtk</span>}
                        {item.videoSizeMb !== null && <span>· {item.videoSizeMb} MB</span>}
                      </div>
                    </button>
                  );
                })}
                {filteredItems.length === 0 && (
                  <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
                    Tidak ada episode pada filter ini.
                  </div>
                )}
              </div>
              <p className="truncate text-[11px] text-stone-400" title={queueDir}>
                Sumber: {queueDir}
              </p>
            </div>

            {/* Panel Form Episode Terpilih */}
            <div className="space-y-5 lg:col-span-8">
              {activeItem ? (
                <QueueEpisodeForm
                  key={activeItem.folderName}
                  item={activeItem}
                  canUpload={canUpload}
                  canComment={canComment}
                />
              ) : (
                <div className="grid h-64 place-items-center rounded-xl border border-dashed border-stone-300 bg-white text-sm text-stone-500">
                  Pilih salah satu folder episode di sebelah kiri.
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        <ManualUploadForm canUpload={canUpload} canComment={canComment} />
      )}
    </div>
  );
}

function QueueEpisodeForm({
  item,
  canUpload,
  canComment,
}: {
  item: ReadyQueueItem;
  canUpload: boolean;
  canComment: boolean;
}) {
  const router = useRouter();
  const initialSchedule = item.defaultScheduleWib ?? defaultTomorrow19Wib();
  const scheduleAlreadyPast = isPastWib(initialSchedule);

  const allTitleCandidates = useMemo(
    () => [item.parsed.title, ...item.parsed.altTitles.filter((t) => t !== item.parsed.title)],
    [item.parsed.title, item.parsed.altTitles],
  );

  const [title, setTitle] = useState(item.parsed.title);
  const [description, setDescription] = useState(item.parsed.description);
  const [tags, setTags] = useState(item.parsed.tags.join(", "));
  const [pillar, setPillar] = useState<string>(item.parsed.pillar ?? "");
  const [categoryId, setCategoryId] = useState(item.parsed.categoryId || "27");
  const [visibility, setVisibility] = useState<UploadVisibility>(scheduleAlreadyPast ? "private" : "scheduled");
  const [scheduleWib, setScheduleWib] = useState(scheduleAlreadyPast ? defaultTomorrow19Wib() : initialSchedule);
  const [uploadThumbnail, setUploadThumbnail] = useState(Boolean(item.thumbnailFileName));
  const [postComment, setPostComment] = useState(Boolean(item.parsed.pinnedComment) && canComment);
  const [firstComment, setFirstComment] = useState(item.parsed.pinnedComment ?? "");
  const [containsSyntheticMedia, setContainsSyntheticMedia] = useState(item.parsed.containsSyntheticMedia);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [commentStatus, setCommentStatus] = useState<string | null>(null);
  const [thumbStatus, setThumbStatus] = useState<string | null>(null);
  const [thumbBusy, setThumbBusy] = useState(false);

  const thumbPreviewUrl = item.thumbnailFileName
    ? `/api/ready-asset?folder=${encodeURIComponent(item.folderName)}&file=${encodeURIComponent(item.thumbnailFileName)}`
    : null;

  async function copyText(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField((prev) => (prev === key ? null : prev)), 2000);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!item.videoFileName) return;
    setUploading(true);
    setResult(null);
    setProgressText(
      uploadThumbnail && item.thumbnailFileName
        ? `Mengunggah ${item.videoFileName} & menunggu encoding YouTube selesai agar thumbnail terpasang (~15–45 dtk)…`
        : `Mengunggah ${item.videoFileName} (${item.videoSizeMb ?? "?"} MB) ke YouTube…`,
    );

    const fd = new FormData();
    fd.set("mode", "queue");
    fd.set("folderName", item.folderName);
    fd.set("videoFileName", item.videoFileName);
    if (item.thumbnailFileName) fd.set("thumbnailFileName", item.thumbnailFileName);
    fd.set("title", title);
    fd.set("description", description);
    fd.set("tags", tags);
    fd.set("pillar", pillar);
    fd.set("categoryId", categoryId);
    fd.set("defaultLanguage", item.parsed.defaultLanguage);
    fd.set("defaultAudioLanguage", item.parsed.defaultAudioLanguage);
    if (item.parsed.madeForKids) fd.set("madeForKids", "1");
    fd.set("visibility", visibility);
    fd.set("scheduleWib", scheduleWib);
    if (uploadThumbnail) fd.set("uploadThumbnail", "1");
    if (postComment && firstComment.trim()) {
      fd.set("postComment", "1");
      fd.set("firstComment", firstComment);
    }
    if (containsSyntheticMedia) fd.set("containsSyntheticMedia", "1");

    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as UploadResult;
      setResult(data);
      if (data.ok) router.refresh();
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setUploading(false);
      setProgressText("");
    }
  }

  async function handlePostCommentToExisting(videoId: string) {
    if (!firstComment.trim()) return;
    setCommentStatus("Memposting komentar…");
    try {
      const res = await fetch("/api/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId, comment: firstComment }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      setCommentStatus(
        data.ok
          ? "Komentar berhasil diposting! Tinggal klik Pin di YouTube Studio."
          : `Gagal: ${data.error ?? "tidak diketahui"}`,
      );
    } catch (err) {
      setCommentStatus(`Gagal: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const blockedByMatch = Boolean(item.matchedVideo) && !allowDuplicate;
  const hasDistinctShortDesc =
    Boolean(item.parsed.shortDescription) && item.parsed.shortDescription !== item.parsed.description;

  return (
    <div className="space-y-5">
      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
        {/* Header File & Preview */}
        <div className="flex flex-wrap items-start gap-4 border-b border-stone-100 pb-4">
          {thumbPreviewUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbPreviewUrl}
              alt=""
              className="h-28 w-18 shrink-0 rounded-lg border border-stone-200 object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span className="font-mono">{item.folderName}</span>
              {item.packageFileName && (
                <span
                  className={`rounded px-2 py-0.5 font-medium ${
                    item.packageFormat === "json" ? "bg-violet-100 text-violet-800" : "bg-stone-100 text-stone-700"
                  }`}
                >
                  {item.packageFileName}
                </span>
              )}
            </div>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-stone-900">{item.shortTitle}</h2>
            <p className="mt-1 text-xs text-stone-600">
              Video: <strong>{item.videoFileName ?? "Tidak ditemukan!"}</strong>{" "}
              {item.videoSizeMb !== null && `(${item.videoSizeMb} MB)`}
              {item.parsed.durationSeconds !== null && ` · Durasi ${item.parsed.durationSeconds} dtk`}
              {item.thumbnailFileName && (
                <>
                  {" "}
                  · Thumbnail: <strong>{item.thumbnailFileName}</strong>{" "}
                  {item.thumbnailSizeMb !== null && `(${item.thumbnailSizeMb} MB)`}
                </>
              )}
            </p>
            {(item.parsed.formatLabel || item.parsed.thumbnailText) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
                {item.parsed.formatLabel && (
                  <span className="rounded bg-stone-100 px-2 py-0.5 text-stone-700">{item.parsed.formatLabel}</span>
                )}
                {item.parsed.thumbnailText && (
                  <span className="rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-900">
                    Teks Thumbnail: &ldquo;{item.parsed.thumbnailText}&rdquo;
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {item.parseError && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
            <strong>Gagal membaca {item.packageFileName}:</strong> {item.parseError}
          </div>
        )}

        {/* Status bila sudah pernah ter-upload */}
        {item.matchedVideo && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong>Episode ini sudah ada di YouTube</strong> ({item.matchedVideo.privacyStatus ?? "public"})
              </div>
              <div className="flex items-center gap-3 text-xs font-medium">
                <Link href={`/videos/${item.matchedVideo.id}`} className="underline hover:text-emerald-800">
                  Lihat Analitik →
                </Link>
                <a
                  href={`https://studio.youtube.com/video/${item.matchedVideo.id}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-emerald-800"
                >
                  Buka di YouTube Studio ↗
                </a>
                <a
                  href={`https://www.youtube.com/watch?v=${item.matchedVideo.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-emerald-800"
                >
                  Lihat di YouTube ↗
                </a>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                  className="accent-rose-600"
                />
                Saya tetap ingin meng-upload ulang video ini
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {item.thumbnailFileName && canUpload && (
                  <button
                    type="button"
                    disabled={thumbBusy}
                    onClick={async () => {
                      setThumbBusy(true);
                      setThumbStatus("Menunggu status encoding & mengunggah thumbnail ke YouTube…");
                      try {
                        const res = await fetch("/api/thumbnail", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            videoId: item.matchedVideo!.id,
                            folderName: item.folderName,
                            thumbnailFileName: item.thumbnailFileName,
                          }),
                        });
                        const data = (await res.json()) as { ok: boolean; error?: string };
                        setThumbStatus(
                          data.ok
                            ? "✓ Thumbnail berhasil dipasang ke YouTube!"
                            : `Gagal pasang thumbnail: ${data.error ?? "tidak diketahui"}`,
                        );
                        if (data.ok) router.refresh();
                      } catch (err) {
                        setThumbStatus(`Gagal: ${err instanceof Error ? err.message : String(err)}`);
                      } finally {
                        setThumbBusy(false);
                      }
                    }}
                    className="rounded bg-stone-900 px-2.5 py-1 font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                  >
                    {thumbBusy ? "Memasang Thumbnail…" : "Pasang Thumbnail ke YouTube"}
                  </button>
                )}
                {firstComment.trim() && canComment && (
                  <button
                    type="button"
                    onClick={() => handlePostCommentToExisting(item.matchedVideo!.id)}
                    className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-800"
                  >
                    Posting Komentar Pilih Kubu
                  </button>
                )}
              </div>
            </div>
            {thumbStatus && <p className="mt-1.5 text-xs font-medium">{thumbStatus}</p>}
            {commentStatus && <p className="mt-1.5 text-xs font-medium">{commentStatus}</p>}
          </div>
        )}

        {/* Judul & Pilihan Alternatif */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
              Judul YouTube ({title.length}/100)
            </label>
            {allTitleCandidates.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {allTitleCandidates.map((candidate, idx) => (
                  <button
                    key={candidate}
                    type="button"
                    onClick={() => setTitle(candidate)}
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      title === candidate
                        ? "bg-rose-600 text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {idx === 0 ? "Judul Utama" : `Alternatif ${allTitleCandidates.length > 2 ? idx : ""}`.trim()}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            type="text"
            required
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
          {item.parsed.altTitles.length > 0 && (
            <p className="mt-1 text-xs text-stone-500">
              Alternatif di JSON: {item.parsed.altTitles.map((t) => `“${t}”`).join(" · ")}
            </p>
          )}
        </div>

        {/* Deskripsi */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
              Deskripsi YouTube ({description.length}/4950)
            </label>
            {hasDistinctShortDesc && (
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setDescription(item.parsed.description)}
                  className={`underline ${description === item.parsed.description ? "font-semibold text-rose-700" : "text-stone-500"}`}
                >
                  Lengkap (+Rujukan &amp; CC-BY)
                </button>
                <span className="text-stone-300">|</span>
                <button
                  type="button"
                  onClick={() => setDescription(item.parsed.shortDescription)}
                  className={`underline ${description === item.parsed.shortDescription ? "font-semibold text-rose-700" : "text-stone-500"}`}
                >
                  Hanya Hook &amp; Hashtag
                </button>
              </div>
            )}
          </div>
          <textarea
            rows={8}
            maxLength={4950}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-sans text-sm"
          />
        </div>

        {/* Tags */}
        <div>
          <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
            Search Tags ({item.parsed.tags.length} tag dari paket · pisahkan dengan koma)
          </label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="andai kata pena, fakta sains, catatan penasaran"
            className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
          />
        </div>

        {/* Pilar, Kategori, Visibilitas & Jadwal */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Pilar Konten (Lokal)</label>
            <select
              value={pillar}
              onChange={(e) => setPillar(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Otomatis</option>
              {PILLARS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Kategori YouTube</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Mode Publikasi</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as UploadVisibility)}
              className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="scheduled">Terjadwal (Scheduled — WIB)</option>
              <option value="public">Public (Tayang Sekarang)</option>
              <option value="unlisted">Unlisted (Tidak Publik)</option>
              <option value="private">Private (Pribadi)</option>
            </select>
          </div>

          {visibility === "scheduled" && (
            <div>
              <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
                Jadwal Tayang (WIB / UTC+7)
              </label>
              <input
                type="datetime-local"
                required
                value={scheduleWib}
                onChange={(e) => setScheduleWib(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              {isPastWib(scheduleWib) && (
                <p className="mt-1 text-xs text-rose-600">
                  Waktu ini sudah lewat — pilih waktu di masa depan atau ubah mode ke Public/Private.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Komentar Pertama & Opsi Tambahan */}
        <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4 text-sm">
          {item.thumbnailFileName && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={uploadThumbnail}
                onChange={(e) => setUploadThumbnail(e.target.checked)}
                className="mt-1 accent-rose-600"
              />
              <span>
                Upload file <strong>{item.thumbnailFileName}</strong> (9:16) via API{" "}
                <span className="text-xs text-stone-500">
                  (otomatis menunggu video selesai diproses YouTube dulu agar tidak tertimpa frame otomatis)
                </span>
              </span>
            </label>
          )}

          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={containsSyntheticMedia}
              onChange={(e) => setContainsSyntheticMedia(e.target.checked)}
              className="mt-1 accent-rose-600"
            />
            <span>
              Tandai disclosure <em>Altered / Synthetic Content</em> YouTube{" "}
              <span className="text-xs text-stone-500">
                (otomatis mengikuti field <code>containsSyntheticMedia</code> di JSON)
              </span>
            </span>
          </label>

          <div className="pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-medium text-stone-800">
                <input
                  type="checkbox"
                  checked={postComment}
                  onChange={(e) => setPostComment(e.target.checked)}
                  className="accent-rose-600"
                />
                Coba auto-post komentar pertama (&ldquo;Pilih Kubu&rdquo;)
              </label>
              {firstComment.trim() && (
                <button
                  type="button"
                  onClick={() => copyText("comment", firstComment)}
                  className="text-xs font-medium text-stone-600 underline hover:text-stone-900"
                >
                  {copiedField === "comment" ? "Tersalin!" : "Salin teks komentar"}
                </button>
              )}
            </div>
            <textarea
              rows={2}
              value={firstComment}
              onChange={(e) => setFirstComment(e.target.value)}
              placeholder="Komentar pancingan diskusi penonton…"
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          {item.parsed.relatedVideo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700">
              <div>
                <strong>Related Video (tautkan manual di Studio):</strong> {item.parsed.relatedVideo.title}
                {item.parsed.relatedVideo.date && ` (${item.parsed.relatedVideo.date})`}
              </div>
              {item.parsed.relatedVideo.matchedVideoId && (
                <a
                  href={`https://studio.youtube.com/video/${item.parsed.relatedVideo.matchedVideoId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-rose-700 underline"
                >
                  ID: {item.parsed.relatedVideo.matchedVideoId} ↗
                </a>
              )}
            </div>
          )}
        </div>

        {/* Hasil / Error */}
        {result && <UploadResultBanner result={result} />}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-stone-500">
            {uploading ? progressText : "Pastikan judul, deskripsi, dan jadwal WIB sudah sesuai sebelum klik upload."}
          </span>
          <button
            type="submit"
            disabled={uploading || !canUpload || !item.videoFileName || blockedByMatch || Boolean(item.parseError)}
            className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading
              ? "Mengunggah ke YouTube…"
              : visibility === "scheduled"
                ? "Upload & Jadwalkan ke YouTube"
                : "Upload ke YouTube"}
          </button>
        </div>
      </form>

      {/* Panel Copy Cepat TikTok & Instagram Reels dari JSON */}
      {item.parsed.tiktokReels && (
        <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold tracking-tight text-stone-900">
                Salin Cepat · TikTok &amp; Instagram Reels
              </h3>
              <p className="text-xs text-stone-500">Diambil langsung dari blok tiktokReels di Paket unggahan.</p>
            </div>
            <div className="flex items-center gap-2">
              {item.parsed.tiktokReels.hook && (
                <button
                  type="button"
                  onClick={() => copyText("tt-hook", item.parsed.tiktokReels!.hook!)}
                  className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  {copiedField === "tt-hook" ? "✓ Hook tersalin" : "Salin Hook"}
                </button>
              )}
              <button
                type="button"
                onClick={() => copyText("tt-caption", item.parsed.tiktokReels!.caption)}
                className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-700"
              >
                {copiedField === "tt-caption" ? "✓ Caption tersalin" : "Salin Caption Lengkap"}
              </button>
            </div>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-stone-50 p-3 font-sans text-xs text-stone-700">
            {item.parsed.tiktokReels.caption}
          </pre>
        </div>
      )}

      {/* Rujukan Ilmiah & Kredit Aset dari JSON */}
      {(item.parsed.sources.length > 0 || item.parsed.creditsSummary) && (
        <details className="rounded-xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
          <summary className="cursor-pointer font-medium text-stone-800">
            Rujukan Terverifikasi ({item.parsed.sources.length}) &amp; Kredit Aset
          </summary>
          <div className="mt-3 space-y-3 text-xs text-stone-600">
            {item.parsed.sources.length > 0 && (
              <ul className="list-disc space-y-1 pl-5">
                {item.parsed.sources.map((s) => (
                  <li key={s.url}>
                    {s.publisher && <strong>{s.publisher} — </strong>}
                    <a href={s.url} target="_blank" rel="noreferrer" className="text-rose-700 underline">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {item.parsed.creditsSummary && (
              <p className="rounded-lg bg-stone-50 p-3 leading-relaxed text-stone-600">{item.parsed.creditsSummary}</p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

function ManualUploadForm({ canUpload, canComment }: { canUpload: boolean; canComment: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [pillar, setPillar] = useState("");
  const [categoryId, setCategoryId] = useState("27");
  const [visibility, setVisibility] = useState<UploadVisibility>("scheduled");
  const [scheduleWib, setScheduleWib] = useState(defaultTomorrow19Wib);
  const [uploadThumbnail, setUploadThumbnail] = useState(false);
  const [postComment, setPostComment] = useState(false);
  const [firstComment, setFirstComment] = useState("");
  const [containsSyntheticMedia, setContainsSyntheticMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const fd = new FormData(formEl);
    fd.set("mode", "manual");
    setUploading(true);
    setResult(null);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = (await res.json()) as UploadResult;
      setResult(data);
      if (data.ok) router.refresh();
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : String(err) });
    } finally {
      setUploading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto max-w-3xl space-y-5 rounded-xl border border-stone-200 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Upload File Video Manual</h2>
        <p className="mt-0.5 text-xs text-stone-500">
          Pilih file video (.mp4 / .mov) langsung dari komputer kamu dan jadwalkan ke YouTube.
        </p>
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone-600">File Video (.mp4)</label>
        <input
          type="file"
          name="videoFile"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          required
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, ""));
          }}
          className="mt-1 block w-full text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-stone-800 hover:file:bg-stone-200"
        />
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
          Judul YouTube ({title.length}/100)
        </label>
        <input
          type="text"
          name="title"
          required
          maxLength={100}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
          Deskripsi ({description.length}/4950)
        </label>
        <textarea
          name="description"
          rows={6}
          maxLength={4950}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
          Search Tags (pisahkan dengan koma)
        </label>
        <input
          type="text"
          name="tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Pilar Konten</label>
          <select
            name="pillar"
            value={pillar}
            onChange={(e) => setPillar(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">Otomatis</option>
            {PILLARS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Kategori YouTube</label>
          <select
            name="categoryId"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium uppercase tracking-wide text-stone-600">Mode Publikasi</label>
          <select
            name="visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as UploadVisibility)}
            className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
          >
            <option value="scheduled">Terjadwal (Scheduled — WIB)</option>
            <option value="public">Public (Tayang Sekarang)</option>
            <option value="unlisted">Unlisted (Tidak Publik)</option>
            <option value="private">Private (Pribadi)</option>
          </select>
        </div>

        {visibility === "scheduled" && (
          <div>
            <label className="text-xs font-medium uppercase tracking-wide text-stone-600">
              Jadwal Tayang (WIB / UTC+7)
            </label>
            <input
              type="datetime-local"
              name="scheduleWib"
              required
              value={scheduleWib}
              onChange={(e) => setScheduleWib(e.target.value)}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="uploadThumbnail"
            value="1"
            checked={uploadThumbnail}
            onChange={(e) => setUploadThumbnail(e.target.checked)}
            className="accent-rose-600"
          />
          Upload Custom Thumbnail (maks 2 MB, khusus video panjang / tampilan desktop)
        </label>
        {uploadThumbnail && (
          <input
            type="file"
            name="thumbnailFile"
            accept="image/png,image/jpeg,image/webp"
            className="block w-full text-xs text-stone-700"
          />
        )}

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="containsSyntheticMedia"
            value="1"
            checked={containsSyntheticMedia}
            onChange={(e) => setContainsSyntheticMedia(e.target.checked)}
            className="accent-rose-600"
          />
          Tandai disclosure Altered / Synthetic Content
        </label>

        {canComment && (
          <div>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="postComment"
                value="1"
                checked={postComment}
                onChange={(e) => setPostComment(e.target.checked)}
                className="accent-rose-600"
              />
              Auto-post komentar pertama
            </label>
            {postComment && (
              <textarea
                name="firstComment"
                rows={2}
                value={firstComment}
                onChange={(e) => setFirstComment(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
              />
            )}
          </div>
        )}
      </div>

      {result && <UploadResultBanner result={result} />}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={uploading || !canUpload}
          className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? "Mengunggah ke YouTube…" : "Upload ke YouTube"}
        </button>
      </div>
    </form>
  );
}

function UploadResultBanner({ result }: { result: UploadResult }) {
  if (!result.ok) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
        <strong>Upload gagal:</strong> {result.error ?? "Terjadi kesalahan."}
        {result.reauth && (
          <>
            {" "}
            <a href="/api/auth/google?next=/upload" className="font-semibold underline">
              Perbarui Izin Google →
            </a>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Berhasil ter-upload ke YouTube! (ID: {result.videoId})</strong>
        <div className="flex items-center gap-3 text-xs font-semibold">
          {result.studioUrl && (
            <a href={result.studioUrl} target="_blank" rel="noreferrer" className="underline hover:text-emerald-800">
              Buka di YouTube Studio ↗
            </a>
          )}
          {result.watchUrl && (
            <a href={result.watchUrl} target="_blank" rel="noreferrer" className="underline hover:text-emerald-800">
              Tonton di YouTube ↗
            </a>
          )}
        </div>
      </div>
      {result.thumbnailApplied && (
        <p className="text-xs text-emerald-900">✓ Custom thumbnail vertikal berhasil terpasang.</p>
      )}
      {result.commentPosted && (
        <p className="text-xs text-emerald-900">
          ✓ Komentar pertama berhasil diposting — jangan lupa klik <strong>Pin</strong> di YouTube Studio.
        </p>
      )}
      {result.warnings && result.warnings.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-xs text-amber-900">
          {result.warnings.map((w, idx) => (
            <li key={idx}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
