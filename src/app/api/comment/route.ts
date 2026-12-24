import { NextResponse } from "next/server";
import { getAccessToken, ReauthRequiredError } from "@/lib/google/auth";
import { postTopLevelComment } from "@/lib/google/upload";
import { getChannel } from "@/lib/queries";
import { errorMessage } from "@/lib/sync";

export async function POST(request: Request) {
  try {
    const channel = await getChannel();
    if (!channel || !channel.refreshToken) {
      return NextResponse.json({ ok: false, error: "Channel belum terhubung.", reauth: true }, { status: 401 });
    }
    const body = (await request.json()) as { videoId?: string; comment?: string };
    const videoId = String(body.videoId ?? "").trim();
    const comment = String(body.comment ?? "").trim();
    if (!videoId || !comment) {
      return NextResponse.json({ ok: false, error: "ID video dan teks komentar wajib diisi." }, { status: 400 });
    }

    const token = await getAccessToken(channel.id);
    const commentId = await postTopLevelComment(token, videoId, comment);
    return NextResponse.json({ ok: true, commentId });
  } catch (error) {
    if (error instanceof ReauthRequiredError) {
      return NextResponse.json({ ok: false, error: error.message, reauth: true }, { status: 401 });
    }
    const msg = errorMessage(error);
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }
}
