import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { Sheet } from './Sheet';
import { ToyButton } from './ToyButton';

/**
 * Full screen for phones, to save the top and bottom browser bars.
 *  - Android Chrome (and anything with the Fullscreen API): toggles real fullscreen.
 *  - iPhone Safari has no Fullscreen API for pages: the only way is "Add to Home Screen" (see manifest.webmanifest,
 *    apple-mobile-web-app-capable), so we show a small how-to dialog instead.
 *  - Already installed / fullscreen display mode, or not a phone: nothing is offered.
 */

type FsDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const fsDoc = () => document as FsDoc;
const apiAvailable = () => !!(document.fullscreenEnabled || fsDoc().webkitFullscreenEnabled);
const isFullscreen = () => !!(document.fullscreenElement || fsDoc().webkitFullscreenElement);
const mq = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Opened from the home screen (iOS `navigator.standalone`, or an installed PWA on Android). */
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)');
/** Touch phone or small tablet; laptops do not need the button. */
const isPhone = () => mq('(pointer: coarse)') && Math.min(screen.width, screen.height) <= 820;

type Mode = 'toggle' | 'ios-help' | null;
function currentMode(): Mode {
  if (!isPhone()) return null;
  if (apiAvailable()) return 'toggle';
  if (isIos() && !isInstalled()) return 'ios-help';
  return null;
}

/** Whether the iPhone "Add to Home Screen" tip makes sense here (iPhone Safari, not yet installed). */
export function canShowIosHint(): boolean {
  return isPhone() && !apiAvailable() && isIos() && !isInstalled();
}

const useHelp = create<{ open: boolean; set: (open: boolean) => void }>((set) => ({ open: false, set: (open) => set({ open }) }));
export const openAddToHomeScreenHelp = () => useHelp.getState().set(true);

async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) {
      await (document.exitFullscreen?.() ?? fsDoc().webkitExitFullscreen?.());
    } else {
      const el = document.documentElement as FsEl;
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else await el.webkitRequestFullscreen?.();
    }
  } catch {
    /* refused (no user gesture, policy): nothing to do */
  }
}

/** Menu item for a `role="menu"` list. Renders nothing when full screen is not offered. */
export function FullscreenMenuItem({ onDone }: { onDone?: () => void }) {
  const [mode] = useState(currentMode);
  const [full, setFull] = useState(isFullscreen);
  useEffect(() => {
    const on = () => setFull(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => {
      document.removeEventListener('fullscreenchange', on);
      document.removeEventListener('webkitfullscreenchange', on);
    };
  }, []);
  if (!mode) return null;
  return (
    <button
      role="menuitem"
      className="ed-menu-item"
      onClick={() => {
        onDone?.();
        if (mode === 'toggle') void toggleFullscreen();
        else openAddToHomeScreenHelp();
      }}
    >
      {mode === 'toggle' && full ? 'Exit full screen' : 'Full screen'}
    </button>
  );
}

/** The iPhone how-to dialog. Mount it once, outside any menu that closes (it is portalled to <body>). */
export function AddToHomeScreenDialog() {
  const open = useHelp((s) => s.open);
  const close = () => useHelp.getState().set(false);
  return createPortal(
    <Sheet open={open} onClose={close} title="Full screen on iPhone">
      <p className="fs-help__text">
        Tap <strong>Share</strong>{' '}
        <svg className="fs-help__share" width="16" height="18" viewBox="0 0 16 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 13V2M4.5 5.5 8 2l3.5 3.5M3 9H2.5A1.5 1.5 0 0 0 1 10.5v7A1.5 1.5 0 0 0 2.5 19h11a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 13.5 9H13" />
        </svg>{' '}
        then <strong>Add to Home Screen</strong>. Open the app from your home screen for full screen.
      </p>
      <ToyButton variant="green-dark" size="lg" block onClick={close}>
        Close
      </ToyButton>
    </Sheet>,
    document.body,
  );
}
