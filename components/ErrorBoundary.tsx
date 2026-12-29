import React, { Component, ErrorInfo, ReactNode } from 'react';

// This screen must work when the rest of the app is broken, so it imports nothing from it.

/** The stored value as text. A value that cannot be parsed is returned as it is. */
function readStoredText(key: string): string | null {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    try {
        const value = JSON.parse(raw);
        return typeof value === 'string' ? value : raw;
    } catch {
        return raw;
    }
}

function downloadDocument() {
    const text = readStoredText('MD_DRAFT_BUFFER');
    if (text === null) {
        window.alert('There is no saved document in this browser.');
        return;
    }
    const title = (readStoredText('MD_DOC_TITLE') ?? '').replace(/[\\/:*?"<>|]/g, '_').trim();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${title || 'document'}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function resetStyleSettings() {
    if (!window.confirm('Reset all style settings? Your document is not changed.')) return;
    let fonts: unknown;
    try {
        // Fonts from an old version that were not moved yet must not be lost.
        fonts = JSON.parse(window.localStorage.getItem('MD_STYLE_SETTINGS') ?? 'null')?.customFonts;
    } catch {
        // Unreadable settings are removed as a whole.
    }
    window.localStorage.removeItem('MD_STYLE_SETTINGS');
    if (Array.isArray(fonts)) window.localStorage.setItem('MD_STYLE_SETTINGS', JSON.stringify({ customFonts: fonts }));
    window.location.reload();
}

interface Props {
    children: ReactNode;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
    public state: State = {
        hasError: false,
        error: null,
    };

    public static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("Uncaught error:", error, errorInfo);
    }

    public render() {
        if (this.state.hasError) {
            return (
                <div className="flex flex-col items-center justify-center min-h-screen bg-danger-soft text-danger-ink p-4">
                    <div className="bg-surface p-6 rounded-lg shadow-lg max-w-lg w-full border border-danger-line">
                        <h1 className="text-2xl font-bold mb-4 text-danger-ink">Something went wrong</h1>
                        <p className="mb-4">The application encountered an unexpected error.</p>

                        <div className="bg-sunken p-3 rounded mb-6 overflow-auto max-h-40 text-sm font-mono text-ink-soft">
                            {this.state.error?.message || "Unknown error"}
                        </div>

                        <div className="space-y-2">
                            <button
                                onClick={downloadDocument}
                                className="w-full px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition"
                            >
                                Download my document
                            </button>
                            <button
                                onClick={resetStyleSettings}
                                className="w-full px-4 py-2 border border-danger-line text-danger-ink rounded hover:bg-danger-soft transition"
                            >
                                Reset style settings
                            </button>
                            <button
                                onClick={() => window.location.reload()}
                                className="w-full px-4 py-2 border border-line text-ink-soft rounded hover:bg-canvas transition"
                            >
                                Reload
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}
