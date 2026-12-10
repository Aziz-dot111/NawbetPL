import { notFound } from "next/navigation";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/server";
import type { PatientQueueStatusResponse } from "@/lib/db/types";
import { PatientView } from "@/components/PatientView";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ k?: string }>;
}

export default async function PatientQueuePage({ params, searchParams }: PageProps) {
  if (!isSupabaseEnvReady()) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <h1 className="text-lg font-bold text-slate-900">Supabase sozlanmagan</h1>
          <p className="mt-2 text-sm text-slate-700">
            <code>.env.local</code> fayliga <code>NEXT_PUBLIC_SUPABASE_URL</code> va{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> qiymatlarini kiriting.
          </p>
        </div>
      </div>
    );
  }

  const { slug } = await params;
  const { k } = await searchParams;
  const code = typeof k === "string" ? k : "";

  const supabase = await createClient();
  const { data } = await supabase.rpc("get_public_queue_status", {
    p_slug: slug,
    p_code: code,
  });

  if (!data) {
    notFound();
  }

  return (
    <PatientView
      initialData={data as PatientQueueStatusResponse}
      slug={slug}
      code={code}
    />
  );
}
