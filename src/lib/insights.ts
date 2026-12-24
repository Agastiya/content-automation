/**
 * Mesin analisis sederhana berbasis aturan (heuristik).
 * File ini sengaja tanpa import supaya bisa dites langsung dengan `node --test`.
 * Ambang batas di bawah adalah patokan kasar untuk channel kecil–menengah,
 * bukan angka resmi YouTube. Sesuaikan dengan data channel kamu seiring waktu.
 */

export type Severity = "good" | "warn" | "bad" | "info";
export type Finding = { severity: Severity; title: string; detail: string; action?: string };

export type VideoStats = {
  id: string;
  title: string;
  publishedAt: string;
  durationSeconds: number;
  format: "short" | "long";
  pillar: string | null;
  views: number;
  analyticsViews: number;
  analyticsReady: boolean;
  avgViewPct: number;
  avgViewDurationSec: number;
  subsGained: number;
  subsLost: number;
  likes: number;
  comments: number;
  shares: number;
  ctrPct: number | null;
  stayedToWatchPct: number | null;
};

export type RetentionPoint = { ratio: number; watch: number; rel: number | null };

export type RetentionDrop = { ratio: number; second: number; drop: number };

export type RetentionAnalysis = {
  hookSecond: number;
  hookRetention: number;
  midRetention: number;
  endRetention: number;
  avgRelative: number | null;
  drops: RetentionDrop[];
};

export type Benchmarks = {
  videoCount: number;
  analyticsCount: number;
  medianViews: number;
  medianAvgViewPct: number;
  medianSubsPer1k: number;
  medianEngagement: number;
};

export const THRESHOLDS = {
  /** Video dengan views di bawah ini dianggap belum cukup data. */
  minViews: 100,
  hookSecondShort: 3,
  hookSecondLong: 30,
  hookGoodShort: 0.85,
  hookWeakShort: 0.7,
  hookGoodLong: 0.7,
  hookWeakLong: 0.55,
  /** Penurunan minimal (poin rasio) supaya dianggap "drop" yang layak diperhatikan. */
  dropNotable: 0.06,
  stayedGood: 70,
  stayedWeak: 55,
  ctrGood: 6,
  ctrWeak: 3,
  uploadGapWarnDays: 7,
} as const;

// ---------------------------------------------------------------------------
// Helper statistik
// ---------------------------------------------------------------------------

export function median(xs: number[]): number {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const subsPer1k = (
  v: Pick<VideoStats, "views" | "analyticsViews" | "analyticsReady" | "subsGained" | "subsLost">,
) => {
  if (!v.analyticsReady) return 0;
  const base = v.analyticsViews > 0 ? v.analyticsViews : v.views;
  return base > 0 ? ((v.subsGained - v.subsLost) / base) * 1000 : 0;
};

export const engagementRate = (v: Pick<VideoStats, "views" | "likes" | "comments" | "shares">) =>
  v.views > 0 ? ((v.likes + v.comments + v.shares) / v.views) * 100 : 0;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const round1 = (x: number) => Math.round(x * 10) / 10;

export function computeBenchmarks(videos: VideoStats[]): Benchmarks {
  const withViews = videos.filter((v) => v.views > 0);
  const withAnalytics = videos.filter((v) => v.analyticsReady);
  return {
    videoCount: withViews.length,
    analyticsCount: withAnalytics.length,
    medianViews: median(withViews.map((v) => v.views)),
    medianAvgViewPct: median(withAnalytics.map((v) => v.avgViewPct)),
    medianSubsPer1k: median(withAnalytics.map(subsPer1k)),
    medianEngagement: median(withViews.map(engagementRate)),
  };
}

// ---------------------------------------------------------------------------
// Retensi
// ---------------------------------------------------------------------------

/** Nilai audienceWatchRatio di posisi `ratio` (interpolasi linear). */
export function watchAt(points: RetentionPoint[], ratio: number): number {
  if (points.length === 0) return 0;
  if (ratio <= points[0].ratio) return points[0].watch;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (ratio <= b.ratio) {
      const t = (ratio - a.ratio) / (b.ratio - a.ratio || 1);
      return a.watch + (b.watch - a.watch) * t;
    }
  }
  return points[points.length - 1].watch;
}

export function analyzeRetention(
  points: RetentionPoint[],
  durationSeconds: number,
  format: "short" | "long",
): RetentionAnalysis | null {
  if (points.length < 5 || durationSeconds <= 0) return null;
  const sorted = [...points].sort((a, b) => a.ratio - b.ratio);

  const hookSecond = Math.min(
    format === "short" ? THRESHOLDS.hookSecondShort : THRESHOLDS.hookSecondLong,
    durationSeconds * 0.5,
  );
  const hookRatio = hookSecond / durationSeconds;

  // Drop terbesar setelah fase hook (hook dinilai terpisah).
  const candidates: RetentionDrop[] = [];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].ratio <= hookRatio || sorted[i].ratio >= 0.97) continue;
    const drop = sorted[i - 1].watch - sorted[i].watch;
    if (drop > 0) {
      candidates.push({ ratio: sorted[i].ratio, second: Math.round(sorted[i].ratio * durationSeconds), drop });
    }
  }
  candidates.sort((a, b) => b.drop - a.drop);
  const drops: RetentionDrop[] = [];
  for (const c of candidates) {
    if (drops.some((d) => Math.abs(d.ratio - c.ratio) < 0.05)) continue;
    drops.push(c);
    if (drops.length === 3) break;
  }

  const rels = sorted.map((p) => p.rel).filter((r): r is number => r !== null && Number.isFinite(r));

  return {
    hookSecond: Math.round(hookSecond),
    hookRetention: watchAt(sorted, hookRatio),
    midRetention: watchAt(sorted, 0.5),
    endRetention: watchAt(sorted, 0.95),
    avgRelative: rels.length > 0 ? rels.reduce((a, b) => a + b, 0) / rels.length : null,
    drops,
  };
}

// ---------------------------------------------------------------------------
// Temuan per video
// ---------------------------------------------------------------------------

export function videoFindings(v: VideoStats, bench: Benchmarks, retention: RetentionAnalysis | null): Finding[] {
  const out: Finding[] = [];
  const isShort = v.format === "short";

  if (v.views > 0 && !v.analyticsReady) {
    out.push({
      severity: "info",
      title: "Laporan retensi masih diproses YouTube",
      detail:
        "Views real-time sudah masuk dari YouTube Data API, tetapi metrik retensi & subscriber di YouTube Analytics API memiliki jeda 48–72 jam setelah video tayang.",
    });
  } else if (v.views < THRESHOLDS.minViews) {
    out.push({
      severity: "info",
      title: "Data masih sedikit",
      detail: `Baru ${v.views} views. Angka retensi dan konversi masih bisa berubah banyak.`,
    });
  }

  // Retensi rata-rata dibanding channel sendiri.
  if (v.analyticsReady && bench.analyticsCount >= 3 && bench.medianAvgViewPct > 0) {
    const ratio = v.avgViewPct / bench.medianAvgViewPct;
    if (ratio >= 1.15) {
      out.push({
        severity: "good",
        title: "Retensi di atas rata-rata channel",
        detail: `Rata-rata ditonton ${round1(v.avgViewPct)}% vs median channel ${round1(bench.medianAvgViewPct)}%.`,
        action: "Pelajari struktur hook & pacing video ini, lalu jadikan template.",
      });
    } else if (ratio <= 0.85) {
      out.push({
        severity: "bad",
        title: "Retensi di bawah rata-rata channel",
        detail: `Rata-rata ditonton ${round1(v.avgViewPct)}% vs median channel ${round1(bench.medianAvgViewPct)}%.`,
        action: "Lihat kurva retensi di bawah untuk menemukan titik penonton pergi.",
      });
    }
  }

  if (retention) {
    const good = isShort ? THRESHOLDS.hookGoodShort : THRESHOLDS.hookGoodLong;
    const weak = isShort ? THRESHOLDS.hookWeakShort : THRESHOLDS.hookWeakLong;
    const h = retention.hookRetention;
    out.push(
      h >= good
        ? {
            severity: "good",
            title: "Hook kuat",
            detail: `${pct(h)} penonton masih bertahan di detik ke-${retention.hookSecond}.`,
          }
        : {
            severity: h >= weak ? "warn" : "bad",
            title: h >= weak ? "Hook cukup, masih bisa lebih tajam" : "Hook lemah",
            detail: `Hanya ${pct(h)} penonton bertahan sampai detik ke-${retention.hookSecond}.`,
            action: isShort
              ? "Buka langsung dengan konflik, ketidakadilan, atau pertanyaan tajam di 1–2 detik pertama. Hindari salam/eksposisi."
              : "Langsung tunjukkan janji video di 15 detik pertama; potong intro dan basa-basi.",
          },
    );

    const big = retention.drops.find((d) => d.drop >= THRESHOLDS.dropNotable);
    if (big) {
      out.push({
        severity: "warn",
        title: `Penonton banyak pergi di sekitar detik ${big.second}`,
        detail: `Retensi turun ${pct(big.drop)} dalam satu segmen (posisi ${pct(big.ratio)} video).`,
        action:
          "Cek naskah dan visual di detik itu: transisi lambat, informasi diulang, adegan statis, atau payoff ditunda terlalu lama.",
      });
    }

    if (retention.avgRelative !== null) {
      const r = retention.avgRelative;
      if (r >= 0.6) {
        out.push({
          severity: "good",
          title: "Lebih baik dari video sejenis di YouTube",
          detail: `Skor retensi relatif ${round1(r * 100)}/100 (50 = median video YouTube dengan durasi serupa).`,
        });
      } else if (r <= 0.4) {
        out.push({
          severity: "bad",
          title: "Kalah dari video sejenis di YouTube",
          detail: `Skor retensi relatif ${round1(r * 100)}/100 (50 = median video YouTube dengan durasi serupa).`,
          action: "Coba durasi lebih pendek atau pacing lebih cepat (ganti visual tiap 2–3 detik).",
        });
      }
    }

    if (isShort && retention.endRetention >= 0.7) {
      out.push({
        severity: "good",
        title: "Ending menahan penonton",
        detail: `${pct(retention.endRetention)} penonton masih ada di akhir video (termasuk tonton ulang/loop).`,
      });
    } else if (retention.endRetention < 0.3) {
      out.push({
        severity: "warn",
        title: "Banyak yang tidak sampai akhir",
        detail: `Hanya ${pct(retention.endRetention)} penonton tersisa di 95% durasi.`,
        action: "Letakkan payoff/twist lebih dekat ke akhir dan buat penutup yang singkat.",
      });
    }
  }

  // Konversi subscriber.
  if (v.analyticsReady && v.views >= THRESHOLDS.minViews && bench.analyticsCount >= 3) {
    const s = subsPer1k(v);
    if (bench.medianSubsPer1k > 0 && s >= bench.medianSubsPer1k * 1.5) {
      out.push({
        severity: "good",
        title: "Konversi subscriber tinggi",
        detail: `${round1(s)} subscriber bersih per 1.000 views (median channel ${round1(bench.medianSubsPer1k)}).`,
        action: "Topik/format ini membuat orang ingin melihat lebih banyak; buat lanjutan atau seri.",
      });
    } else if (s <= bench.medianSubsPer1k * 0.5) {
      out.push({
        severity: "warn",
        title: "Konversi subscriber rendah",
        detail: `${round1(s)} subscriber bersih per 1.000 views (median channel ${round1(bench.medianSubsPer1k)}).`,
        action: "Pastikan identitas channel/seri jelas dan ada alasan untuk menonton episode berikutnya.",
      });
    }
  }

  // Engagement.
  if (v.views >= THRESHOLDS.minViews && bench.medianEngagement > 0) {
    const e = engagementRate(v);
    if (e <= bench.medianEngagement * 0.6) {
      out.push({
        severity: "info",
        title: "Interaksi rendah",
        detail: `Engagement ${round1(e)}% (likes+komentar+share / views), median channel ${round1(bench.medianEngagement)}%.`,
        action: "Tutup dengan pertanyaan spesifik yang mudah dijawab di komentar.",
      });
    }
  }

  // Metrik dari CSV YouTube Studio.
  if (isShort && v.stayedToWatchPct !== null) {
    const s = v.stayedToWatchPct;
    out.push({
      severity: s >= THRESHOLDS.stayedGood ? "good" : s >= THRESHOLDS.stayedWeak ? "warn" : "bad",
      title: `Stayed to watch ${round1(s)}%`,
      detail: "Persentase orang yang tidak langsung swipe saat Shorts muncul di feed.",
      action: s < THRESHOLDS.stayedGood ? "Frame pertama + kalimat pertama harus langsung memancing rasa penasaran." : undefined,
    });
  }
  if (!isShort && v.ctrPct !== null) {
    const c = v.ctrPct;
    out.push({
      severity: c >= THRESHOLDS.ctrGood ? "good" : c >= THRESHOLDS.ctrWeak ? "info" : "bad",
      title: `CTR thumbnail ${round1(c)}%`,
      detail: "Persentase impresi yang berujung klik.",
      action: c < THRESHOLDS.ctrWeak ? "Perbaiki pasangan judul + thumbnail: 3–4 kata kontras, satu emosi jelas." : undefined,
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Temuan level channel
// ---------------------------------------------------------------------------

export type ChannelExtras = {
  views28: number;
  viewsPrev28: number;
  retention: Map<string, RetentionAnalysis>;
  pillarLabel: (id: string) => string;
  now?: Date;
};

export type GroupStat = { key: string; count: number; medianViews: number; medianAvgViewPct: number };

export function groupStats(videos: VideoStats[], keyOf: (v: VideoStats) => string | null): GroupStat[] {
  const groups = new Map<string, VideoStats[]>();
  for (const v of videos) {
    const key = keyOf(v);
    if (!key || v.views <= 0) continue;
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      key,
      count: list.length,
      medianViews: median(list.map((v) => v.views)),
      medianAvgViewPct: median(list.filter((v) => v.analyticsReady).map((v) => v.avgViewPct)),
    }))
    .sort((a, b) => b.medianViews - a.medianViews);
}

export function durationBucket(v: Pick<VideoStats, "durationSeconds" | "format">): string {
  const s = v.durationSeconds;
  if (v.format === "short") {
    if (s < 60) return "< 60 dtk";
    if (s < 90) return "60–89 dtk";
    if (s < 120) return "90–119 dtk";
    return "120–180 dtk";
  }
  if (s < 300) return "3–5 mnt";
  if (s < 600) return "5–10 mnt";
  if (s < 1200) return "10–20 mnt";
  return "> 20 mnt";
}

export function channelFindings(videos: VideoStats[], bench: Benchmarks, extras: ChannelExtras): Finding[] {
  const out: Finding[] = [];
  const now = extras.now ?? new Date();

  if (bench.videoCount < 3) {
    out.push({
      severity: "info",
      title: "Butuh lebih banyak data",
      detail: "Minimal 3 video dengan views supaya perbandingan antar video bermakna.",
    });
    return out;
  }

  // Tren 28 hari.
  if (extras.viewsPrev28 > 0) {
    const change = (extras.views28 - extras.viewsPrev28) / extras.viewsPrev28;
    if (change >= 0.2) {
      out.push({
        severity: "good",
        title: `Views 28 hari naik ${pct(change)}`,
        detail: `${extras.views28.toLocaleString("id-ID")} vs ${extras.viewsPrev28.toLocaleString("id-ID")} pada 28 hari sebelumnya.`,
      });
    } else if (change <= -0.2) {
      out.push({
        severity: "warn",
        title: `Views 28 hari turun ${pct(-change)}`,
        detail: `${extras.views28.toLocaleString("id-ID")} vs ${extras.viewsPrev28.toLocaleString("id-ID")} pada 28 hari sebelumnya.`,
        action: "Cek apakah jadwal upload berkurang atau video terbaru retensinya lebih rendah.",
      });
    }
  }

  // Konsistensi upload.
  const dates = videos.map((v) => new Date(v.publishedAt).getTime()).sort((a, b) => b - a);
  if (dates.length > 0) {
    const sinceLast = (now.getTime() - dates[0]) / 86_400_000;
    const gaps = dates.slice(0, 9).flatMap((d, i, arr) => (i === 0 ? [] : [(arr[i - 1] - d) / 86_400_000]));
    const medianGap = median(gaps);
    if (sinceLast > THRESHOLDS.uploadGapWarnDays) {
      out.push({
        severity: "warn",
        title: `Sudah ${Math.floor(sinceLast)} hari tanpa upload`,
        detail: "Jeda panjang biasanya menurunkan distribusi ke subscriber dan feed.",
        action: "Siapkan stok 2–3 video supaya jadwal tidak bolong.",
      });
    } else if (gaps.length >= 3 && medianGap > THRESHOLDS.uploadGapWarnDays) {
      out.push({
        severity: "warn",
        title: "Jadwal upload jarang",
        detail: `Median jeda antar upload ${round1(medianGap)} hari.`,
      });
    }
  }

  // Pilar konten.
  const pillars = groupStats(videos, (v) => v.pillar).filter((g) => g.count >= 2);
  if (pillars.length >= 2) {
    const best = pillars[0];
    const worst = pillars[pillars.length - 1];
    if (worst.medianViews > 0 && best.medianViews / worst.medianViews >= 1.5) {
      out.push({
        severity: "info",
        title: `Pilar terkuat: ${extras.pillarLabel(best.key)}`,
        detail: `Median ${Math.round(best.medianViews).toLocaleString("id-ID")} views vs ${extras.pillarLabel(worst.key)} ${Math.round(worst.medianViews).toLocaleString("id-ID")} views.`,
        action: `Pertimbangkan menambah porsi ${extras.pillarLabel(best.key)} atau meminjam format hook-nya untuk ${extras.pillarLabel(worst.key)}.`,
      });
    }
  }
  const untagged = videos.filter((v) => !v.pillar).length;
  if (untagged > 0) {
    out.push({
      severity: "info",
      title: `${untagged} video belum punya pilar`,
      detail: "Pilih pilar di halaman detail video supaya perbandingan antar pilar akurat.",
    });
  }

  // Durasi ideal.
  const buckets = groupStats(videos, (v) => `${v.format}:${durationBucket(v)}`).filter((g) => g.count >= 2);
  if (buckets.length >= 2) {
    const byRetention = [...buckets].sort((a, b) => b.medianAvgViewPct - a.medianAvgViewPct)[0];
    const [fmt, label] = byRetention.key.split(":");
    out.push({
      severity: "info",
      title: `Durasi dengan retensi terbaik: ${label} (${fmt === "short" ? "Shorts" : "video panjang"})`,
      detail: `Median ditonton ${round1(byRetention.medianAvgViewPct)}% dari ${byRetention.count} video.`,
    });
  }

  // Pola hook di seluruh channel.
  const hooks = videos
    .filter((v) => v.format === "short")
    .map((v) => extras.retention.get(v.id)?.hookRetention)
    .filter((h): h is number => h !== undefined);
  if (hooks.length >= 3) {
    const m = median(hooks);
    if (m < THRESHOLDS.hookWeakShort) {
      out.push({
        severity: "bad",
        title: "Hook lemah secara konsisten",
        detail: `Median penonton yang bertahan di detik ke-3: ${pct(m)}.`,
        action: "Prioritas #1: tulis 3 opsi hook per video dan pilih yang paling memancing konflik/penasaran.",
      });
    } else if (m >= THRESHOLDS.hookGoodShort) {
      out.push({
        severity: "good",
        title: "Hook channel sudah kuat",
        detail: `Median penonton yang bertahan di detik ke-3: ${pct(m)}. Fokus berikutnya: pacing tengah video.`,
      });
    }
  }

  // Video yang tertinggal.
  const laggards = videos
    .filter((v) => v.analyticsReady && v.views >= THRESHOLDS.minViews && v.avgViewPct < bench.medianAvgViewPct * 0.8)
    .sort((a, b) => a.avgViewPct - b.avgViewPct);
  if (laggards.length > 0) {
    out.push({
      severity: "warn",
      title: `${laggards.length} video retensinya jauh di bawah median`,
      detail: laggards
        .slice(0, 3)
        .map((v) => `“${v.title}” (${round1(v.avgViewPct)}%)`)
        .join(", "),
      action: "Buka detail video tersebut dan bandingkan kurva retensinya dengan video terbaik.",
    });
  }

  return out;
}
