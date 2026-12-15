import { memo, useState } from 'react';
import type { CodeItem, TixyItem } from '@shared';
import { SandboxCanvas, useSandbox, useSandboxHost, type SandboxHost } from '../sandbox';
import { useQuality, type Quality } from './quality';

export interface CodeCanvasProps {
  item: CodeItem | TixyItem;
  /** Frame-rate hint: SANDBOX.gridFps (10) on wall tiles, 60 elsewhere. */
  fps: number;
  /** Current stage -> screen scale, so the sandbox can size the backing canvas (max 960x540). */
  scale: number;
}

/**
 * Code/tixy item: a <canvas> run by the sandbox worker of the surrounding <Stage> (see sandbox/SandboxProvider).
 * The box fills the item wrapper (w x h stage px). A small badge shows an error or paused status.
 */
export const CodeCanvas = memo(function CodeCanvas(props: CodeCanvasProps) {
  const host = useSandboxHost();
  return host ? <Inner {...props} host={host} /> : <Standalone {...props} />;
});

/** Used outside a <Stage> (no provider): own host, own worker. */
function Standalone(props: CodeCanvasProps) {
  const host = useSandbox();
  return <Inner {...props} host={host} />;
}

/** Device pixel ratio the canvas may use per quality tier: phones report 2-3, which makes 4-9x the pixels. */
const DPR_CAP: Record<Quality, number> = { high: 2, medium: 1.5, low: 1 };

/** Quantised, so a smooth zoom does not resize the canvas on every frame. */
function pixelRatioFor(scale: number, q: Quality): number {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  return Math.min(2, Math.max(0.25, Math.ceil(scale * Math.min(dpr, DPR_CAP[q]) * 4) / 4));
}

function Inner({ item, fps, scale, host }: CodeCanvasProps & { host: SandboxHost }) {
  const [status, setStatus] = useState<string | null>(null);
  const quality = useQuality();
  const shown = status && status !== 'ok' ? status : null;
  return (
    <div className={`stage-code stage-code--live${item.kind === 'tixy' ? ' stage-code--tixy' : ''}`}>
      <SandboxCanvas item={item} fps={fps} host={host} onStatus={setStatus} pixelRatioCap={pixelRatioFor(scale, quality)} />
      {shown ? <div className="stage-code-badge">{shown}</div> : null}
    </div>
  );
}
