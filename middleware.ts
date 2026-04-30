import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/**
 * Optional gate for /admin. If `ADMIN_SECRET` is set in the Next.js environment,
 * visitors must open `/admin?key=<secret>` once; a cookie is set for subsequent visits.
 * Leave `ADMIN_SECRET` unset for fully open access (local dev only).
 */
export function middleware(request: NextRequest) {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (!secret) {
    return NextResponse.next();
  }

  const keyParam = request.nextUrl.searchParams.get("key");
  const cookie = request.cookies.get("admin_session")?.value;

  if (keyParam === secret) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("key");
    const res = NextResponse.redirect(url);
    res.cookies.set("admin_session", secret, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 14,
      path: "/",
    });
    return res;
  }

  if (cookie === secret) {
    return NextResponse.next();
  }

  return new NextResponse(
    [
      "Unauthorized — admin is protected.",
      "",
      "Set ADMIN_SECRET in .env.local for Next.js, then visit:",
      "  /admin?key=YOUR_SECRET",
      "",
      "Or remove ADMIN_SECRET to allow open access (development only).",
    ].join("\n"),
    {
      status: 401,
      headers: { "content-type": "text/plain; charset=utf-8" },
    },
  );
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
