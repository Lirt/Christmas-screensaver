import { Fragment } from 'react';
import { useAdminAccess } from './adminAccess';
import { useWallData } from './context';
import { useQrSrc } from './hooks';

/** "1234 5678" for people who cannot scan; undefined without a user PIN (or before the admin logged in). */
function usePinText(): string | undefined {
  return useAdminAccess((s) => s.userPin)?.replace(/(\d{4})(?=\d)/, '$1 ');
}

/**
 * The app's address for people who cannot scan (the PIN is printed separately). `https://` is left out, browsers add it;
 * `http://` stays, because a browser that tries https first would not reach a laptop on the Wi-Fi. Long addresses wrap
 * before a dot, not inside a word.
 */
function JoinAddress({ className }: { className: string }) {
  const { address } = useWallData();
  const host = address.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return (
    <div className={className}>
      {/^http:/i.test(address) ? <>http://<wbr /></> : null}
      {host.split(/(?=\.)/).map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <wbr /> : null}
          {part}
        </Fragment>
      ))}
    </div>
  );
}

/** The "Join the wall" tile, always the last tile of the grid. */
export function QrTile({ url }: { url: string }) {
  const src = useQrSrc(url);
  const pin = usePinText();
  const needsPin = useWallData().feed.pinRequired && !pin;
  return (
    <div className="wall-qr-tile" data-wall-qr>
      <div className="wall-qr-tile__code">{src ? <img src={src} alt="QR code to join" draggable={false} /> : null}</div>
      <div className="wall-qr-tile__text">
        <div className="wall-qr-tile__title">Join the wall</div>
        <div className="wall-qr-tile__sub">{needsPin ? 'Scan, type the PIN, decorate!' : 'Scan, pick a nickname, decorate!'}</div>
        <JoinAddress className="wall-qr-tile__url" />
        {pin ? <div className="wall-qr-tile__sub">PIN {pin}</div> : null}
      </div>
    </div>
  );
}

/** Small QR card for a corner of the auto-tour. */
export function QrCorner({ url }: { url: string }) {
  const src = useQrSrc(url);
  const pin = usePinText();
  return (
    <div className="wall-qr-corner">
      <div className="wall-qr-corner__code">{src ? <img src={src} alt="QR code to join" draggable={false} /> : null}</div>
      <div className="wall-qr-corner__title">Join the wall</div>
      <JoinAddress className="wall-qr-corner__url" />
      {pin ? <div className="wall-qr-corner__pin">PIN {pin}</div> : null}
    </div>
  );
}
