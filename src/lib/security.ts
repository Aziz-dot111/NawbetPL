/**
 * Ism va familiyani tekshirish: XSS, HTML teglar va ortiqcha belgilardan himoya.
 */
export function validatePersonName(
  raw: unknown,
  fieldLabel: string
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: `${fieldLabel} matn ko'rinishida bo'lishi kerak` };
  }
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2) {
    return { ok: false, error: `${fieldLabel} kamida 2 ta harfdan iborat bo'lishi kerak` };
  }
  if (trimmed.length > 40) {
    return { ok: false, error: `${fieldLabel} 40 ta belgidan oshmasligi kerak` };
  }
  if (/[<>/"`;{}()[\]\\=&$#@!*+?^|~]/.test(trimmed)) {
    return { ok: false, error: `${fieldLabel} da ruxsat etilmagan belgilar bor` };
  }
  const validPattern = /^[\p{L}\s'\u2018\u2019`-]+$/u;
  if (!validPattern.test(trimmed)) {
    return { ok: false, error: `${fieldLabel} faqat harflardan iborat bo'lishi kerak` };
  }
  return { ok: true, value: trimmed };
}

/**
 * IP bo'yicha oddiy rate limiter (spamdan himoya).
 */
const rateLimitStore = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxRequests = 10,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateLimitStore.get(key) || []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateLimitStore.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  rateLimitStore.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return headers.get("x-real-ip") || "127.0.0.1";
}
