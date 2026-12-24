import { Card, Code, Notice } from "@/components/ui";
import type { DbStatus } from "@/lib/queries";

export function SetupCard({
  missing,
  dbStatus,
  redirectUri,
}: {
  missing: string[];
  dbStatus: DbStatus | null;
  redirectUri: string;
}) {
  const envDone = missing.length === 0;
  const dbDone = dbStatus?.ok === true;
  const canConnect = envDone && dbDone;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Siapkan Content Automation</h1>
        <p className="mt-1 text-sm text-stone-600">
          Ikuti 3 langkah di bawah satu kali saja untuk menghubungkan PostgreSQL lokal dan channel YouTube kamu.
        </p>
      </div>

      {/* Langkah 1: .env.local */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <StepBadge done={envDone} n={1} />
            Isi konfigurasi <Code>.env.local</Code>
          </span>
        }
        subtitle="Salin .env.example menjadi .env.local di root project, lalu isi kredensial lokal."
      >
        {envDone ? (
          <Notice tone="success">Semua variabel environment wajib sudah terisi.</Notice>
        ) : (
          <div className="space-y-3 text-sm text-stone-700">
            <Notice tone="info">
              Belum terisi: <strong>{missing.join(", ")}</strong>
            </Notice>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Buka{" "}
                <a
                  href="https://console.cloud.google.com/apis/library"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-rose-700 underline"
                >
                  Google Cloud Console
                </a>{" "}
                → aktifkan <strong>YouTube Data API v3</strong> dan <strong>YouTube Analytics API</strong>.
              </li>
              <li>
                Di menu <strong>OAuth consent screen</strong>, pilih mode <strong>Testing</strong> lalu tambahkan email
                Google channel kamu ke daftar <strong>Test users</strong>.
              </li>
              <li>
                Di menu <strong>Credentials</strong> → <strong>Create Credentials → OAuth client ID</strong> → pilih{" "}
                <strong>Web application</strong>, lalu tambahkan Authorized redirect URI persis seperti ini:
                <div className="mt-1">
                  <Code>{redirectUri}</Code>
                </div>
              </li>
              <li>
                Salin Client ID & Client Secret ke <Code>.env.local</Code>, lalu restart <Code>npm run dev</Code>.
              </li>
            </ol>
          </div>
        )}
      </Card>

      {/* Langkah 2: PostgreSQL */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <StepBadge done={dbDone} n={2} />
            Siapkan database PostgreSQL & tabel
          </span>
        }
        subtitle="Pastikan service PostgreSQL menyala dan skema Drizzle sudah didorong ke database."
      >
        {!dbStatus ? (
          <p className="text-sm text-stone-500">Isi <Code>DATABASE_URL</Code> di langkah 1 terlebih dulu.</p>
        ) : dbStatus.ok ? (
          <Notice tone="success">Koneksi PostgreSQL dan tabel sudah siap.</Notice>
        ) : dbStatus.kind === "schema" ? (
          <div className="space-y-3 text-sm text-stone-700">
            <Notice tone="info">Database terhubung, tetapi tabel belum dibuat.</Notice>
            <p>Jalankan perintah ini di terminal folder project:</p>
            <pre className="overflow-x-auto rounded-lg bg-stone-900 p-3 font-mono text-xs text-stone-100">
              npm run db:push
            </pre>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-stone-700">
            <Notice tone="error">Gagal terhubung ke PostgreSQL: {dbStatus.message}</Notice>
            <p>
              Pastikan PostgreSQL berjalan dan database sudah dibuat (sesuaikan user/port di <Code>DATABASE_URL</Code>):
            </p>
            <pre className="overflow-x-auto rounded-lg bg-stone-900 p-3 font-mono text-xs text-stone-100">{`psql -U postgres -c "CREATE DATABASE content_automation;"\nnpm run db:push`}</pre>
          </div>
        )}
      </Card>

      {/* Langkah 3: OAuth YouTube */}
      <Card
        title={
          <span className="flex items-center gap-2">
            <StepBadge done={false} n={3} />
            Hubungkan channel YouTube
          </span>
        }
        subtitle="Login dengan akun Google pemilik channel (akses hanya baca / read-only)."
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-stone-600">
            Saat pertama terhubung, aplikasi otomatis menarik daftar video, metrik harian, dan kurva retensi.
          </p>
          {canConnect ? (
            <a
              href="/api/auth/google"
              className="rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700"
            >
              Hubungkan dengan Google
            </a>
          ) : (
            <span className="rounded-lg bg-stone-200 px-4 py-2.5 text-sm font-medium text-stone-500">
              Selesaikan langkah 1 & 2 dulu
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}

function StepBadge({ done, n }: { done: boolean; n: number }) {
  return (
    <span
      className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${
        done ? "bg-emerald-600 text-white" : "bg-stone-200 text-stone-700"
      }`}
    >
      {done ? "✓" : n}
    </span>
  );
}
