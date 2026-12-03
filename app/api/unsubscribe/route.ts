import { NextResponse } from "next/server";

import { convexServer } from "@/lib/convex-server";
import { api } from "@/convex/_generated/api";

/**
 * RFC 8058 one-click unsubscribe POST target (List-Unsubscribe header).
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  let token = url.searchParams.get("token") ?? "";

  const ct = req.headers.get("content-type") ?? "";
  if (!token && ct.includes("application/x-www-form-urlencoded")) {
    try {
      const body = await req.text();
      const params = new URLSearchParams(body);
      token = params.get("token") ?? "";
      if (!token && params.get("List-Unsubscribe") === "One-Click") {
        token = url.searchParams.get("token") ?? "";
      }
    } catch {
      /* ignore */
    }
  }

  token = token.trim();
  if (!token) {
    return new NextResponse("Missing token", { status: 400 });
  }

  const client = convexServer();
  const result = await client.mutation(api.compliance.unsubscribeEmailByToken, {
    token,
  });
  if (!result.ok) {
    return new NextResponse("Invalid or expired link", { status: 400 });
  }
  return new NextResponse("OK", { status: 200 });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token")?.trim();
  if (!token) {
    return new NextResponse("Missing token", { status: 400 });
  }
  const site = url.origin;
  return NextResponse.redirect(new URL(`/u/${encodeURIComponent(token)}`, site));
}
