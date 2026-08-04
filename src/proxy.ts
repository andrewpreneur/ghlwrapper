import { NextResponse, type NextRequest } from 'next/server'

// JWT-cookie proxy (replaces the old Supabase session middleware).
//
// Runs on the edge, so it performs only a lightweight presence check on the
// `ss_token` cookie and redirects unauthenticated users to /login. Full
// cryptographic verification happens in Node-runtime route handlers and
// server components via @/lib/auth/middleware.

const ACCESS_COOKIE = 'ss_token'

const PUBLIC_PATHS = [
  '/login',
  '/invite',
  '/forgot',
  '/reset',
  '/api/auth',
  '/api/ghl/webhook',
  '/api/admin/migrate',
  '/api/partner',
  '/api/flows/tick',   // external cron; the route enforces CRON_SECRET or a session
  '/api/mcp',          // agent MCP server; the route enforces MCP_SECRET
]

const CANONICAL_HOST = process.env.APP_CANONICAL_HOST || ''

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Canonicalize the public app to the custom domain (only when one is set).
  // Skip /api/* so inbound webhooks pointed at the host URL still work.
  const host = request.headers.get('host') || ''
  if (CANONICAL_HOST && host.endsWith('.onrender.com') && !pathname.startsWith('/api/')) {
    return NextResponse.redirect(`https://${CANONICAL_HOST}${pathname}${request.nextUrl.search}`, 307)
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p))
  const hasSession = !!request.cookies.get(ACCESS_COOKIE)?.value

  if (!hasSession && !isPublic) {
    // API routes: return a JSON 401 rather than redirecting. A 307 redirect on a
    // POST is re-issued as POST to /login (a GET-only page) → 405 "Method Not
    // Allowed", whose plain-text body then breaks the client's res.json()
    // ("Unexpected token 'M'"). A clean 401 lets the client refresh or re-login.
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized', code: 'SESSION_EXPIRED' }, { status: 401 })
    }
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Expose the pathname to server components (the protected layout enforces
  // role-based access with it, since layouts can't read the URL directly).
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-app-path', pathname)
  return NextResponse.next({ request: { headers: requestHeaders } })
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
