import type { Request } from 'express';
import { PUBLIC_URL } from './config';

/** Public base URL without trailing slash: PUBLIC_URL, else derived from the request (honours trust proxy). */
export function publicUrl(req: Request): string {
  return PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`;
}
