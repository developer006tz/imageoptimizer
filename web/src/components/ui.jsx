import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, LoaderCircle, X } from 'lucide-react';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

const BUTTON_VARIANTS = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-sm',
  secondary: 'bg-surface text-fg border border-line hover:bg-surface-2 hover:border-line-strong shadow-xs',
  ghost: 'text-muted hover:text-fg hover:bg-surface-2',
  danger: 'bg-danger-solid text-white hover:bg-danger-solid-hover shadow-sm',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
};
const BUTTON_SIZES = {
  xs: 'h-7 px-2 text-xs gap-1.5 rounded-md',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
};

export function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, className, children, ...props }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-colors',
        'disabled:pointer-events-none disabled:opacity-50',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : Icon && <Icon className="size-4" strokeWidth={2} />}
      {children}
    </button>
  );
}

// Same look as Button, but a real link (downloads, navigation).
export function ButtonLink({ variant = 'secondary', size = 'md', icon: Icon, className, children, ...props }) {
  return (
    <a
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-colors',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-4" strokeWidth={2} />}
      {children}
    </a>
  );
}

export function IconButton({ icon: Icon, label, variant = 'ghost', size = 'sm', className, ...props }) {
  const dims = { xs: 'size-7', sm: 'size-8', md: 'size-9' }[size];
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-40',
        BUTTON_VARIANTS[variant],
        dims,
        className,
      )}
      {...props}
    >
      <Icon className="size-4" strokeWidth={2} />
    </button>
  );
}

const BADGE_TONES = {
  neutral: 'bg-surface-2 text-muted border-line',
  accent: 'bg-accent-soft text-accent border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
  warning: 'bg-warning-soft text-warning border-transparent',
};

export function Badge({ tone = 'neutral', className, children, ...props }) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap',
        BADGE_TONES[tone],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function ProgressBar({ value, indeterminate, tone = 'accent', className }) {
  const color = { accent: 'bg-accent', success: 'bg-success', danger: 'bg-danger' }[tone];
  return (
    <div className={cx('h-1 w-full overflow-hidden rounded-full bg-surface-3', className)}>
      {indeterminate ? (
        <div className="progress-indeterminate h-full w-full" />
      ) : (
        <div
          className={cx('h-full rounded-full transition-[width] duration-300 ease-out', color)}
          style={{ width: `${Math.max(0, Math.min(100, (value || 0) * 100))}%` }}
        />
      )}
    </div>
  );
}

export function Spinner({ className }) {
  return <LoaderCircle className={cx('size-4 animate-spin', className)} />;
}

export function Checkbox({ checked, indeterminate, onChange, label, className }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={label}
      onClick={e => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cx(
        'inline-flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors',
        checked || indeterminate
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-line-strong bg-surface hover:border-muted',
        className,
      )}
    >
      {checked && <Check className="size-3" strokeWidth={3} />}
      {!checked && indeterminate && <span className="h-0.5 w-2 rounded bg-current" />}
    </button>
  );
}

// Toggle chip for multi-select (sizes / formats).
export function Chip({ selected, disabled, onClick, title, children, hint }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'group flex min-w-0 flex-col items-start rounded-lg border px-3 py-2 text-left transition-all',
        'disabled:cursor-not-allowed disabled:opacity-40',
        selected
          ? 'border-accent bg-accent-soft ring-1 ring-accent'
          : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
      )}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className={cx('text-[13px] font-semibold', selected ? 'text-accent' : 'text-fg')}>{children}</span>
        <span
          className={cx(
            'flex size-4 items-center justify-center rounded-full border transition-colors',
            selected ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
          )}
        >
          {selected && <Check className="size-2.5" strokeWidth={3.5} />}
        </span>
      </span>
      {hint && <span className="mt-0.5 truncate text-[11px] text-muted">{hint}</span>}
    </button>
  );
}

export function Modal({ open, onClose, title, description, children, footer, width = 'max-w-lg' }) {
  const panel = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    const previous = document.activeElement;
    panel.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="animate-fade-in absolute inset-0 bg-[var(--overlay)] backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          'animate-pop-in relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-panel outline-none',
          width,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-1">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-1 text-[13px] text-muted">{description}</p>}
          </div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mt-1 -mr-2" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-2/50 px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// --- Promise-based confirmation dialog ------------------------------------------
const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const confirm = useCallback(options => new Promise(resolve => setRequest({ ...options, resolve })), []);
  const close = result => {
    request?.resolve(result);
    setRequest(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(request)}
        onClose={() => close(false)}
        title={request?.title}
        width="max-w-md"
        footer={
          <>
            <Button size="sm" onClick={() => close(false)}>Cancel</Button>
            <Button size="sm" variant={request?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {request?.confirmLabel || 'Confirm'}
            </Button>
          </>
        }
      >
        <div className="text-[13px] leading-relaxed text-muted">{request?.body}</div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext);
}
