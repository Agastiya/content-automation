"use client";

import { useActionState } from "react";
import { importStudioCsvAction, type ActionState } from "@/app/actions";
import { Notice } from "@/components/ui";

export function ImportCsvForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(importStudioCsvAction, null);

  return (
    <form action={action} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="block text-sm text-stone-700 file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-stone-800 hover:file:bg-stone-200"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-60"
        >
          {pending ? "Mengimpor…" : "Import CSV"}
        </button>
      </div>
      {state && <Notice tone={state.ok ? "success" : "error"}>{state.message}</Notice>}
    </form>
  );
}
