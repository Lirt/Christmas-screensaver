import { createContext, useContext, type ReactNode } from 'react';

const PausedContext = createContext(false);

/**
 * Everything below stops drawing while `paused` (their canvases keep the last picture): use it for a subtree that is
 * covered by an opaque overlay (the wall grid under the auto-tour or the voting screen). Nests: paused wins.
 */
export function SandboxPause({ paused, children }: { paused: boolean; children: ReactNode }) {
  const outer = useContext(PausedContext);
  return <PausedContext.Provider value={outer || paused}>{children}</PausedContext.Provider>;
}

export function useSandboxPaused(): boolean {
  return useContext(PausedContext);
}

// One IntersectionObserver for all sandbox canvases of the page.
type Cb = (visible: boolean) => void;
const callbacks = new WeakMap<Element, Cb>();
let observer: IntersectionObserver | null = null;

/** Calls `cb(visible)` when the element enters or leaves the viewport (100 px margin). Returns the stop function. */
export function observeVisible(el: Element, cb: Cb): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  observer ??= new IntersectionObserver(
    (entries) => {
      // Several entries for one element can be queued: the last one is the truth.
      for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting);
    },
    { rootMargin: '100px' },
  );
  callbacks.set(el, cb);
  observer.observe(el);
  return () => {
    callbacks.delete(el);
    observer?.unobserve(el);
  };
}
