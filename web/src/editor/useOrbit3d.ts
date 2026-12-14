// 3D view-only mode: one finger / the mouse drags the stack around (turn + tilt), two fingers or the wheel zoom it.
// Native listeners on the scene host that stop the event, so the normal gesture code (select / move / pan / tools)
// in SceneView never sees pointers while the 3D view is on.
import { useEffect, type RefObject } from 'react';
import { useEditor } from './editorStore';

const DEG_PER_PX = 0.4;

export function useOrbit3d(hostRef: RefObject<HTMLElement | null>) {
  const view3d = useEditor((s) => s.view3d);
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !view3d) return;
    const pts = new Map<number, { x: number; y: number }>();
    let pinch: { d0: number; z0: number } | null = null;
    const ed = useEditor.getState;
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    };

    el.style.cursor = 'grab';
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as Element | null)?.closest?.('[data-no-orbit]')) return; // the layer eye buttons
      e.stopPropagation();
      if (e.isPrimary) pts.clear();
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
      pinch = pts.size === 2 ? { d0: spread(), z0: ed().orbit.zoom } : null;
      ed().setOrbit({ live: true });
      el.style.cursor = 'grabbing';
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      e.stopPropagation();
      const next = { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, next);
      if (pts.size === 1) {
        const o = ed().orbit;
        ed().setOrbit({ yaw: o.yaw + (next.x - prev.x) * DEG_PER_PX, pitch: o.pitch - (next.y - prev.y) * DEG_PER_PX });
      } else if (pinch && pts.size === 2) {
        ed().setOrbit({ zoom: (pinch.z0 * spread()) / pinch.d0 });
      }
    };
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      e.stopPropagation();
      pts.delete(e.pointerId);
      pinch = null;
      if (pts.size === 0) {
        ed().setOrbit({ live: false });
        el.style.cursor = 'grab';
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      ed().setOrbit({ zoom: ed().orbit.zoom * Math.exp(-dy * 0.002) });
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.style.cursor = '';
    };
  }, [view3d, hostRef]);
}
