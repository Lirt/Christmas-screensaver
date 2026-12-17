// The user PIN (USER_PIN, 8 digits, optional): who may join. Asked once, when a device gets its scene key; after that
// the key is enough. Wrong PINs are limited by two sliding one-minute windows: per IP (high, the whole venue is one IP)
// and over everyone. At 60 checks a minute a guesser gets through 0.02 % of the 8-digit space in a 4 h evening. While a
// window is full even the right PIN waits (answering it would tell a guesser), but never for more than a minute.
import {
  USER_PIN_MAX_TRIES,
  USER_PIN_MAX_TRIES_PER_IP,
  USER_PIN_WINDOW_MS,
} from '@shared';
import { USER_PIN } from './config';
import { safeEqual } from './state';

let wrong: { ip: string; at: number }[] = [];

export type PinCheck =
  | { ok: true }
  | { ok: false; status: 401 | 429; error: 'pin_required' | 'wrong_pin' | 'pin_locked'; message: string; retryAfterMs?: number };

/** Spaces are fine: the wall shows the PIN as "1234 5678". */
export function checkUserPin(given: string | undefined, ip: string, now = Date.now(), expected = USER_PIN): PinCheck {
  if (expected === null) return { ok: true };
  const pin = (given ?? '').replace(/\s+/g, '');
  if (!pin) return { ok: false, status: 401, error: 'pin_required', message: 'Scan the QR code on the big screen, or type the PIN.' };
  wrong = wrong.filter((w) => now - w.at < USER_PIN_WINDOW_MS);
  const mine = wrong.filter((w) => w.ip === ip);
  const full = wrong.length >= USER_PIN_MAX_TRIES ? wrong[0] : mine.length >= USER_PIN_MAX_TRIES_PER_IP ? mine[0] : undefined;
  if (full) {
    const retryAfterMs = Math.max(1000, USER_PIN_WINDOW_MS - (now - full.at));
    return { ok: false, status: 429, error: 'pin_locked', message: 'Too many wrong PINs. Wait a minute and try again.', retryAfterMs };
  }
  if (safeEqual(pin, expected)) return { ok: true };
  wrong.push({ ip, at: now });
  return { ok: false, status: 401, error: 'wrong_pin', message: 'That PIN is not right. Check the big screen.' };
}
