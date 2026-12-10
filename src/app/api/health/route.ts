import { NextResponse } from "next/server";
import { isSupabaseEnvReady } from "@/lib/supabase/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    supabaseConfigured: isSupabaseEnvReady(),
    timestamp: new Date().toISOString(),
  });
}
