import type { PhoneSession } from '../session';
import { Card, Chip, Icon, ToyButton } from '../ui';

// Placeholder: TECH-PLAN §12 steps 8-9 (prototypes: PhonePortrait / PhoneLandscape).
export function EditorScreen({ session }: { session: PhoneSession }) {
  void session;
  return (
    <main className="bg-phone" style={{ minHeight: '100dvh', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', placeItems: 'center', padding: 20 }}>
      <Card style={{ width: 'min(100%, 380px)', display: 'grid', gap: 14 }}>
        <h1 style={{ fontSize: 28 }}>Editor</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Chip active icon="plus">Add</Chip>
          <Chip icon="brush">Brushes</Chip>
          <Chip icon="edit">Edit</Chip>
          <Chip icon="layers">Layers</Chip>
          <Chip icon="sparkle">AI &amp; code</Chip>
        </div>
        <ToyButton variant="red" icon="save">Save</ToyButton>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          <Icon name="back" size={16} /> Editor goes here.
        </p>
      </Card>
    </main>
  );
}
