// Placing library stickers: tap in the Add tab (view centre) or drop from the Add tab onto the scene (laptop).
import type { StickerItem } from '@shared';
import { useEditor, type StagePoint } from './editorStore';
import { addItem, addItemAtViewCenter, type ItemDraft } from './actions';
import { STICKER_LAYER_HINT, loadStickers, stickerRatio } from './stickers';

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

/** Adds a library sticker at a stage point (drop) or in the middle of the view (tap). Returns the new id. */
export async function addStickerAt(stickerId: string, at?: StagePoint): Promise<string | null> {
  const draft = await stickerDraft(stickerId);
  if (!draft) return null;
  const layerHint = STICKER_LAYER_HINT[stickerId];
  if (at) return addItem({ ...draft, x: at.x, y: at.y } as ItemDraft, { layerHint, avoidStacking: false });
  // Adding does not select: a short toast says it landed (the sticker may sit behind other things).
  const id = addItemAtViewCenter(draft, { layerHint });
  if (id) useEditor.getState().showToast('Added to your scene');
  return id;
}
