// Navy toolbar next to the selected item (PhonePortrait.dc.html): effects, forward, back, duplicate, delete.
import { useSceneStore } from '../sync';
import { useEditor } from './editorStore';
import { bringForward, duplicateItem, removeItem, sendBackward } from './actions';

const BTN = 36;
const GAP = 4;
const PAD = 4;
const toolbarWidth = (count: number) => count * BTN + (count - 1) * GAP + PAD * 2;
const TOOLBAR_H = BTN + PAD * 2;

export function FloatingToolbar({ minTop = 62 }: { minTop?: number }) {
  const id = useEditor((s) => s.selectedId);
  const view = useEditor((s) => s.view);
  const vp = useEditor((s) => s.viewport);
  const hidden = useEditor((s) => s.gesture != null || s.view3d || s.readOnly || s.sceneTool != null);
  const item = useSceneStore((s) => (id ? s.items[id] : undefined));
  if (!item || hidden || !view.scale) return null;

  // Screen bounding box of the (rotated) item.
  const r = ((item.rot || 0) * Math.PI) / 180;
  const hw = (Math.abs(Math.cos(r)) * item.w + Math.abs(Math.sin(r)) * item.h) / 2;
  const hh = (Math.abs(Math.sin(r)) * item.w + Math.abs(Math.cos(r)) * item.h) / 2;
  const cx = view.tx + item.x * view.scale;
  const top = view.ty + (item.y - hh) * view.scale;
  const bottom = view.ty + (item.y + hh) * view.scale;
  const left = view.tx + (item.x - hw) * view.scale;
  const right = view.tx + (item.x + hw) * view.scale;
  if (right < vp.x0 || left > vp.x1 || bottom < vp.y0 || top > vp.y1) return null;

  // Tixy things and magic boxes have no effects to pick, so no sparkle button.
  const hasFx = item.kind !== 'tixy' && item.kind !== 'sketch';
  const TOOLBAR_W = toolbarWidth(hasFx ? 5 : 4);
  const minY = vp.y0 + minTop; // below the corner pill (and the rotate tip)
  const rotateRoom = 52; // the rotate handle sits above the box
  let y = top - rotateRoom - TOOLBAR_H;
  if (y < minY) y = bottom + 22;
  if (y + TOOLBAR_H > vp.y1 - 8) y = Math.max(minY, Math.min(vp.y1 - TOOLBAR_H - 8, top + 8));
  const x = Math.max(vp.x0 + 8, Math.min(vp.x1 - TOOLBAR_W - 8, cx - TOOLBAR_W / 2));

  const ed = useEditor.getState;
  return (
    <div className="ed-toolbar" style={{ left: Math.round(x), top: Math.round(y) }} role="toolbar" aria-label="Selected item">
      {hasFx ? (
      <button className="ed-tb-btn ed-tb-btn--fx" aria-label="Effects" title="Effects" onClick={() => ed().setTab('edit')}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#17325C" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
        </svg>
      </button>
      ) : null}
      <button className="ed-tb-btn" aria-label="Bring forward" title="Bring forward ( ] )" onClick={() => bringForward(item.id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      </button>
      <button className="ed-tb-btn" aria-label="Send back" title="Send back ( [ )" onClick={() => sendBackward(item.id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 5v14M6 13l6 6 6-6" />
        </svg>
      </button>
      <button className="ed-tb-btn" aria-label="Duplicate" title="Duplicate (Ctrl/Cmd+D)" onClick={() => void duplicateItem(item.id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="8" y="8" width="12" height="12" rx="3" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
        </svg>
      </button>
      <button className="ed-tb-btn" aria-label="Delete" title="Delete" onClick={() => removeItem(item.id)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FF8A80" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
        </svg>
      </button>
    </div>
  );
}
