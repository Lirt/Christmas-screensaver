// Sync client (docs/spec/architecture.md).
export {
  useSceneStore,
  openScene,
  closeScene,
  forgetSceneLocal,
  applyLocal,
  putItem,
  patchItem,
  deleteItem,
  saveNow,
  setDragPreview,
  resolveLocalSvgSrc,
  getOutbox,
  SVG_MARKUP_FIELD,
  type SyncStatus,
  type SceneSyncState,
  type LocalOp,
} from './store';
export { useScene, useItems, useSyncStatus, useSvgResolver } from './hooks';
export { useWallFeed, type WallFeed } from './useWallFeed';
export { StatusPill, StatusAvatar, StatusSummary, statusText, type StatusPillProps } from './StatusPill';
export { api, request, ApiError, getClientId } from './api';
export { applyOps, keepIdentity, sortItems, type ItemMap } from './merge';
