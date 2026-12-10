import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { IconButton, Kbd, Modal, ToggleSwitch } from './ui/Primitives';
import {
  createDefaultGlobalHotkeysConfig,
  formatAcceleratorTokens,
  GLOBAL_HOTKEY_ACTIONS,
  GlobalHotkeyActionId,
  GlobalHotkeysConfig,
  GlobalHotkeyStatus,
  keyboardEventToAccelerator,
} from '../lib/globalHotkeys';

interface KeybindsModalProps {
  open: boolean;
  onClose: () => void;
  zoom: number;
  onZoomChange: (next: number) => void;
  isTauri: boolean;
  globalHotkeys: GlobalHotkeysConfig;
  hotkeyStatuses: Partial<Record<GlobalHotkeyActionId, GlobalHotkeyStatus>>;
  onChangeGlobalHotkeys: (next: GlobalHotkeysConfig) => void;
  onRecordingChange: (recording: boolean) => void;
}

const SHORTCUTS: Array<{ keys: string[]; description: string }> = [
  { keys: ['R'], description: 'Reset camera framing to Bust preset' },
  { keys: ['1', '–', '5'], description: 'Trigger Happy, Angry, Sad, Surprised, Relaxed' },
  { keys: ['0'], description: 'Clear all manual expression overrides' },
  { keys: ['Ctrl', '+'], description: 'Zoom UI up (0.7× to 1.8×)' },
  { keys: ['Ctrl', '-'], description: 'Zoom UI down' },
  { keys: ['Esc'], description: 'Dismiss active modal or clean stage' },
];

export const KeybindsModal: React.FC<KeybindsModalProps> = ({
  open,
  onClose,
  zoom,
  onZoomChange,
  isTauri,
  globalHotkeys,
  hotkeyStatuses,
  onChangeGlobalHotkeys,
  onRecordingChange,
}) => {
  const [recordingId, setRecordingId] = useState<GlobalHotkeyActionId | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const effectiveRecordingId = open ? recordingId : null;

  const handleClose = () => {
    setRecordingId(null);
    setRecordError(null);
    onRecordingChange(false);
    onClose();
  };

  useEffect(() => {
    onRecordingChange(effectiveRecordingId !== null);
  }, [effectiveRecordingId, onRecordingChange]);

  useEffect(() => {
    if (!effectiveRecordingId) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (e.key === 'Escape') {
        setRecordingId(null);
        setRecordError(null);
        return;
      }

      if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        onChangeGlobalHotkeys({
          ...globalHotkeys,
          bindings: {
            ...globalHotkeys.bindings,
            [effectiveRecordingId]: '',
          },
        });
        setRecordingId(null);
        setRecordError(null);
        return;
      }

      const result = keyboardEventToAccelerator(e);
      if (!result) {
        return;
      }

      if ('error' in result) {
        setRecordError(result.error);
        return;
      }

      onChangeGlobalHotkeys({
        ...globalHotkeys,
        bindings: {
          ...globalHotkeys.bindings,
          [effectiveRecordingId]: result.accelerator,
        },
      });
      setRecordingId(null);
      setRecordError(null);
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [effectiveRecordingId, globalHotkeys, onChangeGlobalHotkeys]);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Keyboard Shortcuts"
      subtitle="Global desktop hotkeys (work unfocused) and in-studio navigation"
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-5">
        {/* Global Desktop Hotkeys */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-2xs uppercase tracking-wider text-ink-faint">
              Global Desktop Hotkeys
            </span>
            <button
              type="button"
              onClick={() => {
                setRecordingId(null);
                setRecordError(null);
                onChangeGlobalHotkeys(createDefaultGlobalHotkeysConfig());
              }}
              className="inline-flex items-center gap-1 text-2xs text-ink-subtle hover:text-ink-strong cursor-pointer"
            >
              <RotateCcw size={11} strokeWidth={1.75} />
              <span>Reset Defaults</span>
            </button>
          </div>

          <ToggleSwitch
            label="Enable Global Hotkeys"
            description={
              isTauri
                ? 'Active even when gaming or streaming in other windows'
                : 'Available in the Veil desktop app when window is unfocused'
            }
            checked={globalHotkeys.enabled}
            onChange={(enabled) => onChangeGlobalHotkeys({ ...globalHotkeys, enabled })}
          />

          {recordError && (
            <p className="text-2xs text-danger-ink">{recordError}</p>
          )}

          <div
            className={`divide-y divide-line-subtle rounded-lg border border-line bg-faint overflow-hidden transition-opacity ${
              globalHotkeys.enabled ? 'opacity-100' : 'opacity-55'
            }`}
          >
            {GLOBAL_HOTKEY_ACTIONS.map((action) => {
              const accelerator = globalHotkeys.bindings[action.id] ?? '';
              const tokens = formatAcceleratorTokens(accelerator);
              const isRecording = effectiveRecordingId === action.id;
              const status = hotkeyStatuses[action.id];

              return (
                <div
                  key={action.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-ink-secondary truncate">{action.label}</div>
                    {globalHotkeys.enabled && status && !status.registered && status.error && (
                      <div className="text-2xs text-danger-ink truncate">{status.error}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRecordError(null);
                        setRecordingId(isRecording ? null : action.id);
                      }}
                      className={`h-7 px-2 rounded-md border text-2xs font-mono transition-colors cursor-pointer inline-flex items-center gap-1 ${
                        isRecording
                          ? 'bg-accent text-accent-fg border-transparent'
                          : 'bg-surface border-line hover:bg-hover text-ink-secondary'
                      }`}
                    >
                      {isRecording ? (
                        <span>Press keys...</span>
                      ) : tokens.length > 0 ? (
                        tokens.map((tok, idx) => (
                          <Kbd key={`${tok}-${idx}`}>{tok}</Kbd>
                        ))
                      ) : (
                        <span className="text-ink-faint px-1">Unassigned</span>
                      )}
                    </button>

                    {accelerator && !isRecording && (
                      <IconButton
                        label={`Clear ${action.label} hotkey`}
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          onChangeGlobalHotkeys({
                            ...globalHotkeys,
                            bindings: {
                              ...globalHotkeys.bindings,
                              [action.id]: '',
                            },
                          })
                        }
                      >
                        <X size={11} strokeWidth={1.75} />
                      </IconButton>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Studio Shortcuts */}
        <section className="space-y-2.5">
          <span className="block font-mono text-2xs uppercase tracking-wider text-ink-faint">
            In-Studio Shortcuts
          </span>
          <div className="divide-y divide-line-subtle rounded-lg border border-line bg-faint overflow-hidden">
            {SHORTCUTS.map((item) => (
              <div
                key={item.description}
                className="flex items-center justify-between gap-4 px-3.5 py-2"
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
        </section>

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
