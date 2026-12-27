# MKtoPDF

[![Live Demo](https://img.shields.io/badge/Live_Demo-Click_Here-blue?style=for-the-badge)](https://mktopdf.pro-grammer.de/)

MKtoPDF is a high-performance, privacy-focused Markdown editor and PDF export engine. It leverages modern web technologies to provide a seamless writing experience with powerful features like LaTeX math rendering and Mermaid diagrams, all while keeping your data entirely local.

![Screenshot](./MKtoPDF.png)

## Key Features **([Demo](https://mktopdf.pro-grammer.de/))**

-   **🚀 High Performance**: Powered by a Web Worker to ensure the UI remains smooth even with large documents.
-   **🔐 Privacy Centered**: No data ever leaves your machine. All processing happens locally in your browser.
-   **📑 Professional PDF Export**: Real-time print preview and high-quality PDF generation using Paged.js.
-   **📊 Multi-Page Tables**: Long tables continue across pages with an optional repeated header, wide tables shrink to fit, and you are warned if content may be cut off.
-   **📐 Math & Diagrams**: Native support for **LaTeX** (via KaTeX) and **Mermaid.js** diagrams.
-   **💾 Auto-Save**: Your text is saved in the browser as you type, images and uploaded fonts are kept in IndexedDB, and you are told if saving fails. Browser storage is not a backup: it can be cleared, and Safari may delete the data of sites that were not used for some time.
-   **🌐 Offline Ready**: Completely self-contained. No external CDNs required for core functionality.
-   **🎨 Robust Styling**: Modern, clean UI built with Tailwind CSS.

### Important: Set in Print Screen:
- Margins: None
- Scale: Fit to Page width
- Print headers and footers: Deactivated
- Print backgrounds (optional): Activated
- Destination (optional): Save as PDF


## Getting Started

### Prerequisites

-   [Node.js](https://nodejs.org/) (Latest LTS recommended)
-   [pnpm](https://pnpm.io/) 10 or newer (`npm install -g pnpm`)

### Supported browsers

A current Chrome, Edge or Firefox, or Safari 16.4 or newer.

### Installation

1.  **Clone the repository**:
    ```bash
    git clone https://github.com/AlexsdeG/MKtoPDF.git
    cd MKtoPDF
    ```

2.  **Install dependencies**:
    ```bash
    pnpm install
    ```
    This also applies the Paged.js patch in `patches/`, which is configured in `pnpm-workspace.yaml`. Use pnpm, because npm and yarn skip the patch.

3.  **Setup Static Assets (KaTeX)**:
    To enable offline math rendering, you must copy the KaTeX distribution files into the `public` directory:
    ```bash
    mkdir -p public
    cp -r node_modules/katex/dist/* public/
    ```

### Development

Start the development server:
```bash
pnpm dev
```

### Build

Create a production-ready bundle:
```bash
pnpm build
```

The output will be in the `dist` directory.

### Testing

Run the unit tests with Vitest:
```bash
pnpm test
```

Run the table pagination tests in a real browser with Playwright. They need Google Chrome, and the PDF check also needs `pdftotext` (it is skipped if missing):
```bash
pnpm test:e2e
```

## Technical Stack

-   **Frontend**: React + Vite
-   **Editor**: CodeMirror 6
-   **Markdown Engine**: Unified (remark/rehype)
-   **Styling**: Tailwind CSS
-   **PDF Layout**: Paged.js
-   **Math**: KaTeX
-   **Diagrams**: Mermaid.js
-   **Concurrency**: Web Workers for background processing

## License

MIT - See [LICENSE](LICENSE) for details.
