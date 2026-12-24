import { OAuth2Client } from "google-auth-library";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { COMMENT_SCOPE, GOOGLE_SCOPES, UPLOAD_SCOPE, googleConfig } from "@/lib/config";

export class ReauthRequiredError extends Error {
  constructor(message = "Akses Google kedaluwarsa. Hubungkan ulang channel.") {
    super(message);
    this.name = "ReauthRequiredError";
  }
}

export function createOAuthClient(): OAuth2Client {
  const cfg = googleConfig();
  return new OAuth2Client({
    clientId: cfg.clientId,
    clientSecret: cfg.clientSecret,
    redirectUri: cfg.redirectUri,
  });
}

export function buildConsentUrl(state: string): string {
  return createOAuthClient().generateAuthUrl({
    access_type: "offline",
    // `consent` memastikan Google selalu mengirim refresh_token.
    prompt: "consent",
    include_granted_scopes: true,
    scope: GOOGLE_SCOPES,
    state,
  });
}

/** Tukar refresh token tersimpan menjadi access token yang masih berlaku. */
export async function getAccessToken(channelId: string): Promise<string> {
  const [channel] = await db
    .select({ refreshToken: schema.channels.refreshToken })
    .from(schema.channels)
    .where(eq(schema.channels.id, channelId));

  if (!channel?.refreshToken) throw new ReauthRequiredError("Channel belum terhubung ke Google.");

  const client = createOAuthClient();
  client.setCredentials({ refresh_token: channel.refreshToken });
  try {
    const { token } = await client.getAccessToken();
    if (!token) throw new ReauthRequiredError();
    return token;
  } catch (error) {
    // invalid_grant: token dicabut atau kedaluwarsa (mode "Testing" OAuth = ±7 hari).
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("invalid_grant")) throw new ReauthRequiredError();
    throw error;
  }
}

export type TokenPermissionStatus = {
  valid: boolean;
  canUpload: boolean;
  canComment: boolean;
};

/** Cek apakah access token channel saat ini sudah memiliki scope upload & komentar. */
export async function checkChannelPermissions(channelId: string): Promise<TokenPermissionStatus> {
  try {
    const token = await getAccessToken(channelId);
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    });
    if (!res.ok) return { valid: false, canUpload: false, canComment: false };
    const data = (await res.json()) as { scope?: string };
    const scopes = new Set((data.scope ?? "").split(/\s+/).filter(Boolean));
    const hasForceSsl = scopes.has(COMMENT_SCOPE);
    return {
      valid: true,
      canUpload: scopes.has(UPLOAD_SCOPE) || hasForceSsl,
      canComment: hasForceSsl,
    };
  } catch {
    return { valid: false, canUpload: false, canComment: false };
  }
}
