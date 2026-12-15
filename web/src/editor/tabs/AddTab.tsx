// Add tab: search + category select in one row, sticker grid; "My creations" = this scene's svg/code/tixy items (tap duplicates).
import { useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { stillSrc } from '../../stage/svgInfo';
import { STICKER_CATEGORIES, stickerUrl, svgUrl, type Item, type Sticker } from '@shared';
import { useItems, useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { duplicateItem } from '../actions';
import type { FxRect } from '../addFxStore';
import { STICKER_DRAG_MIME, addStickerAt } from '../placeSticker';
import { itemName, noteStickerRatio, useStickers } from '../stickers';

const ALL = 'All';
const MY = 'My creations';
const CATS = [ALL, ...STICKER_CATEGORIES, MY] as const;
type Cat = (typeof CATS)[number];

const CREATION_KINDS = new Set<Item['kind']>(['svg', 'code', 'tixy', 'image']);

/** Screen box of a tile's picture (where the fly-in starts). */
function tileRect(tile: HTMLElement): FxRect {
  const r = (tile.querySelector('img, .ed-tile-code') ?? tile).getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function matches(s: Sticker, q: string): boolean {
  return s.name.toLowerCase().includes(q) || s.id.includes(q) || s.tags.some((t) => t.toLowerCase().includes(q));
}

export function AddTab() {
  const [cat, setCat] = useState<Cat>(ALL);
  const [query, setQuery] = useState('');
  const stickers = useStickers();
  const layout = useEditor((s) => s.layout);
  const readOnly = useEditor((s) => s.readOnly);
  const items = useItems();
  const creations = useMemo(() => items.filter((it) => CREATION_KINDS.has(it.kind)), [items]);
  const q = query.trim().toLowerCase();
  const draggable = layout === 'laptop' && !readOnly;

  const shown = useMemo(() => {
    if (!stickers) return [];
    if (q) return stickers.filter((s) => matches(s, q));
    if (cat === MY) return [];
    return cat === ALL ? stickers : stickers.filter((s) => s.category === cat);
  }, [stickers, q, cat]);
  const shownCreations = q ? creations.filter((c) => itemName(c).toLowerCase().includes(q)) : cat === MY ? creations : [];

  const onDragStart = (id: string) => (e: DragEvent<HTMLButtonElement>) => {
    e.dataTransfer.setData(STICKER_DRAG_MIME, id);
    e.dataTransfer.effectAllowed = 'copy';
    const img = e.currentTarget.querySelector('img');
    if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
  };

  return (
    <div className="ed-add" aria-disabled={readOnly || undefined}>
      <div className="ed-top">
        <label className="ed-search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <span className="ed-sr">Search stickers</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: reindeer, lights, snow…"
            enterKeyHint="search"
            autoComplete="off"
          />
          {query ? (
            <button className="ed-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : null}
        </label>
        {q ? null : (
          <select className="ed-select ed-select--compact" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as Cat)} data-testid="cat-select">
            {CATS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="ed-grid">
        {shown.map((s) => (
          <button
            key={s.id}
            className="ed-tile"
            onClick={(e) => void addStickerAt(s.id, undefined, tileRect(e.currentTarget))}
            draggable={draggable}
            onDragStart={draggable ? onDragStart(s.id) : undefined}
            title={draggable ? `${s.name}: tap to add, or drag onto the scene` : s.name}
            disabled={readOnly}
          >
            <img src={stillSrc(stickerUrl(s.id))} alt="" draggable={false} loading="lazy" decoding="async" onLoad={(e) => noteStickerRatio(s.id, e.currentTarget)} />
            <span>{s.name}</span>
          </button>
        ))}
        {shownCreations.map((it) => (
          <CreationTile key={it.id} item={it} disabled={readOnly} />
        ))}
      </div>
      {!stickers && cat !== MY ? <div className="ed-empty-small">Loading stickers…</div> : null}
      {stickers && q && !shown.length && !shownCreations.length ? (
        <div className="ed-empty-small">Nothing called “{query.trim()}”. Try “star” or “snow”, or ask your AI to draw it.</div>
      ) : null}
      {!q && cat === MY && !creations.length ? (
        <div className="ed-empty-small">
          Pictures and code made by you or your AI land here, so you can add copies. Try the Gizmos tab or the AI button at the top.
        </div>
      ) : null}
    </div>
  );
}

function CreationTile({ item, disabled }: { item: Item; disabled: boolean }) {
  const local = useSceneStore((s) => s.localSvgPreview[item.id]);
  let pic: ReactNode;
  if (item.kind === 'svg') {
    const src = local ?? (item.data.svgRev > 0 ? svgUrl(item.id, item.data.svgRev) : null);
    pic = src ? <img src={stillSrc(src)} alt="" draggable={false} loading="lazy" decoding="async" /> : <span className="ed-tile-code">SVG</span>;
  } else if (item.kind === 'image') {
    pic = <img src={item.data.src} alt="" draggable={false} loading="lazy" decoding="async" />;
  } else {
    pic = <span className="ed-tile-code">{item.kind === 'tixy' ? 'tixy' : '{ }'}</span>;
  }
  return (
    <button className="ed-tile" onClick={(e) =>
        void duplicateItem(item.id, { atViewCenter: true, fromRect: tileRect(e.currentTarget) }).then((id) => {
          if (id) useEditor.getState().showToast('Added a copy');
        })
      } disabled={disabled} title={`Add a copy of ${itemName(item)}`}>
      {pic}
      <span>{itemName(item)}</span>
    </button>
  );
}
