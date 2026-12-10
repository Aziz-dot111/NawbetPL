"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Clock, LogOut, QrCode, Stethoscope, Users } from "lucide-react";
import type { PatientQueueStatusResponse } from "@/lib/db/types";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/client";
import { playPatientCalledSound, triggerPatientVibration } from "@/lib/sound";
import { ConnectionBanner } from "./ConnectionBanner";

interface PatientViewProps {
  initialData: PatientQueueStatusResponse;
  slug: string;
  code: string;
}

export function PatientView({ initialData, slug, code }: PatientViewProps) {
  const [data, setData] = useState<PatientQueueStatusResponse>(initialData);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(true);
  const [alertDismissed, setAlertDismissed] = useState(false);

  const prevStatusRef = useRef<string | null>(initialData.myEntry?.status || null);
  const supabaseRef = useRef(createClient());

  const ensureAnonymousSession = useCallback(async () => {
    if (!isSupabaseEnvReady()) return;
    const supabase = supabaseRef.current;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      await supabase.auth.signInAnonymously();
    }
    setAuthReady(true);
  }, []);

  const fetchStatus = useCallback(async () => {
    if (!isSupabaseEnvReady()) return;
    try {
      const supabase = supabaseRef.current;
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "get_public_queue_status",
        { p_slug: slug, p_code: code }
      );
      if (rpcError || !rpcData) {
        setIsConnected(false);
        return;
      }

      const next = rpcData as PatientQueueStatusResponse;
      const prevStatus = prevStatusRef.current;
      const newStatus = next.myEntry?.status || null;
      if (newStatus === "called" && prevStatus !== "called") {
        setAlertDismissed(false);
        playPatientCalledSound();
        triggerPatientVibration();
      }
      prevStatusRef.current = newStatus;
      setData(next);
      setIsConnected(true);
    } catch {
      setIsConnected(false);
    }
  }, [slug, code]);

  // Sahifa ochilganda anonim sessiyani yaratish/tiklash va holatni olish
  useEffect(() => {
    ensureAnonymousSession().then(() => {
      fetchStatus();
    });
  }, [ensureAnonymousSession, fetchStatus]);

  // Supabase Realtime obunasi
  useEffect(() => {
    if (!isSupabaseEnvReady()) return;
    const supabase = supabaseRef.current;
    const doctorId = data.doctor.id;

    const channel = supabase
      .channel(`patient-queue-${doctorId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "queue_entries",
          filter: `doctor_id=eq.${doctorId}`,
        },
        () => {
          fetchStatus();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "doctors",
          filter: `id=eq.${doctorId}`,
        },
        () => {
          fetchStatus();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setIsConnected(true);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setIsConnected(false);
        }
      });

    const handleOnline = () => {
      setIsConnected(true);
      fetchStatus();
    };
    const handleOffline = () => setIsConnected(false);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchStatus();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [data.doctor.id, fetchStatus]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await ensureAnonymousSession();
      const res = await fetch("/api/patient/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, code, firstName, lastName }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Xatolik yuz berdi");
        setSubmitting(false);
        return;
      }
      await fetchStatus();
    } catch {
      setError("Internetga ulanishda xatolik. Qayta urinib ko'ring.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLeave() {
    setLeaving(true);
    setError(null);
    try {
      const supabase = supabaseRef.current;
      const { error: rpcError } = await supabase.rpc("leave_my_queue", { p_slug: slug });
      if (rpcError) {
        setError(rpcError.message);
      } else {
        prevStatusRef.current = null;
        await fetchStatus();
      }
    } catch {
      setError("Navbatdan chiqishda xatolik yuz berdi");
    } finally {
      setLeaving(false);
    }
  }

  const { doctor, codeValid, currentNumber, waitingCount, myEntry } = data;
  const isCalled = myEntry?.status === "called" && !alertDismissed;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <ConnectionBanner isConnected={isConnected} />

      {/* To'liq ekranli chaqiruv xabari */}
      {isCalled && myEntry && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-blue-700 px-6 text-center text-white"
        >
          <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-white/20 animate-bounce">
            <BellRing className="h-14 w-14 text-white" />
          </div>
          <p className="text-xl font-semibold uppercase tracking-wider text-blue-100">
            Navbat №{myEntry.number}
          </p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold leading-tight">
            Sizni chaqirishyapti!
            <br />
            Doktor xonasiga kiring
          </h1>
          <p className="mt-4 text-lg text-blue-100">
            {myEntry.first_name} {myEntry.last_name} • {doctor.full_name}
          </p>
          <button
            type="button"
            onClick={() => setAlertDismissed(true)}
            className="mt-10 min-h-[56px] w-full max-w-xs rounded-2xl bg-white px-6 py-4 text-lg font-bold text-blue-800 shadow-lg active:scale-[0.98]"
          >
            Tushundim, kiryapman
          </button>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-between px-4 py-5">
        <div className="space-y-4">
          {/* Doktor ma'lumotlari kartasi */}
          <header className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                  <Stethoscope className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900 leading-snug">
                    {doctor.full_name}
                  </h1>
                  <p className="text-base font-medium text-blue-700">{doctor.specialty}</p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                  doctor.queue_open
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-rose-100 text-rose-800"
                }`}
              >
                {doctor.queue_open ? "Navbat ochiq" : "Navbat yopiq"}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
              <div className="rounded-xl bg-blue-50 p-3 text-center">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  Hozir qabulda
                </p>
                <p className="mt-1 text-2xl font-extrabold text-blue-900">
                  {currentNumber ? `№${currentNumber}` : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-slate-100 p-3 text-center">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Kutayotganlar
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900">
                  {waitingCount} kishi
                </p>
              </div>
            </div>
          </header>

          {myEntry ? (
            <section className="rounded-2xl border-2 border-blue-600 bg-white p-5 shadow-md space-y-5">
              <div className="text-center">
                <span className="inline-block rounded-full bg-blue-100 px-4 py-1 text-sm font-bold text-blue-800">
                  {myEntry.status === "called"
                    ? "Sizni chaqirishyapti!"
                    : myEntry.status === "in_progress"
                    ? "Siz qabuldasiz"
                    : "Siz navbatdasiz"}
                </span>
                <p className="mt-3 text-5xl font-black text-blue-700">№{myEntry.number}</p>
                <p className="mt-1 text-lg font-semibold text-slate-800">
                  {myEntry.first_name} {myEntry.last_name}
                </p>
              </div>

              {myEntry.status === "waiting" && (
                <div className="space-y-2.5 rounded-xl bg-blue-50 p-4 text-slate-800">
                  <div className="flex items-center justify-between text-base">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <Users className="h-5 w-5 text-blue-600" />
                      Sizdan oldin
                    </span>
                    <span className="text-lg font-bold text-slate-900">
                      {myEntry.aheadCount} kishi bor
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-base">
                    <span className="flex items-center gap-2 font-medium text-slate-700">
                      <Clock className="h-5 w-5 text-blue-600" />
                      Taxminiy kutish
                    </span>
                    <span className="text-lg font-bold text-slate-900">
                      ~{myEntry.estimatedWaitMinutes} daqiqa
                    </span>
                  </div>
                </div>
              )}

              {myEntry.status === "called" && (
                <div className="rounded-xl bg-blue-700 p-4 text-center text-white font-bold text-lg">
                  Iltimos, doktor xonasiga kiring!
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={handleLeave}
                disabled={leaving}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-2 border-rose-200 bg-rose-50 px-4 py-3 text-base font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
              >
                <LogOut className="h-5 w-5" />
                {leaving ? "Chiqilmoqda..." : "Navbatdan chiqish"}
              </button>
            </section>
          ) : !codeValid ? (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm">
              <QrCode className="mx-auto h-12 w-12 text-amber-600" />
              <h2 className="mt-3 text-xl font-bold text-slate-900">
                QR kod eskirgan yoki noto&apos;g&apos;ri
              </h2>
              <p className="mt-2 text-base font-medium text-slate-700">
                QR kodni qabulxonada qayta skaner qiling
              </p>
            </section>
          ) : !doctor.queue_open ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <h2 className="text-xl font-bold text-slate-900">Navbat vaqtincha yopiq</h2>
              <p className="mt-2 text-base text-slate-600">
                Doktor hozir qabulni to&apos;xtatgan. Navbat ochilganda sahifa avtomatik yangilanadi.
              </p>
            </section>
          ) : (
            <form
              onSubmit={handleJoin}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
            >
              <h2 className="text-lg font-bold text-slate-900">Navbatga yozilish</h2>

              <div>
                <label htmlFor="firstName" className="block text-base font-semibold text-slate-800 mb-1.5">
                  Ismingiz
                </label>
                <input
                  id="firstName"
                  name="firstName"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="given-name"
                  placeholder="Masalan: Jasur"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="min-h-[52px] w-full rounded-xl border-2 border-slate-300 bg-white px-4 text-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="lastName" className="block text-base font-semibold text-slate-800 mb-1.5">
                  Familiyangiz
                </label>
                <input
                  id="lastName"
                  name="lastName"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  autoComplete="family-name"
                  placeholder="Masalan: Toshmatov"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="min-h-[52px] w-full rounded-xl border-2 border-slate-300 bg-white px-4 text-lg text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !authReady}
                className="min-h-[56px] w-full rounded-xl bg-blue-600 px-6 py-4 text-lg font-bold text-white shadow-md transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60"
              >
                {submitting ? "Yozilmoqda..." : "Navbatga turish"}
              </button>
            </form>
          )}
        </div>

        <footer className="mt-6 text-center text-xs text-slate-500">
          Navbat • Elektron navbat tizimi
        </footer>
      </main>
    </div>
  );
}
