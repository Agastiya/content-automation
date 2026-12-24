"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const nf = new Intl.NumberFormat("id-ID");
const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

const axis = { fontSize: 12, fill: "#78716c" };

export function DailyViewsChart({ data }: { data: { date: string; views: number; subsNet: number }[] }) {
  if (data.length === 0) return <Empty text="Belum ada data harian. Jalankan sync." />;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="viewsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e11d48" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#e11d48" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#e7e5e4" vertical={false} />
          <XAxis dataKey="date" tick={axis} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
          <YAxis tick={axis} tickFormatter={(v: number) => compact.format(v)} width={48} />
          <Tooltip
            formatter={(value, name) => [nf.format(Number(value)), name === "views" ? "Views" : "Subs bersih"]}
            labelFormatter={(label) => `Tanggal ${label}`}
          />
          <Area type="monotone" dataKey="views" stroke="#e11d48" strokeWidth={2} fill="url(#viewsFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export type RetentionChartPoint = { pos: number; watch: number; rel: number | null; avg: number | null };

export function RetentionChart({
  data,
  durationSeconds,
  hookSecond,
  drops,
}: {
  data: RetentionChartPoint[];
  durationSeconds: number;
  hookSecond?: number;
  drops: { pos: number; watch: number; second: number }[];
}) {
  if (data.length === 0) {
    return <Empty text="Kurva retensi belum tersedia (biasanya butuh beberapa ratus views)." />;
  }
  const toSecond = (pos: number) => `${Math.round((pos / 100) * durationSeconds)}d`;
  const hasRel = data.some((d) => d.rel !== null);
  const hasAvg = data.some((d) => d.avg !== null);

  return (
    <div className="h-80 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
          <CartesianGrid stroke="#e7e5e4" vertical={false} />
          <XAxis
            dataKey="pos"
            type="number"
            domain={[0, 100]}
            ticks={[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]}
            tick={axis}
            tickFormatter={toSecond}
          />
          <YAxis tick={axis} tickFormatter={(v: number) => `${v}%`} width={48} domain={[0, "auto"]} />
          <Tooltip
            labelFormatter={(pos) => `Detik ${toSecond(Number(pos)).replace("d", "")} (${pos}% video)`}
            formatter={(value, name) => {
              const label =
                name === "watch" ? "Penonton bertahan" : name === "avg" ? "Rata-rata channel" : "Relatif vs YouTube";
              return [`${Math.round(Number(value))}%`, label];
            }}
          />
          <Legend
            formatter={(name) =>
              name === "watch" ? "Video ini" : name === "avg" ? "Rata-rata channel (format sama)" : "Relatif vs video sejenis (50 = median)"
            }
            wrapperStyle={{ fontSize: 12 }}
          />
          {hookSecond !== undefined && durationSeconds > 0 && (
            <ReferenceLine
              x={(hookSecond / durationSeconds) * 100}
              stroke="#a8a29e"
              strokeDasharray="4 4"
              label={{ value: "hook", position: "insideTopRight", fill: "#78716c", fontSize: 11 }}
            />
          )}
          {hasAvg && (
            <Line type="monotone" dataKey="avg" stroke="#a8a29e" strokeWidth={1.5} dot={false} connectNulls />
          )}
          {hasRel && (
            <Line
              type="monotone"
              dataKey="rel"
              stroke="#0284c7"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              dot={false}
              connectNulls
            />
          )}
          <Line type="monotone" dataKey="watch" stroke="#e11d48" strokeWidth={2.5} dot={false} />
          {drops.map((d) => (
            <ReferenceDot
              key={d.pos}
              x={d.pos}
              y={d.watch}
              r={5}
              fill="#f59e0b"
              stroke="#fff"
              label={{ value: `${d.second}d`, position: "top", fill: "#b45309", fontSize: 11 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GroupBarChart({ data }: { data: { label: string; medianViews: number; medianAvgViewPct: number }[] }) {
  if (data.length === 0) return <Empty text="Belum ada data." />;
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <CartesianGrid stroke="#e7e5e4" vertical={false} />
          <XAxis dataKey="label" tick={axis} interval={0} />
          <YAxis yAxisId="views" tick={axis} tickFormatter={(v: number) => compact.format(v)} width={48} />
          <YAxis yAxisId="pct" orientation="right" tick={axis} tickFormatter={(v: number) => `${v}%`} width={40} />
          <Tooltip
            formatter={(value, name) =>
              name === "medianViews"
                ? [nf.format(Math.round(Number(value))), "Median views"]
                : [`${Number(value).toFixed(1)}%`, "Median % ditonton"]
            }
          />
          <Bar yAxisId="views" dataKey="medianViews" fill="#e11d48" radius={[4, 4, 0, 0]} />
          <Bar yAxisId="pct" dataKey="medianAvgViewPct" fill="#fda4af" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="grid h-40 place-items-center rounded-lg border border-dashed border-stone-300 text-sm text-stone-500">
      {text}
    </div>
  );
}
