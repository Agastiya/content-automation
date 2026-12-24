import { NextResponse, type NextRequest } from "next/server";
import { createOAuthClient } from "@/lib/google/auth";
import { OAUTH_NEXT_COOKIE, OAUTH_STATE_COOKIE } from "@/lib/config";
import { errorMessage, syncChannel, upsertChannelFromApi } from "@/lib/sync";

function back(request: NextRequest, params: Record<string, string>) {
  const rawNext = request.cookies.get(OAUTH_NEXT_COOKIE)?.value;
  const target = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const url = new URL(target, request.url);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const response = NextResponse.redirect(url);
  response.cookies.delete(OAUTH_STATE_COOKIE);
  response.cookies.delete(OAUTH_NEXT_COOKIE);
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const error = searchParams.get("error");
  if (error) return back(request, { error: `Login Google dibatalkan (${error}).` });

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const expected = request.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (!code || !state || !expected || state !== expected) {
    return back(request, { error: "State OAuth tidak cocok. Coba hubungkan ulang." });
  }

  try {
    const client = createOAuthClient();
    const { tokens } = await client.getToken(code);
    if (!tokens.access_token) throw new Error("Google tidak mengirim access token.");
    if (!tokens.refresh_token) {
      throw new Error(
        "Google tidak mengirim refresh token. Cabut akses aplikasi di myaccount.google.com/permissions lalu hubungkan ulang.",
      );
    }

    const channel = await upsertChannelFromApi(tokens.access_token, tokens.refresh_token);
    const result = await syncChannel(channel.id);
    return back(request, {
      connected: "1",
      message: `Terhubung ke ${channel.title} (izin upload & analitik aktif). ${result.videos} video disinkronkan.`,
    });
  } catch (err) {
    return back(request, { error: errorMessage(err) });
  }
}
