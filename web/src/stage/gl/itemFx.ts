// Per item one-off effects that live outside the item data, for the GL renderer (the DOM renderer gets the same from
// CSS rules on `.stage-item[data-item-id]`): the editor's AddFx hides a new item while its ghost flies in, then
// bounces it. Global for the page (item ids are unique).
type Listener = () => void;

const hidden = new Set<string>();
const bounce = new Map<string, number>();
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export function itemFxState(): { hidden: ReadonlySet<string>; bounce: ReadonlyMap<string, number> } {
  return { hidden, bounce };
}

export function subscribeItemFx(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Hide an item in GL stages until the returned function is called. */
export function hideStageItem(id: string): () => void {
  hidden.add(id);
  emit();
  return () => {
    hidden.delete(id);
    emit();
  };
}

/** The AddFx landing bounce (3 x 0.8 s) from now. */
export function bounceStageItem(id: string): () => void {
  const t = performance.now();
  bounce.set(id, t);
  emit();
  const timer = setTimeout(() => bounce.get(id) === t && bounce.delete(id), 2500);
  return () => {
    clearTimeout(timer);
    if (bounce.get(id) === t) bounce.delete(id);
    emit();
  };
}
