import React from 'react';
import { Kbd, Modal } from './ui/Primitives';

interface KeybindsModalProps {
  open: boolean;
  onClose: () => void;
  zoom: number;
  onZoomChange: (next: number) => void;
}

const SHORTCUTS: Array<{ keys: string[]; description: string }> = [
  { keys: ['R'], description: 'Reset camera framing to Bust preset' },
  { keys: ['1', '–', '5'], description: 'Trigger Happy, Angry, Sad, Surprised, Relaxed' },
  { keys: ['0'], description: 'Clear all manual expression overrides' },
  { keys: ['Ctrl', '+'], description: 'Zoom UI up (0.7× to 1.8×)' },
  { keys: ['Ctrl', '-'], description: 'Zoom UI down' },
  { keys: ['Esc'], description: 'Dismiss active modal' },
];

export const KeybindsModal: React.FC<KeybindsModalProps> = ({
  open,
  onClose,
  zoom,
  onZoomChange,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      subtitle="Studio navigation, capture toggles, and expression hotkeys"
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        <div className="divide-y divide-line-subtle rounded-lg border border-line bg-faint overflow-hidden">
          {SHORTCUTS.map((item) => (
            <div
              key={item.description}
              className="flex items-center justify-between gap-4 px-3.5 py-2.5"
            >
              <span className="text-xs text-ink-secondary">{item.description}</span>
              <div className="flex items-center gap-1 shrink-0">
                {item.keys.map((k, idx) =>
                  k === '–' ? (
                    <span key={idx} className="text-2xs text-ink-faint font-mono">
                      –
                    </span>
                  ) : (
                    <Kbd key={idx}>{k}</Kbd>
                  ),
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-line-subtle">
          <span className="text-xs text-ink-muted">Interface Scale</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.7, +(zoom - 0.1).toFixed(1)))}
              className="h-7 w-7 rounded-md border border-line bg-surface hover:bg-hover font-mono text-xs text-ink-strong cursor-pointer"
            >
              -
            </button>
            <span className="w-12 text-center font-mono text-xs tabular-nums text-ink-strong">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(1.8, +(zoom + 0.1).toFixed(1)))}
              className="h-7 w-7 rounded-md border border-line bg-surface hover:bg-hover font-mono text-xs text-ink-strong cursor-pointer"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
