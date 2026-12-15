// Sync client (docs/spec/architecture.md).
export { useSceneStore, openScene, closeScene, putItem, patchItem, deleteItem, saveNow, setDragPreview } from './store';
export { useScene, useItems, useSyncStatus, useSvgResolver } from './hooks';
export { useWallFeed, type WallFeed } from './useWallFeed';
export { StatusPill, StatusAvatar, StatusSummary, statusText } from './StatusPill';
export { api, ApiError, getClientId } from './api';
