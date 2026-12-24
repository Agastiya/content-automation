"use client";

import { useMemo, useState } from "react";

function buildCandidates(src: string | null | undefined): string[] {
  if (!src) return [];
  const list: string[] = [];
  // YouTube Data API v3 masih mengembalikan yt3.ggpht.com yang sering kena rate-limit 429 / timeout ISP;
  // youtube.com sendiri memakai yt3.googleusercontent.com untuk path yang sama.
  if (src.includes("://yt3.ggpht.com/")) {
    list.push(src.replace("://yt3.ggpht.com/", "://yt3.googleusercontent.com/"));
  }
  list.push(src);
  list.push(`/api/image?url=${encodeURIComponent(src)}`);
  return [...new Set(list)];
}

function initialsOf(label: string): string {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "YT";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function YtImage({
  src,
  label = "",
  variant = "thumb",
  className = "",
}: {
  src: string | null | undefined;
  label?: string;
  variant?: "avatar" | "thumb";
  className?: string;
}) {
  const candidates = useMemo(() => buildCandidates(src), [src]);
  const [state, setState] = useState<{ key: string | null | undefined; idx: number }>({ key: src, idx: 0 });
  const index = state.key === src ? state.idx : 0;

  if (candidates.length === 0 || index >= candidates.length) {
    return variant === "avatar" ? (
      <div
        aria-hidden
        className={`grid shrink-0 place-items-center bg-rose-600 text-sm font-semibold text-white select-none ${className}`}
      >
        {initialsOf(label)}
      </div>
    ) : (
      <div
        aria-hidden
        className={`grid shrink-0 place-items-center bg-stone-200 text-xs text-stone-400 select-none ${className}`}
      >
        ▶
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={candidates[index]}
      alt=""
      referrerPolicy="no-referrer"
      decoding="async"
      loading={variant === "avatar" ? "eager" : "lazy"}
      onError={() => setState({ key: src, idx: index + 1 })}
      className={`shrink-0 object-cover ${className}`}
    />
  );
}
