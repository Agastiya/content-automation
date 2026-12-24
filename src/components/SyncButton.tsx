"use client";

import { useActionState } from "react";
import { syncNowAction, type ActionState } from "@/app/actions";

export function SyncButton() {
  const [state, action, pending] = useActionState<ActionState, FormData>(syncNowAction, null);

  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action} className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-stone-500">
          <input type="checkbox" name="force" value="1" className="accent-rose-600" />
          Ambil ulang semua kurva retensi
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? "Menyinkronkan…" : "Sync sekarang"}
        </button>
      </form>
      {state && (
        <p className={`max-w-md text-right text-xs ${state.ok ? "text-emerald-700" : "text-rose-700"}`}>
          {state.message}{" "}
          {state.reauth && (
            <a href="/api/auth/google" className="font-medium underline">
              Hubungkan ulang
            </a>
          )}
        </p>
      )}
    </div>
  );
}
