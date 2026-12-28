// Defined outside the toolbar, so React keeps the buttons, and their focus, while you type.
import React from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';

interface IconButtonProps {
  icon: LucideIcon;
  /** Name for screen readers. */
  label: string;
  /** Tooltip. */
  title: string;
  onClick: () => void;
  active?: boolean;
}

export const IconButton: React.FC<IconButtonProps> = ({ icon: Icon, label, title, onClick, active }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={label}
    aria-pressed={active}
    className={clsx(
      'p-1.5 rounded-md transition-colors',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50',
      active ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-200 hover:text-gray-900',
    )}
  >
    <Icon size={16} strokeWidth={2.5} />
  </button>
);

export const Separator: React.FC = () => <div className="w-px h-5 bg-gray-300 mx-0.5" />;

export interface OpenMenu {
  name: string;
  button: HTMLButtonElement;
}

interface DropdownButtonProps {
  name: string;
  title: string;
  openMenu: OpenMenu | null;
  onToggle: (menu: OpenMenu | null) => void;
  popup?: 'menu' | 'dialog';
  active?: boolean;
  /** Without it, the button shows only its content. */
  chevron?: boolean;
  children: React.ReactNode;
}

export const DropdownButton: React.FC<DropdownButtonProps> = ({
  name, title, openMenu, onToggle, popup = 'menu', active, chevron = true, children,
}) => {
  const open = openMenu?.name === name;
  return (
    <button
      type="button"
      title={title}
      aria-haspopup={popup}
      aria-expanded={open}
      onClick={(e) => onToggle(open ? null : { name, button: e.currentTarget })}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown') return;
        e.preventDefault();
        onToggle({ name, button: e.currentTarget });
      }}
      className={clsx(
        'flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50',
        open || active ? 'bg-blue-100 text-blue-700' : 'text-gray-600 hover:bg-gray-200',
      )}
    >
      {children}
      {chevron && <ChevronDown size={12} />}
    </button>
  );
};
