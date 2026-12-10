"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft, Copy, Check, Printer, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface QrPrintViewProps {
  doctorName: string;
  specialty: string;
  slug: string;
  initialDailyCode: string;
}

export function QrPrintView({
  doctorName,
  specialty,
  slug,
  initialDailyCode,
}: QrPrintViewProps) {
  const [dailyCode, setDailyCode] = useState(initialDailyCode);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [targetUrl, setTargetUrl] = useState<string>("");
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const supabaseRef = useRef(createClient());

  useEffect(() => {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "");
    const origin =
      siteUrl ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const url = `${origin}/q/${slug}?k=${dailyCode}`;
    setTargetUrl(url);

    QRCode.toDataURL(url, {
      width: 520,
      margin: 2,
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    }).then(setQrDataUrl);
  }, [slug, dailyCode]);

  async function handleRegenerate() {
    setRegenerating(true);
    try {
      const supabase = supabaseRef.current;
      const { data } = await supabase.rpc("doctor_update_settings", {
        p_queue_open: null,
        p_regenerate_code: true,
        p_avg_minutes: null,
      });
      if (data?.daily_code) {
        setDailyCode(data.daily_code);
      }
    } finally {
      setRegenerating(false);
    }
  }

  async function handleCopy() {
    if (!targetUrl) return;
    await navigator.clipboard.writeText(targetUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="print:hidden border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Link
            href="/doctor"
            className="flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Orqaga</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRegenerate}
              disabled={regenerating}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${regenerating ? "animate-spin" : ""}`} />
              <span>Kodni yangilash</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              <span>Chop etish (A4)</span>
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-xl px-4 py-8 print:max-w-none print:p-0">
        <div className="rounded-3xl border-2 border-blue-200 bg-white p-8 text-center shadow-sm print:border-0 print:shadow-none print:py-12">
          <p className="text-sm font-extrabold uppercase tracking-widest text-blue-700">
            NAVBAT • ELEKTRON NAVBAT
          </p>
          <h1 className="mt-3 text-3xl font-black text-slate-900 print:text-4xl">
            {doctorName}
          </h1>
          <p className="mt-1 text-lg font-semibold text-blue-700 print:text-2xl">
            {specialty}
          </p>

          <div className="my-8 flex justify-center">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`${doctorName} navbat QR kodi`}
                className="h-72 w-72 rounded-2xl border border-slate-200 p-2 print:h-96 print:w-96"
              />
            ) : (
              <div className="flex h-72 w-72 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                QR kod yaratilmoqda...
              </div>
            )}
          </div>

          <div className="mx-auto max-w-md rounded-2xl bg-blue-50 p-5 text-slate-800 print:bg-slate-50">
            <p className="text-lg font-extrabold text-slate-900">
              Navbatga turish uchun QR kodni skaner qiling
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Telefon kamerasini yoqing, QR kodga tuting va ism-familiyangizni kiriting.
            </p>
          </div>

          <p className="mt-6 text-sm font-semibold text-slate-500">
            Bugungi kod: <span className="font-mono font-bold text-slate-900">{dailyCode}</span>
          </p>

          <div className="mt-5 flex items-center justify-center gap-2 print:hidden">
            <Link
              href={`/q/${slug}?k=${dailyCode}`}
              target="_blank"
              className="truncate max-w-xs text-xs font-medium text-blue-700 underline"
            >
              {targetUrl}
            </Link>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Nusxalandi" : "Nusxalash"}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
