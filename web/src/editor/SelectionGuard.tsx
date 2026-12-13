// Drops the selection when the selected item disappears (deleted here, by a teammate or by an agent).
import { useEffect } from 'react';
import { useSceneStore } from '../sync';
import { useEditor } from './editorStore';

export function SelectionGuard() {
  const id = useEditor((s) => s.selectedId);
  const exists = useSceneStore((s) => (id ? id in s.items : true));
  const loaded = useSceneStore((s) => s.loaded);
  useEffect(() => {
    if (id && !exists && loaded) useEditor.getState().select(null);
  }, [id, exists, loaded]);
  return null;
}
