import React, { useEffect, useRef, useState } from 'react';
import { Box, Check, ChevronDown, Image as ImageIcon, Layers } from 'lucide-react';
import { StudioMode } from '../types/vtuber';

interface ModeOption {
  id: StudioMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

const MODE_OPTIONS: ModeOption[] = [
  {
    id: '3d',
    label: '3D VRM',
    hint: 'Full skeletal .vrm avatars',
    icon: <Box size={14} strokeWidth={1.75} />,
  },
  {
    id: '2d',
    label: '2D VTuber',
    hint: 'Layered 2.5D face & hand rig',
    icon: <Layers size={14} strokeWidth={1.75} />,
  },
  {
    id: 'png',
    label: 'PNGTuber',
    hint: 'Voice-reactive PNG sprites',
    icon: <ImageIcon size={14} strokeWidth={1.75} />,
  },
];

interface ModeSelectorProps {
  mode: StudioMode;
  onChangeMode: (mode: StudioMode) => void;
}

export const ModeSelector: React.FC<ModeSelectorProps> = ({ mode, onChangeMode }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const current = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Studio mode: ${current.label}`}
        onClick={() => setOpen((v) => !v)}
        className="h-8 px-2.5 rounded-lg border border-line bg-surface hover:bg-hover text-xs font-medium text-ink-strong inline-flex items-center gap-2 transition-colors duration-150 cursor-pointer select-none"
      >
        <span className="text-ink-secondary">{current.icon}</span>
        <span>{current.label}</span>
        <ChevronDown
          size={13}
          strokeWidth={1.75}
          className={`text-ink-subtle transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Studio mode"
          className="absolute left-0 top-full mt-1.5 z-50 w-56 p-1 rounded-lg border border-line bg-surface-glass backdrop-blur-md"
        >
          {MODE_OPTIONS.map((opt) => {
            const selected = opt.id === mode;
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChangeMode(opt.id);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`w-full px-2.5 py-2 rounded-md text-left flex items-center justify-between gap-2.5 transition-colors duration-100 cursor-pointer ${
                  selected
                    ? 'bg-hover-strong text-ink-strong font-medium'
                    : 'text-ink-secondary hover:bg-hover hover:text-ink-strong'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 text-ink-muted shrink-0">{opt.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs leading-tight">{opt.label}</div>
                    <div className="text-2xs text-ink-faint truncate mt-0.5">{opt.hint}</div>
                  </div>
                </div>
                {selected && <Check size={13} strokeWidth={2} className="text-ink-strong shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
