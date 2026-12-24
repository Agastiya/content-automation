/** Parser CSV kecil (RFC 4180: kutip ganda, koma/titik koma, baris baru di dalam kutip). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type StudioRow = {
  videoId: string;
  impressions: number | null;
  ctrPct: number | null;
  stayedToWatchPct: number | null;
};

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function toNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  let s = raw.trim().replace(/%$/, "").replace(/\s/g, "");
  if (s === "" || s === "-" || s === "–") return null;
  // "4,5" (desimal koma) → "4.5"; "1,234" / "1.234" (ribuan) → 1234
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Baca "Table data.csv" dari YouTube Studio > Analytics > Advanced mode > Export.
 * Mendukung header Bahasa Inggris dan Indonesia.
 */
export function parseStudioCsv(text: string): { rows: StudioRow[]; columns: Record<string, string | null> } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], columns: {} };
  const headers = table[0].map((h) => h.trim().toLowerCase());

  const find = (test: (h: string) => boolean) => {
    const i = headers.findIndex(test);
    return i >= 0 ? i : null;
  };
  const idCol = find((h) => ["content", "konten", "video", "video id", "id video"].includes(h));
  const impCol = find((h) => h === "impressions" || h === "impresi");
  const ctrCol = find((h) => h.includes("click-through") || h.includes("klik-tayang") || h.includes("rasio klik"));
  const stayedCol = find(
    (h) => h.includes("stayed") || h.includes("swiped") || h.includes("tetap menonton") || h.includes("digeser"),
  );

  const columns = {
    id: idCol === null ? null : table[0][idCol],
    impressions: impCol === null ? null : table[0][impCol],
    ctr: ctrCol === null ? null : table[0][ctrCol],
    stayedToWatch: stayedCol === null ? null : table[0][stayedCol],
  };
  if (idCol === null) return { rows: [], columns };

  const rows: StudioRow[] = [];
  for (const r of table.slice(1)) {
    const id = r[idCol]?.trim();
    if (!id || !VIDEO_ID.test(id)) continue; // lewati baris "Total"
    rows.push({
      videoId: id,
      impressions: impCol === null ? null : toNumber(r[impCol]),
      ctrPct: ctrCol === null ? null : toNumber(r[ctrCol]),
      stayedToWatchPct: stayedCol === null ? null : toNumber(r[stayedCol]),
    });
  }
  return { rows, columns };
}
