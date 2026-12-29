import React, { useCallback, useState } from 'react';
import { MoreVertical, Printer, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';
import { NARROW, NOT_WIDE, PHONE, useMediaQuery } from '../hooks/useMediaQuery';
import { preloadPrint } from '../lib/lazyModules';
import type { ViewMode } from '../types';
import { Menu, MenuItem } from './ui/Menu';
import { Tabs } from './ui/Tabs';

export interface HeaderAction {
  /** Name for screen readers and in the menu. */
  label: string;
  /** Tooltip, if it says more than the label. */
  title?: string;
  icon: LucideIcon;
  onClick: () => void;
  /** Set for switches. */
  pressed?: boolean;
  onPointerEnter?: () => void;
  /** Stays a button on medium screens. */
  main?: boolean;
  /** In the menu unless the window is very wide. */
  rare?: boolean;
  /** Shown beside the title instead of on the right. */
  start?: boolean;
}

interface HeaderProps {
  actions: HeaderAction[];
  title: React.ReactNode;
  status: React.ReactNode;
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  onExport: () => void;
  isExporting: boolean;
}

const ActionButton: React.FC<{ action: HeaderAction }> = ({ action: { label, title, icon: Icon, onClick, pressed, onPointerEnter } }) => (
  <button
    type="button"
    onClick={onClick}
    onPointerEnter={onPointerEnter}
    title={title ?? label}
    aria-label={label}
    aria-pressed={pressed}
    className={clsx(
      'flex flex-shrink-0 items-center justify-center p-1.5 rounded transition-colors',
      pressed ? 'text-accent-ink bg-accent-soft' : 'text-subtle hover:text-accent-ink hover:bg-accent-soft',
    )}
  >
    <Icon size={16} />
  </button>
);

export const Header: React.FC<HeaderProps> = ({ actions, title, status, view, onViewChange, onExport, isExporting }) => {
  const isPhone = useMediaQuery(PHONE);
  const isNarrow = useMediaQuery(NARROW);
  const isNotWide = useMediaQuery(NOT_WIDE);
  const [menuButton, setMenuButton] = useState<HTMLButtonElement | null>(null);
  const closeMenu = useCallback(() => setMenuButton(null), []);

  const asButtons = actions.filter((action) => (isNarrow ? !isPhone && action.main : !(isNotWide && action.rare)));
  const inMenu = actions.filter((action) => !asButtons.includes(action));
  const views: ViewMode[] = isPhone ? ['editor', 'preview'] : ['editor', 'split', 'preview'];
  const viewName = (mode: ViewMode) => (isPhone && mode === 'editor' ? 'Edit' : mode);

  return (
    <header className="h-14 bg-surface border-b border-line flex items-center gap-2 px-2 md:px-4 shadow-sm z-10 flex-shrink-0">
      <div className="flex flex-1 min-w-0 items-center gap-2">
        {/* Below this width the title needs the room. */}
        <div className="hidden xl:flex items-center gap-2 flex-shrink-0">
          <span className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-300">
            MKtoPDF
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-accent-wash text-accent-ink">v1.0.0</span>
          <div className="h-6 w-px bg-line-strong mx-1"></div>
        </div>
        {asButtons.filter((action) => action.start).map((action) => <ActionButton key={action.label} action={action} />)}
        {title}
      </div>

      <Tabs
        label="View"
        tabs={views.map((mode) => ({ id: mode, content: viewName(mode) }))}
        selected={view}
        onSelect={onViewChange}
        className="flex flex-shrink-0 bg-sunken p-1 rounded-lg"
        tabClassName={(selected) => clsx(
          'px-2 md:px-3 py-1 text-sm rounded-md transition-all capitalize',
          selected ? 'bg-surface shadow-sm text-accent-ink font-medium' : 'text-muted hover:text-ink',
        )}
      />

      <div className="flex items-center gap-1 justify-end lg:flex-1">
        {status}
        <div className="hidden lg:block h-4 w-px bg-line-strong mx-1"></div>
        {asButtons.filter((action) => !action.start).map((action) => <ActionButton key={action.label} action={action} />)}
        {inMenu.length > 0 && (
          <button
            type="button"
            title="More"
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={!!menuButton}
            onClick={(e) => setMenuButton(menuButton ? null : e.currentTarget)}
            className="flex flex-shrink-0 items-center justify-center p-1.5 rounded text-muted hover:bg-sunken"
          >
            <MoreVertical size={18} />
          </button>
        )}
        <button
          type="button"
          onClick={onExport}
          onPointerEnter={preloadPrint}
          // Not `disabled`, which would drop the focus that a window has to return to.
          aria-disabled={isExporting}
          aria-label="Export"
          className="flex flex-shrink-0 items-center justify-center gap-2 px-2 md:px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded hover:bg-blue-700 aria-disabled:opacity-50 aria-disabled:cursor-not-allowed transition-colors"
        >
          {isExporting ? <span aria-hidden="true" className="animate-spin">⟳</span> : <Printer size={16} />}
          <span className="hidden md:inline">Export</span>
        </button>
      </div>

      {menuButton && inMenu.length > 0 && (
        <Menu button={menuButton} label="More" onClose={closeMenu}>
          {inMenu.map(({ label, icon: Icon, onClick, pressed, onPointerEnter }) => (
            <MenuItem
              key={label}
              icon={<Icon size={16} />}
              checked={pressed}
              onPointerEnter={onPointerEnter}
              onClick={() => {
                // Focus goes back to the button before a window takes over.
                menuButton.focus();
                closeMenu();
                onClick();
              }}
            >
              {label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </header>
  );
};
