import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/server";
import { getTodayTashkent } from "@/lib/date";
import type { Doctor, QueueEntry } from "@/lib/db/types";
import { DoctorDashboard } from "@/components/DoctorDashboard";

export const dynamic = "force-dynamic";

export default async function DoctorPage() {
  if (!isSupabaseEnvReady()) {
    redirect("/login");
  }

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) {
    redirect("/login");
  }

  const { data: doctor, error: docError } = await supabase
    .from("doctors")
    .select("*")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (docError || !doctor) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm space-y-4">
          <h1 className="text-xl font-extrabold text-slate-900">Doktor profili topilmadi</h1>
          <p className="text-sm text-slate-600">
            {docError
              ? `Ma'lumotlar bazasi xatosi: ${docError.message}`
              : "Siz tizimga kirgansiz, lekin doctors jadvalida profilingiz yo'q."}
          </p>
          <div className="flex flex-col gap-2">
            <Link
              href="/login"
              className="min-h-[48px] flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
            >
              Kirish sahifasiga qaytish
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const today = getTodayTashkent();
  const { data: entries } = await supabase
    .from("queue_entries")
    .select("*")
    .eq("doctor_id", doctor.id)
    .eq("queue_date", today)
    .order("number", { ascending: true });

  return (
    <DoctorDashboard
      initialDoctor={doctor as Doctor}
      initialEntries={(entries || []) as QueueEntry[]}
    />
  );
}
