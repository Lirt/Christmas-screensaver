// The control panel: portrait bottom sheet, landscape rail + side panel, laptop docked panel (docs/spec/product.md).
import { lazy, Suspense, type ReactNode } from 'react';
import { useEditor, type EditorTab } from './editorStore';
import { AddTab } from './tabs/AddTab';
import { BrushesTab, PenTab } from './tabs/BrushesTab';
import { EditTab } from './tabs/EditTab';
import { GIZMOS_NAME } from './tabs/gizmosName';
import type { Geometry } from './geometry';

export const TABS: { id: EditorTab; name: string; short: string; d: string }[] = [
  { id: 'add', name: 'Add', short: 'Add', d: 'M4 4h16v16H4zM12 8v8M8 12h8' },
  { id: 'brushes', name: 'Brushes', short: 'Brush', d: 'M18 3l3 3-9 9-3-3zM9 12c-3 0-5 2-5 5 0 1.5-1 3-2 3 4 1 9 0 9-5z' },
  { id: 'pen', name: 'Magic pen', short: 'Pen', d: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3' },
  { id: 'gizmos', name: GIZMOS_NAME, short: GIZMOS_NAME, d: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16' },
  { id: 'edit', name: 'Edit', short: 'Edit', d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4' },
];

// The Gizmos tab (tixy / code examples, ~120 KB) is its own chunk, prefetched when the editor is idle (AiButton).
export const loadGizmos = () => import('./tabs/GizmosTab');
const GizmosTab = lazy(() => loadGizmos().then((m) => ({ default: m.GizmosTab })));

const TIP_TARGET: Partial<Record<EditorTab, string>> = { add: 'add-tab' };

function TabContent({ tab }: { tab: EditorTab }) {
  switch (tab) {
    case 'add':
      return <AddTab />;
    case 'brushes':
      return <BrushesTab />;
    case 'pen':
      return <PenTab />;
    case 'edit':
      return <EditTab />;
    case 'gizmos':
      return (
        <Suspense fallback={null}>
          <GizmosTab />
        </Suspense>
      );
  }
}

function TabButton({ t, label, className }: { t: (typeof TABS)[number]; label: string; className: string }) {
  const tab = useEditor((s) => s.tab);
  const open = useEditor((s) => s.panelOpen);
  const on = tab === t.id && open;
  return (
    <button
      className={`${className}${on ? ' is-on' : ''}`}
      onClick={() => useEditor.getState().toggleTab(t.id)}
      aria-pressed={on}
      aria-label={t.name}
      data-tip={TIP_TARGET[t.id]}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={t.d} />
      </svg>
      <span>{label}</span>
    </button>
  );
}

function Body({ children }: { children: ReactNode }) {
  const readOnly = useEditor((s) => s.readOnly);
  const tab = useEditor((s) => s.tab);
  return (
    <div className="ed-panel-body" data-tab={tab}>
      {readOnly ? (
        <div className="ed-paused-note">Editing is paused for voting.</div>
      ) : null}
      {children}
    </div>
  );
}

const Chevron = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export function Panel({ geo }: { geo: Geometry }) {
  const layout = useEditor((s) => s.layout);
  const tab = useEditor((s) => s.tab);
  const open = useEditor((s) => s.panelOpen);
  const ed = useEditor.getState;
  const title = TABS.find((t) => t.id === tab)?.name ?? '';

  if (layout === 'portrait') {
    return (
      <div className="ed-sheet" style={{ height: geo.sheetH }}>
        <button
          className="ed-sheet-grip"
          onClick={() => ed().setPanelOpen(!open)}
          aria-label={open ? 'Collapse controls' : 'Expand controls'}
          aria-expanded={open}
        >
          <span />
        </button>
        {open ? (
          <Body>
            <TabContent tab={tab} />
          </Body>
        ) : null}
        <nav className="ed-tabbar" aria-label="Tools">
          {TABS.map((t) => (
            <TabButton key={t.id} t={t} label={t.name} className="ed-tab" />
          ))}
        </nav>
      </div>
    );
  }

  if (layout === 'landscape') {
    return (
      <>
        {open ? (
          <aside className="ed-side" style={{ width: geo.sideW, right: geo.railW }} aria-label={title}>
            <div className="ed-side-head">
              <h2>{title}</h2>
              <button className="ed-icon-btn" onClick={() => ed().setPanelOpen(false)} aria-label="Collapse controls">
                <Chevron d="M9 6l6 6-6 6" />
              </button>
            </div>
            <Body>
              <TabContent tab={tab} />
            </Body>
          </aside>
        ) : null}
        <nav className="ed-rail" style={{ width: geo.railW }} aria-label="Tools">
          {TABS.map((t) => (
            <TabButton key={t.id} t={t} label={t.short} className="ed-tab ed-tab--rail" />
          ))}
          <button
            className="ed-icon-btn ed-rail-toggle"
            onClick={() => ed().setPanelOpen(!open)}
            aria-label={open ? 'Collapse controls' : 'Expand controls'}
            aria-expanded={open}
          >
            <Chevron d={open ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
          </button>
        </nav>
      </>
    );
  }

  // laptop: docked, always open
  return (
    <aside className="ed-dock" style={{ width: geo.dockW }} aria-label="Tools">
      <nav className="ed-dock-tabs">
        {TABS.map((t) => (
          <TabButton key={t.id} t={t} label={t.name} className="ed-tab ed-tab--dock" />
        ))}
      </nav>
      <div className="ed-side-head ed-side-head--dock">
        <h2>{title}</h2>
      </div>
      <Body>
        <TabContent tab={tab} />
      </Body>
    </aside>
  );
}
