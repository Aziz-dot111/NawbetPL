/**
 * O'zbekiston (Toshkent, UTC+5) vaqti bilan bog'liq yordamchi funksiyalar.
 * Yarim tunda kunlik navbat va kodlar avtomatik yangilanishi uchun ishlatiladi.
 */

export function getTodayTashkent(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date()); // YYYY-MM-DD
}

export function formatTimeAgoUz(isoString: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoString).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Hozirgina";
  if (mins < 60) return `${mins} daqiqa`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return `${hours} soat`;
  return `${hours} soat ${remMins} daq`;
}

export function getMinutesSince(isoString: string | null): number {
  if (!isoString) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 60_000));
}
