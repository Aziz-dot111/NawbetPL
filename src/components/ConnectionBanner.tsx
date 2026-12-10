"use client";

import { WifiOff } from "lucide-react";

interface ConnectionBannerProps {
  isConnected: boolean;
}

export function ConnectionBanner({ isConnected }: ConnectionBannerProps) {
  if (isConnected) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>Ulanish yo&apos;q, qayta ulanmoqda...</span>
    </div>
  );
}
