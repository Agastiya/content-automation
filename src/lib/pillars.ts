/**
 * Pilar konten channel. Ubah daftar ini sesuai channel kamu.
 * `keywords` dipakai untuk menebak pilar otomatis dari judul, deskripsi, dan tag video
 * (dicek berurutan, yang pertama cocok dipakai). Pilar yang dipilih manual tidak ditimpa saat sync.
 */
export const PILLARS = [
  { id: "andai-kata-pena", label: "Andai Kata Pena", keywords: ["andai kata pena", "#andaikatapena"] },
  { id: "kasus-pena", label: "Kasus Pena", keywords: ["kasus pena", "#kasuspena"] },
  { id: "investigasi-pena", label: "Investigasi Pena", keywords: ["investigasi pena", "#investigasipena"] },
  { id: "kisah-pena", label: "Kisah Pena", keywords: ["kisah pena", "#kisahpena"] },
  {
    id: "psikologi-mitos",
    label: "Psikologi & Mitos",
    keywords: ["psikologi & mitos", "psikologi dan mitos", "#psikologimitos", "#psikologi", "#mitos"],
  },
] as const;

export type PillarId = (typeof PILLARS)[number]["id"];

export const UNASSIGNED_PILLAR = "lainnya";

export function pillarLabel(id: string | null | undefined): string {
  if (!id || id === UNASSIGNED_PILLAR) return "Belum ditentukan";
  return PILLARS.find((p) => p.id === id)?.label ?? id;
}

export function guessPillar(text: string): PillarId | null {
  const haystack = text.toLowerCase();
  for (const pillar of PILLARS) {
    if (pillar.keywords.some((k) => haystack.includes(k))) return pillar.id;
  }
  return null;
}

export function isPillarId(value: string): value is PillarId {
  return PILLARS.some((p) => p.id === value);
}
