import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { Video } from "@/db/schema";
import { readyToUploadDir } from "@/lib/config";
import { guessPillar, isPillarId, type PillarId } from "@/lib/pillars";

// ---------------------------------------------------------------------------
// Schema Zod untuk `Paket unggahan.json`
// ---------------------------------------------------------------------------

const relatedVideoObjSchema = z.object({
  title: z.string(),
  date: z.string().optional(),
  pillar: z.string().optional(),
});

export const paketUnggahanJsonSchema = z.object({
  schemaVersion: z.union([z.string(), z.number()]).optional(),
  slug: z.string().optional(),
  episodeTitle: z.string().optional(),
  pillar: z.string().optional(),
  category: z.string().optional(),
  format: z.string().optional(),
  status: z.string().optional(),
  approvedAt: z.string().optional(),
  durationSeconds: z.number().optional(),
  schedule: z
    .object({
      date: z.string().optional(),
      day: z.string().optional(),
      time: z.string().optional(),
      timezone: z.string().optional(),
      publishAt: z.string().optional(),
    })
    .optional(),
  files: z
    .object({
      video: z.string().optional(),
      thumbnail: z.string().optional(),
    })
    .optional(),
  thumbnail: z
    .object({
      text: z.string().optional(),
    })
    .optional(),
  youtube: z.object({
    title: z.string().min(1),
    alternativeTitle: z.string().nullable().optional(),
    altTitles: z.array(z.string()).optional(),
    description: z.string().default(""),
    sourcesText: z.string().optional(),
    musicCredit: z.string().optional(),
    tags: z.array(z.string()).default([]),
    hashtags: z.array(z.string()).optional(),
    categoryId: z.string().default("27"),
    categoryName: z.string().optional(),
    defaultLanguage: z.string().default("id"),
    defaultAudioLanguage: z.string().default("id"),
    privacyStatus: z.enum(["private", "unlisted", "public"]).optional(),
    madeForKids: z.boolean().default(false),
    containsSyntheticMedia: z.boolean().default(false),
    pinnedComment: z.string().nullable().optional(),
    relatedVideo: z.union([z.string(), relatedVideoObjSchema]).nullable().optional(),
  }),
  tiktokReels: z
    .object({
      hook: z.string().optional(),
      hookTitle: z.string().optional(),
      caption: z.string().default(""),
      hashtags: z.array(z.string()).optional(),
    })
    .optional(),
  sources: z
    .array(
      z.object({
        publisher: z.string().optional(),
        label: z.string().optional(),
        title: z.string().optional(),
        url: z.string(),
      }),
    )
    .optional(),
  credits: z
    .object({
      music: z.string().optional(),
      voice: z.string().optional(),
      font: z.string().optional(),
      visualsAndSfx: z.string().optional(),
      fullText: z.string().optional(),
    })
    .optional(),
});

export type PaketUnggahanJson = z.infer<typeof paketUnggahanJsonSchema>;

// ---------------------------------------------------------------------------
// Tipe data terstandardisasi untuk UI `/upload`
// ---------------------------------------------------------------------------

export type RelatedVideoRef = {
  title: string;
  date?: string;
  pillar?: string;
  matchedVideoId?: string | null;
};

export type PackageSourceItem = {
  publisher?: string;
  title: string;
  url: string;
};

export type ParsedPackage = {
  title: string;
  altTitles: string[];
  /** Deskripsi lengkap (hook + rujukan + kredit musik CC-BY + hashtag). */
  description: string;
  /** Deskripsi pendek (hanya hook + hashtag) bila ingin membandingkan. */
  shortDescription: string;
  tags: string[];
  categoryId: string;
  defaultLanguage: string;
  defaultAudioLanguage: string;
  madeForKids: boolean;
  containsSyntheticMedia: boolean;
  pinnedComment: string | null;
  relatedVideo: RelatedVideoRef | null;
  pillar: PillarId | null;
  formatLabel: string | null;
  durationSeconds: number | null;
  thumbnailText: string | null;
  scheduleDay: string | null;
  scheduleTimeWib: string;
  tiktokReels: {
    hook: string | null;
    caption: string;
  } | null;
  sources: PackageSourceItem[];
  creditsSummary: string | null;
};

export type ReadyQueueItem = {
  folderName: string;
  folderDate: string | null;
  shortTitle: string;
  packageFormat: "json" | "md" | "none";
  packageFileName: string | null;
  parseError: string | null;
  videoFileName: string | null;
  videoSizeMb: number | null;
  thumbnailFileName: string | null;
  thumbnailSizeMb: number | null;
  parsed: ParsedPackage;
  /** Format YYYY-MM-DDTHH:mm dalam WIB untuk input datetime-local. */
  defaultScheduleWib: string | null;
  matchedVideo: {
    id: string;
    title: string;
    privacyStatus: string | null;
    publishedAt: string;
  } | null;
};

const FOLDER_RE = /^(\d{4}-\d{2}-\d{2})\s*-\s*(.+)$/;

function normText(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function firstLineHook(desc: string | null | undefined): string {
  if (!desc) return "";
  const first = desc
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length >= 25);
  return normText(first);
}

/**
 * Gabungkan `youtube.description` + `sourcesText` + `musicCredit` + `#Hashtags`
 * supaya kredit CC-BY 4.0 dan rujukan ilmiah tidak tertinggal saat upload ke YouTube.
 */
export function composeYouTubeDescription(yt: {
  description: string;
  sourcesText?: string;
  musicCredit?: string;
  hashtags?: string[];
}): string {
  const base = yt.description.replace(/\r\n/g, "\n").trim();
  const extraBlocks: string[] = [];
  if (yt.sourcesText?.trim() && !base.includes(yt.sourcesText.trim().slice(0, 32))) {
    extraBlocks.push(yt.sourcesText.trim());
  }
  if (yt.musicCredit?.trim() && !base.includes("Kevin MacLeod") && !base.includes(yt.musicCredit.trim().slice(0, 24))) {
    extraBlocks.push(yt.musicCredit.trim());
  }

  if (extraBlocks.length === 0) return base;

  // Pisahkan baris hashtag di paling bawah `description` agar tetap berada di akhir deskripsi
  const paragraphs = base.split(/\n{2,}/);
  const lastPara = paragraphs[paragraphs.length - 1]?.trim() ?? "";
  const hasTrailingHashtags = /^(#[\w]+\s*)+$/.test(lastPara);

  if (hasTrailingHashtags && paragraphs.length > 1) {
    const body = paragraphs.slice(0, -1).join("\n\n").trim();
    return [body, ...extraBlocks, lastPara].filter(Boolean).join("\n\n");
  }

  const hashtagTail =
    !hasTrailingHashtags && yt.hashtags && yt.hashtags.length > 0 ? yt.hashtags.join(" ") : null;
  return [base, ...extraBlocks, hashtagTail].filter(Boolean).join("\n\n");
}

function isoToWibLocalInput(iso: string): { date: string; time: string; local: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // Geser ke WIB (UTC+7)
  const wib = new Date(d.getTime() + 7 * 3_600_000);
  const local = wib.toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm
  return { date: local.slice(0, 10), time: local.slice(11, 16), local };
}

export function mapJsonToParsedPackage(
  json: PaketUnggahanJson,
  fallbackTitle: string,
  byTitle: Map<string, Video>,
): { parsed: ParsedPackage; scheduleDate: string | null; scheduleLocalWib: string | null } {
  const yt = json.youtube;
  const altList = [
    ...(yt.alternativeTitle ? [yt.alternativeTitle.trim()] : []),
    ...(yt.altTitles ?? []).map((t) => t.trim()),
  ].filter(Boolean);
  const altTitles = [...new Set(altList)];

  const fullDescription = composeYouTubeDescription(yt);
  const shortDescription = yt.description.trim();

  let pillar: PillarId | null = null;
  if (json.category && isPillarId(json.category)) {
    pillar = json.category;
  } else if (json.pillar) {
    pillar = isPillarId(json.pillar) ? json.pillar : guessPillar(json.pillar);
  }
  if (!pillar) {
    pillar = guessPillar(`${yt.title}\n${fullDescription}\n${yt.tags.join(" ")}`);
  }

  let relatedVideo: RelatedVideoRef | null = null;
  if (typeof yt.relatedVideo === "string" && yt.relatedVideo.trim()) {
    const cleanTitle = yt.relatedVideo.trim();
    relatedVideo = {
      title: cleanTitle,
      matchedVideoId: byTitle.get(normText(cleanTitle))?.id ?? null,
    };
  } else if (yt.relatedVideo && typeof yt.relatedVideo === "object") {
    relatedVideo = {
      title: yt.relatedVideo.title,
      date: yt.relatedVideo.date,
      pillar: yt.relatedVideo.pillar,
      matchedVideoId: byTitle.get(normText(yt.relatedVideo.title))?.id ?? null,
    };
  }

  // Jadwal WIB dari schedule.date + schedule.time atau schedule.publishAt
  let scheduleDate = json.schedule?.date ?? null;
  let scheduleTimeWib = json.schedule?.time?.slice(0, 5) || "19:00";
  let scheduleLocalWib: string | null = scheduleDate ? `${scheduleDate}T${scheduleTimeWib}` : null;

  if (!scheduleLocalWib && json.schedule?.publishAt) {
    const converted = isoToWibLocalInput(json.schedule.publishAt);
    if (converted) {
      scheduleDate = converted.date;
      scheduleTimeWib = converted.time;
      scheduleLocalWib = converted.local;
    }
  }

  const tags =
    yt.tags.length > 0
      ? yt.tags
      : (yt.hashtags ?? []).map((h) => h.replace(/^#/, "")).filter((h) => h.toLowerCase() !== "shorts");

  const sources: PackageSourceItem[] = (json.sources ?? []).map((s) => ({
    publisher: s.publisher,
    title: s.title ?? s.label ?? s.url,
    url: s.url,
  }));

  const creditsSummary =
    json.credits?.fullText ??
    ([
      json.credits?.music ? `Musik: ${json.credits.music}` : null,
      json.credits?.voice ? `Suara: ${json.credits.voice}` : null,
      json.credits?.visualsAndSfx ? `Visual/SFX: ${json.credits.visualsAndSfx}` : null,
    ]
      .filter(Boolean)
      .join(" · ") ||
      null);

  return {
    scheduleDate,
    scheduleLocalWib,
    parsed: {
      title: yt.title.trim() || json.episodeTitle?.trim() || fallbackTitle,
      altTitles,
      description: fullDescription,
      shortDescription,
      tags,
      categoryId: yt.categoryId || "27",
      defaultLanguage: yt.defaultLanguage || "id",
      defaultAudioLanguage: yt.defaultAudioLanguage || "id",
      madeForKids: yt.madeForKids ?? false,
      containsSyntheticMedia: yt.containsSyntheticMedia ?? false,
      pinnedComment: yt.pinnedComment?.trim() || null,
      relatedVideo,
      pillar,
      formatLabel: json.format ?? null,
      durationSeconds: json.durationSeconds ?? null,
      thumbnailText: json.thumbnail?.text ?? null,
      scheduleDay: json.schedule?.day ?? null,
      scheduleTimeWib,
      tiktokReels: json.tiktokReels
        ? {
            hook: json.tiktokReels.hook ?? json.tiktokReels.hookTitle ?? null,
            caption: json.tiktokReels.caption,
          }
        : null,
      sources,
      creditsSummary,
    },
  };
}

// ---------------------------------------------------------------------------
// Fallback Parser untuk `Paket unggahan.md` (episode lama Nov–Des 2026)
// ---------------------------------------------------------------------------

export function parsePaketUnggahanMd(
  markdown: string,
  fallbackTitle: string,
  byTitle: Map<string, Video>,
): ParsedPackage {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const firstH2 = lines.findIndex((l) => /^##\s+/.test(l));
  const headerText = (firstH2 > 0 ? lines.slice(0, firstH2) : lines.slice(0, 8)).join("\n");

  const timeMatch = /(\d{1,2})[.:](\d{2})\s*WIB/i.exec(headerText);
  const scheduleTimeWib = timeMatch ? `${timeMatch[1].padStart(2, "0")}:${timeMatch[2]}` : "19:00";

  const durMatch = /Durasi\s+(\d+(?:[.,]\d+)?)\s*detik/i.exec(headerText);
  const durationSeconds = durMatch ? Number(durMatch[1].replace(",", ".")) : null;

  const pillarMatch = /Pilar\s+\*\*([^*]+)\*\*/i.exec(headerText);
  let pillar = pillarMatch ? guessPillar(pillarMatch[1]) : null;

  const ytStart = lines.findIndex((l) => /^##\s+YouTube/i.test(l));
  let ytEnd = lines.length;
  if (ytStart >= 0) {
    for (let i = ytStart + 1; i < lines.length; i++) {
      if (/^##\s+/.test(lines[i])) {
        ytEnd = i;
        break;
      }
    }
  }
  const ytLines = ytStart >= 0 ? lines.slice(ytStart + 1, ytEnd) : [];

  const sections: { heading: string; body: string[] }[] = [];
  for (const line of ytLines) {
    const m = /^\*\*([^*]+)\*\*\s*$/.exec(line.trim());
    if (m) {
      sections.push({ heading: m[1].trim().toLowerCase(), body: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1].body.push(line);
    }
  }

  let title = fallbackTitle;
  const altTitles: string[] = [];
  let description = "";
  let tags: string[] = [];
  let pinnedComment: string | null = null;
  let relatedRaw: string | null = null;

  for (const sec of sections) {
    const rawText = sec.body.join("\n").trim();
    if (!rawText) continue;

    if (sec.heading.startsWith("judul")) {
      for (const l of sec.body.map((x) => x.trim()).filter(Boolean)) {
        const alt = /Alternatif judul:\s*`?([^`*\n]+?)`?\s*\*?\)$/i.exec(l);
        if (alt) altTitles.push(alt[1].trim());
        else if (!l.startsWith("*(")) title = l.replace(/^`+|`+$/g, "").trim();
      }
    } else if (sec.heading.startsWith("deskripsi")) {
      description = rawText;
    } else if (sec.heading.includes("search tags") || sec.heading === "tags") {
      const tickMatches = [...rawText.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
      tags =
        tickMatches.length > 0
          ? tickMatches
          : rawText
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean);
    } else if (sec.heading.includes("pinned comment")) {
      pinnedComment =
        sec.body
          .map((l) => l.trim().replace(/^>\s?/, ""))
          .join("\n")
          .trim() || null;
    } else if (sec.heading.includes("related video")) {
      relatedRaw = rawText;
    }
  }

  // Cek blok TikTok di `.md` lama
  let tiktokReels: ParsedPackage["tiktokReels"] = null;
  const ttStart = lines.findIndex((l) => /^##\s+TikTok/i.test(l));
  if (ttStart >= 0) {
    let ttEnd = lines.length;
    for (let i = ttStart + 1; i < lines.length; i++) {
      if (/^##\s+/.test(lines[i])) {
        ttEnd = i;
        break;
      }
    }
    const ttSections: { heading: string; body: string[] }[] = [];
    for (const line of lines.slice(ttStart + 1, ttEnd)) {
      const m = /^\*\*([^*]+)\*\*\s*$/.exec(line.trim());
      if (m) ttSections.push({ heading: m[1].trim().toLowerCase(), body: [] });
      else if (ttSections.length > 0) ttSections[ttSections.length - 1].body.push(line);
    }
    const hookSec = ttSections.find((s) => s.heading.startsWith("judul") || s.heading.includes("hook"));
    const capSec = ttSections.find((s) => s.heading.startsWith("deskripsi"));
    if (capSec) {
      tiktokReels = {
        hook: hookSec ? hookSec.body.join("\n").trim() : null,
        caption: capSec.body.join("\n").trim(),
      };
    }
  }

  if (tags.length === 0 && description) {
    const hashTags = [...description.matchAll(/#([A-Za-z0-9_]+)/g)]
      .map((m) => m[1])
      .filter((h) => h.toLowerCase() !== "shorts");
    tags = [...new Set(hashTags)];
  }

  if (!pillar) {
    pillar = guessPillar(`${title}\n${description}\n${tags.join(" ")}`);
  }

  let relatedVideo: RelatedVideoRef | null = null;
  if (relatedRaw) {
    const tick = /`([^`]+)`/.exec(relatedRaw);
    const relTitle = tick ? tick[1].trim() : relatedRaw.replace(/^Tautkan ke:\s*/i, "").trim();
    relatedVideo = {
      title: relatedRaw,
      matchedVideoId: byTitle.get(normText(relTitle))?.id ?? null,
    };
  }

  return {
    title,
    altTitles,
    description,
    shortDescription: description,
    tags,
    categoryId: "27",
    defaultLanguage: "id",
    defaultAudioLanguage: "id",
    madeForKids: false,
    containsSyntheticMedia: /Narasi AI:/i.test(description),
    pinnedComment,
    relatedVideo,
    pillar,
    formatLabel: null,
    durationSeconds,
    thumbnailText: null,
    scheduleDay: null,
    scheduleTimeWib,
    tiktokReels,
    sources: [],
    creditsSummary: null,
  };
}

function emptyParsedPackage(fallbackTitle: string): ParsedPackage {
  return {
    title: fallbackTitle,
    altTitles: [],
    description: "",
    shortDescription: "",
    tags: [],
    categoryId: "27",
    defaultLanguage: "id",
    defaultAudioLanguage: "id",
    madeForKids: false,
    containsSyntheticMedia: false,
    pinnedComment: null,
    relatedVideo: null,
    pillar: guessPillar(fallbackTitle),
    formatLabel: null,
    durationSeconds: null,
    thumbnailText: null,
    scheduleDay: null,
    scheduleTimeWib: "19:00",
    tiktokReels: null,
    sources: [],
    creditsSummary: null,
  };
}

/** Validasi path agar hanya menunjuk folder anak langsung di dalam `readyToUploadDir()`. */
export function resolveSafeReadyFolder(folderName: string): string {
  if (!folderName || folderName.includes("/") || folderName.includes("\\") || folderName === "." || folderName === "..") {
    throw new Error("Nama folder tidak valid.");
  }
  const base = path.resolve(readyToUploadDir());
  const target = path.resolve(base, folderName);
  if (path.dirname(target) !== base) {
    throw new Error("Akses folder di luar ready-to-upload ditolak.");
  }
  return target;
}

const JSON_CANDIDATES = ["paket unggahan.json", "upload-package.json"];

export async function scanReadyQueue(existingVideos: Video[]): Promise<{
  dir: string;
  dirExists: boolean;
  items: ReadyQueueItem[];
}> {
  const dir = readyToUploadDir();
  let entries;
  try {
    entries = await fs.readdir(/*turbopackIgnore: true*/ dir, { withFileTypes: true });
  } catch {
    return { dir, dirExists: false, items: [] };
  }

  const byTitle = new Map<string, Video>();
  const byHook = new Map<string, Video>();
  for (const v of existingVideos) {
    const nt = normText(v.title);
    if (nt) byTitle.set(nt, v);
    const nh = firstLineHook(v.description);
    if (nh) byHook.set(nh, v);
  }

  const folders = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const items: ReadyQueueItem[] = [];

  for (const folderName of folders) {
    const folderPath = path.join(/*turbopackIgnore: true*/ dir, folderName);
    const fm = FOLDER_RE.exec(folderName);
    let folderDate = fm ? fm[1] : null;
    const shortTitle = fm ? fm[2].trim() : folderName;

    let files: string[] = [];
    try {
      files = await fs.readdir(/*turbopackIgnore: true*/ folderPath);
    } catch {
      continue;
    }

    const jsonFile =
      files.find((f) => JSON_CANDIDATES.includes(f.toLowerCase())) ??
      files.find((f) => /\.json$/i.test(f)) ??
      null;
    const mdFile = files.find((f) => f.toLowerCase() === "paket unggahan.md") ?? null;

    let packageFormat: "json" | "md" | "none" = "none";
    let packageFileName: string | null = null;
    let parseError: string | null = null;
    let parsed: ParsedPackage = emptyParsedPackage(shortTitle);
    let defaultScheduleWib: string | null = folderDate ? `${folderDate}T19:00` : null;
    let preferredVideoName: string | undefined;
    let preferredThumbName: string | undefined;

    if (jsonFile) {
      packageFormat = "json";
      packageFileName = jsonFile;
      try {
        const rawJson = await fs.readFile(
          /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folderPath, jsonFile),
          "utf8",
        );
        const validated = paketUnggahanJsonSchema.parse(JSON.parse(rawJson));
        preferredVideoName = validated.files?.video;
        preferredThumbName = validated.files?.thumbnail;
        const mapped = mapJsonToParsedPackage(validated, shortTitle, byTitle);
        parsed = mapped.parsed;
        if (mapped.scheduleDate) folderDate = mapped.scheduleDate;
        if (mapped.scheduleLocalWib) defaultScheduleWib = mapped.scheduleLocalWib;
      } catch (err) {
        parseError = err instanceof Error ? err.message : String(err);
      }
    } else if (mdFile) {
      packageFormat = "md";
      packageFileName = mdFile;
      const mdContent = await fs
        .readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folderPath, mdFile), "utf8")
        .catch(() => null);
      if (mdContent) {
        parsed = parsePaketUnggahanMd(mdContent, shortTitle, byTitle);
        defaultScheduleWib = folderDate ? `${folderDate}T${parsed.scheduleTimeWib}` : null;
      }
    }

    // Pilih file video & thumbnail berdasarkan `files.video` / `files.thumbnail` di JSON dulu, lalu fallback scan folder
    const mp4 =
      (preferredVideoName && files.find((f) => f.toLowerCase() === preferredVideoName.toLowerCase())) ??
      files.find((f) => /\.mp4$/i.test(f)) ??
      null;
    const thumb =
      (preferredThumbName && files.find((f) => f.toLowerCase() === preferredThumbName.toLowerCase())) ??
      files.find((f) => /^thumbnail.*\.(png|jpe?g|webp)$/i.test(f)) ??
      files.find((f) => /\.(png|jpe?g|webp)$/i.test(f)) ??
      null;

    const [mp4Stat, thumbStat] = await Promise.all([
      mp4
        ? fs.stat(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folderPath, mp4)).catch(() => null)
        : Promise.resolve(null),
      thumb
        ? fs.stat(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ folderPath, thumb)).catch(() => null)
        : Promise.resolve(null),
    ]);

    const matched =
      byTitle.get(normText(parsed.title)) ??
      parsed.altTitles.map((t) => byTitle.get(normText(t))).find(Boolean) ??
      byTitle.get(normText(shortTitle)) ??
      (parsed.description ? byHook.get(firstLineHook(parsed.description)) : undefined) ??
      null;

    items.push({
      folderName,
      folderDate,
      shortTitle,
      packageFormat,
      packageFileName,
      parseError,
      videoFileName: mp4,
      videoSizeMb: mp4Stat ? Math.round((mp4Stat.size / 1024 / 1024) * 10) / 10 : null,
      thumbnailFileName: thumb,
      thumbnailSizeMb: thumbStat ? Math.round((thumbStat.size / 1024 / 1024) * 10) / 10 : null,
      parsed,
      defaultScheduleWib,
      matchedVideo: matched
        ? {
            id: matched.id,
            title: matched.title,
            privacyStatus: matched.privacyStatus,
            publishedAt: matched.publishedAt.toISOString(),
          }
        : null,
    });
  }

  return { dir, dirExists: true, items };
}
