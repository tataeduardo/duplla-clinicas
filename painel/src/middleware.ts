import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "duplla_session";

export function middleware(request: NextRequest) {
  const temSessao = request.cookies.has(SESSION_COOKIE_NAME);

  if (!temSessao) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/conversas/:path*",
    "/templates/:path*",
    "/agenda/:path*",
    "/base-conhecimento/:path*",
    "/configuracoes/:path*",
  ],
};
