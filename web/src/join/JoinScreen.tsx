import { Card, Icon, Pill, ToyButton } from '../ui';
import { useHealth } from '../ui/useHealth';
import { LAYERS } from '@shared';

// Placeholder: TECH-PLAN §12 step 7 (prototype: design/prototypes/JoinFlow.dc.html).
export function JoinScreen({ onDone }: { onDone: () => void }) {
  const health = useHealth();
  return (
    <main className="bg-phone" style={{ minHeight: '100dvh', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', placeItems: 'center', padding: 20 }}>
      <Card style={{ width: 'min(100%, 380px)', display: 'grid', gap: 14, textAlign: 'center' }}>
        <h1 style={{ fontSize: 30, color: 'var(--red)' }}>Christmas Screensaver</h1>
        <p style={{ margin: 0, color: 'var(--ink-2)' }}>
          Join screen goes here. Layers: {LAYERS.join(', ')}.
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <Pill tone={health && health !== 'error' ? 'green' : 'red'}>
            <Icon name={health && health !== 'error' ? 'check' : 'close'} size={14} />
            {health === null ? 'Checking server' : health === 'error' ? 'Server offline' : `Server ok, seq ${health.seq}`}
          </Pill>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <ToyButton variant="yellow" icon="dice">Surprise me</ToyButton>
          <ToyButton variant="green" icon="play" onClick={onDone}>Let's go</ToyButton>
        </div>
      </Card>
    </main>
  );
}
