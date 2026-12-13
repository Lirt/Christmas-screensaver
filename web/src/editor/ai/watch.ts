// Adding from the AI & code tab: the server may reject what we send (bad SVG, too big...). The sync store records
// the last rejection in `lastError`; this turns the next one into a toast.
import { saveNow, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';

/** Call right before adding. Flushes quickly and toasts the server's reason if the op is rejected. */
export function watchNextRejection(what: string): void {
  useSceneStore.setState({ lastError: null });
  const stop = () => {
    unsub();
    clearTimeout(timer);
  };
  const unsub = useSceneStore.subscribe((s) => {
    if (!s.lastError || !/rejected/i.test(s.lastError)) return;
    useEditor.getState().showToast(`The server did not accept the ${what}: ${s.lastError.replace(/^\w+ rejected:\s*/i, '').replace(/^rejected:\s*/i, '').slice(0, 160)}`);
    stop();
  });
  const timer = setTimeout(stop, 20_000);
  void saveNow();
}
