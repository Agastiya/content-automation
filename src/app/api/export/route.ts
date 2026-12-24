import { NextResponse, type NextRequest } from "next/server";
import { getChannel, loadChannelAnalysis } from "@/lib/queries";
import { subsPer1k, videoFindings } from "@/lib/insights";
import { pillarLabel } from "@/lib/pillars";
import { fmtDate, fmtDec, fmtDuration, fmtInt, fmtPct, trafficLabel } from "@/lib/format";

/**
 * Ringkasan analitik untuk dibaca manusia atau AI.
 * GET /api/export?format=md (default) | json
 */
export async function GET(request: NextRequest) {
  const channel = await getChannel();
  if (!channel) return NextResponse.json({ error: "Belum ada channel yang terhubung." }, { status: 404 });

  const a = await loadChannelAnalysis(channel.id);
  const videos = a.videos.map((v) => ({
    ...v,
    pillarLabel: pillarLabel(v.pillar),
    retention: a.retention.get(v.id) ?? null,
    findings: videoFindings(v, a.benchmarks, a.retention.get(v.id) ?? null),
  }));

  if (request.nextUrl.searchParams.get("format") === "json") {
    return NextResponse.json({
      channel: { id: channel.id, title: channel.title, subscribers: channel.subscriberCount, lastSyncedAt: channel.lastSyncedAt },
      totals28: a.totals28,
      benchmarks: a.benchmarks,
      channelFindings: a.findings,
      trafficSources: channel.trafficSources,
      pillarStats: a.pillarStats,
      durationStats: a.durationStats,
      videos,
    });
  }

  const lines: string[] = [];
  lines.push(`# Laporan analitik — ${channel.title}`, "");
  lines.push(`Disinkronkan: ${fmtDate(channel.lastSyncedAt)} · Subscriber: ${fmtInt(channel.subscriberCount)}`, "");
  lines.push("## 28 hari terakhir", "");
  lines.push(`- Views: ${fmtInt(a.totals28.views)} (28 hari sebelumnya: ${fmtInt(a.totals28.viewsPrev28)})`);
  lines.push(`- Watch time: ${fmtInt(a.totals28.watchMinutes / 60)} jam`);
  lines.push(`- Subscriber bersih: ${fmtInt(a.totals28.subsNet)}`, "");
  lines.push("## Patokan channel (median per video)", "");
  lines.push(`- Views: ${fmtInt(a.benchmarks.medianViews)}`);
  lines.push(`- Rata-rata % ditonton: ${fmtPct(a.benchmarks.medianAvgViewPct)}`);
  lines.push(`- Subscriber bersih / 1.000 views: ${fmtDec(a.benchmarks.medianSubsPer1k)}`);
  lines.push(`- Engagement: ${fmtPct(a.benchmarks.medianEngagement)}`, "");

  lines.push("## Temuan channel", "");
  for (const f of a.findings) {
    lines.push(`- **[${f.severity}] ${f.title}** — ${f.detail}${f.action ? ` → ${f.action}` : ""}`);
  }
  lines.push("");

  if (channel.trafficSources?.length) {
    lines.push("## Sumber traffic (28 hari)", "");
    const total = channel.trafficSources.reduce((s, t) => s + t.views, 0) || 1;
    for (const t of channel.trafficSources.slice(0, 8)) {
      lines.push(`- ${trafficLabel(t.source)}: ${fmtInt(t.views)} views (${fmtPct((t.views / total) * 100)})`);
    }
    lines.push("");
  }

  lines.push("## Per pilar", "", "| Pilar | Video | Median views | Median % ditonton |", "|---|---:|---:|---:|");
  for (const p of a.pillarStats) {
    lines.push(`| ${pillarLabel(p.key)} | ${p.count} | ${fmtInt(p.medianViews)} | ${fmtPct(p.medianAvgViewPct)} |`);
  }
  lines.push("");

  lines.push(
    "## Video",
    "",
    "| Tanggal | Judul | Pilar | Durasi | Views | % ditonton | Hook | Subs/1k | Stayed | CTR |",
    "|---|---|---|---:|---:|---:|---:|---:|---:|---:|",
  );
  for (const v of videos) {
    const subs1k = subsPer1k(v);
    lines.push(
      `| ${fmtDate(v.publishedAt)} | ${v.title.replace(/\|/g, "/")} | ${v.pillarLabel} | ${fmtDuration(v.durationSeconds)} | ${fmtInt(v.views)} | ${v.analyticsReady ? fmtPct(v.avgViewPct) : "Diproses"} | ${v.retention ? fmtPct(v.retention.hookRetention * 100) : "–"} | ${v.analyticsReady ? fmtDec(subs1k) : "–"} | ${fmtPct(v.stayedToWatchPct)} | ${fmtPct(v.ctrPct)} |`,
    );
  }
  lines.push("");

  lines.push("## Temuan per video", "");
  for (const v of videos.filter((x) => x.findings.length > 0)) {
    lines.push(`### ${v.title}`, "");
    if (v.retention?.drops.length) {
      lines.push(
        `Drop terbesar: ${v.retention.drops.map((d) => `detik ${d.second} (−${Math.round(d.drop * 100)}%)`).join(", ")}`,
        "",
      );
    }
    for (const f of v.findings) {
      lines.push(`- [${f.severity}] ${f.title} — ${f.detail}${f.action ? ` → ${f.action}` : ""}`);
    }
    lines.push("");
  }

  const filename = `analitik-${channel.title.replace(/[^\w-]+/g, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}.md`;
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
