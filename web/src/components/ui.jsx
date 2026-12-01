import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, LoaderCircle, Search, X } from 'lucide-react';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

const BUTTON_VARIANTS = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-sm',
  secondary: 'bg-surface text-fg border border-line hover:bg-surface-2 hover:border-line-strong shadow-xs',
  ghost: 'text-muted hover:text-fg hover:bg-surface-2',
  danger: 'bg-danger-solid text-on-solid hover:bg-danger-solid-hover shadow-sm',
  'danger-ghost': 'text-danger hover:bg-danger-soft',
};
const BUTTON_SIZES = {
  xs: 'h-7 px-2 text-xs gap-1.5 rounded-md',
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
};
const BUTTON_BASE =
  'inline-flex shrink-0 select-none items-center justify-center font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50';

export function Button({ variant = 'secondary', size = 'md', icon: Icon, loading, className, children, ...props }) {
  return (
    <button
      type="button"
      className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : Icon && <Icon className="size-4" strokeWidth={2} />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant = 'secondary', size = 'md', icon: Icon, className, children, ...props }) {
  return (
    <a className={cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)} {...props}>
      {Icon && <Icon className="size-4" strokeWidth={2} />}
      {children}
    </a>
  );
}

const ICON_TONES = { default: '', danger: 'text-danger', accent: 'text-accent' };

export function IconButton({ icon: Icon, label, tone = 'default', size = 'sm', className, as: As = 'button', ...props }) {
  const dims = { xs: 'size-7', sm: 'size-8', md: 'size-9' }[size];
  return (
    <As
      {...(As === 'button' ? { type: 'button' } : {})}
      title={label}
      aria-label={label}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40',
        dims,
        className,
      )}
      {...props}
    >
      <Icon className={cx('size-4', ICON_TONES[tone])} strokeWidth={2} />
    </As>
  );
}

const CHIP_TONES = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
};

export function StatusChip({ tone = 'neutral', icon: Icon, className, children, ...props }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap tabular',
        CHIP_TONES[tone],
        className,
      )}
      {...props}
    >
      {Icon && <Icon className="size-3.5" />}
      {children}
    </span>
  );
}

export function ProgressBar({ value, indeterminate, tone = 'accent', className, label }) {
  const color = { accent: 'bg-accent', success: 'bg-success', danger: 'bg-danger' }[tone];
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round((value || 0) * 100)}
      className={cx('h-1 w-full overflow-hidden rounded-full bg-surface-3', className)}
    >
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

export function Skeleton({ className }) {
  return <div className={cx('skeleton rounded-md', className)} />;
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

export function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group inline-flex items-center gap-2.5 text-[13px] font-medium select-none"
    >
      <span
        className={cx(
          'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-surface-3 group-hover:bg-line-strong',
        )}
      >
        <span
          className={cx(
            'absolute size-4 rounded-full bg-surface shadow-sm transition-transform',
            checked ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </span>
      {label}
    </button>
  );
}

export function SearchField({ value, onChange, label, className }) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
      <input
        type="search"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={label}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        className="h-8 w-full rounded-lg border border-line bg-surface pr-7 pl-8 text-[13px] text-fg placeholder:text-subtle focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-fg"
          aria-label="Clear search"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export const TextField = forwardRef(function TextField({ label, value, onChange, error, className, ...props }, ref) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-muted">{label}</label>
      <input
        ref={ref}
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cx(
          'h-9 w-full rounded-lg border bg-surface px-3 text-[13px] text-fg placeholder:text-subtle focus:outline-none',
          error ? 'border-danger' : 'border-line focus:border-accent',
        )}
        {...props}
      />
      {error && <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
});

export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => !ref.current?.contains(e.target) && setOpen(false);
    const onKey = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        ref.current?.querySelector('button')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function moveFocus(container, step) {
  const items = [...container.querySelectorAll('[role="menuitem"],[role="option"]')];
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  items[(i + step + items.length) % items.length].focus();
}

export function Select({ value, onChange, options, label, className }) {
  const { open, setOpen, ref } = usePopover();
  const list = useRef(null);
  const current = options.find(o => o.value === value);
  useEffect(() => {
    if (open) list.current?.querySelector('[aria-selected="true"]')?.focus();
  }, [open]);

  return (
    <div className={cx('relative', className)} ref={ref}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current?.label}`}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="inline-flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-fg transition-colors hover:border-line-strong"
      >
        {current?.label}
        <ChevronDown className="size-3.5 text-subtle" />
      </button>
      {open && (
        <ul
          ref={list}
          role="listbox"
          aria-label={label}
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              moveFocus(list.current, e.key === 'ArrowDown' ? 1 : -1);
            }
          }}
          className="animate-pop-in absolute right-0 z-40 mt-1.5 min-w-full overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-panel"
        >
          {options.map(o => (
            <li
              key={o.value}
              role="option"
              tabIndex={-1}
              aria-selected={o.value === value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange(o.value);
                  setOpen(false);
                  ref.current?.querySelector('button')?.focus();
                }
              }}
              className="flex cursor-pointer items-center justify-between gap-6 px-3 py-1.5 text-[13px] whitespace-nowrap outline-none hover:bg-surface-2 focus:bg-surface-2"
            >
              {o.label}
              {o.value === value && <Check className="size-3.5 text-accent" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Menu({ icon, label, items }) {
  const { open, setOpen, ref } = usePopover();
  const list = useRef(null);
  useEffect(() => {
    if (open) list.current?.querySelector('[role="menuitem"]')?.focus();
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <IconButton icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} />
      {open && (
        <div
          ref={list}
          role="menu"
          onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              moveFocus(list.current, e.key === 'ArrowDown' ? 1 : -1);
            }
          }}
          className="animate-pop-in absolute right-0 z-40 mt-1 min-w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-panel"
        >
          {items.filter(Boolean).map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className={cx(
                'flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] outline-none hover:bg-surface-2 focus:bg-surface-2',
                item.danger ? 'text-danger' : 'text-fg',
              )}
            >
              {item.icon && <item.icon className="size-4" />}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Tabs({ tabs, value, onChange, label }) {
  const ref = useRef(null);
  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className="flex items-end gap-1 overflow-x-auto"
      onKeyDown={e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = tabs.findIndex(t => t.id === value);
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        onChange(next.id);
        ref.current?.querySelector(`[data-tab="${next.id}"]`)?.focus();
      }}
    >
      {tabs.map(t => (
        <button
          key={t.id}
          type="button"
          role="tab"
          data-tab={t.id}
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={cx(
            'relative flex h-10 items-center gap-2 border-b px-3 text-[13px] font-medium transition-colors',
            value === t.id ? 'border-line text-fg' : 'border-line text-muted hover:text-fg',
          )}
        >
          {t.label}
          {t.count != null && <span className="text-xs text-subtle tabular">{t.count}</span>}
          {value === t.id && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-accent" />}
        </button>
      ))}
    </div>
  );
}

export function DetailTable({ rows, className }) {
  return (
    <table className={cx('data-table w-full table-fixed text-[13px]', className)}>
      <tbody>
        {rows.filter(Boolean).map(r => (
          <tr key={r.label}>
            <th scope="row" className="w-[40%] text-left font-normal text-muted">{r.label}</th>
            <td className="font-medium tabular">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Chip({ selected, disabled, onClick, title, children }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-pressed={selected}
      onClick={onClick}
      className={cx(
        'flex h-10 min-w-0 items-center justify-between gap-2 rounded-lg border px-3 text-left transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-40',
        selected
          ? 'border-accent bg-accent-soft'
          : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
      )}
    >
      <span className={cx('text-[13px] font-semibold tabular', selected ? 'text-accent' : 'text-fg')}>{children}</span>
      <span
        className={cx(
          'flex size-4 items-center justify-center rounded-full border transition-colors',
          selected ? 'border-accent bg-accent text-accent-fg' : 'border-line-strong',
        )}
      >
        {selected && <Check className="size-2.5" strokeWidth={3.5} />}
      </span>
    </button>
  );
}

const FOCUSABLE = 'a[href],button:not([disabled]),input,[tabindex]:not([tabindex="-1"])';

export function useFocusTrap(ref, active, onEscape) {
  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement;
    const node = ref.current;
    node?.focus();
    const onKey = e => {
      if (e.key === 'Escape' && onEscape) {
        onEscape();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    node?.addEventListener('keydown', onKey);
    return () => {
      node?.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
      else document.querySelector('[role="dialog"][aria-modal="true"]')?.focus();
    };
  }, [ref, active, onEscape]);
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }) {
  const panel = useRef(null);
  useFocusTrap(panel, open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="animate-fade-in absolute inset-0 bg-overlay backdrop-blur-[2px]" onClick={onClose} />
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
        <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-2" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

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
            <Button size="sm" onClick={() => close(false)}>{request?.cancelLabel || 'Cancel'}</Button>
            <Button size="sm" variant={request?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {request?.confirmLabel}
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
