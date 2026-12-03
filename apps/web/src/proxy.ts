import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";
import { parseSupportCookie, SUPPORT_COOKIE, SUPPORT_SEEN_COOKIE, supportPageName } from "@/lib/support-session";

/** Pages anyone can open without signing in. */
const PUBLIC_PATHS = ["/login"];
/** Pages for everyone, signed in or not: a customer's private ticket link (/t/<token>). The token is checked by the database. */
const OPEN_PATHS = ["/t/"];

/**
 * Runs before every page request (Next 16 "proxy", formerly middleware):
 * refreshes the Supabase session cookie, sends signed-out visitors to
 * /login, and sends signed-in people away from it. This is an optimistic
 * check only; pages and row-level security still enforce access.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
      },
    },
  });

  // Verifies the JWT (and refreshes it if needed). Keep nothing between createServerClient and this call.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;
  // API routes check their own sign-in (the phone sends a Bearer token, not a browser cookie).
  if (pathname.startsWith("/api/")) return response;
  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) {
    // The token is in the path: never send it on as a referrer.
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return withCookies(NextResponse.redirect(url), response);
  }

  if (signedIn && (isPublic || pathname === "/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return withCookies(NextResponse.redirect(url), response);
  }

  // Snaglist support inside a workspace: every page they open goes in that workspace's audit log.
  // The database refuses the log entry once access has ended, and then the session ends here too.
  const session = signedIn ? parseSupportCookie(request.cookies.get(SUPPORT_COOKIE)?.value) : null;
  const page = session ? supportPageName(pathname) : null;
  const prefetch = request.headers.has("next-router-prefetch") || request.headers.get("sec-purpose")?.includes("prefetch") || request.headers.get("purpose") === "prefetch";
  if (session && page && request.method === "GET" && !prefetch && request.cookies.get(SUPPORT_SEEN_COOKIE)?.value !== pathname) {
    const { error } = await supabase.rpc("log_support_view", { _org: session.orgId, _what: page });
    if (error) {
      const url = request.nextUrl.clone();
      url.pathname = "/platform";
      url.search = `?ended=${session.slug}`;
      const out = withCookies(NextResponse.redirect(url), response);
      out.cookies.delete(SUPPORT_COOKIE);
      out.cookies.delete(SUPPORT_SEEN_COOKIE);
      return out;
    }
    response.cookies.set(SUPPORT_SEEN_COOKIE, pathname, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  }

  return response;
}

/** Carry refreshed session cookies over to a redirect, so the user isn't signed out by it. */
function withCookies(redirect: NextResponse, from: NextResponse) {
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = {
  // Skip static files: Next's assets, /vendor (the map worker) and anything with a file extension we serve as-is.
  matcher: ["/((?!_next/static|_next/image|vendor/|favicon.ico|icon|apple-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|mjs|js|css|woff2?)$).*)"],
};
