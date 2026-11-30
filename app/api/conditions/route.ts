import { connection } from "next/server";
import { now } from "@/lib/clock";
import { getConditions } from "@/lib/conditions";

/**
 * `GET /api/conditions`: one entry per city (CO, CA, NJ). The internal
 * `timeZone`, `checkedAt` and `nextOpen.courtName` are stripped so the body
 * matches the documented shape exactly. `connection()` first, so `next
 * build` never prerenders it or calls the weather service.
 */
export async function GET() {
  await connection();
  const instant = now();
  const entries = await getConditions(instant);
  const body = entries.map((e) => ({
    city: e.city,
    state: e.state,
    available: e.available,
    nextOpen: e.nextOpen ? { courtId: e.nextOpen.courtId, time: e.nextOpen.time } : null,
    tempF: e.tempF,
    windMph: e.windMph,
    rainPct: e.rainPct,
    verdict: e.verdict,
    updatedAt: e.updatedAt,
  }));
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
