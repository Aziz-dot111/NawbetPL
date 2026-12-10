"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Clock,
  LogOut,
  Megaphone,
  PauseCircle,
  PlayCircle,
  QrCode,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import type { Doctor, QueueEntry } from "@/lib/db/types";
import { formatTimeAgoUz, getMinutesSince, getTodayTashkent } from "@/lib/date";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/client";
import { playDoctorNewPatientSound } from "@/lib/sound";
import { ConnectionBanner } from "./ConnectionBanner";

interface DoctorDashboardProps {
  initialDoctor: Doctor;
  initialEntries: QueueEntry[];
}

export function DoctorDashboard({ initialDoctor, initialEntries }: DoctorDashboardProps) {
  const router = useRouter();
  const [doctor, setDoctor] = useState<Doctor>(initialDoctor);
  const [entries, setEntries] = useState<QueueEntry[]>(initialEntries);
  const [busy, setBusy] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [, setTick] = useState(0);

  const supabaseRef = useRef(createClient());
  const prevWaitingIdsRef = useRef<Set<string>>(
    new Set(initialEntries.filter((e) => e.status === "waiting").map((e) => e.id))
  );

  const fetchDashboard = useCallback(async () => {
    if (!isSupabaseEnvReady()) return;
    try {
      const supabase = supabaseRef.current;
      const today = getTodayTashkent();

      const [{ data: docData, error: docErr }, { data: queueData, error: qErr }] =
        await Promise.all([
          supabase.from("doctors").select("*").eq("id", doctor.id).single(),
          supabase
            .from("queue_entries")
            .select("*")
            .eq("doctor_id", doctor.id)
            .eq("queue_date", today)
            .order("number", { ascending: true }),
        ]);

      if (docErr || qErr) {
        setIsConnected(false);
        return;
      }

      if (docData) setDoctor(docData as Doctor);
      const nextEntries = (queueData || []) as QueueEntry[];

      const prevIds = prevWaitingIdsRef.current;
      const nextWaiting = nextEntries.filter((e) => e.status === "waiting");
      if (nextWaiting.some((e) => !prevIds.has(e.id))) {
        playDoctorNewPatientSound();
      }
      prevWaitingIdsRef.current = new Set(nextWaiting.map((e) => e.id));

      setEntries(nextEntries);
      setIsConnected(true);
    } catch {
      setIsConnected(false);
    }
  }, [doctor.id]);

  // Har 30 soniyada kutish vaqti va 5 daqiqalik taymerni yangilash
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Supabase Realtime obunasi
  useEffect(() => {
    if (!isSupabaseEnvReady()) return;
    const supabase = supabaseRef.current;

    const channel = supabase
      .channel(`doctor-dashboard-${doctor.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "queue_entries",
          filter: `doctor_id=eq.${doctor.id}`,
        },
        () => {
          fetchDashboard();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "doctors",
          filter: `id=eq.${doctor.id}`,
        },
        () => {
          fetchDashboard();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setIsConnected(true);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setIsConnected(false);
        }
      });

    const onOnline = () => {
      setIsConnected(true);
      fetchDashboard();
    };
    const onOffline = () => setIsConnected(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [doctor.id, fetchDashboard]);

  async function runAction(
    action: "call_next" | "call_specific" | "start" | "finish" | "no_show" | "skip" | "remove",
    entryId?: string
  ) {
    setBusy(true);
    try {
      const supabase = supabaseRef.current;
      await supabase.rpc("doctor_queue_action", {
        p_action: action,
        p_entry_id: entryId || null,
      });
      await fetchDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleNoShowAndNext(entryId: string) {
    setBusy(true);
    try {
      const supabase = supabaseRef.current;
      await supabase.rpc("doctor_queue_action", {
        p_action: "no_show",
        p_entry_id: entryId,
      });
      await supabase.rpc("doctor_queue_action", {
        p_action: "call_next",
        p_entry_id: null,
      });
      await fetchDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function toggleQueueOpen() {
    setBusy(true);
    try {
      const supabase = supabaseRef.current;
      await supabase.rpc("doctor_update_settings", {
        p_queue_open: !doctor.queue_open,
        p_regenerate_code: false,
        p_avg_minutes: null,
      });
      await fetchDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    const supabase = supabaseRef.current;
    await supabase.auth.signOut();
    router.push("/doctor/login");
    router.refresh();
  }

  const { currentEntry, waitingEntries, stats } = useMemo(() => {
    const current =
      entries.find((e) => e.status === "in_progress") ||
      entries.find((e) => e.status === "called") ||
      null;
    const waiting = entries.filter((e) => e.status === "waiting");
    const done = entries.filter((e) => e.status === "done");

    const durations = done
      .filter((e) => e.called_at && e.finished_at)
      .map((e) =>
        Math.max(
          1,
          Math.round((new Date(e.finished_at!).getTime() - new Date(e.called_at!).getTime()) / 60_000)
        )
      );

    const avgMinutesActual =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : doctor.avg_minutes;

    return {
      currentEntry: current,
      waitingEntries: waiting,
      stats: {
        doneToday: done.length,
        waitingCount: waiting.length,
        avgMinutesActual,
      },
    };
  }, [entries, doctor.avg_minutes]);

  const calledMinutes =
    currentEntry?.status === "called" ? getMinutesSince(currentEntry.called_at) : 0;
  const showNoShowPrompt = currentEntry?.status === "called" && calledMinutes >= 5;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-10">
      <ConnectionBanner isConnected={isConnected} />

      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-extrabold text-slate-900">
              {doctor.full_name}
            </h1>
            <p className="truncate text-sm font-medium text-blue-700">{doctor.specialty}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/doctor/qr"
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700 hover:bg-blue-100"
            >
              <QrCode className="h-4 w-4" />
              <span>QR kod</span>
            </Link>
            {doctor.is_admin && (
              <Link
                href="/doctor/admin"
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-200"
                title="Doktorlar boshqaruvi"
              >
                <UserPlus className="h-4 w-4" />
                <span className="hidden sm:inline">Doktorlar</span>
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-100"
              title="Tizimdan chiqish"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-4">
        <section className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Bugun qabul</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">{stats.doneToday}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-sm">
            <p className="text-xs font-semibold text-slate-500">Kutmoqda</p>
            <p className="mt-1 text-2xl font-extrabold text-blue-700">{stats.waitingCount}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-sm">
            <p className="text-xs font-semibold text-slate-500">O&apos;rtacha vaqt</p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900">
              {stats.avgMinutesActual} <span className="text-sm font-semibold">daq</span>
            </p>
          </div>
        </section>

        <section className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <p className="text-base font-bold text-slate-900">
              {doctor.queue_open ? "Navbat ochiq" : "Navbat to'xtatilgan"}
            </p>
            <p className="text-xs text-slate-500">
              {doctor.queue_open
                ? "Yangi bemorlar QR kod orqali yozila oladi"
                : "Yangi bemorlar qo'shilishi vaqtincha yopiq"}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleQueueOpen}
            disabled={busy}
            className={`flex min-h-[48px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition ${
              doctor.queue_open
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            {doctor.queue_open ? (
              <>
                <PauseCircle className="h-5 w-5" />
                <span>To&apos;xtatish</span>
              </>
            ) : (
              <>
                <PlayCircle className="h-5 w-5" />
                <span>Ochish</span>
              </>
            )}
          </button>
        </section>

        <section className="rounded-2xl border-2 border-blue-600 bg-white p-5 shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Hozir qabulda
            </span>
            {currentEntry && (
              <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-800">
                {currentEntry.status === "in_progress" ? "Qabul ketmoqda" : "Chaqirilgan"}
              </span>
            )}
          </div>

          {currentEntry ? (
            <div className="mt-3 space-y-4">
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-black text-white">
                  №{currentEntry.number}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-2xl font-extrabold text-slate-900">
                    {currentEntry.first_name} {currentEntry.last_name}
                  </p>
                  <p className="text-sm text-slate-500">
                    Chaqirilganiga: {calledMinutes} daqiqa
                  </p>
                </div>
              </div>

              {showNoShowPrompt && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                    <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                    <span>Kelmadimi? ({calledMinutes} daqiqadan beri javob yo&apos;q)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleNoShowAndNext(currentEntry.id)}
                    disabled={busy}
                    className="mt-2.5 min-h-[48px] w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-amber-700"
                  >
                    Kelmadi — keyingisini chaqirish
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {currentEntry.status === "called" && (
                  <button
                    type="button"
                    onClick={() => runAction("start", currentEntry.id)}
                    disabled={busy}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800 hover:bg-blue-100"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>Qabulni boshlash</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => runAction("finish", currentEntry.id)}
                  disabled={busy}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 ${
                    currentEntry.status === "in_progress" ? "col-span-2" : ""
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Qabulni yakunlash</span>
                </button>
                {currentEntry.status === "called" && (
                  <button
                    type="button"
                    onClick={() => runAction("no_show", currentEntry.id)}
                    disabled={busy}
                    className="col-span-2 flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <UserX className="h-4 w-4" />
                    <span>Kelmadi</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-3 text-base font-medium text-slate-500">
              Hozir xonada bemor yo&apos;q. Navbatdagini chaqiring.
            </p>
          )}
        </section>

        <button
          type="button"
          onClick={() => runAction("call_next")}
          disabled={busy || waitingEntries.length === 0}
          className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-blue-600 px-6 py-4 text-lg font-extrabold text-white shadow-lg transition hover:bg-blue-700 active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
        >
          <Megaphone className="h-6 w-6" />
          <span>
            {waitingEntries.length > 0
              ? `Keyingi bemorni chaqirish (№${waitingEntries[0].number})`
              : "Kutayotgan bemorlar yo'q"}
          </span>
        </button>

        <section className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Users className="h-5 w-5 text-blue-600" />
              <span>Kutayotganlar ro&apos;yxati ({waitingEntries.length})</span>
            </h2>
          </div>

          {waitingEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
              Hozircha navbatda hech kim yo&apos;q
            </div>
          ) : (
            <div className="space-y-3">
              {waitingEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-base font-extrabold text-blue-800">
                        №{entry.number}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-lg font-bold text-slate-900">
                          {entry.first_name} {entry.last_name}
                        </p>
                        <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Kutmoqda: {formatTimeAgoUz(entry.created_at)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => runAction("call_specific", entry.id)}
                      disabled={busy}
                      className="min-h-[44px] rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white hover:bg-blue-700"
                    >
                      Chaqirish
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction("no_show", entry.id)}
                      disabled={busy}
                      className="min-h-[44px] rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 hover:bg-amber-100"
                    >
                      Kelmadi
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction("skip", entry.id)}
                      disabled={busy}
                      className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-200"
                      title="Navbat oxiriga o'tkazish"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      <span>O&apos;tkazish</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction("remove", entry.id)}
                      disabled={busy}
                      className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>O&apos;chirish</span>
                    </button>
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
