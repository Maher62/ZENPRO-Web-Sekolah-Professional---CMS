import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env';

export function buildContentSecurityPolicy(options: {
  isProduction: boolean;
  isHttps: boolean;
}): string {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://i.ytimg.com https://img.youtube.com https://*.tiktokcdn.com https://*.tiktokcdn-us.com https://*.twimg.com https://*.cdninstagram.com https://*.fbcdn.net",
    "connect-src 'self'",
    "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://www.instagram.com https://www.facebook.com https://www.tiktok.com https://platform.twitter.com https://www.openstreetmap.org",
  ];

  // Enforce clickjacking protection in production while keeping development preview embeds working
  if (options.isProduction) {
    directives.push("frame-ancestors 'self'");
    if (options.isHttps) {
      directives.push('upgrade-insecure-requests');
    }
  }

  return directives.join('; ');
}

export function createSecurityHeadersMiddleware(
  config?: Pick<AppConfig, 'nodeEnv'>
) {
  const isProduction = config?.nodeEnv === 'production';

  return function securityHeadersMiddlewareImpl(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    const isHttps =
      req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=()'
    );

    if (isProduction) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      if (isHttps) {
        res.setHeader(
          'Strict-Transport-Security',
          'max-age=31536000; includeSubDomains'
        );
      }
    }

    res.setHeader(
      'Content-Security-Policy',
      buildContentSecurityPolicy({ isProduction, isHttps })
    );

    // Prevent caching of sensitive API responses
    if (req.path.startsWith('/api/v1/admin') || req.path.startsWith('/api/v1/auth')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }

    next();
  };
}

export const securityHeadersMiddleware = createSecurityHeadersMiddleware();
