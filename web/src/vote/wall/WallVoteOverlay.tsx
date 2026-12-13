// Wall overlay while voting is open: "Vote on your phone", QR, live ballot count, close button.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ToyButton } from '../../ui';
import { useAdminVote } from './useAdminVote';
import './wall-vote.css';

function useQr(url: string): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#17325C', light: '#FFFFFF' } })
      .then((svg) => !dead && setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => !dead && setSrc(null));
    return () => {
      dead = true;
    };
  }, [url]);
  return src;
}

/** Renders nothing unless voting is open. `publicUrl` = what the QR code opens (the wall's `joinUrl`). */
export function WallVoteOverlay({ publicUrl }: { publicUrl: string }) {
  const vote = useAdminVote();
  const qr = useQr(publicUrl);
  if (vote.state !== 'open') return null;
  const total = vote.sceneCount >= vote.ballotCount && vote.sceneCount > 0 ? ` of ${vote.sceneCount}` : '';
  return (
    <div className="wv wv-open bg-wall" role="dialog" aria-label="Voting is open">
      <div className="wv-open__main">
        <div className="wv-open__qr">
          {qr ? <img src={qr} alt={`QR code: ${publicUrl}`} draggable={false} /> : null}
        </div>
        <div className="wv-open__text">
          <h1 className="wv-title">Vote on your phone</h1>
          <p className="wv-lead">Scan the code, pick your 3 favourite scenes, send your ballot.</p>
          <div className="wv-count">
            <span className="wv-dot" />
            <b>{vote.ballotCount}</b>
            {total} ballot{vote.ballotCount === 1 && !total ? '' : 's'} in
          </div>
          <p className="wv-small">Editing is paused. One ballot per scene, and you can't vote for your own.</p>
        </div>
      </div>
      <div className="wv-actions">
        <ToyButton variant="red" size="lg" disabled={vote.busy} onClick={() => void vote.reveal()}>
          Close voting &amp; show results
        </ToyButton>
        <ToyButton variant="white" onWall disabled={vote.busy} onClick={() => void vote.close()}>
          Cancel voting
        </ToyButton>
      </div>
      {vote.error && <div className="wv-error">{vote.error}</div>}
    </div>
  );
}
