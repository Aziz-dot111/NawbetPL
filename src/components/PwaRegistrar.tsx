"use client";

import { useEffect } from "react";

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Service worker ro'yxatdan o'tmasa ham ilova ishlashda davom etadi
      });
    }
  }, []);

  return null;
}
