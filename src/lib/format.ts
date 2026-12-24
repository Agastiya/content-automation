const TZ = "Asia/Jakarta";

const intFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const compactFmt = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });
const dec1Fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : intFmt.format(n));
export const fmtCompact = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : compactFmt.format(n);
export const fmtDec = (n: number | null | undefined) => (n === null || n === undefined ? "–" : dec1Fmt.format(n));
export const fmtPct = (n: number | null | undefined) =>
  n === null || n === undefined ? "–" : `${dec1Fmt.format(n)}%`;

export function fmtDuration(totalSeconds: number | null | undefined): string {
  if (totalSeconds === null || totalSeconds === undefined) return "–";
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function fmtDate(value: string | Date | null | undefined): string {
  if (!value) return "–";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(
    new Date(value),
  );
}

export function fmtDateTime(value: string | Date | null | undefined): string {
  if (!value) return "–";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  }).format(new Date(value));
}

/** Label Bahasa Indonesia untuk dimensi insightTrafficSourceType. */
export const TRAFFIC_LABELS: Record<string, string> = {
  SHORTS: "Feed Shorts",
  YT_SEARCH: "Pencarian YouTube",
  RELATED_VIDEO: "Video yang disarankan",
  SUBSCRIBER: "Beranda & subscriber",
  YT_CHANNEL: "Halaman channel",
  YT_OTHER_PAGE: "Halaman YouTube lain",
  YT_PLAYLIST_PAGE: "Halaman playlist",
  PLAYLIST: "Playlist",
  EXT_URL: "Situs/aplikasi luar",
  NO_LINK_OTHER: "Langsung / tidak diketahui",
  NO_LINK_EMBEDDED: "Embed",
  NOTIFICATION: "Notifikasi",
  END_SCREEN: "End screen",
  ANNOTATION: "Kartu & anotasi",
  CAMPAIGN_CARD: "Kartu kampanye",
  HASHTAGS: "Halaman hashtag",
  SOUND_PAGE: "Halaman audio",
  VIDEO_REMIXES: "Remix",
  SHORTS_CONTENT_LINKS: "Link dari Shorts",
  ADVERTISING: "Iklan",
  PROMOTED: "Promosi",
  LIVE_REDIRECT: "Redirect live",
  IMMERSIVE_LIVE: "Live imersif",
};

export const trafficLabel = (source: string) => TRAFFIC_LABELS[source] ?? source;
