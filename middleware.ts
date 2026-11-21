import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, SESSION_COOKIE_PROD } from "@/lib/cookies";

const PROTECTED = [
  "/painel",
  "/comecar",
  "/fazendas",
  "/lavoura",
  "/clima",
  "/colheita",
  "/diario",
  "/rebanho",
  "/sanidade",
  "/reproducao",
  "/estoque",
  "/frota",
  "/financeiro",
  "/contabil",
  "/custos",
  "/margem",
  "/relatorios",
  "/plano",
  "/equipe",
  "/auditoria",
  "/conflitos",
  "/importar",
  "/configuracoes",
  "/admin",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (!isProtected) return NextResponse.next();

  const cookieName =
    process.env.NODE_ENV === "production"
      ? SESSION_COOKIE_PROD
      : SESSION_COOKIE;

  if (request.cookies.get(cookieName)?.value) {
    return NextResponse.next();
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/painel/:path*",
    "/comecar/:path*",
    "/fazendas/:path*",
    "/lavoura/:path*",
    "/clima/:path*",
    "/colheita/:path*",
    "/diario/:path*",
    "/rebanho/:path*",
    "/sanidade/:path*",
    "/reproducao/:path*",
    "/estoque/:path*",
    "/frota/:path*",
    "/financeiro/:path*",
    "/contabil/:path*",
    "/custos/:path*",
    "/margem/:path*",
    "/relatorios/:path*",
    "/plano/:path*",
    "/equipe/:path*",
    "/auditoria/:path*",
    "/conflitos/:path*",
    "/importar/:path*",
    "/configuracoes/:path*",
    "/admin/:path*",
  ],
};
