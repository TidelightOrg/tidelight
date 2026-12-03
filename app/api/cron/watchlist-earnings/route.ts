import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { EARNINGS_COMPANIES, fetchEarningsFilings } from "@/lib/earnings-filings";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Worker not configured." }, { status: 503, headers });
  const expected = Buffer.from(`Bearer ${secret}`);
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  const now = new Date();
  const results = await Promise.allSettled(EARNINGS_COMPANIES.map(company => fetchEarningsFilings(company, now)));
  const reports = results.flatMap(result => result.status === "fulfilled" ? result.value : []);
  const unavailable = EARNINGS_COMPANIES.filter((_, index) => results[index].status === "rejected").map(company => company.ticker);
  let alerts = 0;
  if (reports.length) {
    try {
      const admin = createAdminClient();
      const { data, error } = await admin.rpc("record_earnings_filings", { p_reports: reports });
      if (error) return Response.json({ error: "Filing storage unavailable." }, { status: 503, headers });
      alerts = Number(data);
    } catch {
      return Response.json({ error: "Filing storage unavailable." }, { status: 503, headers });
    }
  }
  return Response.json({ verifiedFilings: reports.length, newAlerts: alerts, unavailable }, { status: unavailable.length ? 503 : 200, headers });
}
