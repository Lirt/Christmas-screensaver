// The phone/laptop editor (TECH-PLAN §10, steps 8-9). Prototypes: PhonePortrait.dc.html, PhoneLandscape.dc.html.
import { useEffect, useLayoutEffect, useState } from 'react';
import { STAGE_H, STAGE_W } from '@shared';
import { useSession, type PhoneSession } from '../session';
import { AddToHomeScreenDialog, FullscreenMenuItem } from '../ui';
import { StatusAvatar, StatusPill, StatusSummary, closeScene, openScene, saveNow, statusText, useScene, useSceneStore, useSyncStatus } from '../sync';
import { useReplayTips } from '../join';
import { useEditor, type Rect } from './editorStore';
import { clearHistory, redo, undo } from './actions';
import { computeGeometry, fitInRect, homeZoomFor, layoutFor, useScreenSize } from './geometry';
import { SceneView } from './SceneView';
import { SelectionGuard } from './SelectionGuard';
import { FloatingToolbar } from './FloatingToolbar';
import { Minimap, WholeButton, ZoomPill } from './ViewControls';
import { Panel } from './Panel';
import { ToolBadge } from './ToolBadge';
import { AddFx } from './AddFx';
import { AiButton } from './AiButton';
import { Layers3dLegend, LayersMenu } from './LayerControls';
import { UndoIcon } from './tabs/EditTab';
import { useShortcuts } from './useShortcuts';
import { loadStickers } from './stickers';
import './editor.css';

const ROTATE_TIP_KEY = 'xmas.tip.rotate';

export function EditorScreen({ session }: { session: PhoneSession }) {
  const { sceneId, key } = session;

  // Open the scene for syncing while the editor is mounted.
  useEffect(() => {
    useEditor.getState().reset();
    clearHistory();
    openScene({ sceneId, key });
    void loadStickers().catch(() => {});
    return () => {
      closeScene();
      clearHistory();
      useEditor.getState().reset();
    };
  }, [sceneId, key]);

  const { scene, voteState } = useScene();
  const baseId = scene?.baseId ?? session.baseId;
  const readOnly = voteState !== 'closed';
  useEffect(() => useEditor.getState().setReadOnly(readOnly), [readOnly]);

  // Layout and scene fit.
  const { w, h, fine } = useScreenSize();
  const layout = layoutFor(w, h, fine);
  const panelOpen = useEditor((s) => s.panelOpen);
  const open = layout === 'laptop' ? true : panelOpen;
  const geo = computeGeometry(layout, w, h, open);
  useLayoutEffect(() => {
    useEditor.getState().setLayout(layout);
  }, [layout]);
  const { fitRect: fr, viewport: vp } = geo;
  useLayoutEffect(() => {
    const fit = fitInRect(fr);
    useEditor.getState().setViewGeometry(fit, vp, homeZoomFor(layout, fr, fit));
  }, [layout, fr.x0, fr.y0, fr.x1, fr.y1, vp.x0, vp.y0, vp.x1, vp.y1]); // eslint-disable-line react-hooks/exhaustive-deps

  useShortcuts();
  useNoPageZoom();

  const tips = useReplayTips();
  const view3d = useEditor((s) => s.view3d);
  const view = useEditor((s) => s.view);
  const undoCount = useEditor((s) => s.undoCount);
  const redoCount = useEditor((s) => s.redoCount);
  const toast = useEditor((s) => s.toast);

  const [rotateTip, setRotateTip] = useState(() => {
    try {
      return localStorage.getItem(ROTATE_TIP_KEY) !== 'seen';
    } catch {
      return true;
    }
  });
  const hideRotateTip = () => {
    setRotateTip(false);
    try {
      localStorage.setItem(ROTATE_TIP_KEY, 'seen');
    } catch {
      /* private mode */
    }
  };
  // Turning the phone counts as having seen the tip.
  useEffect(() => {
    if (layout === 'landscape' && rotateTip) hideRotateTip();
  }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps

  const [menu, setMenu] = useState(false);

  const right = geo.rightInset + (layout === 'laptop' ? 16 : 10);
  const bottom = geo.bottomInset + (layout === 'laptop' ? 16 : 10);
  const topMsg = !readOnly && layout === 'portrait' && rotateTip && !view3d ? 'rotate' : null;

  // The voting pill (vote/PhoneVoteLayer) floats bottom-centre: keep it clear of the sheet and panels.
  // The pill adds its own 12 px; phones have no zoom pill any more.
  const phone = layout !== 'laptop';
  const nickname = scene?.nickname ?? session.nickname;
  const sync = useSyncStatus();
  const floatBottom = layout === 'portrait' ? geo.bottomInset : 0;
  const floatRight = geo.rightInset;
  useEffect(() => {
    const st = document.documentElement.style;
    st.setProperty('--ed-float-bottom', `${floatBottom}px`);
    st.setProperty('--ed-float-right', `${floatRight}px`);
    return () => {
      st.removeProperty('--ed-float-bottom');
      st.removeProperty('--ed-float-right');
    };
  }, [floatBottom, floatRight]);

  return (
    <div className={`ed-root bg-phone`} data-layout={layout}>
      <SceneView baseId={baseId} />
      <SceneTipTarget view={view.scale ? view : fitInRect(fr)} free={fr} />
      <SelectionGuard />
      <FloatingToolbar minTop={topMsg ? 124 : 62} />
      <ToolBadge top={topMsg ? 120 : layout === 'laptop' ? 66 : 58} />

      <div className="ed-topleft">
        <button
          className={`ed-pill-btn${phone ? ' ed-pill-btn--avatar' : ''}`}
          onClick={() => setMenu((m) => !m)}
          aria-expanded={menu}
          aria-label={`Your scene: menu (${nickname}, ${statusText(sync.status, sync.pendingCount)})`}
          title={phone ? `${nickname} · ${statusText(sync.status, sync.pendingCount)}` : undefined}
        >
          {phone ? <StatusAvatar nickname={nickname} /> : <StatusPill nickname={nickname} />}
        </button>
        <AiButton />
        <LayersMenu />
        {menu ? (
          <>
            <div className="ed-menu-backdrop" onPointerDown={() => setMenu(false)} />
            <div className="ed-menu" role="menu">
              {phone ? <StatusSummary nickname={nickname} /> : null}
              <button
                role="menuitem"
                className="ed-menu-item"
                onClick={() => {
                  setMenu(false);
                  tips.replay();
                }}
              >
                Help
              </button>
              <FullscreenMenuItem onDone={() => setMenu(false)} />
              {!readOnly ? (
                <button
                  role="menuitem"
                  className="ed-menu-item"
                  onClick={() => {
                    setMenu(false);
                    void saveNow();
                    useSession.getState().updateSession({ baseId: null, switchFrom: baseId ?? undefined });
                  }}
                >
                  Change background
                </button>
              ) : null}
              <button
                role="menuitem"
                className="ed-menu-item"
                onClick={() => {
                  setMenu(false);
                  useSession.getState().signOut();
                }}
              >
                Log out
              </button>
            </div>
          </>
        ) : null}
        <AddToHomeScreenDialog />
      </div>

      <div className="ed-topright" style={{ right }}>
        {phone ? <WholeButton /> : null}
        <button className="ed-round-btn ed-round-btn--lg" onClick={() => void undo()} disabled={undoCount === 0 || readOnly} aria-label="Undo" title="Undo (Ctrl/Cmd+Z)">
          <UndoIcon size={18} />
        </button>
        <button
          className="ed-round-btn ed-round-btn--lg"
          onClick={() => void redo()}
          disabled={redoCount === 0 || readOnly}
          aria-label="Redo"
          title="Redo (Ctrl/Cmd+Shift+Z)"
        >
          <span className="ed-mirror">
            <UndoIcon size={18} />
          </span>
        </button>
        <button className="ed-round-btn ed-round-btn--lg" onClick={() => void saveNow()} aria-label="Save now" title="Save now (Ctrl/Cmd+S)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#187A43" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </button>
      </div>

      {topMsg === 'rotate' ? (
        <div className="ed-banner" role="note">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFC531" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="7" y="2" width="10" height="20" rx="2" />
            <path d="M2 8a10 10 0 0 1 4-4M22 16a10 10 0 0 1-4 4" />
          </svg>
          <div>Turn your phone sideways for a bigger scene</div>
          <button className="ed-banner-x" onClick={hideRotateTip} aria-label="Dismiss tip">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      ) : null}

      <Layers3dLegend
        style={
          layout === 'portrait'
            ? { left: 0, right: 0, bottom: bottom - 2, justifyContent: 'center' }
            : { left: 10, top: '50%', transform: 'translateY(-50%)' }
        }
      />
      <Minimap baseId={baseId} style={{ left: 10, bottom }} />
      {phone ? null : <ZoomPill style={{ right, bottom }} />}

      {toast ? (
        <div key={toast.id} className="ed-toast" role="status" style={{ bottom: bottom + (phone ? 4 : 58), left: (w - geo.rightInset) / 2 }}>
          {toast.text}
        </div>
      ) : null}

      <Panel geo={geo} />
      <AddFx />
      <LoadingVeil />
      {tips.element}
    </div>
  );
}

/**
 * Invisible box over the part of the scene you can see (the scene's rectangle cut to the free area): the first-visit
 * tip spotlights it (SceneView itself covers the screen). On phones the scene is wider than the screen.
 */
function SceneTipTarget({ view, free }: { view: { scale: number; tx: number; ty: number }; free: Rect }) {
  const x0 = Math.max(view.tx, free.x0);
  const y0 = Math.max(view.ty, free.y0);
  const x1 = Math.min(view.tx + STAGE_W * view.scale, free.x1);
  const y1 = Math.min(view.ty + STAGE_H * view.scale, free.y1);
  return (
    <div
      data-tip="scene"
      aria-hidden="true"
      style={{ position: 'absolute', left: x0, top: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0), pointerEvents: 'none' }}
    />
  );
}

/** A soft "Loading your scene…" until the first poll answers (the base scene already shows). */
function LoadingVeil() {
  const loaded = useSceneStore((s) => s.loaded);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (loaded) return;
    const t = setTimeout(() => setSlow(true), 600);
    return () => clearTimeout(t);
  }, [loaded]);
  if (loaded || !slow) return null;
  return <div className="ed-loading">Loading your scene…</div>;
}

/** iOS Safari: stop pinch page zoom and rubber-band scrolling while the editor is open. */
function useNoPageZoom() {
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = 'hidden';
    document.body.classList.add('ed-lock');
    return () => {
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('gesturechange', prevent);
      html.style.overflow = prevOverflow;
      document.body.classList.remove('ed-lock');
    };
  }, []);
}
