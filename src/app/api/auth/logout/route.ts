import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, destroySession } from "@/lib/auth/session";
import { assertSameOrigin, errorResponse } from "@/lib/http/route";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    await destroySession(req.cookies.get(SESSION_COOKIE)?.value);
    const response = NextResponse.json({ data: null });
    response.cookies.delete(SESSION_COOKIE);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
