import { redirect } from "next/navigation";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/server";
import { QrPrintView } from "@/components/QrPrintView";

export const dynamic = "force-dynamic";

export default async function DoctorQrPage() {
  if (!isSupabaseEnvReady()) {
    redirect("/doctor/login");
  }

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getUser();
  if (!authData?.user) {
    redirect("/doctor/login");
  }

  const { data: doctor } = await supabase
    .from("doctors")
    .select("*")
    .eq("user_id", authData.user.id)
    .maybeSingle();

  if (!doctor) {
    redirect("/doctor/login");
  }

  return (
    <QrPrintView
      doctorName={doctor.full_name}
      specialty={doctor.specialty}
      slug={doctor.slug}
      initialDailyCode={doctor.daily_code}
    />
  );
}
