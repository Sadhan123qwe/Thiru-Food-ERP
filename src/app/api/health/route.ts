import { NextResponse } from "next/server";
import { db } from "@/lib/db";

/** For uptime checks. Says only whether the app can reach its database. */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503 });
  }
}
