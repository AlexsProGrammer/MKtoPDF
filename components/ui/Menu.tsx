import React, { useEffect, useLayoutEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import clsx from 'clsx';
import { Check } from 'lucide-react';

const MARGIN = 8;

interface MenuProps {
  /** The button that opened it. Focus returns there. */
  button: HTMLElement;
  label: string;
  /** A `menu` is moved through with the arrow keys; a `dialog` holds form fields. */
  role?: 'menu' | 'dialog';
  onClose: () => void;
  children: React.ReactNode;
}

/** A popup below a button. It is placed in the body, so the toolbar cannot cut it off. */
export const Menu: React.FC<MenuProps> = ({ button, label, role = 'menu', onClose, children }) => {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = ref.current!;
    const anchor = button.getBoundingClientRect();
    const top = anchor.bottom + 4;
    menu.style.top = `${top}px`;
    menu.style.maxHeight = `${Math.max(120, window.innerHeight - top - MARGIN)}px`;
    menu.style.left = `${Math.max(MARGIN, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - MARGIN))}px`;
    menu.querySelector<HTMLElement>('[role^="menuitem"], input, button')?.focus({ preventScroll: true });
  }, [button]);

  useEffect(() => {
    const outside = (target: EventTarget | null) => !ref.current?.contains(target as Node);
    const onMouseDown = (e: MouseEvent) => {
      if (outside(e.target) && !button.contains(e.target as Node)) onClose();
    };
    // The menu would no longer be next to its button. A scroll that did not move the button,
    // such as the one that brought it into view before the click, does not matter.
    const start = button.getBoundingClientRect();
    const onMove = (e: Event) => {
      if (!outside(e.target)) return;
      const now = button.getBoundingClientRect();
      if (e.type === 'resize' || Math.abs(now.left - start.left) > 1 || Math.abs(now.top - start.top) > 1) onClose();
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [button, onClose]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      // Tab then moves on from the button.
      if (e.key === 'Escape') e.preventDefault();
      button.focus();
      onClose();
      return;
    }
    if (role !== 'menu') return;
    const items = Array.from(ref.current!.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[next]?.focus();
  };

  return ReactDOM.createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      onKeyDown={onKeyDown}
      className="fixed text-ink bg-surface border border-line rounded-lg shadow-xl z-[9999] py-1 overflow-y-auto min-w-[160px]"
    >
      {children}
    </div>,
    document.body,
  );
};

interface MenuItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  /** Set for items that switch something on and off. */
  checked?: boolean;
}

export const MenuItem: React.FC<MenuItemProps> = ({ icon, checked, className, children, ...props }) => (
  <button
    type="button"
    role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
    aria-checked={checked}
    tabIndex={-1}
    className={clsx(
      'flex items-center gap-2 w-full text-left px-3 py-1.5 text-sm text-ink-soft',
      'hover:bg-accent-soft hover:text-accent-ink focus:outline-none focus:bg-accent-soft focus:text-accent-ink',
      className,
    )}
    {...props}
  >
    {icon}
    {children}
    {checked && <Check size={14} aria-hidden="true" className="ml-auto" />}
  </button>
);

export const MenuSeparator: React.FC = () => <div role="separator" className="mx-2 my-1 border-t border-line" />;
