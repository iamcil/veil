import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  size?: 'default' | 'sm';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'default',
  loading = false,
  disabled,
  className = '',
  children,
  ...props
}) => {
  const sizeClass =
    size === 'sm'
      ? 'h-8 px-3 text-xs rounded-md gap-1.5'
      : 'h-10 px-4 text-sm rounded-lg gap-2';

  const variantClass = {
    primary: 'bg-accent text-accent-fg border border-transparent hover:bg-accent-hover',
    secondary: 'bg-surface text-ink-strong border border-line hover:bg-hover',
    outline:
      'bg-transparent text-ink-secondary border border-line hover:bg-hover hover:text-ink-strong',
    danger:
      'bg-danger-soft text-danger-ink border border-danger-line hover:bg-danger-hover',
  }[variant];

  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
    >
      {loading && <Loader2 size={14} strokeWidth={1.75} className="animate-spin shrink-0" />}
      {children}
    </button>
  );
};

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'outline' | 'surface' | 'ghost' | 'solid' | 'danger';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label: string;
}

export const IconButton: React.FC<IconButtonProps> = ({
  variant = 'outline',
  size = 'md',
  label,
  className = '',
  children,
  ...props
}) => {
  const sizeClass = {
    xs: 'h-6 w-6 rounded-sm',
    sm: 'h-7 w-7 rounded-md',
    md: 'h-8 w-8 rounded-md',
    lg: 'h-9 w-9 rounded-lg',
  }[size];

  const variantClass = {
    outline:
      'bg-transparent border border-line text-ink-secondary hover:bg-hover hover:text-ink-strong',
    surface:
      'bg-surface border border-line text-ink-secondary hover:bg-hover hover:text-ink-strong',
    ghost: 'bg-transparent border border-transparent text-ink-muted hover:bg-hover hover:text-ink-strong',
    solid: 'bg-accent border border-transparent text-accent-fg hover:bg-accent-hover',
    danger: 'bg-danger-soft border border-danger-line text-danger-ink hover:bg-danger-hover',
  }[variant];

  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={`inline-flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  );
};

interface StatusBadgeProps {
  variant?: 'bordered' | 'plain' | 'danger';
  className?: string;
  children: React.ReactNode;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  variant = 'bordered',
  className = '',
  children,
}) => {
  const variantClass = {
    bordered: 'px-1.5 py-0.5 rounded-sm bg-muted border border-line text-ink-secondary',
    plain: 'text-ink-subtle',
    danger: 'px-1.5 py-0.5 rounded-sm bg-danger-bg border border-danger-line text-danger-ink',
  }[variant];

  return (
    <span
      className={`inline-flex items-center font-mono text-2xs leading-4 tracking-tight tabular-nums whitespace-nowrap ${variantClass} ${className}`}
    >
      {children}
    </span>
  );
};

export const Kbd: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <kbd
    className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded-sm border border-line-strong bg-surface font-mono text-2xs leading-none tabular-nums text-ink-secondary ${className}`}
  >
    {children}
  </kbd>
);

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}) => (
  <label
    className={`flex items-center justify-between gap-3 select-none ${
      disabled ? 'opacity-45 pointer-events-none' : 'cursor-pointer'
    }`}
  >
    <div className="min-w-0">
      <div className="text-xs font-medium text-ink-strong truncate">{label}</div>
      {description && <div className="text-2xs text-ink-subtle truncate">{description}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 cursor-pointer ${
        checked ? 'bg-accent border-transparent' : 'bg-subtle border-line-strong'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full transition-transform duration-150 ${
          checked ? 'translate-x-5.5 bg-accent-fg' : 'translate-x-1 bg-ink-muted'
        }`}
      />
    </button>
  </label>
);

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  unit = '',
  formatValue,
  onChange,
}) => {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const display = formatValue ? formatValue(value) : `${value.toFixed(2)}${unit}`;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted truncate">{label}</span>
        <span className="font-mono text-2xs tabular-nums text-ink-strong">{display}</span>
      </div>
      <div className="relative flex items-center h-4">
        <div className="w-full h-1.5 rounded-full bg-subtle border border-line-subtle overflow-hidden">
          <div className="h-full bg-accent transition-all duration-75" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          aria-label={label}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
        <div
          className="pointer-events-none absolute h-3.5 w-3.5 rounded-full bg-surface border-2 border-line-focus -translate-x-1/2"
          style={{ left: `${pct}%` }}
        />
      </div>
    </div>
  );
};

interface AlertBannerProps {
  variant?: 'neutral' | 'danger' | 'retry';
  title: string;
  description?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({
  variant = 'neutral',
  title,
  description,
  onRetry,
  onDismiss,
}) => {
  const containerClass = {
    neutral: 'bg-muted border-line text-ink',
    danger: 'bg-danger-bg border-danger-line text-danger-ink',
    retry: 'bg-faint border-line text-ink',
  }[variant];

  return (
    <div className={`rounded-xl border p-3.5 flex items-start gap-3 ${containerClass}`}>
      {variant === 'danger' && (
        <AlertTriangle size={16} strokeWidth={1.75} className="text-danger-icon shrink-0 mt-0.5" />
      )}
      <div className="flex-1 min-w-0">
        <div className="text-xs font-medium">{title}</div>
        {description && <div className="text-xs opacity-85 mt-0.5">{description}</div>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
        {onDismiss && (
          <IconButton label="Dismiss alert" variant="ghost" size="xs" onClick={onDismiss}>
            <X size={13} strokeWidth={2} />
          </IconButton>
        )}
      </div>
    </div>
  );
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
}) => {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} rounded-xl border border-line bg-surface p-6 max-h-[85vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-line-subtle shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-ink-strong">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-ink-subtle mt-0.5">{subtitle}</p>}
          </div>
          <IconButton label="Close dialog" variant="outline" size="sm" onClick={onClose}>
            <X size={14} strokeWidth={1.75} />
          </IconButton>
        </div>
        <div className="pt-4 overflow-y-auto custom-scrollbar">{children}</div>
      </div>
    </div>
  );
};
