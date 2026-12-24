import {
  bigint,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type RetentionPoint = {
  /** Posisi di video, 0.01 – 1.00 (elapsedVideoTimeRatio). */
  ratio: number;
  /** Rasio penonton yang masih menonton (audienceWatchRatio). Bisa > 1 karena tonton ulang. */
  watch: number;
  /** 0 – 1, 0.5 = median video YouTube dengan durasi serupa (relativeRetentionPerformance). */
  rel: number | null;
};

export type TrafficSourceRow = { source: string; views: number; watchMinutes: number };

export type VideoFormat = "short" | "long";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

export const channels = pgTable("channels", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  customUrl: text("custom_url"),
  thumbnailUrl: text("thumbnail_url"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  uploadsPlaylistId: text("uploads_playlist_id"),
  subscriberCount: bigint("subscriber_count", { mode: "number" }),
  viewCount: bigint("view_count", { mode: "number" }),
  videoCount: integer("video_count"),
  /** Disimpan lokal saja. Jangan deploy database ini ke publik tanpa enkripsi. */
  refreshToken: text("refresh_token"),
  trafficSources: jsonb("traffic_sources").$type<TrafficSourceRow[]>(),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastSyncError: text("last_sync_error"),
  ...timestamps,
});

export const videos = pgTable(
  "videos",
  {
    id: text("id").primaryKey(),
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    format: text("format").$type<VideoFormat>().notNull().default("short"),
    privacyStatus: text("privacy_status"),
    thumbnailUrl: text("thumbnail_url"),
    tags: jsonb("tags").$type<string[]>(),
    pillar: text("pillar"),
    /** "auto" = ditebak dari judul/deskripsi, "manual" = dipilih sendiri (tidak ditimpa saat sync). */
    pillarSource: text("pillar_source").$type<"auto" | "manual">().notNull().default("auto"),
    viewCount: bigint("view_count", { mode: "number" }),
    likeCount: bigint("like_count", { mode: "number" }),
    commentCount: bigint("comment_count", { mode: "number" }),
    ...timestamps,
  },
  (t) => [index("videos_channel_published_idx").on(t.channelId, t.publishedAt)],
);

/** Snapshot metrik lifetime per video, satu baris per tanggal sync. */
export const videoMetrics = pgTable(
  "video_metrics",
  {
    id: serial("id").primaryKey(),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    snapshotDate: date("snapshot_date", { mode: "string" }).notNull(),
    views: integer("views").notNull().default(0),
    watchMinutes: real("watch_minutes").notNull().default(0),
    avgViewDurationSec: real("avg_view_duration_sec").notNull().default(0),
    /** Persen 0 – 100+ (Shorts bisa > 100 karena tonton ulang). */
    avgViewPct: real("avg_view_pct").notNull().default(0),
    subsGained: integer("subs_gained").notNull().default(0),
    subsLost: integer("subs_lost").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    shares: integer("shares").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("video_metrics_video_date_uq").on(t.videoId, t.snapshotDate)],
);

/** Metrik yang tidak tersedia di API (impressions, CTR, stayed to watch), diisi dari export CSV YouTube Studio. */
export const studioMetrics = pgTable("studio_metrics", {
  videoId: text("video_id")
    .primaryKey()
    .references(() => videos.id, { onDelete: "cascade" }),
  impressions: integer("impressions"),
  ctrPct: real("ctr_pct"),
  stayedToWatchPct: real("stayed_to_watch_pct"),
  sourceFile: text("source_file"),
  importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
});

export const channelDailyMetrics = pgTable(
  "channel_daily_metrics",
  {
    channelId: text("channel_id")
      .notNull()
      .references(() => channels.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    views: integer("views").notNull().default(0),
    watchMinutes: real("watch_minutes").notNull().default(0),
    avgViewDurationSec: real("avg_view_duration_sec").notNull().default(0),
    subsGained: integer("subs_gained").notNull().default(0),
    subsLost: integer("subs_lost").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.date] })],
);

export const retentionCurves = pgTable("retention_curves", {
  videoId: text("video_id")
    .primaryKey()
    .references(() => videos.id, { onDelete: "cascade" }),
  points: jsonb("points").$type<RetentionPoint[]>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).defaultNow().notNull(),
});

export const videoNotes = pgTable(
  "video_notes",
  {
    id: serial("id").primaryKey(),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("video_notes_video_idx").on(t.videoId)],
);

export type Channel = typeof channels.$inferSelect;
export type Video = typeof videos.$inferSelect;
export type VideoMetric = typeof videoMetrics.$inferSelect;
export type StudioMetric = typeof studioMetrics.$inferSelect;
export type ChannelDailyMetric = typeof channelDailyMetrics.$inferSelect;
export type VideoNote = typeof videoNotes.$inferSelect;
