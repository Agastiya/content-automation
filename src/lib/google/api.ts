export class GoogleApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public reason?: string,
  ) {
    super(message);
    this.name = "GoogleApiError";
  }
}

type Params = Record<string, string | number | boolean | undefined>;

async function googleGet<T>(baseUrl: string, path: string, token: string, params: Params): Promise<T> {
  const url = new URL(path, baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    let message = `${res.status} ${res.statusText}`;
    let reason: string | undefined;
    try {
      const body = (await res.json()) as {
        error?: { message?: string; errors?: { reason?: string }[] };
      };
      message = body.error?.message ?? message;
      reason = body.error?.errors?.[0]?.reason;
    } catch {
      // body bukan JSON
    }
    throw new GoogleApiError(res.status, message, reason);
  }
  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// YouTube Data API v3
// ---------------------------------------------------------------------------

const DATA_API = "https://www.googleapis.com/youtube/v3/";

type Thumbnails = Partial<Record<"default" | "medium" | "high" | "standard" | "maxres", { url: string }>>;

export type YtChannel = {
  id: string;
  snippet: { title: string; customUrl?: string; publishedAt: string; thumbnails: Thumbnails };
  statistics?: { viewCount?: string; subscriberCount?: string; videoCount?: string };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
};

export type YtVideo = {
  id: string;
  snippet: {
    title: string;
    description: string;
    publishedAt: string;
    thumbnails: Thumbnails;
    tags?: string[];
  };
  contentDetails: { duration: string };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  status?: { privacyStatus?: string; publishAt?: string };
};

type ListResponse<T> = { items?: T[]; nextPageToken?: string };

export async function getMyChannel(token: string): Promise<YtChannel> {
  const data = await googleGet<ListResponse<YtChannel>>(DATA_API, "channels", token, {
    part: "snippet,statistics,contentDetails",
    mine: true,
  });
  const channel = data.items?.[0];
  if (!channel) throw new Error("Akun Google ini tidak punya channel YouTube.");
  return channel;
}

export async function listUploadIds(token: string, uploadsPlaylistId: string): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const data = await googleGet<ListResponse<{ contentDetails: { videoId: string } }>>(
      DATA_API,
      "playlistItems",
      token,
      { part: "contentDetails", playlistId: uploadsPlaylistId, maxResults: 50, pageToken },
    );
    for (const item of data.items ?? []) ids.push(item.contentDetails.videoId);
    pageToken = data.nextPageToken;
  } while (pageToken);
  return ids;
}

export async function getVideos(token: string, ids: string[]): Promise<YtVideo[]> {
  const result: YtVideo[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const data = await googleGet<ListResponse<YtVideo>>(DATA_API, "videos", token, {
      part: "snippet,contentDetails,statistics,status",
      id: ids.slice(i, i + 50).join(","),
      maxResults: 50,
    });
    result.push(...(data.items ?? []));
  }
  return result;
}

export function bestThumbnail(thumbnails: Thumbnails): string | null {
  const raw =
    thumbnails.medium?.url ?? thumbnails.high?.url ?? thumbnails.default?.url ?? thumbnails.standard?.url ?? null;
  return raw ? raw.replace("://yt3.ggpht.com/", "://yt3.googleusercontent.com/") : null;
}

// ---------------------------------------------------------------------------
// YouTube Analytics API v2
// ---------------------------------------------------------------------------

const ANALYTICS_API = "https://youtubeanalytics.googleapis.com/v2/";

type ReportResponse = {
  columnHeaders?: { name: string }[];
  rows?: (string | number)[][];
};

export type ReportRow = Record<string, string | number>;

export type ReportQuery = {
  startDate: string;
  endDate: string;
  metrics: string[];
  dimensions?: string[];
  filters?: string;
  sort?: string;
  maxResults?: number;
};

/** Jalankan satu report Analytics API dan ubah baris array menjadi objek bernama. */
export async function queryReport(token: string, q: ReportQuery): Promise<ReportRow[]> {
  const rows: ReportRow[] = [];
  let startIndex = 1;
  for (;;) {
    const data = await googleGet<ReportResponse>(ANALYTICS_API, "reports", token, {
      ids: "channel==MINE",
      startDate: q.startDate,
      endDate: q.endDate,
      metrics: q.metrics.join(","),
      dimensions: q.dimensions?.join(","),
      filters: q.filters,
      sort: q.sort,
      maxResults: q.maxResults,
      startIndex: q.maxResults ? startIndex : undefined,
    });
    const headers = (data.columnHeaders ?? []).map((h) => h.name);
    const page = (data.rows ?? []).map((row) =>
      Object.fromEntries(row.map((value, i) => [headers[i], value])),
    );
    rows.push(...page);
    // Hanya report dengan maxResults yang dipaginasi.
    if (!q.maxResults || page.length < q.maxResults) break;
    startIndex += q.maxResults;
  }
  return rows;
}
