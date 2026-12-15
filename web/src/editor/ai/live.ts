// Live editing of a tixy or code item in the Edit tab (Tixy / Code sub-tab, docs/spec/product.md): no Update button,
// the text goes to the item by itself once the small preview has run it without an error.
//
//   typing -> (pause TYPE_DELAY_MS) -> the preview runs the text -> 'ok' and no error for GOOD_MS -> written to the item
//
// Broken text (compile or runtime error in the preview) is never written: the item keeps its last good text and the
// error shows under the preview. The writes of one editing run share one undo step (liveUndo below: updateItem's
// coalesceKey, the same mechanism as arrow-key nudges, with a longer window).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor } from '../editorStore';

/** Pause in typing before the preview runs the text. */
export const TYPE_DELAY_MS = 350;
/** How long the preview must run without an error before the text goes to the item. */
const GOOD_MS = 250;
/** Undo: writes to one item while editing it live merge into one step while they come within this many ms. */
export const LIVE_COALESCE_MS = 4000;

/** updateItem options for a live edit run on one item: one undo step for the whole run. */
export const liveUndo = (id: string) => ({ coalesceKey: `live:${id}`, coalesceMs: LIVE_COALESCE_MS });

export const isProblem = (status: string | null) => !!status && /^(error|paused)/.test(status);

/**
 * A text draft (tixy formula or code) bound to an item's text `itemValue`. `commit(text)` writes a good text to the item.
 * The draft follows the item (own writes, a teammate, an agent, undo/redo) unless the user is typing something else
 * right now; undo and redo always win.
 */
export function useLiveText(itemValue: string, commit: (text: string) => void) {
  const [draft, setDraftState] = useState(itemValue);
  /** What the preview runs: the draft after a pause in typing. */
  const [running, setRunning] = useState(itemValue);
  const [status, setStatus] = useState<string | null>(null);
  const draftRef = useRef(itemValue);
  const runRef = useRef(itemValue);
  /** The item's text the draft was last compared with. draft !== synced means unsaved typing. */
  const synced = useRef(itemValue);
  const lastStatus = useRef<string | null>(null);
  const focused = useRef(false);
  const goodTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const itemRef = useRef(itemValue);
  itemRef.current = itemValue;

  const reset = useCallback((v: string) => {
    clearTimeout(goodTimer.current);
    draftRef.current = v;
    runRef.current = v;
    synced.current = v;
    setDraftState(v);
    setRunning(v);
  }, []);

  const setDraft = useCallback((v: string) => {
    draftRef.current = v;
    setDraftState(v);
  }, []);

  const runNow = useCallback(() => {
    runRef.current = draftRef.current;
    setRunning(draftRef.current);
  }, []);

  // The preview follows the draft after a pause in typing.
  useEffect(() => {
    if (running === draft) return;
    const t = setTimeout(() => {
      runRef.current = draft;
      setRunning(draft);
    }, TYPE_DELAY_MS);
    return () => clearTimeout(t);
  }, [draft, running]);

  // A new text in the preview: the old status no longer applies.
  useEffect(() => {
    lastStatus.current = null;
    setStatus(null);
    clearTimeout(goodTimer.current);
  }, [running]);

  // The item changed: show it, unless the user is typing something else in the box right now.
  useEffect(() => {
    if (itemValue === synced.current) return;
    const dirty = draftRef.current !== synced.current;
    if (!dirty || !focused.current) reset(itemValue);
    else synced.current = itemValue;
  }, [itemValue, reset]);

  // Undo / redo: always show the item again (never write an old draft back over it).
  const historyRev = useEditor((s) => s.historyRev);
  const seenRev = useRef(historyRev);
  useEffect(() => {
    if (historyRev === seenRev.current) return;
    seenRev.current = historyRev;
    reset(itemRef.current);
  }, [historyRev, reset]);

  const onStatus = useCallback((s: string) => {
    lastStatus.current = s;
    setStatus(s);
    clearTimeout(goodTimer.current);
    if (s !== 'ok') return;
    const v = runRef.current;
    goodTimer.current = setTimeout(() => {
      if (runRef.current === v && draftRef.current === v && v !== synced.current) commitRef.current(v);
    }, GOOD_MS);
  }, []);

  // Leaving (another item selected, deselected): a text the preview already accepted still goes to the item.
  useEffect(
    () => () => {
      clearTimeout(goodTimer.current);
      const v = draftRef.current;
      if (lastStatus.current === 'ok' && runRef.current === v && v !== synced.current) commitRef.current(v);
    },
    [],
  );

  const textProps = {
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      runNow(); // no need to wait for the typing pause
    },
  };

  /** The preview shows a problem with the current draft (the item keeps its last good text). */
  const broken = running === draft && isProblem(status);
  return { draft, setDraft, running, runNow, status, onStatus, broken, textProps };
}
