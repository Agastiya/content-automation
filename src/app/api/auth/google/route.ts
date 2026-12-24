import { randomBytes } from "node:crypto";
import { connection, NextResponse, type NextRequest } from "next/server";
import { buildConsentUrl } from "@/lib/google/auth";
import { OAUTH_NEXT_COOKIE, OAUTH_STATE_COOKIE, missingEnv } from "@/lib/config";

function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

export async function GET(request: NextRequest) {
  await connection();
  const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
  const missing = missingEnv().filter((k) => k.startsWith("GOOGLE_"));
  if (missing.length > 0) {
    const message = `Isi dulu ${missing.join(", ")} di .env.local`;
    return NextResponse.redirect(new URL(`${nextPath}?error=${encodeURIComponent(message)}`, request.url));
  }

  const state = randomBytes(16).toString("hex");
  const response = NextResponse.redirect(buildConsentUrl(state));
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  response.cookies.set(OAUTH_NEXT_COOKIE, nextPath, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
