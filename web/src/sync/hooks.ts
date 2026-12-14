import { useCallback, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { LAYERS, type Item, type SvgItem } from '@shared';
import { useSceneStore, type SyncStatus } from './store';
import { sortItems } from './merge';

/** Meta of the open scene. */
export function useScene() {
  return useSceneStore(
    useShallow((s) => ({
      sceneId: s.sceneId,
      scene: s.scene,
      loaded: s.loaded,
      rev: s.rev,
      voteState: s.voteState,
      agentAt: s.agentAt,
    })),
  );
}

/** Visible items, sorted back to front (layer, then z). Stable array while nothing changes. */
export function useItems(): Item[] {
  const items = useSceneStore((s) => s.items);
  return useMemo(() => sortItems(items, LAYERS), [items]);
}

export function useSyncStatus(): { status: SyncStatus; pendingCount: number } {
  return useSceneStore(useShallow((s) => ({ status: s.status, pendingCount: s.pendingCount })));
}

/** A stable-ish resolveSvgSrc for <Stage> that serves local previews of not-yet-stored svg markup. */
export function useSvgResolver(): (item: SvgItem) => string | null {
  const previews = useSceneStore((s) => s.localSvgPreview);
  return useCallback((item: SvgItem) => previews[item.id] ?? null, [previews]);
}
