import { memo } from 'react';
import type { CodeItem, TixyItem } from '@shared';

export interface CodeCanvasProps {
  item: CodeItem | TixyItem;
  /** Frame-rate hint: SANDBOX.gridFps (10) on wall tiles, 60 elsewhere. */
  fps: number;
  /** Current stage -> screen scale, so the sandbox can size the backing canvas (max 960x540). */
  scale: number;
}

/**
 * Placeholder for code/tixy items. TECH-PLAN step 14 replaces the internals with a <canvas> handed to the sandbox
 * worker (transferControlToOffscreen); the props stay the same. The box fills the item wrapper (w x h stage px).
 */
export const CodeCanvas = memo(function CodeCanvas({ item }: CodeCanvasProps) {
  const isTixy = item.kind === 'tixy';
  const status = item.status && item.status !== 'ok' ? item.status : null;
  return (
    <div className={`stage-code${isTixy ? ' stage-code--tixy' : ''}`}>
      {isTixy ? (
        <div
          className="stage-code-dots"
          style={{
            backgroundSize: `${100 / Math.max(1, item.data.cols)}% ${100 / Math.max(1, item.data.rows)}%`,
            color: item.data.colors?.[0] || '#FFFFFF',
          }}
        />
      ) : null}
      <div className="stage-code-label">
        <span className="stage-code-name">{item.data.name || (isTixy ? 'tixy' : 'code')}</span>
        {status ? <span className="stage-code-status">{status}</span> : null}
      </div>
    </div>
  );
});
