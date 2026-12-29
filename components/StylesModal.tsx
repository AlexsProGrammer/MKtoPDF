import { BUILT_IN_FONTS } from '../lib/fonts';
import React, { useState, useEffect, useRef, useId } from 'react';
import { Dialog } from './ui/Dialog';
import { Tabs, tabIds } from './ui/Tabs';
import { X, RotateCcw, Undo2, Bookmark, Palette, Type, Layout, MessageSquare, FileText, Upload, Trash2, Grid3x3, Code2, Table } from 'lucide-react';
import { StyleSettings, DEFAULT_STYLE_SETTINGS, CALLOUT_TYPES, CustomFont } from '../lib/styleSettings';
import clsx from 'clsx';
import { evenMargins, MARGIN_PRESETS, MARGIN_RANGE, MARGIN_SIDES, PAGE_SIZES, PageSize, paperDefault } from '../lib/paper';
import { getMargins, marginWarning } from '../lib/print/geometry';
import { PresetsTab } from './PresetsTab';
import { DATE_FORMATS, DATE_FORMAT_LABELS, DateFormat, formatDate } from '../lib/dates';

interface StylesModalProps {
    isOpen: boolean;
    onClose: () => void;
    settings: StyleSettings;
    onSettingsChange: (settings: StyleSettings) => void;
    onUploadFont: (file: File) => Promise<string | null>;
    onRemoveFont: (name: string) => void;
    onUndo: () => void;
    canUndo: boolean;
}

type TabId = 'typography' | 'colors' | 'tables' | 'codeblocks' | 'callouts' | 'layout' | 'export' | 'worksheet' | 'presets';

const TABS: { id: TabId; label: string; icon: React.FC<any> }[] = [
    { id: 'typography', label: 'Typography', icon: Type },
    { id: 'colors', label: 'Colors', icon: Palette },
    { id: 'tables', label: 'Tables', icon: Table },
    { id: 'codeblocks', label: 'Code Blocks', icon: Code2 },
    { id: 'callouts', label: 'Callouts', icon: MessageSquare },
    { id: 'layout', label: 'Layout', icon: Layout },
    { id: 'export', label: 'Header & Footer', icon: FileText },
    { id: 'worksheet', label: 'Worksheet', icon: Grid3x3 },
    { id: 'presets', label: 'Presets', icon: Bookmark },
];

type HeaderFooterKey = 'headerLeft' | 'headerCenter' | 'headerRight' | 'footerLeft' | 'footerCenter' | 'footerRight';

const ColorInput: React.FC<{
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
}> = ({ label, value, onChange, placeholder }) => {
    // What is typed is kept here, and only applied once it is a color.
    const [text, setText] = useState(value);
    useEffect(() => setText(value), [value]);
    const isValid = (color: string) => color === '' || CSS.supports('color', color);
    const invalid = !isValid(text);
    const id = useId();

    return (
        <div className="flex items-center justify-between gap-3">
            <label htmlFor={id} className="text-sm text-muted font-medium">{label}</label>
            <div className="flex items-center gap-2">
                <input
                    type="color"
                    aria-label={`${label}, picker`}
                    value={value || '#000000'}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-8 h-8 rounded-lg border border-line cursor-pointer"
                    style={{ padding: 0 }}
                />
                <input
                    type="text"
                    value={text}
                    placeholder={placeholder || ''}
                    id={id}
                    aria-label={`${label}, code`}
                    aria-invalid={invalid}
                    onChange={(e) => {
                        setText(e.target.value);
                        if (isValid(e.target.value)) onChange(e.target.value);
                    }}
                    className={clsx('w-24 px-2 py-1 text-xs font-mono bg-canvas border rounded-md', invalid ? 'border-red-500' : 'border-line')}
                />
            </div>
        </div>
    );
};

const SliderInput: React.FC<{
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    unit?: string;
    onChange: (v: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => {
    const id = useId();
    return (
    <div className="space-y-1.5">
        <div className="flex items-center justify-between">
            <label htmlFor={id} className="text-sm text-muted font-medium">{label}</label>
            <span className="text-xs font-mono text-muted bg-sunken px-2 py-0.5 rounded">
                {value}{unit}
            </span>
        </div>
        <input
            id={id}
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-full h-1.5 bg-line rounded-lg appearance-none cursor-pointer accent-indigo-600"
        />
    </div>
    );
};

const TextInput: React.FC<{
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    /** Name for screen readers, where the label alone does not say enough. */
    name: string;
    onFocus?: (input: HTMLInputElement) => void;
}> = ({ label, name, value, onChange, placeholder, onFocus }) => (
    <div className="space-y-1.5">
        <label className="text-xs font-medium text-subtle uppercase tracking-wide">{label}</label>
        <input
            aria-label={name}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            onFocus={(e) => onFocus?.(e.target)}
            className="w-full px-3 py-2 text-sm border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        />
    </div>
);

/** Applies what is typed once it is a margin in range, so that half a number is not used. */
const MarginInput: React.FC<{ side: string; value: number; onChange: (mm: number) => void }> = ({ side, value, onChange }) => {
    const [text, setText] = useState(String(value));
    useEffect(() => setText((typed) => (Number(typed) === value ? typed : String(value))), [value]);
    const [min, max] = MARGIN_RANGE;
    const valid = (input: string) => input.trim() !== '' && Number(input) >= min && Number(input) <= max;
    return (
        <label className="space-y-1">
            <span className="block text-xs font-medium text-subtle"><span className="capitalize">{side}</span> (mm)</span>
            <input
                type="number"
                min={min}
                max={max}
                value={text}
                aria-invalid={!valid(text)}
                onChange={(e) => {
                    setText(e.target.value);
                    if (valid(e.target.value)) onChange(Number(e.target.value));
                }}
                onBlur={() => setText(String(value))}
                className={clsx('w-full px-2 py-1 text-sm border rounded-lg', valid(text) ? 'border-line' : 'border-red-500')}
            />
        </label>
    );
};

const CheckOption: React.FC<{ label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, hint, checked, onChange }) => (
    <label className="flex items-center justify-between gap-3 p-4 bg-surface border border-line rounded-2xl">
        <div>
            <p className="text-sm font-medium text-ink">{label}</p>
            <p className="text-xs text-subtle">{hint}</p>
        </div>
        <input
            type="checkbox"
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="w-5 h-5 rounded border-line-strong text-accent-ink focus:ring-indigo-500"
        />
    </label>
);

type MarginChoice = 'normal' | 'narrow' | 'wide' | 'custom';

function marginChoice(margins: StyleSettings['margins']): MarginChoice {
    if (!margins) return 'normal';
    const match = (Object.keys(MARGIN_PRESETS) as (keyof typeof MARGIN_PRESETS)[])
        .find((name) => MARGIN_SIDES.every((side) => margins[side] === MARGIN_PRESETS[name]));
    return match ?? 'custom';
}

const FontDropdown: React.FC<{
    label: string;
    value: string;
    customFonts: CustomFont[];
    onChange: (v: string) => void;
}> = ({ label, value, customFonts, onChange }) => {
    const id = useId();
    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="text-sm text-muted font-medium">{label}</label>
            <select
                id={id}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                style={{
                    fontFamily: BUILT_IN_FONTS.find((f) => f.key === value)?.inline
                        ?? (customFonts.find((f) => f.name === value) ? `'${value}', sans-serif` : undefined),
                }}
            >
                {BUILT_IN_FONTS.map((f) => (
                    <option key={f.key} value={f.key} style={{ fontFamily: f.inline }}>
                        {f.longLabel}
                    </option>
                ))}
                {customFonts.length > 0 && (
                    <optgroup label="Custom Fonts">
                        {customFonts.map((f) => (
                            <option key={f.name} value={f.name}>
                                {f.name}
                            </option>
                        ))}
                    </optgroup>
                )}
            </select>
        </div>
    );
};

// ---------------------------------------------------------------------------
// Reset-confirm modal
// ---------------------------------------------------------------------------

type ResetSectionId = 'typography' | 'colors' | 'tables' | 'callouts' | 'layout' | 'headerFooter' | 'customFonts' | 'worksheet' | 'codeBlocks';

const RESET_SECTIONS: { id: ResetSectionId; label: string; desc: string }[] = [
    { id: 'typography',   label: 'Typography',     desc: 'Fonts, font size, line height' },
    { id: 'colors',       label: 'Colors',          desc: 'All color settings except tables' },
    { id: 'tables',       label: 'Tables',          desc: 'Table page breaks, size and colors' },
    { id: 'callouts',     label: 'Callouts',        desc: 'Callout text color and per-type overrides' },
    { id: 'layout',       label: 'Layout',          desc: 'Paper size, margins, content width and alignment' },
    { id: 'headerFooter', label: 'Header & Footer', desc: 'Header/footer content, color and date format' },
    { id: 'customFonts',  label: 'Custom Fonts',    desc: 'Remove all uploaded custom fonts' },
    { id: 'worksheet',    label: 'Worksheet',        desc: 'Worksheet element sizes, border and colors' },
    { id: 'codeBlocks',   label: 'Code Blocks',     desc: 'Code block wrap and line number display' },
];

function applyPartialReset(current: StyleSettings, sections: Set<ResetSectionId>): StyleSettings {
    const next = { ...current };
    const d = DEFAULT_STYLE_SETTINGS;
    if (sections.has('typography')) {
        next.fontFamily = d.fontFamily;
        next.headingFontFamily = d.headingFontFamily;
        next.fontSize = d.fontSize;
        next.lineHeight = d.lineHeight;
    }
    if (sections.has('colors')) {
        next.accentColor = d.accentColor;
        next.headingColor = d.headingColor;
        next.h1Color = d.h1Color; next.h2Color = d.h2Color;
        next.h3Color = d.h3Color; next.h4Color = d.h4Color;
        next.textColor = d.textColor;
        next.paragraphColor = d.paragraphColor;
        next.backgroundColor = d.backgroundColor;
        next.codeBgColor = d.codeBgColor; next.codeTextColor = d.codeTextColor;
        next.linkColor = d.linkColor;
        next.plainBackgrounds = d.plainBackgrounds;
    }
    if (sections.has('tables')) {
        next.tableBorderColor = d.tableBorderColor; next.tableHeaderBg = d.tableHeaderBg;
        next.tableHeaderColor = d.tableHeaderColor; next.tableStripeColor = d.tableStripeColor;
        next.tableRowBg = d.tableRowBg;
        next.tableRepeatHeader = d.tableRepeatHeader;
        next.tableSplitShort = d.tableSplitShort;
        next.tableFitWidth = d.tableFitWidth;
        next.tableScale = d.tableScale;
    }
    if (sections.has('callouts')) {
        next.calloutTextColor = d.calloutTextColor;
        next.calloutColors = { ...d.calloutColors };
    }
    if (sections.has('layout')) {
        next.maxContentWidth = d.maxContentWidth;
        next.paragraphAlign = d.paragraphAlign;
        next.orientation = d.orientation;
        next.pageSize = paperDefault();
        next.margins = d.margins;
    }
    if (sections.has('headerFooter')) {
        next.headerLeft = d.headerLeft; next.headerCenter = d.headerCenter; next.headerRight = d.headerRight;
        next.footerLeft = d.footerLeft; next.footerCenter = d.footerCenter; next.footerRight = d.footerRight;
        next.headerFooterColor = d.headerFooterColor;
        next.dateFormat = d.dateFormat;
    }
    if (sections.has('customFonts')) {
        next.customFonts = [];
        if (!BUILT_IN_FONTS.some((f) => f.key === next.fontFamily)) next.fontFamily = d.fontFamily;
        if (!BUILT_IN_FONTS.some((f) => f.key === next.headingFontFamily)) next.headingFontFamily = d.headingFontFamily;
    }
    if (sections.has('worksheet')) {
        next.worksheetLineHeightMm = d.worksheetLineHeightMm;
        next.worksheetGridSizeMm = d.worksheetGridSizeMm;
        next.worksheetSpaceBorder = d.worksheetSpaceBorder;
        next.worksheetLineColor = d.worksheetLineColor;
        next.worksheetGridColor = d.worksheetGridColor;
        next.worksheetBorderColor = d.worksheetBorderColor;
    }
    if (sections.has('codeBlocks')) {
        next.codeBlockWrap = d.codeBlockWrap;
        next.codeBlockLineNumbers = d.codeBlockLineNumbers;
    }
    return next;
}

const ResetConfirmModal: React.FC<{
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (sections: Set<ResetSectionId>) => void;
}> = ({ isOpen, onClose, onConfirm }) => {
    const titleId = useId();
    const [checked, setChecked] = useState<Set<ResetSectionId>>(
        () => new Set(RESET_SECTIONS.map((s) => s.id))
    );

    useEffect(() => {
        if (isOpen) setChecked(new Set(RESET_SECTIONS.map((s) => s.id)));
    }, [isOpen]);

    if (!isOpen) return null;

    const allChecked = checked.size === RESET_SECTIONS.length;
    const toggle = (id: ResetSectionId) =>
        setChecked((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    return (
        <Dialog labelledBy={titleId} onClose={onClose} className="z-[60] items-center justify-center p-4 backdrop-blur-sm">
            <div className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
                {/* Header */}
                <div className="px-6 pt-5 pb-3">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-danger-soft flex items-center justify-center flex-shrink-0">
                            <RotateCcw size={17} className="text-danger-ink" />
                        </div>
                        <div>
                            <h2 id={titleId} className="text-base font-bold text-ink">Reset Settings</h2>
                            <p className="text-xs text-subtle">Choose which settings to reset to defaults.</p>
                        </div>
                    </div>
                </div>

                {/* Select-all row */}
                <div className="px-6 pb-1">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none py-1.5 border-b border-line-soft">
                        <input
                            type="checkbox"
                            checked={allChecked}
                            onChange={() =>
                                setChecked(
                                    allChecked
                                        ? new Set()
                                        : new Set(RESET_SECTIONS.map((s) => s.id))
                                )
                            }
                            className="w-4 h-4 rounded accent-red-600 cursor-pointer"
                        />
                        <span className="text-sm font-semibold text-ink-soft">Select all</span>
                    </label>
                </div>

                {/* Section checkboxes */}
                <div className="min-h-0 overflow-y-auto overscroll-contain px-6 py-3 space-y-3">
                    {RESET_SECTIONS.map((section) => (
                        <label key={section.id} className="flex items-start gap-2.5 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={checked.has(section.id)}
                                onChange={() => toggle(section.id)}
                                className="mt-0.5 w-4 h-4 rounded accent-red-600 cursor-pointer"
                            />
                            <div>
                                <p className="text-sm font-medium text-ink">{section.label}</p>
                                <p className="text-xs text-subtle">{section.desc}</p>
                            </div>
                        </label>
                    ))}
                </div>

                {/* Actions */}
                <div className="px-6 py-4 bg-canvas border-t border-line-soft flex justify-end gap-2">
                    <button
                        data-autofocus
                        onClick={onClose}
                        className="px-4 py-2 text-sm font-medium text-muted bg-surface border border-line rounded-lg hover:bg-canvas transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={() => { onConfirm(checked); onClose(); }}
                        disabled={checked.size === 0}
                        className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                    >
                        Reset Selected
                    </button>
                </div>
            </div>
        </Dialog>
    );
};

export const StylesModal: React.FC<StylesModalProps> = ({
    isOpen,
    onClose,
    settings,
    onSettingsChange,
    onUploadFont,
    onRemoveFont,
    onUndo,
    canUndo,
}) => {
    const titleId = useId();
    const tabsId = useId();
    const [activeTab, setActiveTab] = useState<TabId>('typography');
    const [localSettings, setLocalSettings] = useState<StyleSettings>(settings);

    useEffect(() => {
        setLocalSettings(settings);
    }, [settings]);

    const update = (patch: Partial<StyleSettings>) => {
        const next = { ...localSettings, ...patch };
        setLocalSettings(next);
        onSettingsChange(next);
    };

    const updateCalloutColor = (type: string, color: string) => {
        const calloutColors = { ...localSettings.calloutColors, [type]: color };
        update({ calloutColors });
    };

    const resetCalloutColor = (type: string) => {
        const calloutColors = { ...localSettings.calloutColors };
        delete calloutColors[type];
        update({ calloutColors });
    };

    const [isResetModalOpen, setIsResetModalOpen] = useState(false);

    // A clicked command goes where the cursor was last, or into the middle of the footer.
    const commandField = useRef<{ key: HeaderFooterKey; input: HTMLInputElement | null }>({ key: 'footerCenter', input: null });
    const insertCommand = (command: string) => {
        const { key, input } = commandField.current;
        const value = localSettings[key];
        const from = input?.selectionStart ?? value.length;
        const to = input?.selectionEnd ?? value.length;
        update({ [key]: value.slice(0, from) + command + value.slice(to) });
        requestAnimationFrame(() => input?.setSelectionRange(from + command.length, from + command.length));
    };
    const field = (key: HeaderFooterKey) => (input: HTMLInputElement) => { commandField.current = { key, input }; };

    const handleReset = () => setIsResetModalOpen(true);

    // Stays open although the typed margins may equal a preset.
    const [customMargins, setCustomMargins] = useState(false);
    const chosenMargins = customMargins ? 'custom' : marginChoice(localSettings.margins);
    const chooseMargins = (choice: MarginChoice) => {
        setCustomMargins(choice === 'custom');
        if (choice === 'custom') update({ margins: getMargins(localSettings) });
        else update({ margins: choice === 'normal' ? null : evenMargins(MARGIN_PRESETS[choice]) });
    };

    const customFontFileRef = useRef<HTMLInputElement>(null);

    const handleFontFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        onUploadFont(file);
        e.target.value = '';
    };

    const handleRemoveFont = (name: string) => {
        const patch: Partial<StyleSettings> = {};
        // If the removed font was selected, fall back to 'sans'
        if (localSettings.fontFamily === name) patch.fontFamily = 'sans';
        if (localSettings.headingFontFamily === name) patch.headingFontFamily = 'sans';
        update(patch);
        onRemoveFont(name);
    };

    if (!isOpen) return null;

    return (
        <>
        <Dialog labelledBy={titleId} onClose={onClose} className="z-50 items-center justify-center p-2 md:p-4 bg-black/40 backdrop-blur-sm">
            <div className="flex max-h-full w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl md:max-h-[85vh]">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-line-soft bg-gradient-to-r from-accent-soft to-accent-soft">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
                            <Palette size={18} className="text-white" />
                        </div>
                        <div>
                            <h2 id={titleId} className="text-lg font-bold text-ink">Style Settings</h2>
                            <p className="text-xs text-subtle">Customize your preview appearance</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={onUndo}
                            // Not `disabled`, which would drop the focus after the last step.
                            aria-disabled={!canUndo}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-soft bg-surface hover:bg-canvas border border-line rounded-lg transition-colors aria-disabled:opacity-40"
                            title="Undo the last style change"
                            aria-label="Undo style change"
                        >
                            <Undo2 size={13} />
                            Undo
                        </button>
                        <button
                            onClick={handleReset}
                            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-danger-ink bg-surface hover:bg-danger-soft border border-danger-line rounded-lg transition-colors"
                            title="Reset to defaults"
                        >
                            <RotateCcw size={13} />
                            Reset
                        </button>
                        <button
                            onClick={onClose}
                            aria-label="Close"
                            title="Close"
                            className="p-1.5 text-subtle hover:text-muted hover:bg-sunken rounded-lg transition-colors"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <Tabs
                    label="Settings"
                    idBase={tabsId}
                    tabs={TABS.map((tab) => ({ id: tab.id, content: <><tab.icon size={15} />{tab.label}</> }))}
                    selected={activeTab}
                    onSelect={setActiveTab}
                    className="flex flex-shrink-0 border-b border-line-soft px-2 md:px-6 gap-1 bg-canvas/50 overflow-x-auto overflow-y-hidden no-scrollbar"
                    tabClassName={(selected) => clsx(
                        'flex items-center gap-2 px-4 py-3 text-sm font-medium transition-all border-b-2 -mb-px whitespace-nowrap',
                        selected
                            ? 'border-indigo-500 text-accent-ink'
                            : 'border-transparent text-muted hover:text-ink hover:border-line-strong',
                    )}
                />

                {/* Content */}
                <div
                    role="tabpanel"
                    id={tabIds(tabsId, activeTab).panel}
                    aria-labelledby={tabIds(tabsId, activeTab).tab}
                    tabIndex={0}
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 md:px-6 py-5 space-y-5"
                >
                    {activeTab === 'typography' && (
                        <>
                            <FontDropdown
                                label="Body Font"
                                value={localSettings.fontFamily}
                                customFonts={localSettings.customFonts ?? []}
                                onChange={(v) => update({ fontFamily: v })}
                            />
                            <FontDropdown
                                label="Heading Font"
                                value={localSettings.headingFontFamily}
                                customFonts={localSettings.customFonts ?? []}
                                onChange={(v) => update({ headingFontFamily: v })}
                            />

                            {/* Shared custom fonts manager */}
                            <div className="space-y-2 pt-1 border-t border-line-soft">
                                <div className="flex items-center justify-between pt-1">
                                    <span className="text-sm text-muted font-medium">Custom Fonts</span>
                                    <button
                                        type="button"
                                        onClick={() => customFontFileRef.current?.click()}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-accent-ink bg-accent-soft hover:bg-accent-wash border border-accent-line rounded-lg transition-colors"
                                    >
                                        <Upload size={13} />
                                        Upload font
                                    </button>
                                    <input
                                        ref={customFontFileRef}
                                        type="file"
                                        accept=".ttf,.otf,.woff,.woff2"
                                        className="hidden"
                                        onChange={handleFontFileChange}
                                    />
                                </div>
                                {(localSettings.customFonts ?? []).length > 0 ? (
                                    <div className="space-y-1">
                                        {(localSettings.customFonts ?? []).map((f) => (
                                            <div
                                                key={f.name}
                                                className="flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg bg-canvas border border-line-soft"
                                            >
                                                <span className="text-muted truncate" style={{ fontFamily: `'${f.name}', sans-serif` }}>
                                                    {f.name}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveFont(f.name)}
                                                    className="ml-2 flex-shrink-0 text-subtle hover:text-red-500 transition-colors"
                                                    title={`Remove ${f.name}`}
                                                    aria-label={`Remove ${f.name}`}
                                                >
                                                    <Trash2 size={12} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-subtle text-center py-2">No custom fonts uploaded yet</p>
                                )}
                            </div>
                            <SliderInput
                                label="Font Size"
                                value={localSettings.fontSize}
                                min={12}
                                max={24}
                                step={1}
                                unit="px"
                                onChange={(v) => update({ fontSize: v })}
                            />
                            <SliderInput
                                label="Line Height"
                                value={localSettings.lineHeight}
                                min={1.2}
                                max={2.2}
                                step={0.1}
                                onChange={(v) => update({ lineHeight: v })}
                            />
                        </>
                    )}

                    {activeTab === 'colors' && (
                        <div className="space-y-4">
                            <ColorInput
                                label="Accent Color"
                                value={localSettings.accentColor}
                                onChange={(v) => update({ accentColor: v })}
                            />

                            <div className="border-t border-line-soft pt-4">
                                <h3 className="text-sm font-semibold text-ink-soft mb-3">Headings</h3>
                                <div className="space-y-3">
                                    <ColorInput
                                        label="All Headings (default)"
                                        value={localSettings.headingColor}
                                        onChange={(v) => update({ headingColor: v })}
                                    />
                                    <ColorInput
                                        label="H1 Override"
                                        value={localSettings.h1Color}
                                        onChange={(v) => update({ h1Color: v })}
                                        placeholder="inherit"
                                    />
                                    <ColorInput
                                        label="H2 Override"
                                        value={localSettings.h2Color}
                                        onChange={(v) => update({ h2Color: v })}
                                        placeholder="inherit"
                                    />
                                    <ColorInput
                                        label="H3 Override"
                                        value={localSettings.h3Color}
                                        onChange={(v) => update({ h3Color: v })}
                                        placeholder="inherit"
                                    />
                                    <ColorInput
                                        label="H4 Override"
                                        value={localSettings.h4Color}
                                        onChange={(v) => update({ h4Color: v })}
                                        placeholder="inherit"
                                    />
                                </div>
                            </div>

                            <div className="border-t border-line-soft pt-4">
                                <h3 className="text-sm font-semibold text-ink-soft mb-3">Text</h3>
                                <div className="space-y-3">
                                    <ColorInput
                                        label="Text Color"
                                        value={localSettings.textColor}
                                        onChange={(v) => update({ textColor: v })}
                                    />
                                    <ColorInput
                                        label="Paragraph Color"
                                        value={localSettings.paragraphColor}
                                        onChange={(v) => update({ paragraphColor: v })}
                                        placeholder="inherit"
                                    />
                                    <ColorInput
                                        label="Link Color"
                                        value={localSettings.linkColor}
                                        onChange={(v) => update({ linkColor: v })}
                                        placeholder="accent color"
                                    />
                                </div>
                            </div>

                            <div className="border-t border-line-soft pt-4">
                                <h3 className="text-sm font-semibold text-ink-soft mb-3">Background</h3>
                                <div className="space-y-3">
                                    <label className="flex items-center justify-between gap-3 p-4 bg-surface border border-line rounded-2xl">
                                        <div>
                                            <p className="text-sm font-medium text-ink">No colored backgrounds</p>
                                            <p className="text-xs text-subtle">Leaves code, quotes, callouts, tables and marks unfilled, to save ink.</p>
                                        </div>
                                        <input
                                            type="checkbox"
                                            checked={localSettings.plainBackgrounds}
                                            onChange={(e) => update({ plainBackgrounds: e.target.checked })}
                                            className="w-5 h-5 rounded border-line-strong text-accent-ink focus:ring-indigo-500"
                                        />
                                    </label>
                                    <ColorInput
                                        label="Background"
                                        value={localSettings.backgroundColor}
                                        onChange={(v) => update({ backgroundColor: v })}
                                    />
                                    <ColorInput
                                        label="Code Background"
                                        value={localSettings.codeBgColor}
                                        onChange={(v) => update({ codeBgColor: v })}
                                    />
                                    <ColorInput
                                        label="Code Text"
                                        value={localSettings.codeTextColor}
                                        onChange={(v) => update({ codeTextColor: v })}
                                        placeholder="inherit"
                                    />
                                </div>
                            </div>

                        </div>
                    )}

                    {activeTab === 'tables' && (
                        <div className="space-y-5">
                            <div className="space-y-3">
                                <h3 className="text-sm font-semibold text-ink-soft">Page breaks and size</h3>
                                <div className="space-y-1.5 p-4 bg-surface border border-line rounded-2xl">
                                    <label htmlFor={`${tabsId}-split-short`} className="text-sm font-medium text-ink">Split short tables</label>
                                    <p id={`${tabsId}-split-short-hint`} className="text-xs text-subtle">For tables that fit on one page but not into the space left. A table that is not split moves to the next page.</p>
                                    <select
                                        id={`${tabsId}-split-short`}
                                        aria-describedby={`${tabsId}-split-short-hint`}
                                        value={localSettings.tableSplitShort}
                                        onChange={(e) => update({ tableSplitShort: e.target.value as StyleSettings['tableSplitShort'] })}
                                        className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                                    >
                                        <option value="always">Always, to fill the page</option>
                                        <option value="half">Only if more than 50% of the rows fit</option>
                                        <option value="never">Never</option>
                                    </select>
                                </div>
                                <CheckOption
                                    label="Repeat table header on every page"
                                    hint="Shows the column names again when a table continues on a new page."
                                    checked={localSettings.tableRepeatHeader}
                                    onChange={(v) => update({ tableRepeatHeader: v })}
                                />
                                <CheckOption
                                    label="Scale down wide tables to fit"
                                    hint="When off, the text keeps its size and long words are broken instead."
                                    checked={localSettings.tableFitWidth}
                                    onChange={(v) => update({ tableFitWidth: v })}
                                />
                                <SliderInput
                                    label="Table Size"
                                    value={localSettings.tableScale}
                                    min={50}
                                    max={120}
                                    step={5}
                                    unit="%"
                                    onChange={(v) => update({ tableScale: v })}
                                />
                            </div>
                            <div className="space-y-3 border-t border-line-soft pt-4">
                                <h3 className="text-sm font-semibold text-ink-soft">Colors</h3>
                                <ColorInput label="Header Background" value={localSettings.tableHeaderBg} onChange={(v) => update({ tableHeaderBg: v })} />
                                <ColorInput label="Header Text" value={localSettings.tableHeaderColor} onChange={(v) => update({ tableHeaderColor: v })} />
                                <ColorInput label="Odd Rows" value={localSettings.tableRowBg} placeholder="none" onChange={(v) => update({ tableRowBg: v })} />
                                <ColorInput label="Even Rows" value={localSettings.tableStripeColor} onChange={(v) => update({ tableStripeColor: v })} />
                                <ColorInput label="Border" value={localSettings.tableBorderColor} onChange={(v) => update({ tableBorderColor: v })} />
                            </div>
                        </div>
                    )}

                    {activeTab === 'callouts' && (
                        <div className="space-y-3">
                            <div className="pb-3 border-b border-line-soft">
                                <ColorInput
                                    label="Callout Text Color"
                                    value={localSettings.calloutTextColor}
                                    onChange={(v) => update({ calloutTextColor: v })}
                                />
                            </div>
                            <p className="text-xs text-subtle mb-2">
                                Customize the accent color for each callout type. Click reset to use the default.
                            </p>
                            {Object.entries(CALLOUT_TYPES).map(([type, def]) => {
                                const customColor = localSettings.calloutColors[type];
                                const currentColor = customColor || def.color;
                                return (
                                    <div key={type} className="flex items-center justify-between py-2 px-3 rounded-xl bg-canvas/80 border border-line-soft">
                                        <div className="flex items-center gap-3">
                                            <span className="text-lg">{def.icon}</span>
                                            <div>
                                                <span className="text-sm font-semibold capitalize text-ink">{type}</span>
                                                {def.aliases.length > 0 && (
                                                    <span className="text-xs text-subtle ml-2">
                                                        ({def.aliases.join(', ')})
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={currentColor}
                                                aria-label={`${type} color, picker`}
                                                onChange={(e) => updateCalloutColor(type, e.target.value)}
                                                className="w-7 h-7 rounded-lg border border-line cursor-pointer"
                                                style={{ padding: 0 }}
                                            />
                                            {customColor && (
                                                <button
                                                    onClick={() => resetCalloutColor(type)}
                                                    aria-label={`Reset ${type} color`}
                                                    className="text-xs text-subtle hover:text-muted px-1.5 py-0.5 rounded border border-line hover:bg-surface transition-colors"
                                                >
                                                    ↺
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {activeTab === 'layout' && (
                        <div className="space-y-5">
                            <div className="space-y-1.5">
                                <label htmlFor={`${tabsId}-page-size`} className="text-sm text-muted font-medium">Paper Size</label>
                                <select
                                    id={`${tabsId}-page-size`}
                                    value={localSettings.pageSize}
                                    onChange={(e) => update({ pageSize: e.target.value as PageSize })}
                                    className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface"
                                >
                                    {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
                                </select>
                                <p className="text-xs text-subtle">If your browser ignores this, choose the same size in its print dialog.</p>
                            </div>
                            <div className="space-y-2">
                                <span id={`${tabsId}-margins`} className="text-sm text-muted font-medium">Margins</span>
                                <div role="group" aria-labelledby={`${tabsId}-margins`} className="grid grid-cols-4 gap-2">
                                    {(['normal', 'narrow', 'wide', 'custom'] as const).map((choice) => (
                                        <button
                                            key={choice}
                                            onClick={() => chooseMargins(choice)}
                                            aria-pressed={chosenMargins === choice}
                                            className={clsx(
                                                'px-2 py-2 rounded-xl text-sm font-medium border-2 transition-all capitalize',
                                                chosenMargins === choice
                                                    ? 'border-indigo-500 bg-accent-soft text-accent-ink shadow-sm'
                                                    : 'border-line text-muted hover:border-line-strong hover:bg-canvas'
                                            )}
                                        >
                                            {choice}
                                        </button>
                                    ))}
                                </div>
                                {chosenMargins === 'custom' && (
                                    <div className="grid grid-cols-4 gap-2">
                                        {MARGIN_SIDES.map((side) => (
                                            <MarginInput
                                                key={side}
                                                side={side}
                                                value={getMargins(localSettings)[side]}
                                                onChange={(mm) => update({ margins: { ...getMargins(localSettings), [side]: mm } })}
                                            />
                                        ))}
                                    </div>
                                )}
                                {marginWarning(localSettings) && <p role="alert" className="text-xs text-warn-ink">{marginWarning(localSettings)}</p>}
                            </div>
                            <div className="space-y-2">
                                <span id={`${tabsId}-page-orientation`} className="text-sm text-muted font-medium">Page Orientation</span>
                                <div role="group" aria-labelledby={`${tabsId}-page-orientation`} className="grid grid-cols-2 gap-2">
                                    {(['portrait', 'landscape'] as const).map((o) => (
                                        <button
                                            key={o}
                                            onClick={() => update({ orientation: o })}
                                            aria-pressed={localSettings.orientation === o}
                                            className={clsx(
                                                'px-3 py-2.5 rounded-xl text-sm font-medium border-2 transition-all capitalize',
                                                localSettings.orientation === o
                                                    ? 'border-indigo-500 bg-accent-soft text-accent-ink shadow-sm'
                                                    : 'border-line text-muted hover:border-line-strong hover:bg-canvas'
                                            )}
                                        >
                                            {o}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <SliderInput
                                label="Max Content Width"
                                value={localSettings.maxContentWidth}
                                min={500}
                                max={1400}
                                step={50}
                                unit="px"
                                onChange={(v) => update({ maxContentWidth: v })}
                            />
                            <div className="space-y-2">
                                <span id={`${tabsId}-paragraph-alignment`} className="text-sm text-muted font-medium">Paragraph Alignment</span>
                                <div role="group" aria-labelledby={`${tabsId}-paragraph-alignment`} className="grid grid-cols-2 gap-2">
                                    {(['left', 'justify'] as const).map((a) => (
                                        <button
                                            key={a}
                                            onClick={() => update({ paragraphAlign: a })}
                                                aria-pressed={localSettings.paragraphAlign === a}
                                            className={clsx(
                                                'px-3 py-2.5 rounded-xl text-sm font-medium border-2 transition-all capitalize',
                                                localSettings.paragraphAlign === a
                                                    ? 'border-indigo-500 bg-accent-soft text-accent-ink shadow-sm'
                                                    : 'border-line text-muted hover:border-line-strong hover:bg-canvas'
                                            )}
                                        >
                                            {a}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'codeblocks' && (
                        <div className="space-y-4">
                            <div className="flex items-start gap-3 p-4 bg-canvas rounded-2xl border border-line-soft">
                                <div className="min-w-[2rem] mt-0.5 text-accent-ink">
                                    <Code2 size={18} />
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-ink">Code Block Behavior</h3>
                                    <p className="text-xs text-subtle">Control wrapping and line numbers for fenced code blocks.</p>
                                </div>
                            </div>

                            <label className="flex items-center justify-between gap-3 p-4 bg-surface border border-line rounded-2xl">
                                <div>
                                    <p className="text-sm font-medium text-ink">Wrap long lines in code blocks</p>
                                    <p className="text-xs text-subtle">Wrap overflowing code so long lines stay readable in preview and print.</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={localSettings.codeBlockWrap}
                                    onChange={(e) => update({ codeBlockWrap: e.target.checked })}
                                    className="w-5 h-5 rounded border-line-strong text-accent-ink focus:ring-indigo-500"
                                />
                            </label>

                            <label className="flex items-center justify-between gap-3 p-4 bg-surface border border-line rounded-2xl">
                                <div>
                                    <p className="text-sm font-medium text-ink">Show line numbers in code blocks</p>
                                    <p className="text-xs text-subtle">Display line numbers beside code fences in preview and export.</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={localSettings.codeBlockLineNumbers}
                                    onChange={(e) => update({ codeBlockLineNumbers: e.target.checked })}
                                    className="w-5 h-5 rounded border-line-strong text-accent-ink focus:ring-indigo-500"
                                />
                            </label>
                        </div>
                    )}

                    {activeTab === 'worksheet' && (
                        <div className="space-y-5">
                            <SliderInput
                                label="Line Row Height"
                                value={localSettings.worksheetLineHeightMm}
                                min={4}
                                max={15}
                                step={0.5}
                                unit="mm"
                                onChange={(v) => update({ worksheetLineHeightMm: v })}
                            />
                            <SliderInput
                                label="Grid Cell Size"
                                value={localSettings.worksheetGridSizeMm}
                                min={3}
                                max={15}
                                step={0.5}
                                unit="mm"
                                onChange={(v) => update({ worksheetGridSizeMm: v })}
                            />
                            <div className="space-y-2">
                                <span id={`${tabsId}-empty-space-border`} className="text-sm text-muted font-medium">Empty Space Border</span>
                                <div role="group" aria-labelledby={`${tabsId}-empty-space-border`} className="grid grid-cols-3 gap-2">
                                    {(['none', 'dashed', 'solid'] as const).map((style) => (
                                        <button
                                            key={style}
                                            onClick={() => update({ worksheetSpaceBorder: style })}
                                            aria-pressed={localSettings.worksheetSpaceBorder === style}
                                            className={clsx(
                                                'px-3 py-2 rounded-xl text-sm font-medium border-2 transition-all capitalize',
                                                localSettings.worksheetSpaceBorder === style
                                                    ? 'border-indigo-500 bg-accent-soft text-accent-ink shadow-sm'
                                                    : 'border-line text-muted hover:border-line-strong hover:bg-canvas'
                                            )}
                                        >
                                            {style === 'none' ? 'None' : style === 'dashed' ? 'Dashed' : 'Solid'}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="border-t border-line-soft pt-4 space-y-3">
                                <h3 className="text-sm font-semibold text-ink-soft">Colors</h3>
                                <ColorInput
                                    label="Line Color"
                                    value={localSettings.worksheetLineColor}
                                    onChange={(v) => update({ worksheetLineColor: v })}
                                />
                                <ColorInput
                                    label="Grid Color"
                                    value={localSettings.worksheetGridColor}
                                    onChange={(v) => update({ worksheetGridColor: v })}
                                />
                                <ColorInput
                                    label="Border Color"
                                    value={localSettings.worksheetBorderColor}
                                    onChange={(v) => update({ worksheetBorderColor: v })}
                                />
                            </div>
                        </div>
                    )}

                    {activeTab === 'presets' && (
                        <PresetsTab settings={localSettings} onApply={onSettingsChange} onUndo={onUndo} />
                    )}

                    {activeTab === 'export' && (
                      <div className="space-y-6">
                        <div className="rounded-lg border border-line overflow-hidden text-xs">
                            <table className="w-full border-collapse">
                                <thead>
                                    <tr className="bg-sunken text-left">
                                        <th className="px-3 py-1.5 font-semibold text-muted border-b border-line">Command</th>
                                        <th className="px-3 py-1.5 font-semibold text-muted border-b border-line">Description</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {([
                                        ['{page}',     'Current page number'],
                                        ['{pages}',    'Total number of pages'],
                                        ['{date}',     'Current date, in the format chosen below'],
                                        ['{date:DD.MM.YYYY}', 'Current date, in a format of its own'],
                                        ['{time}',     'Current time (e.g. 14:30)'],
                                        ['{year}',     'Current year (e.g. 2026)'],
                                        ['{doc_name}', 'Document title'],
                                    ] as const).map(([cmd, desc], i) => (
                                        <tr key={cmd} className={i % 2 === 0 ? 'bg-surface' : 'bg-canvas'}>
                                            <td className="px-3 py-0.5 font-mono text-accent-ink border-b border-line-soft">
                                                <button type="button" onClick={() => insertCommand(cmd)} aria-label={`Insert ${cmd}`} className="text-left hover:underline">{cmd}</button>
                                            </td>
                                            <td className="px-3 py-1.5 text-muted border-b border-line-soft">{desc}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <p className="text-xs text-subtle">Click a command to insert it at the cursor in a header or footer field.</p>

                        <div className="space-y-1.5">
                            <label htmlFor={`${tabsId}-date-format`} className="text-sm text-muted font-medium">Date Format</label>
                            <select
                                id={`${tabsId}-date-format`}
                                value={localSettings.dateFormat}
                                onChange={(e) => update({ dateFormat: e.target.value as DateFormat })}
                                className="w-full px-3 py-2 text-sm border border-line rounded-lg bg-surface"
                            >
                                {DATE_FORMATS.map((format) => <option key={format} value={format}>{DATE_FORMAT_LABELS[format]}</option>)}
                            </select>
                            <p className="text-xs text-subtle">Today: <span data-testid="date-example">{formatDate(new Date(), localSettings.dateFormat)}</span></p>
                        </div>

                        <div>
                            <h3 className="text-sm font-semibold text-ink-soft mb-3 border-b border-line pb-2">Appearance</h3>
                            <ColorInput
                                label="Header & Footer Color"
                                value={localSettings.headerFooterColor}
                                onChange={(v) => update({ headerFooterColor: v })}
                            />
                        </div>

                        <div>
                            <h3 className="text-sm font-semibold text-ink-soft mb-3 border-b border-line pb-2">Header</h3>
                            <div className="grid grid-cols-3 gap-3">
                                <TextInput
                                    label="Left"
                                    name="Header left"
                                    value={localSettings.headerLeft}
                                    onFocus={field('headerLeft')}
                                    onChange={(v) => update({ headerLeft: v })}
                                    placeholder="Title"
                                />
                                <TextInput
                                    label="Center"
                                    name="Header center"
                                    value={localSettings.headerCenter}
                                    onFocus={field('headerCenter')}
                                    onChange={(v) => update({ headerCenter: v })}
                                    placeholder=""
                                />
                                <TextInput
                                    label="Right"
                                    name="Header right"
                                    value={localSettings.headerRight}
                                    onFocus={field('headerRight')}
                                    onChange={(v) => update({ headerRight: v })}
                                    placeholder="{date}"
                                />
                            </div>
                        </div>

                        <div>
                            <h3 className="text-sm font-semibold text-ink-soft mb-3 border-b border-line pb-2">Footer</h3>
                            <div className="grid grid-cols-3 gap-3">
                                <TextInput
                                    label="Left"
                                    name="Footer left"
                                    value={localSettings.footerLeft}
                                    onFocus={field('footerLeft')}
                                    onChange={(v) => update({ footerLeft: v })}
                                    placeholder="Confidential"
                                />
                                <TextInput
                                    label="Center"
                                    name="Footer center"
                                    value={localSettings.footerCenter}
                                    onFocus={field('footerCenter')}
                                    onChange={(v) => update({ footerCenter: v })}
                                    placeholder="Page {page} of {pages}"
                                />
                                <TextInput
                                    label="Right"
                                    name="Footer right"
                                    value={localSettings.footerRight}
                                    onFocus={field('footerRight')}
                                    onChange={(v) => update({ footerRight: v })}
                                    placeholder="{page}"
                                />
                            </div>
                        </div>

                        {marginWarning(localSettings) && <p role="alert" className="text-xs text-warn-ink">{marginWarning(localSettings)}</p>}

                        <div className="pt-2 text-xs text-subtle">
                            These settings apply to PDF export and Page Preview.
                        </div>
                      </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-3 border-t border-line-soft bg-canvas/50 flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-5 py-2 text-sm font-medium text-white bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-600 hover:to-purple-700 rounded-xl shadow-md transition-all"
                    >
                        Done
                    </button>
                </div>
            </div>
        </Dialog>
        <ResetConfirmModal
            isOpen={isResetModalOpen}
            onClose={() => setIsResetModalOpen(false)}
            onConfirm={(sections) => {
                const next = applyPartialReset(localSettings, sections);
                setLocalSettings(next);
                onSettingsChange(next);
                if (sections.has('customFonts')) localSettings.customFonts.forEach((f) => onRemoveFont(f.name));
            }}
        />
        </>
    );
};
