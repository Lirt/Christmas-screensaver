import { useEffect, useState, type ReactNode } from 'react';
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

export const isIPhone = () => /iPhone|iPod/.test(navigator.userAgent);
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Opened from the home screen (iOS `navigator.standalone`, or an installed PWA on Android). */
export const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)');
/** Touch phone or small tablet; laptops do not need the button. */
export const isPhone = () => mq('(pointer: coarse)') && Math.min(screen.width, screen.height) <= 820;

type Mode = 'toggle' | 'ios-help' | null;
function currentMode(): Mode {
  if (!isPhone()) return null;
  // iPhone WebKit may report the API but only videos can go full screen there: always show the how-to.
  if (isIPhone()) return isInstalled() ? null : 'ios-help';
  if (apiAvailable()) return 'toggle';
  if (isIos() && !isInstalled()) return 'ios-help';
  return null;
}

/** Whether the iPhone "Add to Home Screen" tip makes sense here (iPhone Safari, not yet installed). */
export function canShowIosHint(): boolean {
  return isPhone() && (isIPhone() || (!apiAvailable() && isIos())) && !isInstalled();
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
    /* refused (no user gesture, policy): on iOS show the Home Screen how-to instead */
    if (isIos()) openAddToHomeScreenHelp();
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
      {mode === 'toggle' ? (
        full ? 'Exit full screen' : 'Full screen'
      ) : (
        <span className="ed-menu-item__two">
          Full screen
          <small>add to Home Screen</small>
        </span>
      )}
    </button>
  );
}

type Browser = 'safari' | 'chrome' | 'firefox' | 'other';
function iosBrowser(): Browser {
  const ua = navigator.userAgent;
  if (/CriOS/.test(ua)) return 'chrome';
  if (/FxiOS/.test(ua)) return 'firefox';
  if (/EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser|Brave/.test(ua)) return 'other';
  return 'safari';
}

/** The app name shown under the home-screen icon (manifest short_name). */
const APP_NAME = 'Xmas Scenes';

const ico = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: 'fs-ico' } as const;
/** Three dots in a rounded pill: Safari's "More" button. */
const MoreIcon = () => (
  <svg {...ico}>
    <rect x="1.5" y="6" width="21" height="12" rx="6" />
    <circle cx="7" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="17" cy="12" r="1" fill="currentColor" />
  </svg>
);
/** Square with an arrow pointing up. */
const ShareIcon = () => (
  <svg {...ico}>
    <path d="M12 15V3M8 7l4-4 4 4M7 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17.5 10H17" />
  </svg>
);
/** Plus in a rounded square. */
const AddIcon = () => (
  <svg {...ico}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);
const MenuIcon = () => (
  <svg {...ico}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
);

function steps(b: Browser): { key: string; body: ReactNode }[] {
  const add = (
    <>
      Tap <strong>Add to Home Screen</strong> <AddIcon /> (scroll down, or <strong>View More</strong>).
    </>
  );
  if (b === 'chrome')
    return [
      { key: 'share', body: <>Tap the <strong>Share</strong> button <ShareIcon /> in the address bar, top right.</> },
      { key: 'add', body: add },
      { key: 'done', body: <>Tap <strong>Add</strong>, then open <strong>{APP_NAME}</strong> from your home screen.</> },
    ];
  if (b === 'firefox')
    return [
      { key: 'menu', body: <>Tap the menu <MenuIcon /> button.</> },
      { key: 'share', body: <>Tap <strong>Share</strong> <ShareIcon />.</> },
      { key: 'add', body: add },
      { key: 'done', body: <>Tap <strong>Add</strong>, then open <strong>{APP_NAME}</strong> from your home screen.</> },
    ];
  const safari = [
    { key: 'more', body: <>Tap the <strong>More</strong> button <MoreIcon /> at the bottom right of the address bar. (Older iPhones: the <ShareIcon /> in the bottom toolbar.)</> },
    { key: 'share', body: <>Tap <strong>Share</strong> <ShareIcon />.</> },
    { key: 'add', body: add },
    { key: 'done', body: <>Tap <strong>Add</strong>, then open <strong>{APP_NAME}</strong> from your home screen.</> },
  ];
  if (b === 'other') return [{ key: 'safari', body: <>Open this page in <strong>Safari</strong> (copy the link).</> }, ...safari];
  return safari;
}

/** The iPhone how-to dialog. Mount it once, outside any menu that closes (it is portalled to <body>). */
export function AddToHomeScreenDialog() {
  const open = useHelp((s) => s.open);
  const close = () => useHelp.getState().set(false);
  return createPortal(
    <Sheet open={open} onClose={close} title="Full screen on iPhone">
      <ol className="fs-help__steps">
        {(open ? steps(iosBrowser()) : []).map((st) => (
          <li key={st.key}>{st.body}</li>
        ))}
      </ol>
      <p className="fs-help__note">Already on your home screen? Open it from there for full screen.</p>
      <ToyButton variant="green-dark" size="lg" block onClick={close}>
        Close
      </ToyButton>
    </Sheet>,
    document.body,
  );
}
