import Link from "next/link";
import { Stethoscope, ShieldCheck, QrCode } from "lucide-react";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/server";
import type { PublicDoctor } from "@/lib/db/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ready = isSupabaseEnvReady();
  let doctors: PublicDoctor[] = [];

  if (ready) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("list_public_doctors");
    doctors = (data || []) as PublicDoctor[];
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-blue-100 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
              <Stethoscope className="h-5 w-5" />
            </div>
            <div>
              <span className="text-xl font-black tracking-tight text-slate-900">Navbat</span>
              <p className="text-xs font-medium text-slate-500">Elektron shifoxona navbati</p>
            </div>
          </div>
          <Link
            href="/login"
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Doktor kirishi</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8 space-y-6">
        {!ready && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
            <p className="font-bold">Supabase ulanishi hali sozlanmagan</p>
            <p className="mt-1">
              <code>.env.local</code> fayliga <code>NEXT_PUBLIC_SUPABASE_URL</code> va{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> qiymatlarini kiriting hamda{" "}
              <code>supabase/migrations/20261211000001_init_navbat.sql</code> faylini Supabase SQL
              Editor da ishga tushiring.
            </p>
          </div>
        )}

        <section className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-extrabold text-slate-900">
            Qabulga navbat olish juda oson
          </h1>
          <p className="mt-2 text-base text-slate-600">
            Doktor xonasi oldidagi QR kodni skaner qiling, ism-familiyangizni kiriting va jonli
            navbatni telefoningizda kuzating. Ro&apos;yxatdan o&apos;tish shart emas.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 px-1">
            Shifokorlar ({doctors.length})
          </h2>
          {doctors.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              Hozircha shifokorlar qo&apos;shilmagan.
            </div>
          ) : (
            <div className="space-y-3">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{doc.full_name}</h3>
                    <p className="text-sm font-medium text-blue-700">{doc.specialty}</p>
                    <span
                      className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        doc.queue_open
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {doc.queue_open ? "Navbat ochiq" : "Navbat yopiq"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <QrCode className="h-4 w-4 text-blue-600" />
                    <span>Qabulxonadagi QR orqali</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
