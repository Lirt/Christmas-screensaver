// The user PIN on a phone (the server's USER_PIN, docs/spec/product.md Join). The wall's QR code opens `/#pin=12345678`:
// the part after # never travels in a request, so the PIN stays out of logs and referrers. It is kept for the next join
// on this device and taken out of the address bar (a shared link or a screenshot should not carry it).
import { create } from 'zustand';
import { USER_PIN_RE } from '@shared';

const KEY = 'xmas.userPin';

function load(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export const useUserPin = create<{ pin: string | null }>(() => ({ pin: load() }));

export function setUserPin(pin: string | null): void {
  useUserPin.setState({ pin });
  try {
    if (pin) localStorage.setItem(KEY, pin);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: kept in memory only */
  }
}

/** What the QR code opens. */
export const joinUrlWithPin = (url: string, pin: string | undefined) => (pin ? `${url.replace(/\/+$/, '')}/#pin=${pin}` : url);

function takeFromAddress(): void {
  const pin = new URLSearchParams(location.hash.slice(1)).get('pin');
  if (pin === null) return;
  if (USER_PIN_RE.test(pin)) setUserPin(pin);
  history.replaceState(history.state, '', location.pathname + location.search);
}

/** Call once at start. Scanning again while the app is open only changes the # part, so listen for that too. */
export function watchPinInAddress(): void {
  takeFromAddress();
  window.addEventListener('hashchange', takeFromAddress);
}
