import React, { RefObject, useEffect, useId, useRef } from 'react';
import ReactDOM from 'react-dom';
import clsx from 'clsx';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** The open windows. The last one is on top, and only it reacts to keys. */
const stack: HTMLElement[] = [];

/** Moves focus into a window, keeps it there, closes on `Esc` and returns it afterwards. */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE))
      .filter((el) => el.tabIndex >= 0 && el.offsetParent !== null);
    stack.push(dialog);
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? focusable()[0] ?? dialog).focus();

    // On the document, because focus is lost to the body when the focused button is removed.
    const onKeyDown = (event: KeyboardEvent) => {
      if (stack[stack.length - 1] !== dialog) return;
      // A field inside may use Escape itself, for example while renaming.
      const usedInside = event.defaultPrevented && dialog.contains(event.target as Node);
      if (event.key === 'Escape' && !usedInside) {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); return; }
      const edge = event.shiftKey ? items[0] : items[items.length - 1];
      if (document.activeElement === edge || !dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? items[items.length - 1] : items[0]).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      stack.splice(stack.indexOf(dialog), 1);
      if (previous?.isConnected && previous !== document.body) previous.focus();
      else stack[stack.length - 1]?.focus();
    };
  }, [ref]);
}

interface DialogProps {
  /** Id of the heading that names the window. Without one, give `label`. */
  labelledBy?: string;
  label?: string;
  onClose: () => void;
  /** Set for the one window from which `Ctrl+P` exports. */
  allowsExport?: boolean;
  /** Classes of the background, such as its layer and how the window is placed. */
  className?: string;
  children: React.ReactNode;
}

/**
 * The background and behavior of every window. It is placed in the body, so windows are never
 * inside each other. Only render it while the window is open.
 */
export const Dialog: React.FC<DialogProps> = ({ labelledBy, label, onClose, allowsExport, className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  // A press that started inside, for example while selecting text, must not close the window.
  const pressedOutside = useRef(false);
  useDialogFocus(ref, onClose);

  return ReactDOM.createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={label}
      data-allows-export={allowsExport || undefined}
      tabIndex={-1}
      className={clsx('fixed inset-0 flex bg-black/50 focus:outline-none', className ?? 'z-50 items-center justify-center p-4')}
      onMouseDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && pressedOutside.current) onClose(); }}
    >
      {children}
    </div>,
    document.body,
  );
};

interface MessageDialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  actions: React.ReactNode;
}

/** A small window with a text and buttons. The button with `data-autofocus` gets the focus. */
export const MessageDialog: React.FC<MessageDialogProps> = ({ title, onClose, children, actions }) => {
  const titleId = useId();
  return (
    // Above Page Preview and the image window.
    <Dialog labelledBy={titleId} onClose={onClose} className="z-[120] items-center justify-center p-4">
      <div className="flex max-h-full w-full max-w-md flex-col rounded-2xl border border-gray-200 bg-white shadow-2xl">
        <h2 id={titleId} className="px-6 pt-5 pb-3 text-lg font-bold text-gray-900">{title}</h2>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-6 pb-4 text-sm text-gray-700 space-y-3">{children}</div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-6 py-4">{actions}</div>
      </div>
    </Dialog>
  );
};

export const secondary = 'px-4 py-2 text-sm font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50';
export const primary = 'px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700';
