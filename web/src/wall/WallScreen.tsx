import { Card, Icon, Pill, ToyButton } from '../ui';

// Placeholder: TECH-PLAN §12 step 10 (prototype: design/prototypes/ToyWall.dc.html).
export function WallScreen() {
  return (
    <main className="bg-wall" style={{ minHeight: '100dvh', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', placeItems: 'center', padding: 24 }}>
      <Card onWall style={{ width: 'min(100%, 520px)', display: 'grid', gap: 16, textAlign: 'center', color: 'var(--navy)' }}>
        <h1 style={{ fontSize: 44, color: 'var(--red)' }}>The Wall</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>Admin wall goes here.</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <ToyButton variant="green" icon="play">Auto-tour</ToyButton>
          <ToyButton variant="yellow" icon="star">Open voting</ToyButton>
          <ToyButton variant="white" onWall icon="qr">Join</ToyButton>
        </div>
        <div><Pill tone="yellow"><Icon name="sparkle" size={14} /> Updated</Pill></div>
      </Card>
    </main>
  );
}
