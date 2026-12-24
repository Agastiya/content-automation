import { NextResponse, type NextRequest } from "next/server";

const ALLOWED_HOSTS = new Set([
  "yt3.ggpht.com",
  "yt3.googleusercontent.com",
  "lh3.googleusercontent.com",
  "i.ytimg.com",
  "i9.ytimg.com",
]);

/**
 * Proxy khusus thumbnail/avatar resmi YouTube (dengan whitelist host ketat)
 * sebagai cadangan bila browser terkena rate-limit 429, blokir ekstensi, atau gagal akses yt3.ggpht.com.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("url");
  if (!raw) return new NextResponse("Missing url", { status: 400 });

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return new NextResponse("Invalid url", { status: 400 });
  }

  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return new NextResponse("Host not allowed", { status: 403 });
  }

  if (parsed.hostname === "yt3.ggpht.com") {
    parsed.hostname = "yt3.googleusercontent.com";
  }

  try {
    const upstream = await fetch(parsed, {
      headers: { Accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
    });
    if (!upstream.ok) {
      return new NextResponse("Upstream image failed", { status: upstream.status });
    }
    const contentType = upstream.headers.get("content-type") ?? "image/jpeg";
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return new NextResponse("Image fetch error", { status: 502 });
  }
}
