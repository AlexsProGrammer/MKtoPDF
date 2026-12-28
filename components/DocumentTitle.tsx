import React, { useEffect, useRef, useState } from 'react';
import { Edit2 } from 'lucide-react';

/** The title in the header. `Enter` or leaving the field accepts, `Esc` cancels. */
export const DocumentTitle: React.FC<{ title: string; onRename: (title: string) => void }> = ({ title, onRename }) => {
  const [value, setValue] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const editing = value !== null;
  const refocus = useRef(false);

  useEffect(() => {
    if (editing) input.current?.select();
    else if (refocus.current) button.current?.focus();
    refocus.current = false;
  }, [editing]);

  const finish = (accept: boolean, byKey: boolean) => {
    if (accept && value !== null) onRename(value);
    refocus.current = byKey;
    setValue(null);
  };

  if (editing) {
    return (
      <input
        ref={input}
        type="text"
        aria-label="Document title"
        value={value}
        maxLength={200}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(true, false)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return;
          e.preventDefault();
          finish(e.key === 'Enter', true);
        }}
        className="flex-1 min-w-0 px-2 py-1 text-sm font-medium border border-blue-400 rounded focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
    );
  }
  return (
    <button
      ref={button}
      onClick={() => setValue(title)}
      className="group flex items-center gap-2 hover:bg-gray-100 px-2 py-1 rounded transition-colors truncate min-w-0"
      title="Click to rename"
    >
      <span className="text-sm font-medium text-gray-700 truncate">{title}</span>
      <Edit2 size={12} className="text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
    </button>
  );
};
