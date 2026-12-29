import React, { useRef, useState } from 'react';
import { Download, Pencil, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import clsx from 'clsx';
import { useStylePresets } from '../hooks/useStylePresets';
import { downloadFile } from '../lib/documents/download';
import { safeFileName } from '../lib/documents/files';
import { applyPreset, IncludedPreset, missingFonts, parsePresetFile, StylePreset, toPresetFile } from '../lib/stylePresets';
import { StyleSettings, stylesToCSSVars } from '../lib/styleSettings';

interface PresetsTabProps {
    settings: StyleSettings;
    onApply: (settings: StyleSettings) => void;
    onUndo: () => void;
}

/** A small page in the look of the preset. */
const Sample: React.FC<{ settings: StyleSettings }> = ({ settings }) => (
    <div role="img" aria-label="Example of the preset" className="overflow-hidden rounded-xl border border-gray-200">
        <div
            aria-hidden="true"
            className={clsx('prose-preview p-4', settings.plainBackgrounds && 'md-plain')}
            style={{ ...stylesToCSSVars(settings), zoom: 0.75 } as React.CSSProperties}
        >
            <h2 style={{ marginTop: 0 }}>Heading</h2>
            <p>Some <strong>bold</strong> text with a <mark>mark</mark>, <code>code</code> and enough words to show how lines of a paragraph are set.</p>
            <blockquote><p>A quote.</p></blockquote>
            <table>
                <thead><tr><th>Name</th><th>Value</th></tr></thead>
                <tbody className="md-row-last"><tr><td>One</td><td>1</td></tr></tbody>
            </table>
        </div>
    </div>
);

const smallButton = 'flex items-center justify-center rounded p-1.5 text-gray-600 hover:bg-gray-100';
const button = 'px-3 py-1.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40';

export const PresetsTab: React.FC<PresetsTabProps> = ({ settings, onApply, onUndo }) => {
    const { presets, included, add, rename, remove } = useStylePresets();
    const [selected, setSelected] = useState<StylePreset | IncludedPreset | null>(null);
    const [name, setName] = useState('');
    const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const preview = selected && applyPreset(settings, selected);

    const apply = () => {
        const next = preview!;
        onApply(next);
        const missing = missingFonts(next, settings.customFonts);
        if (missing.length) {
            toast.warning(`This preset uses fonts that are not uploaded here: ${missing.join(', ')}. Inter is shown instead.`, { duration: 10000 });
        }
        toast.success(`"${selected!.name}" applied.`, { action: { label: 'Undo', onClick: onUndo } });
    };

    const save = () => {
        const saved = add({ name: name.trim(), settings });
        setName('');
        toast.success(`Saved as "${saved}".`);
    };

    const load = async (file: File) => {
        try {
            const preset = parsePresetFile(await file.text());
            const saved = add(preset);
            setSelected({ ...preset, name: saved });
            toast.success(`"${saved}" was added. Choose "Apply" to use it.`);
        } catch (error) {
            toast.error((error as Error).message);
        }
    };

    const deletePreset = (preset: StylePreset) => {
        remove(preset.name);
        if (selected?.name === preset.name) setSelected(null);
        toast(`"${preset.name}" was deleted.`, { duration: 10000, action: { label: 'Undo', onClick: () => add(preset) } });
    };

    const commitRename = () => {
        if (!renaming) return;
        if (renaming.to.trim()) rename(renaming.from, renaming.to.trim());
        setRenaming(null);
        setSelected(null);
    };

    const choice = (preset: StylePreset | IncludedPreset) => (
        <button
            type="button"
            onClick={() => setSelected(preset)}
            aria-pressed={selected?.name === preset.name && 'settings' in selected === 'settings' in preset}
            className="min-w-0 flex-1 text-left rounded-xl border-2 border-gray-200 px-3 py-2 aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50 hover:border-gray-300"
        >
            <span className="block truncate text-sm font-medium text-gray-800">{preset.name}</span>
            {'description' in preset && <span className="block text-xs text-gray-600">{preset.description}</span>}
        </button>
    );

    return (
        <div className="space-y-5">
            <div className="space-y-2">
                <h3 className="text-sm font-semibold text-gray-700">Included</h3>
                {included.map((preset) => <div key={preset.name} className="flex">{choice(preset)}</div>)}
            </div>

            <div className="space-y-2 border-t border-gray-100 pt-4">
                <h3 className="text-sm font-semibold text-gray-700">Your presets</h3>
                {presets.map((preset) => (
                    <div key={preset.name} className="flex items-center gap-1">
                        {renaming?.from === preset.name ? (
                            <input
                                autoFocus
                                aria-label="New name"
                                value={renaming.to}
                                onChange={(e) => setRenaming({ ...renaming, to: e.target.value })}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename();
                                    // Only the field closes, not the window.
                                    if (e.key === 'Escape') { e.preventDefault(); setRenaming(null); }
                                }}
                                onBlur={commitRename}
                                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                            />
                        ) : choice(preset)}
                        <button type="button" className={smallButton} aria-label={`Rename ${preset.name}`} title="Rename" onClick={() => setRenaming({ from: preset.name, to: preset.name })}><Pencil size={14} /></button>
                        <button type="button" className={smallButton} aria-label={`Download ${preset.name}`} title="Download" onClick={() => downloadFile(toPresetFile(preset.name, preset.settings), `${safeFileName(preset.name)}.json`, 'application/json')}><Download size={14} /></button>
                        <button type="button" className={smallButton} aria-label={`Delete ${preset.name}`} title="Delete" onClick={() => deletePreset(preset)}><Trash2 size={14} /></button>
                    </div>
                ))}
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save(); }}>
                    <input
                        aria-label="Preset name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Name for the current settings"
                        className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                    />
                    <button type="submit" className={button} disabled={!name.trim()}>Save</button>
                </form>
                <button type="button" className={clsx(button, 'flex items-center gap-2')} onClick={() => fileInput.current?.click()}>
                    <Upload size={14} /> Load from file
                </button>
                <input
                    ref={fileInput}
                    type="file"
                    accept=".json,application/json"
                    aria-label="Preset file"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void load(file);
                    }}
                />
            </div>

            {preview && (
                // Stays in view below the list.
                <div className="sticky -bottom-5 -mx-4 md:-mx-6 space-y-2 border-t border-gray-200 bg-white px-4 md:px-6 py-3">
                    <Sample settings={preview} />
                    <button type="button" onClick={apply} className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
                        Apply "{selected!.name}"
                    </button>
                </div>
            )}
        </div>
    );
};
