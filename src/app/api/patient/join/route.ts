import { NextRequest, NextResponse } from "next/server";
import { createClient, isSupabaseEnvReady } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp, validatePersonName } from "@/lib/security";

export async function POST(req: NextRequest) {
  if (!isSupabaseEnvReady()) {
    return NextResponse.json(
      { error: "Supabase sozlanmagan (.env.local faylini tekshiring)" },
      { status: 503 }
    );
  }

  const ip = getClientIp(req.headers);
  const rate = checkRateLimit(`join:${ip}`, 10, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Juda ko'p so'rov yuborildi. ${rate.retryAfterSec} soniyadan keyin urinib ko'ring.` },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Noto'g'ri so'rov formati" }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!slug || !code) {
    return NextResponse.json({ error: "QR kodni qabulxonada qayta skaner qiling" }, { status: 400 });
  }

  const firstRes = validatePersonName(body.firstName, "Ism");
  if (!firstRes.ok) {
    return NextResponse.json({ error: firstRes.error }, { status: 400 });
  }

  const lastRes = validatePersonName(body.lastName, "Familiya");
  if (!lastRes.ok) {
    return NextResponse.json({ error: lastRes.error }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData?.user) {
    return NextResponse.json(
      { error: "Anonim sessiya topilmadi. Sahifani yangilang." },
      { status: 401 }
    );
  }

  const { data, error } = await supabase.rpc("join_queue_atomic", {
    p_slug: slug,
    p_code: code,
    p_first_name: firstRes.value,
    p_last_name: lastRes.value,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, entry: data });
}
