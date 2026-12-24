import { connection } from "next/server";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Channel, ChannelDailyMetric, RetentionPoint, Video, VideoNote } from "@/db/schema";
import {
  analyzeRetention,
  channelFindings,
  computeBenchmarks,
  durationBucket,
  groupStats,
  videoFindings,
  type Benchmarks,
  type Finding,
  type GroupStat,
  type RetentionAnalysis,
  type VideoStats,
} from "@/lib/insights";
import { pillarLabel } from "@/lib/pillars";

export type DbStatus = { ok: true } | { ok: false; kind: "connection" | "schema"; message: string };

export async function checkDatabase(): Promise<DbStatus> {
  await connection();
  try {
    await db.execute(sql`select 1 from ${schema.channels} limit 1`);
    return { ok: true };
  } catch (error) {
    const err = error as { code?: string; message?: string; cause?: { code?: string; message?: string } };
    const code = err.code ?? err.cause?.code;
    const message = err.cause?.message ?? err.message ?? String(error);
    // 42P01 = undefined_table → database ada tapi tabel belum dibuat.
    if (code === "42P01") return { ok: false, kind: "schema", message };
    return { ok: false, kind: "connection", message };
  }
}

export async function getChannel(): Promise<Channel | null> {
  await connection();
  const [channel] = await db.select().from(schema.channels).orderBy(desc(schema.channels.updatedAt)).limit(1);
  return channel ?? null;
}

export type VideoRow = VideoStats & {
  thumbnailUrl: string | null;
  privacyStatus: string | null;
  hasRetention: boolean;
  badCount: number;
  warnCount: number;
};

export type ChannelAnalysis = {
  videos: VideoRow[];
  videoById: Map<string, Video>;
  retentionPoints: Map<string, RetentionPoint[]>;
  retention: Map<string, RetentionAnalysis>;
  benchmarks: Benchmarks;
  findings: Finding[];
  daily: ChannelDailyMetric[];
  totals28: {
    views: number;
    recentPendingViews: number;
    watchMinutes: number;
    subsNet: number;
    viewsPrev28: number;
  };
  pillarStats: GroupStat[];
  durationStats: GroupStat[];
};

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export async function loadChannelAnalysis(channelId: string): Promise<ChannelAnalysis> {
  await connection();

  const videoList = await db
    .select()
    .from(schema.videos)
    .where(eq(schema.videos.channelId, channelId))
    .orderBy(desc(schema.videos.publishedAt));
  const ids = videoList.map((v) => v.id);

  const [latestMetrics, studio, curves, daily] = await Promise.all([
    ids.length
      ? db
          .selectDistinctOn([schema.videoMetrics.videoId])
          .from(schema.videoMetrics)
          .where(inArray(schema.videoMetrics.videoId, ids))
          .orderBy(schema.videoMetrics.videoId, desc(schema.videoMetrics.snapshotDate))
      : Promise.resolve([]),
    ids.length
      ? db.select().from(schema.studioMetrics).where(inArray(schema.studioMetrics.videoId, ids))
      : Promise.resolve([]),
    ids.length
      ? db.select().from(schema.retentionCurves).where(inArray(schema.retentionCurves.videoId, ids))
      : Promise.resolve([]),
    db
      .select()
      .from(schema.channelDailyMetrics)
      .where(
        and(
          eq(schema.channelDailyMetrics.channelId, channelId),
          gte(schema.channelDailyMetrics.date, isoDate(new Date(Date.now() - 90 * 86_400_000))),
        ),
      )
      .orderBy(asc(schema.channelDailyMetrics.date)),
  ]);

  const metricBy = new Map(latestMetrics.map((m) => [m.videoId, m]));
  const studioBy = new Map(studio.map((s) => [s.videoId, s]));
  const retentionPoints = new Map(curves.map((c) => [c.videoId, c.points]));

  const stats: VideoStats[] = videoList.map((v) => {
    const m = metricBy.get(v.id);
    const s = studioBy.get(v.id);
    const analyticsViews = m?.views ?? 0;
    const analyticsReady = Boolean(m && m.views > 0);
    return {
      id: v.id,
      title: v.title,
      publishedAt: v.publishedAt.toISOString(),
      durationSeconds: v.durationSeconds,
      format: v.format,
      pillar: v.pillar,
      // Data API v3 bersifat real-time (sama dengan daftar video YouTube Studio),
      // sedangkan Analytics API v2 tertunda 48–72 jam untuk memproses retensi & watch time.
      views: Math.max(v.viewCount ?? 0, analyticsViews),
      analyticsViews,
      analyticsReady,
      avgViewPct: m?.avgViewPct ?? 0,
      avgViewDurationSec: m?.avgViewDurationSec ?? 0,
      subsGained: m?.subsGained ?? 0,
      subsLost: m?.subsLost ?? 0,
      likes: Math.max(v.likeCount ?? 0, m?.likes ?? 0),
      comments: Math.max(v.commentCount ?? 0, m?.comments ?? 0),
      shares: m?.shares ?? 0,
      ctrPct: s?.ctrPct ?? null,
      stayedToWatchPct: s?.stayedToWatchPct ?? null,
    };
  });

  const videoById = new Map(videoList.map((v) => [v.id, v]));
  const isPublished = (id: string) => {
    const st = videoById.get(id)?.privacyStatus;
    const pub = videoById.get(id)?.publishedAt;
    if (st === "private" || st === "scheduled") return false;
    if (pub && pub.getTime() > Date.now()) return false;
    return true;
  };
  const published = stats.filter((v) => isPublished(v.id));

  const benchmarks = computeBenchmarks(published);
  const retention = new Map<string, RetentionAnalysis>();
  for (const v of stats) {
    const points = retentionPoints.get(v.id);
    const analysis = points ? analyzeRetention(points, v.durationSeconds, v.format) : null;
    if (analysis) retention.set(v.id, analysis);
  }

  const videos: VideoRow[] = stats.map((s) => {
    const f = isPublished(s.id) ? videoFindings(s, benchmarks, retention.get(s.id) ?? null) : [];
    const v = videoById.get(s.id)!;
    return {
      ...s,
      thumbnailUrl: v.thumbnailUrl,
      privacyStatus: v.privacyStatus,
      hasRetention: retention.has(s.id),
      badCount: f.filter((x) => x.severity === "bad").length,
      warnCount: f.filter((x) => x.severity === "warn").length,
    };
  });

  // Total 28 hari terakhir vs 28 hari sebelumnya.
  // Tambahkan selisih views real-time (Data API) yang belum masuk ke laporan harian Analytics API (jeda 48–72 jam).
  const cutoff = isoDate(new Date(Date.now() - 28 * 86_400_000));
  const prevCutoff = isoDate(new Date(Date.now() - 56 * 86_400_000));
  const last28 = daily.filter((d) => d.date >= cutoff);
  const prev28 = daily.filter((d) => d.date >= prevCutoff && d.date < cutoff);
  const recentPendingViews = published.reduce((sum, s) => sum + Math.max(0, s.views - s.analyticsViews), 0);
  const dailyViews28 = last28.reduce((a, d) => a + d.views, 0);
  const totals28 = {
    views: dailyViews28 + recentPendingViews,
    recentPendingViews,
    watchMinutes: last28.reduce((a, d) => a + d.watchMinutes, 0),
    subsNet: last28.reduce((a, d) => a + d.subsGained - d.subsLost, 0),
    viewsPrev28: prev28.reduce((a, d) => a + d.views, 0),
  };

  const findings = channelFindings(published, benchmarks, {
    views28: totals28.views,
    viewsPrev28: totals28.viewsPrev28,
    retention,
    pillarLabel,
  });

  return {
    videos,
    videoById,
    retentionPoints,
    retention,
    benchmarks,
    findings,
    daily,
    totals28,
    pillarStats: groupStats(published, (v) => v.pillar ?? "lainnya"),
    durationStats: groupStats(published, (v) => `${v.format === "short" ? "Shorts" : "Panjang"} · ${durationBucket(v)}`),
  };
}

export async function getVideoNotes(videoId: string): Promise<VideoNote[]> {
  await connection();
  return db
    .select()
    .from(schema.videoNotes)
    .where(eq(schema.videoNotes.videoId, videoId))
    .orderBy(desc(schema.videoNotes.createdAt));
}

export async function getVideoHistory(videoId: string) {
  await connection();
  return db
    .select({
      date: schema.videoMetrics.snapshotDate,
      views: schema.videoMetrics.views,
      avgViewPct: schema.videoMetrics.avgViewPct,
    })
    .from(schema.videoMetrics)
    .where(eq(schema.videoMetrics.videoId, videoId))
    .orderBy(asc(schema.videoMetrics.snapshotDate));
}
