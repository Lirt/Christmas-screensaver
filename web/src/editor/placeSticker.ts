// Placing library stickers: tap in the Add tab (view centre) or drop from the Add tab onto the scene (laptop).
import type { StickerItem } from '@shared';
import { useEditor, type StagePoint } from './editorStore';
import { addItem, addItemAtViewCenter, type ItemDraft } from './actions';
import type { FxRect } from './addFxStore';
import { loadStickers, stickerRatio } from './stickers';

/** dataTransfer type for dragging a sticker id from the Add tab onto the scene. */
export const STICKER_DRAG_MIME = 'application/x-xmas-sticker';

async function stickerDraft(stickerId: string): Promise<ItemDraft | null> {
  const list = await loadStickers().catch(() => []);
  const st = list.find((s) => s.id === stickerId);
  const w = st?.defaultWidth ?? 160;
  const ratio = await stickerRatio(stickerId);
  const draft: Omit<StickerItem, 'id' | 'x' | 'y' | 'z' | 'layer' | 'rot' | 'flip' | 'effects'> = {
    kind: 'sticker',
    w,
    h: Math.round(w * ratio),
    data: { sticker: stickerId },
  };
  return draft as ItemDraft;
}

/**
 * Adds a library sticker at a stage point (drop: no fly-in, the user sees the spot) or in the middle of the view
 * (tap: flies in from `fromRect`, the tapped tile). Returns the new id.
 */
export async function addStickerAt(stickerId: string, at?: StagePoint, fromRect?: FxRect): Promise<string | null> {
  const draft = await stickerDraft(stickerId);
  if (!draft) return null;
  if (at) return addItem({ ...draft, x: at.x, y: at.y } as ItemDraft, { avoidStacking: false });
  // Adding does not select: a short toast says it landed (it goes to the Front layer, but may be hidden under other front things).
  const id = addItemAtViewCenter(draft, { fromRect });
  if (id) useEditor.getState().showToast('Added to your scene');
  return id;
}
