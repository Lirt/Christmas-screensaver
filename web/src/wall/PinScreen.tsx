import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminLoginResponse } from '@shared';
import { ApiError, api } from '../sync';
import { Icon } from '../ui';

const PIN_LEN = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/** Wall login: 6 digit slots + big keypad, mouse or keyboard. */
export function PinScreen({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lockUntil, setLockUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const busyRef = useRef(false);

  const waitS = Math.max(0, Math.ceil((lockUntil - now) / 1000));
  const locked = waitS > 0;

  useEffect(() => {
    if (lockUntil <= Date.now()) return;
    setNow(Date.now());
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockUntil) {
        clearInterval(t);
        setMsg('');
      }
    }, 250);
    return () => clearInterval(t);
  }, [lockUntil]);

  const submit = useCallback(
    async (p: string) => {
      busyRef.current = true;
      setBusy(true);
      try {
        const r = await api.admin.login(p);
        if (r.ok) {
          onDone();
          return;
        }
        setMsg('Wrong PIN, try again.');
        setShake((s) => s + 1);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 429)) {
          const body = (e.body ?? {}) as Partial<AdminLoginResponse>;
          if (body.retryAfterMs) {
            setLockUntil(Date.now() + body.retryAfterMs);
            setNow(Date.now());
          } else {
            setMsg('Wrong PIN, try again.');
          }
          setShake((s) => s + 1);
        } else if (e instanceof ApiError && e.status === 503) {
          setMsg('Admin login is off: the host has not set an ADMIN_PIN.');
        } else {
          setMsg('Cannot reach the server. Try again.');
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
        setPin('');
      }
    },
    [onDone],
  );

  const press = useCallback(
    (d: string) => {
      if (busyRef.current) return;
      setMsg('');
      setPin((cur) => {
        if (cur.length >= PIN_LEN) return cur;
        const next = cur + d;
        if (next.length === PIN_LEN) queueMicrotask(() => void submit(next));
        return next;
      });
    },
    [submit],
  );
  const back = useCallback(() => {
    if (busyRef.current) return;
    setPin((c) => c.slice(0, -1));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (!locked) press(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, back, locked]);

  const message = locked ? `Too many tries, wait ${waitS} s` : msg;
  const off = locked || busy;

  return (
    <div className="pin">
      <h1 className="pin__title">Christmas Wall</h1>
      <div className="pin__card toy-card toy-card--wall">
        <div className="pin__prompt">Enter the PIN</div>
        <div key={shake} className={`pin__slots${shake ? ' is-shaking' : ''}`} aria-label={`${pin.length} of ${PIN_LEN} digits`}>
          {Array.from({ length: PIN_LEN }, (_, i) => (
            <div key={i} className={`pin__slot${i < pin.length ? ' is-filled' : ''}${i === pin.length && !off ? ' is-next' : ''}`}>
              {i < pin.length ? <span className="pin__dot" /> : null}
            </div>
          ))}
        </div>
        <div className="pin__msg" role="alert" aria-live="polite">
          {message || ' '}
        </div>
        <div className="pin__pad">
          {KEYS.map((k) => (
            <button key={k} type="button" className="pin__key" disabled={off} onClick={() => press(k)}>
              {k}
            </button>
          ))}
          <span />
          <button type="button" className="pin__key" disabled={off} onClick={() => press('0')}>
            0
          </button>
          <button type="button" className="pin__key pin__key--back" aria-label="Delete last digit" disabled={busy} onClick={back}>
            <Icon name="back" size={34} />
          </button>
        </div>
      </div>
    </div>
  );
}
