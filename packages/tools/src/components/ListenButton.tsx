// "Listen": opens Text to Speech (TOOL-115) in a new tab with this text in its text box.
import { Button } from './ds';
import { openInTool } from '../lib/handoff';
import { toolsConfig } from '../config';

export default function ListenButton({ text, compact }: { text: string; compact?: boolean }) {
  return (
    <Button compact={compact} icon="speak" onClick={() => openInTool('text-to-speech', toolsConfig().href({ tool: 'text-to-speech' }), [new File([text], 'text.txt', { type: 'text/plain' })])}>
      Listen
    </Button>
  );
}
