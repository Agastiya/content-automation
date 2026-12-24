import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { RetentionPoint, TrafficSourceRow } from "@/db/schema";
import { getAccessToken } from "@/lib/google/auth";
import {
  GoogleApiError,
  bestThumbnail,
  getMyChannel,
  getVideos,
  listUploadIds,
  queryReport,
  type ReportRow,
} from "@/lib/google/api";
import { SHORTS_MAX_SECONDS, parseIsoDuration } from "@/lib/duration";
import { guessPillar, isPillarId } from "@/lib/pillars";

export type SyncResult = {
  videos: number;
  metricRows: number;
  dailyRows: number;
  retentionFetched: number;
  warnings: string[];
};

const DAILY_RANGE_DAYS = 90;
const TRAFFIC_RANGE_DAYS = 28;
/** Kurva retensi video lama jarang berubah; ambil ulang hanya jika lebih tua dari ini. */
const RETENTION_REFRESH_HOURS = 24;
const RETENTION_CONCURRENCY = 4;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const num = (v: string | number | undefined) => (v === undefined ? 0 : Number(v) || 0);

/** Data channel dari Data API (judul, subscriber, playlist uploads). */
export async function upsertChannelFromApi(token: string, refreshToken?: string) {
  const ch = await getMyChannel(token);
  const values = {
    id: ch.id,
    title: ch.snippet.title,
    customUrl: ch.snippet.customUrl ?? null,
    thumbnailUrl: bestThumbnail(ch.snippet.thumbnails),
    publishedAt: new Date(ch.snippet.publishedAt),
    uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads ?? null,
    subscriberCount: num(ch.statistics?.subscriberCount),
    viewCount: num(ch.statistics?.viewCount),
    videoCount: num(ch.statistics?.videoCount),
    updatedAt: new Date(),
  };
  await db
    .insert(schema.channels)
    .values({ ...values, refreshToken: refreshToken ?? null })
    .onConflictDoUpdate({
      target: schema.channels.id,
      set: refreshToken ? { ...values, refreshToken } : values,
    });
  return values;
}

export async function syncChannel(channelId: string, opts: { forceRetention?: boolean } = {}): Promise<SyncResult> {
  const warnings: string[] = [];
  const token = await getAccessToken(channelId);
  const channel = await upsertChannelFromApi(token);
  const today = isoDate(new Date());

  // 1. Daftar video + metadata ------------------------------------------------
  const ids = channel.uploadsPlaylistId ? await listUploadIds(token, channel.uploadsPlaylistId) : [];
  const ytVideos = await getVideos(token, ids);

  if (ytVideos.length > 0) {
    const rows = ytVideos.map((v) => {
      const durationSeconds = parseIsoDuration(v.contentDetails.duration);
      const tags = v.snippet.tags ?? [];
      const isScheduled = v.status?.privacyStatus === "private" && Boolean(v.status?.publishAt);
      return {
        id: v.id,
        channelId,
        title: v.snippet.title,
        description: v.snippet.description,
        publishedAt: new Date(isScheduled && v.status?.publishAt ? v.status.publishAt : v.snippet.publishedAt),
        durationSeconds,
        format: durationSeconds <= SHORTS_MAX_SECONDS ? ("short" as const) : ("long" as const),
        privacyStatus: isScheduled ? "scheduled" : (v.status?.privacyStatus ?? null),
        thumbnailUrl: bestThumbnail(v.snippet.thumbnails),
        tags,
        pillar: guessPillar(`${v.snippet.title}\n${v.snippet.description}\n${tags.join(" ")}`),
        viewCount: num(v.statistics?.viewCount),
        likeCount: num(v.statistics?.likeCount),
        commentCount: num(v.statistics?.commentCount),
        updatedAt: new Date(),
      };
    });

    await db
      .insert(schema.videos)
      .values(rows)
      .onConflictDoUpdate({
        target: schema.videos.id,
        set: {
          title: sql`excluded.title`,
          description: sql`excluded.description`,
          publishedAt: sql`excluded.published_at`,
          durationSeconds: sql`excluded.duration_seconds`,
          format: sql`excluded.format`,
          privacyStatus: sql`excluded.privacy_status`,
          thumbnailUrl: sql`excluded.thumbnail_url`,
          tags: sql`excluded.tags`,
          // Pilar yang dipilih manual tidak ditimpa tebakan otomatis.
          pillar: sql`CASE WHEN ${schema.videos.pillarSource} = 'manual' THEN ${schema.videos.pillar} ELSE excluded.pillar END`,
          viewCount: sql`excluded.view_count`,
          likeCount: sql`excluded.like_count`,
          commentCount: sql`excluded.comment_count`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
  }

  const knownIds = new Set(ytVideos.map((v) => v.id));

  // 2. Metrik lifetime per video (snapshot hari ini) ---------------------------
  const startDate = channel.publishedAt ? isoDate(channel.publishedAt) : "2006-01-01";
  let metricRows = 0;
  if (knownIds.size > 0) {
    const report = await queryReport(token, {
      startDate,
      endDate: today,
      dimensions: ["video"],
      metrics: [
        "views",
        "estimatedMinutesWatched",
        "averageViewDuration",
        "averageViewPercentage",
        "subscribersGained",
        "subscribersLost",
        "likes",
        "comments",
        "shares",
      ],
      sort: "-views",
      maxResults: 200,
    });
    const rows = report
      .filter((r) => knownIds.has(String(r.video)))
      .map((r) => ({
        videoId: String(r.video),
        snapshotDate: today,
        views: num(r.views),
        watchMinutes: num(r.estimatedMinutesWatched),
        avgViewDurationSec: num(r.averageViewDuration),
        avgViewPct: num(r.averageViewPercentage),
        subsGained: num(r.subscribersGained),
        subsLost: num(r.subscribersLost),
        likes: num(r.likes),
        comments: num(r.comments),
        shares: num(r.shares),
      }));
    if (rows.length > 0) {
      await db
        .insert(schema.videoMetrics)
        .values(rows)
        .onConflictDoUpdate({
          target: [schema.videoMetrics.videoId, schema.videoMetrics.snapshotDate],
          set: {
            views: sql`excluded.views`,
            watchMinutes: sql`excluded.watch_minutes`,
            avgViewDurationSec: sql`excluded.avg_view_duration_sec`,
            avgViewPct: sql`excluded.avg_view_pct`,
            subsGained: sql`excluded.subs_gained`,
            subsLost: sql`excluded.subs_lost`,
            likes: sql`excluded.likes`,
            comments: sql`excluded.comments`,
            shares: sql`excluded.shares`,
          },
        });
    }
    metricRows = rows.length;
  }

  // 3. Metrik harian channel ---------------------------------------------------
  const daily = await queryReport(token, {
    startDate: isoDate(daysAgo(DAILY_RANGE_DAYS)),
    endDate: today,
    dimensions: ["day"],
    metrics: ["views", "estimatedMinutesWatched", "averageViewDuration", "subscribersGained", "subscribersLost"],
    sort: "day",
  });
  if (daily.length > 0) {
    await db
      .insert(schema.channelDailyMetrics)
      .values(
        daily.map((r) => ({
          channelId,
          date: String(r.day),
          views: num(r.views),
          watchMinutes: num(r.estimatedMinutesWatched),
          avgViewDurationSec: num(r.averageViewDuration),
          subsGained: num(r.subscribersGained),
          subsLost: num(r.subscribersLost),
        })),
      )
      .onConflictDoUpdate({
        target: [schema.channelDailyMetrics.channelId, schema.channelDailyMetrics.date],
        set: {
          views: sql`excluded.views`,
          watchMinutes: sql`excluded.watch_minutes`,
          avgViewDurationSec: sql`excluded.avg_view_duration_sec`,
          subsGained: sql`excluded.subs_gained`,
          subsLost: sql`excluded.subs_lost`,
        },
      });
  }

  // 4. Sumber traffic 28 hari --------------------------------------------------
  let trafficSources: TrafficSourceRow[] | null = null;
  try {
    const traffic = await queryReport(token, {
      startDate: isoDate(daysAgo(TRAFFIC_RANGE_DAYS)),
      endDate: today,
      dimensions: ["insightTrafficSourceType"],
      metrics: ["views", "estimatedMinutesWatched"],
      sort: "-views",
    });
    trafficSources = traffic.map((r) => ({
      source: String(r.insightTrafficSourceType),
      views: num(r.views),
      watchMinutes: num(r.estimatedMinutesWatched),
    }));
  } catch (error) {
    warnings.push(`Sumber traffic gagal diambil: ${errorMessage(error)}`);
  }

  // 5. Kurva retensi -----------------------------------------------------------
  const retentionFetched = await syncRetention(token, channelId, opts.forceRetention ?? false, warnings);

  await db
    .update(schema.channels)
    .set({
      trafficSources,
      lastSyncedAt: new Date(),
      lastSyncError: warnings.length > 0 ? warnings.join("\n") : null,
      updatedAt: new Date(),
    })
    .where(eq(schema.channels.id, channelId));

  return { videos: ytVideos.length, metricRows, dailyRows: daily.length, retentionFetched, warnings };
}

async function syncRetention(token: string, channelId: string, force: boolean, warnings: string[]): Promise<number> {
  const staleBefore = new Date(Date.now() - RETENTION_REFRESH_HOURS * 3_600_000);

  const candidates = await db
    .select({ id: schema.videos.id, publishedAt: schema.videos.publishedAt })
    .from(schema.videos)
    .where(
      and(
        eq(schema.videos.channelId, channelId),
        eq(schema.videos.privacyStatus, "public"),
        gte(schema.videos.viewCount, 1),
      ),
    );
  if (candidates.length === 0) return 0;

  const existing = await db
    .select({ videoId: schema.retentionCurves.videoId, fetchedAt: schema.retentionCurves.fetchedAt })
    .from(schema.retentionCurves)
    .where(
      inArray(
        schema.retentionCurves.videoId,
        candidates.map((c) => c.id),
      ),
    );
  const fetchedAt = new Map(existing.map((e) => [e.videoId, e.fetchedAt]));

  const todo = candidates.filter((c) => {
    if (force) return true;
    const last = fetchedAt.get(c.id);
    return !last || last < staleBefore;
  });

  let fetched = 0;
  let skippedNoData = 0;
  const today = isoDate(new Date());

  await runPool(todo, RETENTION_CONCURRENCY, async (video) => {
    try {
      const rows = await queryReport(token, {
        startDate: isoDate(video.publishedAt),
        endDate: today,
        dimensions: ["elapsedVideoTimeRatio"],
        metrics: ["audienceWatchRatio", "relativeRetentionPerformance"],
        filters: `video==${video.id}`,
        sort: "elapsedVideoTimeRatio",
      });
      if (rows.length === 0) {
        skippedNoData++;
        return;
      }
      const points = rows.map(toRetentionPoint);
      await db
        .insert(schema.retentionCurves)
        .values({ videoId: video.id, points, fetchedAt: new Date() })
        .onConflictDoUpdate({
          target: schema.retentionCurves.videoId,
          set: { points, fetchedAt: new Date() },
        });
      fetched++;
    } catch (error) {
      warnings.push(`Retensi ${video.id}: ${errorMessage(error)}`);
    }
  });

  if (skippedNoData > 0) {
    warnings.push(`${skippedNoData} video belum punya data retensi (biasanya karena penonton masih sedikit).`);
  }
  return fetched;
}

function toRetentionPoint(r: ReportRow): RetentionPoint {
  const rel = r.relativeRetentionPerformance;
  return {
    ratio: num(r.elapsedVideoTimeRatio),
    watch: num(r.audienceWatchRatio),
    rel: rel === undefined || rel === null || rel === "" ? null : Number(rel),
  };
}

async function runPool<T>(items: T[], size: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  });
  await Promise.all(runners);
}

export async function upsertUploadedVideo(
  token: string,
  channelId: string,
  videoId: string,
  fallback: {
    title: string;
    description: string;
    tags: string[];
    privacyStatus: string;
    publishedAt: Date;
    pillar?: string | null;
  },
) {
  const manualPillar = fallback.pillar && isPillarId(fallback.pillar) ? fallback.pillar : null;
  const fetched = await getVideos(token, [videoId]).catch(() => []);
  const v = fetched[0];

  if (v) {
    const durationSeconds = parseIsoDuration(v.contentDetails.duration);
    const tags = v.snippet.tags ?? fallback.tags;
    const isScheduled = v.status?.privacyStatus === "private" && Boolean(v.status?.publishAt);
    const guessed = guessPillar(`${v.snippet.title}\n${v.snippet.description}\n${tags.join(" ")}`);
    await db
      .insert(schema.videos)
      .values({
        id: v.id,
        channelId,
        title: v.snippet.title,
        description: v.snippet.description,
        publishedAt: new Date(isScheduled && v.status?.publishAt ? v.status.publishAt : v.snippet.publishedAt),
        durationSeconds,
        format: durationSeconds <= SHORTS_MAX_SECONDS ? "short" : "long",
        privacyStatus: isScheduled ? "scheduled" : (v.status?.privacyStatus ?? fallback.privacyStatus),
        thumbnailUrl: bestThumbnail(v.snippet.thumbnails),
        tags,
        pillar: manualPillar ?? guessed,
        pillarSource: manualPillar ? "manual" : "auto",
        viewCount: num(v.statistics?.viewCount),
        likeCount: num(v.statistics?.likeCount),
        commentCount: num(v.statistics?.commentCount),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.videos.id,
        set: {
          title: sql`excluded.title`,
          description: sql`excluded.description`,
          publishedAt: sql`excluded.published_at`,
          durationSeconds: sql`excluded.duration_seconds`,
          format: sql`excluded.format`,
          privacyStatus: sql`excluded.privacy_status`,
          thumbnailUrl: sql`excluded.thumbnail_url`,
          tags: sql`excluded.tags`,
          pillar: sql`excluded.pillar`,
          pillarSource: sql`excluded.pillar_source`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    return;
  }

  // Fallback apabila videos.list belum langsung terindeks 1 detik setelah upload
  const guessed = guessPillar(`${fallback.title}\n${fallback.description}\n${fallback.tags.join(" ")}`);
  await db
    .insert(schema.videos)
    .values({
      id: videoId,
      channelId,
      title: fallback.title,
      description: fallback.description,
      publishedAt: fallback.publishedAt,
      durationSeconds: 60,
      format: "short",
      privacyStatus: fallback.privacyStatus,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      tags: fallback.tags,
      pillar: manualPillar ?? guessed,
      pillarSource: manualPillar ? "manual" : "auto",
      viewCount: 0,
      likeCount: 0,
      commentCount: 0,
      updatedAt: new Date(),
    })
    .onConflictDoNothing();
}

export function errorMessage(error: unknown): string {
  if (error instanceof GoogleApiError) {
    if (error.status === 403 && error.reason === "quotaExceeded") return "Kuota API harian habis, coba lagi besok.";
    if (error.status === 403 && /permissions to upload and set custom video thumbnails/i.test(error.message)) {
      return "Channel belum mengaktifkan Custom Thumbnail (verifikasi nomor HP di YouTube Studio → Settings → Channel → Feature eligibility → Intermediate features).";
    }
    if (error.status === 403 && (error.reason === "insufficientPermissions" || /insufficient authentication scopes/i.test(error.message))) {
      return "Izin upload/komentar belum aktif di token saat ini. Klik tombol 'Perbarui Izin Google' terlebih dulu.";
    }
    if (error.status === 403 && /has not been used|is disabled/i.test(error.message)) {
      return `API belum diaktifkan di Google Cloud Console: ${error.message}`;
    }
    return `Google API ${error.status}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}
