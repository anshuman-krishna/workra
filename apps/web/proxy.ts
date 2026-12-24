import { NextResponse, type NextRequest } from 'next/server';
import { API_ORIGIN } from './lib/origin';

const dev = process.env.NODE_ENV === 'development';

function policy(nonce: string): string {
  const api = API_ORIGIN ? `${API_ORIGIN} ${API_ORIGIN.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'none'",
    // eval is how react's development build rebuilds stack traces. production doesn't use it.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    // inline styles are only positions and widths. there is no way to nonce a style attribute.
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' ${api}`.trim(),
    "img-src 'self' data:",
    "font-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const csp = policy(btoa(crypto.randomUUID()));
  // next reads the nonce back out of the request header and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = { matcher: '/((?!_next/static|_next/image|icon.svg).*)' };
