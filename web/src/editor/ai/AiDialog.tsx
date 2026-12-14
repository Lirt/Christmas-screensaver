// The AI agent dialog: how to connect your own AI agent through MCP (bottom sheet on phones, centred on the laptop).
import { Sheet } from '../../ui';
import { useEditor } from '../editorStore';
import { ConnectSection } from './ConnectSection';
import './ai.css';

export function AiDialog() {
  const open = useEditor((s) => s.aiOpen);
  const laptop = useEditor((s) => s.layout === 'laptop');
  const close = () => useEditor.getState().setAiOpen(false);
  return (
    <Sheet open={open} onClose={close} title="Connect your AI agent" className={`ai-dialog${laptop ? ' ai-dialog--center' : ''}`} backdropClassName={laptop ? 'ai-dialog-backdrop--center' : undefined}>
      <p className="ai-dialog-lead">Use your own AI app or coding agent to decorate your scene. Connect it once with the link below.</p>
      <ConnectSection />
      <button className="ai-dialog-close" onClick={close}>
        Close
      </button>
    </Sheet>
  );
}
