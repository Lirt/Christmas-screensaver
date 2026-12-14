import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Sheet } from './Sheet';
import { ToyButton } from './ToyButton';
import { AddToHomeScreenDialog, canShowIosHint, isInstalled, isPhone, openAddToHomeScreenHelp } from './fullscreen';

/**
 * "Install the app" for full screen. Android Chrome/Edge/Samsung fire `beforeinstallprompt`: we keep the event and
 * show the native install dialog from our own button (one tap). iPhones cannot install from code (Share -> Add to
 * Home Screen is manual), so there the invitation opens the step-by-step sheet. No service worker is needed: current
 * Chrome only wants the manifest. The invitation shows once per device (localStorage), on the nickname screen.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const OFFER_KEY = 'xmas-install-offer';
type Stored = 'dismissed' | 'installed';

function readStored(): Stored | null {
  try {
    const v = localStorage.getItem(OFFER_KEY);
    return v === 'dismissed' || v === 'installed' ? v : null;
  } catch {
    return null;
  }
}
function writeStored(v: Stored) {
  try {
    localStorage.setItem(OFFER_KEY, v);
  } catch {
    /* private mode: the offer may come back next visit, fine */
  }
}

const useInstall = create<{ deferred: BeforeInstallPromptEvent | null; installed: boolean }>(() => ({
  deferred: null,
  installed: readStored() === 'installed',
}));

// Module side effect (imported first from main.tsx): the event can fire before React mounts.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // no mini-infobar: we offer it ourselves
    useInstall.setState({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    useInstall.setState({ deferred: null, installed: true });
    writeStored('installed');
  });
}

/** A native install prompt is available right now (Android Chrome and friends). */
export const canInstallNative = (): boolean => useInstall.getState().deferred !== null;

/** Shows the native install dialog. Resolves with the user's choice, or null when it is not available. */
export async function installNative(): Promise<'accepted' | 'dismissed' | null> {
  const ev = useInstall.getState().deferred;
  if (!ev) return null;
  useInstall.setState({ deferred: null }); // an event can be used once
  try {
    await ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') useInstall.setState({ installed: true });
    return outcome;
  } catch {
    return null;
  }
}

/**
 * First-open invitation, a bottom sheet that rises after about a second. Skipped when already installed, not a phone,
 * dismissed before, or while the person is already typing (`idle` says so). Nothing is shown if neither the native
 * prompt nor the iPhone how-to applies.
 */
export function InstallOffer({ idle }: { idle?: () => boolean }) {
  const deferred = useInstall((s) => s.deferred);
  const installed = useInstall((s) => s.installed);
  const [stored, setStored] = useState(readStored);
  const [open, setOpen] = useState(false);
  const native = deferred !== null && isPhone() && !isInstalled();
  const ios = canShowIosHint();
  const eligible = !stored && !installed && (native || ios);

  useEffect(() => {
    if (!eligible) return;
    const t = setTimeout(() => {
      if (!idle || idle()) setOpen(true);
    }, 1000);
    return () => clearTimeout(t);
    // `idle` reads fresh state through its closure on each render: only (re)arm when eligibility changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eligible]);

  const finish = (v: Stored) => {
    writeStored(v);
    setStored(v);
    setOpen(false);
  };

  return (
    <>
      {ios && <AddToHomeScreenDialog />}
      <Sheet open={open && eligible} onClose={() => finish('dismissed')}>
        <div className="fs-offer">
          <img className="fs-offer__icon" src="/icon-192.png" alt="" width="56" height="56" />
          <div className="fs-offer__text">
            <h2 className="fs-offer__title">Play full screen</h2>
            <p className="fs-offer__sub">{native ? 'Install the app (1 tap): no browser bars.' : 'Add it to your Home Screen: no browser bars.'}</p>
          </div>
        </div>
        {native ? (
          <ToyButton
            variant="green-dark"
            size="lg"
            block
            onClick={() => {
              setOpen(false);
              void installNative().then((r) => writeStored(r === 'accepted' ? 'installed' : 'dismissed'));
              setStored('dismissed');
            }}
          >
            Install
          </ToyButton>
        ) : (
          <ToyButton
            variant="green-dark"
            size="lg"
            block
            onClick={() => {
              finish('dismissed');
              openAddToHomeScreenHelp();
            }}
          >
            Show me how
          </ToyButton>
        )}
        <button type="button" className="fs-offer__later" onClick={() => finish('dismissed')}>
          Not now
        </button>
      </Sheet>
    </>
  );
}
