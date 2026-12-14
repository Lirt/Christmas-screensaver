import { useQrSrc } from './hooks';

/** The "Join the wall" tile, always the last tile of the grid (ToyWall.dc.html). */
export function QrTile({ url }: { url: string }) {
  const src = useQrSrc(url);
  return (
    <div className="wall-qr-tile" data-wall-qr>
      <div className="wall-qr-tile__code">{src ? <img src={src} alt={`QR code: ${url}`} draggable={false} /> : null}</div>
      <div className="wall-qr-tile__text">
        <div className="wall-qr-tile__title">Join the wall</div>
        <div className="wall-qr-tile__sub">Scan, pick a nickname, decorate!</div>
      </div>
    </div>
  );
}

/** Small QR card for a corner of the auto-tour. */
export function QrCorner({ url }: { url: string }) {
  const src = useQrSrc(url);
  return (
    <div className="wall-qr-corner">
      <div className="wall-qr-corner__code">{src ? <img src={src} alt={`QR code: ${url}`} draggable={false} /> : null}</div>
      <div className="wall-qr-corner__title">Join the wall</div>
    </div>
  );
}
