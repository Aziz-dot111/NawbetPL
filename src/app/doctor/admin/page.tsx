"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, Plus, Stethoscope } from "lucide-react";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/client";
import type { Doctor } from "@/lib/db/types";

export default function DoctorAdminPage() {
  const router = useRouter();
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [fullName, setFullName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [avgMinutes, setAvgMinutes] = useState(10);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const supabaseRef = useRef(createClient());

  async function loadDoctors() {
    if (!isSupabaseEnvReady()) {
      setLoading(false);
      return;
    }
    try {
      const supabase = supabaseRef.current;
      const { data: authData } = await supabase.auth.getUser();
      if (!authData?.user) {
        router.push("/doctor/login");
        return;
      }

      const { data: me } = await supabase
        .from("doctors")
        .select("is_admin")
        .eq("user_id", authData.user.id)
        .maybeSingle();

      if (!me?.is_admin) {
        router.push("/doctor");
        return;
      }

      const { data } = await supabase
        .from("doctors")
        .select("*")
        .order("created_at", { ascending: true });
      setDoctors((data || []) as Doctor[]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDoctors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

      // Admin sessiyasini buzmaslik uchun alohida vaqtinchalik client orqali signUp
      const tempClient = createSupabaseClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: signUpData, error: signUpError } = await tempClient.auth.signUp({
        email: email.trim(),
        password,
      });

      if (signUpError || !signUpData.user) {
        setError(signUpError?.message || "Yangi foydalanuvchi yaratib bo'lmadi");
        setSubmitting(false);
        return;
      }

      const supabase = supabaseRef.current;
      const { data: createdDoc, error: rpcError } = await supabase.rpc(
        "admin_register_doctor",
        {
          p_user_id: signUpData.user.id,
          p_full_name: fullName,
          p_specialty: specialty,
          p_avg_minutes: Number(avgMinutes) || 10,
        }
      );

      if (rpcError) {
        setError(rpcError.message);
        setSubmitting(false);
        return;
      }

      setSuccess(`${createdDoc.full_name} muvaffaqiyatli qo'shildi!`);
      setFullName("");
      setSpecialty("");
      setEmail("");
      setPassword("");
      await loadDoctors();
    } catch {
      setError("Server bilan bog'lanishda xatolik");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-10">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link
            href="/doctor"
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kabinetga qaytish</span>
          </Link>
          <h1 className="text-base font-extrabold text-slate-900">Doktorlar boshqaruvi</h1>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-6 px-4 pt-5">
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
            <Plus className="h-5 w-5 text-blue-600" />
            <span>Yangi doktor qo&apos;shish</span>
          </h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">To&apos;liq ismi</label>
              <input
                type="text"
                required
                placeholder="Dr. Sardor Rahimov"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3.5 text-base focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Mutaxassisligi</label>
              <input
                type="text"
                required
                placeholder="Kardiolog"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3.5 text-base focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Email</label>
              <input
                type="email"
                required
                placeholder="sardor@klinika.uz"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3.5 text-base focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">Parol</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Kamida 6 ta belgi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3.5 text-base focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-bold text-slate-800 mb-1">
                O&apos;rtacha qabul vaqti (daqiqa)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={avgMinutes}
                onChange={(e) => setAvgMinutes(Number(e.target.value))}
                className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 px-3.5 text-base focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>
          )}
          {success && (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-700">
              {success}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[52px] w-full rounded-xl bg-blue-600 px-6 py-3 text-base font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? "Saqlanmoqda..." : "Doktorni qo'shish"}
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900">
            Mavjud doktorlar ({doctors.length})
          </h2>
          {loading ? (
            <p className="text-sm text-slate-500">Yuklanmoqda...</p>
          ) : (
            <div className="space-y-2.5">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                      <Stethoscope className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{doc.full_name}</p>
                      <p className="text-xs text-slate-600">
                        {doc.specialty} • Kod:{" "}
                        <span className="font-mono font-bold">{doc.daily_code}</span>
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/q/${doc.slug}?k=${doc.daily_code}`}
                    target="_blank"
                    className="rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                  >
                    Navbat sahifasi
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
