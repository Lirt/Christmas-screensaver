// Live previews for the AI & code tab: sandbox canvas (code/tixy) and an <img> from a blob URL (svg).
import { useEffect, useMemo, useState } from 'react';
import type { CodeItem, TixyItem } from '@shared';
import { SandboxCanvas, useSandbox } from '../../sandbox';

const BASE = { layer: 'middle' as const, z: 0, x: 0, y: 0, rot: 0, flip: false, effects: [] as never[] };

export type PreviewSpec =
  | { kind: 'code'; code: string; name: string; w: number; h: number }
  | { kind: 'tixy'; expr: string; name: string; w: number; h: number; cols: number; rows: number; shape: TixyItem['data']['shape']; colors: [string, string] };

function toItem(spec: PreviewSpec, id: string): CodeItem | TixyItem {
  if (spec.kind === 'code') return { ...BASE, id, kind: 'code', w: spec.w, h: spec.h, data: { name: spec.name, code: spec.code } };
  return {
    ...BASE,
    id,
    kind: 'tixy',
    w: spec.w,
    h: spec.h,
    data: { name: spec.name, expr: spec.expr, cols: spec.cols, rows: spec.rows, shape: spec.shape, colors: spec.colors },
  };
}

export function statusLabel(status: string | null): { text: string; tone: 'ok' | 'bad' | 'idle' } {
  if (!status) return { text: 'Starting…', tone: 'idle' };
  if (status === 'ok') return { text: 'Running', tone: 'ok' };
  return { text: status, tone: 'bad' };
}

/** Frame with the right aspect ratio, a sky-coloured backdrop so white snow shows, and the status line below. */
function Frame({ ratio, children, status, empty }: { ratio: number; children: React.ReactNode; status?: string | null; empty?: string }) {
  const s = statusLabel(status ?? null);
  return (
    <div className="ai-preview">
      <div className="ai-preview-frame" style={{ ['--ratio' as string]: ratio }}>
        {children}
      </div>
      <div className={`ai-status ai-status--${empty ? 'idle' : s.tone}`} role="status" aria-live="polite">
        {empty ? empty : s.text}
      </div>
    </div>
  );
}

/** Runs code or a tixy in its own sandbox worker (separate from the scene's). One preview item per host. */
export function SandboxPreview({ spec, onStatus }: { spec: PreviewSpec; onStatus?: (s: string) => void }) {
  const host = useSandbox();
  const [status, setStatus] = useState<string | null>(null);
  const id = spec.kind === 'code' ? 'ai-preview-code' : 'ai-preview-tixy';
  const sig = JSON.stringify(spec);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const item = useMemo(() => toItem(spec, id), [id, sig]);
  // New source: the old status is stale until the worker reports again.
  useEffect(() => {
    setStatus(null);
  }, [item]);
  const handle = (s: string) => {
    setStatus(s);
    onStatus?.(s);
  };
  return (
    <Frame ratio={spec.w / spec.h} status={status}>
      <SandboxCanvas item={item} fps={60} host={host} onStatus={handle} pixelRatioCap={Math.min(2, window.devicePixelRatio || 1)} />
    </Frame>
  );
}

/** The pasted SVG as an <img> from a blob URL (scripts never run in <img>). */
export function SvgPreview({ svg, ratio, error }: { svg: string; ratio: number; error?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (error) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg, error]);
  return (
    <Frame ratio={Math.max(0.25, Math.min(4, ratio))} empty={error ? error : undefined} status="ok">
      {url ? <img src={url} alt="Preview of the pasted SVG" className="ai-preview-img" draggable={false} /> : null}
    </Frame>
  );
}
