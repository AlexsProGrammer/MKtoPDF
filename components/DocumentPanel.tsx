import React, { useCallback, useRef, useState } from 'react';
import { BookOpen, Copy, Download, FilePlus, FolderOpen, MoreHorizontal, Pencil, Search, Trash2, Archive, ArchiveRestore, X } from 'lucide-react';
import clsx from 'clsx';
import { extractMkimgIds } from '../lib/sessionImages';
import type { DocumentRecord } from '../lib/documents/workspace';
import { Menu, MenuItem, MenuSeparator } from './ui/Menu';

interface DocumentPanelProps {
  documents: DocumentRecord[];
  activeId: string;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onOpenExample: () => void;
  onOpenFile: () => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDownload: (id: string, embedImages: boolean) => void;
  onDelete: (id: string) => void;
  onDownloadAll: () => void;
  onRestoreBackup: (file: File) => void;
  onClose: () => void;
}

const TIME = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' });
const DATE = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });

function changedAt(time: number) {
  const date = new Date(time);
  return date.toDateString() === new Date().toDateString() ? `Today, ${TIME.format(date)}` : DATE.format(date);
}

const action = 'flex items-center gap-2 w-full px-2 py-1.5 text-sm text-gray-700 rounded hover:bg-gray-100';

export const DocumentPanel: React.FC<DocumentPanelProps> = (props) => {
  const { documents, activeId } = props;
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<{ id: string; button: HTMLElement } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const needle = query.trim().toLowerCase();
  const shown = documents
    .filter((doc) => !needle || doc.title.toLowerCase().includes(needle) || doc.content.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const menuDoc = menu && documents.find((doc) => doc.id === menu.id);

  const choose = (run: () => void) => {
    closeMenu();
    run();
  };
  const finishRename = (accept: boolean) => {
    if (accept && renaming) props.onRename(renaming.id, renaming.title);
    setRenaming(null);
  };

  return (
    <aside aria-label="Documents" className="w-64 flex-shrink-0 h-full flex flex-col bg-white border-r border-gray-200">
      <div className="flex items-center justify-between px-3 py-2">
        <h2 className="text-sm font-semibold text-gray-900">Documents</h2>
        <button onClick={props.onClose} className="p-1 rounded text-gray-500 hover:bg-gray-100" title="Close document list">
          <X size={16} />
        </button>
      </div>
      <div className="px-2 space-y-0.5">
        <button onClick={props.onCreate} className={action}><FilePlus size={16} /> New document</button>
        <button onClick={props.onOpenFile} className={action}><FolderOpen size={16} /> Open file</button>
        <button onClick={props.onOpenExample} className={action}><BookOpen size={16} /> Open example</button>
      </div>
      <label className="mx-3 my-2 flex items-center gap-2 px-2 py-1 border border-gray-200 rounded focus-within:border-blue-400">
        <Search size={14} className="text-gray-500" />
        <input
          type="search"
          aria-label="Search documents"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full text-sm focus:outline-none"
        />
      </label>

      <ul className="flex-1 overflow-y-auto px-2 pb-2">
        {shown.map((doc) => (
          <li
            key={doc.id}
            className={clsx('group flex items-center rounded', doc.id === activeId ? 'bg-blue-50' : 'hover:bg-gray-50')}
          >
            {renaming?.id === doc.id ? (
              <input
                autoFocus
                aria-label="New title"
                value={renaming.title}
                maxLength={200}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setRenaming({ id: doc.id, title: e.target.value })}
                onBlur={() => finishRename(true)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== 'Escape') return;
                  // The list is a window on small screens, which would close on Escape.
                  e.preventDefault();
                  finishRename(e.key === 'Enter');
                }}
                className="flex-1 min-w-0 m-1 px-2 py-1 text-sm border border-blue-400 rounded focus:outline-none"
              />
            ) : (
              <button
                onClick={() => props.onOpen(doc.id)}
                aria-current={doc.id === activeId ? 'true' : undefined}
                className="flex-1 min-w-0 text-left px-2 py-1.5"
              >
                <span className="block truncate text-sm font-medium text-gray-800">{doc.title}</span>
                <span className="block text-xs text-gray-600">{changedAt(doc.updatedAt)}</span>
              </button>
            )}
            <button
              onClick={(e) => setMenu({ id: doc.id, button: e.currentTarget })}
              className="p-1.5 mr-1 rounded text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              aria-label={`Actions for ${doc.title}`}
              aria-haspopup="menu"
              title="Actions"
            >
              <MoreHorizontal size={16} />
            </button>
          </li>
        ))}
        {!shown.length && <li className="px-2 py-1.5 text-sm text-gray-500">No document matches.</li>}
      </ul>

      <div className="border-t border-gray-200 p-2 space-y-0.5">
        <button onClick={props.onDownloadAll} className={action}><Archive size={16} /> Download all</button>
        <button onClick={() => backupInput.current?.click()} className={action}><ArchiveRestore size={16} /> Restore backup</button>
        <input
          ref={backupInput}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) props.onRestoreBackup(file);
          }}
        />
      </div>

      {menu && menuDoc && (
        <Menu button={menu.button} label={`Actions for ${menuDoc.title}`} onClose={closeMenu}>
          <MenuItem icon={<Pencil size={14} />} onClick={() => choose(() => setRenaming({ id: menuDoc.id, title: menuDoc.title }))}>Rename</MenuItem>
          <MenuItem icon={<Copy size={14} />} onClick={() => choose(() => props.onDuplicate(menuDoc.id))}>Duplicate</MenuItem>
          <MenuItem icon={<Download size={14} />} onClick={() => choose(() => props.onDownload(menuDoc.id, true))}>Download</MenuItem>
          {extractMkimgIds(menuDoc.content).length > 0 && (
            <MenuItem icon={<Download size={14} />} onClick={() => choose(() => props.onDownload(menuDoc.id, false))}>Download without images</MenuItem>
          )}
          <MenuSeparator />
          <MenuItem icon={<Trash2 size={14} />} className="!text-red-600" onClick={() => choose(() => props.onDelete(menuDoc.id))}>Delete</MenuItem>
        </Menu>
      )}
    </aside>
  );
};
