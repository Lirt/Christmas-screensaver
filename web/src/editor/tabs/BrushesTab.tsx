// Brushes tab: PLACEHOLDER. Built next (TECH-PLAN step 17): Snow, Grass, Light string, Neon, Garland brushes and the
// magic pen. Plug-in points (see ../editorStore.ts): register a SceneTool with
// useEditor.getState().setSceneTool(tool) while this tab is mounted (one finger draws, two fingers pan/zoom), render
// the live stroke with tool.Overlay (stage coordinates), and create the item with addItem() from ../actions.
export function BrushesTab() {
  return (
    <div className="ed-empty">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 3l3 3-9 9-3-3zM9 12c-3 0-5 2-5 5 0 1.5-1 3-2 3 4 1 9 0 9-5z" />
      </svg>
      <div className="ed-empty-title">Brushes are coming</div>
      <div className="ed-empty-text">Snow, grass, light strings and the magic pen will live here.</div>
    </div>
  );
}
