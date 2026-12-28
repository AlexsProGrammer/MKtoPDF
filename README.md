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
-   **💾 Auto-Save**: Your documents are saved in the browser (IndexedDB) as you type, and you are told if saving fails. Browser storage is not a backup: it can be cleared, and Safari may delete the data of sites that were not used for some time. **Download all** in the document list saves everything to one file.
-   **🗂️ Documents and Files**: Keep several documents, open and save `.md` files with their images inside, and paste or drop pictures into the text.
-   **🌐 Offline Ready**: Completely self-contained. No external CDNs required for core functionality.
-   **🎨 Robust Styling**: Modern, clean UI built with Tailwind CSS.

### Important: Set in Print Screen:
- Margins: None
- Scale: Fit to Page width
- Print headers and footers: Deactivated
- Print backgrounds: Activated
- Destination: Save as PDF

`Ctrl+O` opens a file and `Ctrl+S` saves one.

The app shows these settings when you export, and the **?** button next to **Export** opens them again. `Ctrl+P` (`Cmd+P` on a Mac) starts the export.

The app also works on phones and tablets, and with the keyboard alone. Press `Esc` and then `Tab` to leave the editor.

Formatting has shortcuts too, such as `Ctrl+B` for bold and `Ctrl+Alt+1` for a heading. The keyboard button next to **?** lists all of them.


## Getting Started

### Prerequisites

-   [Node.js](https://nodejs.org/) 22.13 or newer
-   [pnpm](https://pnpm.io/) 10 or newer (`npm install -g pnpm`). It switches to the version named in `package.json`.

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

### Checks and tests

| Command | What it does |
|---|---|
| `pnpm check` | Type check, lint and unit tests |
| `pnpm typecheck` | TypeScript type check |
| `pnpm lint` | ESLint. Warnings are allowed for now, errors are not |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Browser tests (Playwright) |
| `pnpm build` | Production build |
| `pnpm preview` | Serves the production build |

The browser tests need Google Chrome, and the PDF check also needs `pdftotext` (it is skipped if missing). If they stop with `EMFILE`, the system has run out of file watchers. Use `CHOKIDAR_USEPOLLING=1 pnpm test:e2e`. On a busy computer, tests can time out; `CI=1 pnpm test:e2e` runs fewer of them at once.

GitHub runs these checks on every pull request (`.github/workflows/ci.yml`).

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
