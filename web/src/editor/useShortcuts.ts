// Laptop keyboard shortcuts (TECH-PLAN §10 Editor, step 18).
//   Cmd/Ctrl+Z undo · Cmd/Ctrl+Shift+Z or Ctrl+Y redo · Cmd/Ctrl+S save now · Delete/Backspace delete · Cmd/Ctrl+D duplicate
//   arrows nudge 4 px (Shift = 40 px) · [ ] send backward / bring forward · H / V flip sideways / upside down
//   Escape deselect / leave 3D · 0 zoom to the whole scene
import { useEffect } from 'react';
import { saveNow } from '../sync';
import { useEditor } from './editorStore';
import { bringForward, duplicateItem, flipH, flipV, nudge, removeItem, sendBackward, undo, redo } from './actions';

const NUDGE = 4;

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="dialog"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const ed = useEditor.getState();
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void undo();
        return;
      }
      if ((mod && key === 'z' && e.shiftKey) || (e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'y')) {
        e.preventDefault();
        void redo();
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (e.key === 'Escape') {
        if (ed.view3d) ed.setView3d(false);
        else ed.select(null);
        return;
      }
      if (!mod && !e.altKey && !e.shiftKey && e.key === '0' && !ed.view3d) {
        e.preventDefault();
        ed.resetView();
        return;
      }
      const id = ed.selectedId;
      if (!id || ed.view3d) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeItem(id);
      } else if (mod && key === 'd') {
        e.preventDefault();
        void duplicateItem(id);
      } else if (!mod && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? NUDGE * 10 : NUDGE;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        nudge(id, dx, dy);
      } else if (!mod && e.key === '[') {
        e.preventDefault();
        sendBackward(id);
      } else if (!mod && e.key === ']') {
        e.preventDefault();
        bringForward(id);
      } else if (!mod && !e.altKey && !e.repeat && key === 'h') {
        e.preventDefault();
        flipH(id);
      } else if (!mod && !e.altKey && !e.repeat && key === 'v') {
        e.preventDefault();
        flipV(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
