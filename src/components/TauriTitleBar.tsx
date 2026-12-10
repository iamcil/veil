import React, { useEffect, useState } from 'react';
import { Copy, Minus, Pin, PinOff, Square, X } from 'lucide-react';
import {
  closeWindow,
  isTauriRuntime,
  minimizeWindow,
  setWindowAlwaysOnTop,
  startWindowDragging,
  subscribeWindowMaximizeState,
  toggleMaximizeWindow,
} from '../lib/tauri';

export const TauriTitleBar: React.FC = () => {
  const [inTauri] = useState(() => isTauriRuntime());
  const [maximized, setMaximized] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);

  useEffect(() => {
    if (!inTauri) return;
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void subscribeWindowMaximizeState((next) => {
      if (!disposed) setMaximized(next);
    }).then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [inTauri]);

  if (!inTauri) {
    return null;
  }

  const handleToggleAlwaysOnTop = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    try {
      await setWindowAlwaysOnTop(next);
    } catch {
      setAlwaysOnTop(!next);
    }
  };

  const handleDragMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (e.detail === 2) {
      void toggleMaximizeWindow().then(setMaximized);
      return;
    }
    void startWindowDragging();
  };

  return (
    <div className="h-8 bg-sidebar border-b border-line flex items-center justify-between shrink-0 select-none">
      <div
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="flex-1 min-w-0 h-full px-3 flex items-center gap-2 cursor-default"
      >
        <span className="font-mono text-2xs tabular-nums text-ink-faint pointer-events-none">
          v1.0.0
        </span>
        <span className="text-ink-dim pointer-events-none" aria-hidden="true">
          ·
        </span>
        <span className="font-mono text-2xs uppercase tracking-wider text-ink-subtle truncate pointer-events-none">
          Veil Desktop
        </span>
      </div>

      <div className="flex items-center h-full shrink-0">
        <button
          type="button"
          onClick={() => void handleToggleAlwaysOnTop()}
          title={alwaysOnTop ? 'Disable always on top' : 'Keep window always on top'}
          aria-label={alwaysOnTop ? 'Disable always on top' : 'Keep window always on top'}
          aria-pressed={alwaysOnTop}
          className={`h-8 w-9 inline-flex items-center justify-center rounded-none transition-colors duration-150 cursor-pointer ${
            alwaysOnTop
              ? 'bg-accent text-accent-fg'
              : 'text-ink-muted hover:bg-hover-strong hover:text-ink-strong'
          }`}
        >
          {alwaysOnTop ? (
            <Pin size={12} strokeWidth={1.75} />
          ) : (
            <PinOff size={12} strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={() => void minimizeWindow()}
          title="Minimize"
          aria-label="Minimize window"
          className="h-8 w-10 inline-flex items-center justify-center rounded-none text-ink-muted hover:bg-hover-strong hover:text-ink-strong transition-colors duration-150 cursor-pointer"
        >
          <Minus size={13} strokeWidth={1.75} />
        </button>

        <button
          type="button"
          onClick={() => void toggleMaximizeWindow().then(setMaximized)}
          title={maximized ? 'Restore' : 'Maximize'}
          aria-label={maximized ? 'Restore window' : 'Maximize window'}
          className="h-8 w-10 inline-flex items-center justify-center rounded-none text-ink-muted hover:bg-hover-strong hover:text-ink-strong transition-colors duration-150 cursor-pointer"
        >
          {maximized ? (
            <Copy size={11} strokeWidth={1.75} />
          ) : (
            <Square size={11} strokeWidth={1.75} />
          )}
        </button>

        <button
          type="button"
          onClick={() => void closeWindow()}
          title="Close"
          aria-label="Close window"
          className="h-8 w-10 inline-flex items-center justify-center rounded-none text-ink-muted hover:bg-danger-hover hover:text-danger-ink transition-colors duration-150 cursor-pointer"
        >
          <X size={13} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};
