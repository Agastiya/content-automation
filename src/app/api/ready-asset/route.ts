import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { resolveSafeReadyFolder } from "@/lib/ready-queue";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

/** Menyajikan preview thumbnail dari folder ready-to-upload lokal secara aman. */
export async function GET(request: NextRequest) {
  const folder = request.nextUrl.searchParams.get("folder") ?? "";
  const file = request.nextUrl.searchParams.get("file") ?? "";
  if (!folder || !file || file.includes("/") || file.includes("\\")) {
    return new NextResponse("Bad request", { status: 400 });
  }

  const ext = path.extname(file).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) return new NextResponse("Unsupported file type", { status: 400 });

  try {
    const folderPath = resolveSafeReadyFolder(folder);
    const filePath = path.resolve(folderPath, file);
    if (path.dirname(filePath) !== folderPath) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    const buf = await fs.readFile(filePath);
    return new NextResponse(buf, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
