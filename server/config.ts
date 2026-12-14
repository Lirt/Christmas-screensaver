import path from 'node:path';

export const PROD = process.env.NODE_ENV === 'production';
export const PORT = Number(process.env.PORT) || 3000;
export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const ROOT_DIR = path.resolve(import.meta.dirname, '..');
export const CONTENT_DIR = path.join(ROOT_DIR, 'content');
export const WEB_DIST = path.join(ROOT_DIR, 'web', 'dist');

/** Optional, e.g. https://xmas.example.com (no trailing slash). Used for the QR code and the MCP URL. */
export const PUBLIC_URL: string | null = process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/+$/, '') : null;

export const ADMIN_PIN_SET = Boolean(process.env.ADMIN_PIN);
/** null = admin login is disabled (production without ADMIN_PIN: never fall back to the well-known dev PIN). */
export const ADMIN_PIN: string | null = process.env.ADMIN_PIN || (PROD ? null : '122512');

/** Content-Security-Policy for the app's HTML responses (docs/spec/architecture.md). */
export const APP_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; " +
  "connect-src 'self'; worker-src 'self'; frame-ancestors 'none'";

