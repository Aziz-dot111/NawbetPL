"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Lock, Mail, Stethoscope, User, BriefcaseMedical, ShieldAlert } from "lucide-react";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/client";

type AuthTab = "login" | "register";

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "Bu email allaqachon ro'yxatdan o'tgan";
  }
  if (lower.includes("invalid login credentials")) {
    return "Email yoki parol noto'g'ri";
  }
  if (lower.includes("password") && lower.includes("least")) {
    return "Parol kamida 8 ta belgidan iborat bo'lishi kerak";
  }
  if (lower.includes("ro'yxatdan o'tish yopiq")) {
    return "Ro'yxatdan o'tish yopiq, admin bilan bog'laning";
  }
  if (lower.includes("rate limit")) {
    return "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring";
  }
  return message;
}

export function DoctorAuthView() {
  const router = useRouter();
  const supabaseRef = useRef(createClient());

  const [tab, setTab] = useState<AuthTab>("login");
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(null);

  // Kirish maydonlari
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Ro'yxatdan o'tish maydonlari
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regPasswordConfirm, setRegPasswordConfirm] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseEnvReady()) return;
    const supabase = supabaseRef.current;
    supabase.rpc("is_registration_open").then(({ data, error: rpcErr }) => {
      if (!rpcErr && typeof data === "boolean") {
        setRegistrationOpen(data);
      }
    });
  }, []);

  function switchTab(next: AuthTab) {
    setTab(next);
    setError(null);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseEnvReady()) {
      setError("Avval .env.local fayliga Supabase kalitlarini kiriting.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const supabase = supabaseRef.current;
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });

      if (signInError) {
        setError(translateAuthError(signInError.message));
        setLoading(false);
        return;
      }

      router.push("/doctor");
      router.refresh();
    } catch {
      setError("Server bilan bog'lanib bo'lmadi");
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!isSupabaseEnvReady()) {
      setError("Avval .env.local fayliga Supabase kalitlarini kiriting.");
      return;
    }

    setError(null);

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanSpec = specialty.trim();
    const cleanEmail = regEmail.trim();

    if (cleanFirst.length < 2 || cleanLast.length < 2) {
      setError("Ism va familiyani to'liq kiriting");
      return;
    }
    if (cleanSpec.length < 2) {
      setError("Mutaxassislikni kiriting");
      return;
    }
    if (regPassword.length < 8) {
      setError("Parol kamida 8 ta belgidan iborat bo'lishi kerak");
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError("Parollar bir-biriga mos emas");
      return;
    }

    setLoading(true);
    try {
      const supabase = supabaseRef.current;

      // Avval bazada ro'yxatdan o'tish ochiqligini tekshiramiz
      const { data: isOpen } = await supabase.rpc("is_registration_open");
      if (isOpen === false) {
        setRegistrationOpen(false);
        setError("Ro'yxatdan o'tish yopiq, admin bilan bog'laning");
        setLoading(false);
        return;
      }

      // 1. Supabase Auth da foydalanuvchi yaratish
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: regPassword,
      });

      if (signUpError) {
        setError(translateAuthError(signUpError.message));
        setLoading(false);
        return;
      }

      // Agar sessiya darhol qaytmasa, signInWithPassword orqali kiramiz
      if (!signUpData.session) {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: regPassword,
        });
        if (signInErr) {
          setError(translateAuthError(signInErr.message));
          setLoading(false);
          return;
        }
      }

      // 2. Bazada atomik tekshiruv va birinchi doktor (admin) sifatida yozish
      const fullName = `${cleanFirst} ${cleanLast}`;
      const { error: rpcError } = await supabase.rpc("register_first_doctor", {
        p_full_name: fullName,
        p_specialty: cleanSpec,
      });

      if (rpcError) {
        await supabase.auth.signOut();
        if (rpcError.message.toLowerCase().includes("yopiq")) {
          setRegistrationOpen(false);
        }
        setError(translateAuthError(rpcError.message));
        setLoading(false);
        return;
      }

      router.push("/doctor");
      router.refresh();
    } catch {
      setError("Ro'yxatdan o'tishda xatolik yuz berdi");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md">
            <Stethoscope className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Doktor kabineti</h1>
          <p className="mt-1 text-base text-slate-600">
            Navbatni boshqarish tizimi
          </p>
        </div>

        {/* Tablar: Kirish / Ro'yxatdan o'tish */}
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200/80 p-1.5">
          <button
            type="button"
            onClick={() => switchTab("login")}
            className={`min-h-[48px] rounded-xl text-base font-bold transition ${
              tab === "login"
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-700 hover:text-slate-900"
            }`}
          >
            Kirish
          </button>
          <button
            type="button"
            onClick={() => switchTab("register")}
            className={`min-h-[48px] rounded-xl text-base font-bold transition ${
              tab === "register"
                ? "bg-white text-blue-700 shadow-sm"
                : "text-slate-700 hover:text-slate-900"
            }`}
          >
            Ro&apos;yxatdan o&apos;tish
          </button>
        </div>

        {tab === "login" ? (
          <form
            onSubmit={handleLogin}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div>
              <label htmlFor="login-email" className="block text-sm font-bold text-slate-800 mb-1.5">
                Email manzil
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="doktor@klinika.uz"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="min-h-[52px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-sm font-bold text-slate-800 mb-1.5">
                Parol
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="min-h-[52px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[54px] w-full rounded-xl bg-blue-600 px-6 py-3.5 text-lg font-bold text-white shadow-md transition hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? "Kirilmoqda..." : "Kirish"}
            </button>
          </form>
        ) : registrationOpen === false ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm space-y-3">
            <ShieldAlert className="mx-auto h-12 w-12 text-amber-600" />
            <h2 className="text-lg font-extrabold text-slate-900">
              Ro&apos;yxatdan o&apos;tish yopiq, admin bilan bog&apos;laning
            </h2>
            <p className="text-sm text-slate-700">
              Tizimda bosh admin doktor allaqachon ro&apos;yxatdan o&apos;tgan. Yangi doktorlarni
              faqat admin panelidan qo&apos;shish mumkin.
            </p>
            <button
              type="button"
              onClick={() => switchTab("login")}
              className="mt-2 min-h-[48px] w-full rounded-xl bg-blue-600 px-5 py-3 text-base font-bold text-white hover:bg-blue-700"
            >
              Kirish sahifasiga o&apos;tish
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleRegister}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-first" className="block text-sm font-bold text-slate-800 mb-1">
                  Ism
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="reg-first"
                    type="text"
                    required
                    minLength={2}
                    maxLength={40}
                    placeholder="Alisher"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-9 pr-3 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="reg-last" className="block text-sm font-bold text-slate-800 mb-1">
                  Familiya
                </label>
                <input
                  id="reg-last"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  placeholder="Karimov"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white px-3.5 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-spec" className="block text-sm font-bold text-slate-800 mb-1">
                Mutaxassislik
              </label>
              <div className="relative">
                <BriefcaseMedical className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-spec"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  placeholder="Masalan: Terapevt"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-sm font-bold text-slate-800 mb-1">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="alisher@klinika.uz"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-pass" className="block text-sm font-bold text-slate-800 mb-1">
                Parol (kamida 8 belgi)
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-pass"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-pass2" className="block text-sm font-bold text-slate-800 mb-1">
                Parolni takrorlang
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="reg-pass2"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={regPasswordConfirm}
                  onChange={(e) => setRegPasswordConfirm(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border-2 border-slate-300 bg-white pl-11 pr-4 text-base text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[54px] w-full rounded-xl bg-blue-600 px-6 py-3.5 text-lg font-bold text-white shadow-md transition hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? "Ro'yxatdan o'tilmoqda..." : "Ro'yxatdan o'tish"}
            </button>
          </form>
        )}

        <div className="text-center">
          <Link href="/" className="text-sm font-semibold text-blue-700 hover:underline">
            ← Bosh sahifaga qaytish
          </Link>
        </div>
      </div>
    </div>
  );
}
