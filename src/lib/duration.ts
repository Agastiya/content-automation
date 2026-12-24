/** Ubah durasi ISO 8601 dari YouTube (mis. "PT1M42S", "P0D", "PT1H2M") menjadi detik. */
export function parseIsoDuration(iso: string): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
  if (!match) return 0;
  const [, d, h, m, s] = match;
  return Math.round(Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0));
}

/** YouTube Shorts maksimal 3 menit (sejak Oktober 2024). API tidak memberi flag Shorts, jadi pakai durasi. */
export const SHORTS_MAX_SECONDS = 180;
