import { NextResponse } from "next/server";
import { getServerAuthState, isAuthVerificationUnavailable } from "@/lib/supabase/auth-user";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store, max-age=0" };
  try {
    const auth = await getServerAuthState();
    const unavailable = isAuthVerificationUnavailable(auth);
    return NextResponse.json({ authenticated: !unavailable && Boolean(auth.user), verificationUnavailable: unavailable }, {
      status: unavailable ? 503 : 200,
      headers,
    });
  } catch {
    return NextResponse.json({ authenticated: false, verificationUnavailable: true }, {
      status: 503,
      headers,
    });
  }
}
