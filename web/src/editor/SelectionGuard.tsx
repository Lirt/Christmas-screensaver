// Drops the selection when the selected item disappears (deleted here, by a teammate or by an agent).
import { useEffect } from 'react';
import { useSceneStore } from '../sync';
import { selectVisibleLayers, useEditor } from './editorStore';

export function SelectionGuard() {
  const id = useEditor((s) => s.selectedId);
  const exists = useSceneStore((s) => (id ? id in s.items : true));
  const loaded = useSceneStore((s) => s.loaded);
  // Also drops it when its layer is filtered out of the view (laptop layers combobox).
  const layer = useSceneStore((s) => (id ? s.items[id]?.layer : undefined));
  const vis = useEditor(selectVisibleLayers);
  const hiddenLayer = !!vis && !!layer && !vis.includes(layer);
  useEffect(() => {
    if (id && ((!exists && loaded) || hiddenLayer)) useEditor.getState().select(null);
  }, [id, exists, loaded, hiddenLayer]);
  return null;
}
