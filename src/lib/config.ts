export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
];

export const UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
export const COMMENT_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

export const OAUTH_STATE_COOKIE = "ca_oauth_state";
export const OAUTH_NEXT_COOKIE = "ca_oauth_next";

export type GoogleConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** Variabel .env.local yang belum diisi. Ditampilkan di halaman setup. */
export function missingEnv(): string[] {
  const required = ["DATABASE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;
  return required.filter((key) => !process.env[key]?.trim());
}

export function googleConfig(): GoogleConfig {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum diisi di .env.local");
  }
  return {
    clientId,
    clientSecret,
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || "http://localhost:3000/api/auth/callback",
  };
}

/** Folder antrean paket siap unggah lokal (bisa diubah lewat READY_TO_UPLOAD_DIR di .env.local). */
export function readyToUploadDir(): string {
  return process.env.READY_TO_UPLOAD_DIR?.trim() || "D:\\Code\\content\\content\\ready-to-upload";
}
