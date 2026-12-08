import type { MiddlewareHandler } from 'hono';
import { extractClientInfo } from '../lib/audit';
import { AppError } from '../lib/response';
import type { AppEnv } from '../types';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const securityMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { ip, userAgent } = extractClientInfo(c.req.raw);
  c.set('clientIp', ip);
  c.set('userAgent', userAgent);

  if (MUTATING_METHODS.has(c.req.method)) {
    const origin = c.req.header('Origin');
    if (origin) {
      let reqUrl: URL;
      let originUrl: URL;
      try {
        reqUrl = new URL(c.req.url);
        originUrl = new URL(origin);
      } catch {
        throw new AppError(403, 'INVALID_ORIGIN', '非法请求来源');
      }

      const isDevLocal =
        c.env.APP_ENV === 'development' &&
        (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1');

      if (!isDevLocal && originUrl.host !== reqUrl.host) {
        throw new AppError(403, 'FORBIDDEN_ORIGIN', '跨站请求已被拦截');
      }
    }
  }

  await next();

  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (c.req.path.startsWith('/api/')) {
    c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
    c.header('Pragma', 'no-cache');
  }
};

export function attachPageSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
