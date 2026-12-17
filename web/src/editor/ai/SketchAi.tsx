// Magic pen: "Make it nice" sends the sketch and its description to the built-in AI and shows the picture first. The
// sketch stays in the scene until "Use it" (one undo step brings it back).
import { useEffect, useRef } from 'react';
import { useSceneStore } from '../../sync';
import { useEditor } from '../editorStore';
import { replaceSketch } from '../actions';
import { AiGo } from './AiPrompt';
import { SvgPreview } from './Preview';
import { setGen, startGen, useGen } from './genStore';
import { watchNextRejection } from './watch';
import './ai.css';

export function SketchAi({ id }: { id: string }) {
  const item = useSceneStore((s) => s.items[id]);
  const slot = `sketch:${id}`;
  const gen = useGen(slot);
  const readOnly = useEditor((s) => s.readOnly);
  const result = gen.result?.kind === 'svg' ? gen.result : null;
  const ref = useRef<HTMLDivElement>(null);
  // The panel is short on phones: bring the finished picture and its buttons into view.
  useEffect(() => {
    if (result) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [result]);
  if (item?.kind !== 'sketch') return null;

  // The description box saves on blur, and AiGo blurs it before calling this: the store is current.
  const go = () => {
    const cur = useSceneStore.getState().items[id];
    if (cur?.kind !== 'sketch') return;
    void startGen(slot, { kind: 'svg', prompt: cur.data.hint ?? '', sketch: { w: cur.w, h: cur.h, data: cur.data } });
  };
  const use = () => {
    if (!result) return;
    watchNextRejection('picture');
    if (!replaceSketch(id, result.svg)) return;
    setGen(slot, { result: null, error: null });
    useEditor.getState().showToast('Ta-da! Undo brings your sketch back');
  };

  return (
    <div className="ai-wish" ref={ref}>
      {result ? <SvgPreview svg={result.svg} ratio={item.w / item.h} /> : null}
      <AiGo slot={slot} label={result ? 'Try again' : 'Make it nice'} onGo={go}>
        {result ? (
          <button className="ai-go" onClick={use} disabled={readOnly} data-testid="ai-use">
            Use it
          </button>
        ) : null}
      </AiGo>
    </div>
  );
}
