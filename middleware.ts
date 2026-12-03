import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Optional gate for /admin. If `ADMIN_SECRET` is set in the Next.js environment,
 * visitors must open `/admin?key=<secret>` once; a cookie is set for subsequent visits.
 * Leave `ADMIN_SECRET` unset for fully open access (local dev only).
 */
function adminGate(request: NextRequest): NextResponse | undefined {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (!secret) {
    return undefined;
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
    return undefined;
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

/**
 * Clerk runs on every page so the app knows who is signed in. No page requires an
 * account: signed out you get the shared demo workspace, and the backend decides
 * what each caller can see.
 */
export default clerkMiddleware((_auth, request) => {
  const path = request.nextUrl.pathname;
  if (path === "/admin" || path.startsWith("/admin/")) {
    return adminGate(request);
  }
  return undefined;
});

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
