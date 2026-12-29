# MKtoPDF

[![Live Demo](https://img.shields.io/badge/Live_Demo-Click_Here-blue?style=for-the-badge)](https://mktopdf.pro-grammer.de/)

MKtoPDF is a high-performance, privacy-focused Markdown editor and PDF export engine. It leverages modern web technologies to provide a seamless writing experience with powerful features like LaTeX math rendering and Mermaid diagrams, with your documents staying in your browser.

![Screenshot](./MKtoPDF.png)

## Key Features **([Demo](https://mktopdf.pro-grammer.de/))**

-   **🚀 High Performance**: Powered by a Web Worker to ensure the UI remains smooth even with large documents.
-   **🔐 Privacy Centered**: All processing happens in your browser. Your documents are not sent anywhere, and nothing is loaded from other websites without your permission. See [Privacy](#privacy).
-   **📑 Professional PDF Export**: Real-time print preview and high-quality PDF generation using Paged.js.
-   **📊 Multi-Page Tables**: Tables continue across pages with an optional repeated header, or short ones can stay in one piece. Wide tables are scaled down to fit, table size and colors can be set under **Style Settings** → **Tables**, and you are warned if content may be cut off.
-   **📐 Math & Diagrams**: Native support for **LaTeX** (via KaTeX) and **Mermaid.js** diagrams.
-   **💾 Auto-Save**: Your documents are saved in the browser (IndexedDB) as you type, and you are told if saving fails. Browser storage is not a backup: it can be cleared, and Safari may delete the data of sites that were not used for some time. **Download all** in the document list saves everything to one file.
-   **🗂️ Documents and Files**: Keep several documents, open and save `.md` files with their images inside, and paste or drop pictures into the text.
-   **🌐 Works Offline**: After one visit the app opens and exports without a connection. A new version waits until you choose **Reload**.
-   **🔤 Same Look Everywhere**: Inter and Fira Code come with the app.
-   **🎨 Styling and Presets**: Fonts, colors, headers and footers, with included presets and your own, which can be saved to a file.
-   **📏 Paper and Margins**: A4, A5, Letter or Legal, portrait or landscape, with margins of your choice.
-   **🔍 Page Preview**: Zoom, jump to a page and see small pictures of all pages.
-   **🌙 Dark Mode**: For the app. The paper stays as it will be printed.

### Important: Set in Print Screen:
- Paper size: the one chosen under **Style Settings** → **Layout**, if the browser does not choose it itself
- Margins: None
- Scale: Fit to Page width
- Print headers and footers: Deactivated
- Print backgrounds: Activated
- Destination: Save as PDF

`Ctrl+O` opens a file and `Ctrl+S` saves one.

The app shows these settings when you export, and the **?** button next to **Export** opens them again. `Ctrl+P` (`Cmd+P` on a Mac) starts the export.

The app also works on phones and tablets, and with the keyboard alone. Press `Esc` and then `Tab` to leave the editor.

Formatting has shortcuts too, such as `Ctrl+B` for bold and `Ctrl+Alt+1` for a heading. The keyboard button next to **?** lists all of them.


## Privacy

### What is loaded from where

| What | From | When |
|---|---|---|
| The app, its fonts, math, diagrams and code colors | The server that hosts the app | On your first visit, all of it. After that it is kept in the browser |
| A new version of the app | The same server | The app asks when it starts, and once an hour while it is open |
| Images and other content that a document links on other websites | Those websites | Only after you choose **Load images** (for that document) or **Always load** |

A website that you load an image from learns your internet address and that the image was asked for. The app does not tell it which page asked. The **Remote images** button changes your choice, also to "Never load". Permissions are not part of backups or saved files.

Links in a document are only followed when you click them. There are no analytics or cookies.

### What is stored in your browser

| Where | What |
|---|---|
| IndexedDB (`mktopdf`) | Your documents, uploaded images and uploaded fonts |
| Local storage (keys starting with `MD_`) | A copy of the open document and its title, style settings and your presets, view settings and theme, which document is open, the paper size new settings start with, and your choices about remote images |
| Cache storage and a service worker | The files of the app, so that it works offline |

**Browser storage is not a backup.** It can be cleared, and Safari may delete the data of sites that were not used for some time. **Download all** in the document list saves documents, images, fonts and style settings to one file. Presets are not in it: download each one under **Style Settings** → **Presets**.

## Getting Started

### Prerequisites

-   [Node.js](https://nodejs.org/) 22.13 or newer
-   [pnpm](https://pnpm.io/) 10 or newer (`npm install -g pnpm`). It switches to the version named in `package.json`.

### Supported browsers

A current Chrome, Edge or Firefox, or Safari 16.4 or newer. The automatic tests run in Chrome only.

Georgia, Arial, Verdana, Times New Roman and Courier New come with your device, so pages that use them can break differently on another one. The menus mark them "depends on device". Emoji, including the callout icons, also look different on each system.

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

The app works offline only from a build, served over HTTPS or from `localhost`. [docs/nginx-security.conf](docs/nginx-security.conf) has the security headers and caching rules: `sw.js` and `index.html` must not be cached.

If a published version of the offline copy ever misbehaves, set `selfDestroying: true` for the `VitePWA` plugin in [vite.config.ts](vite.config.ts) and publish again. It then removes itself from visitors' browsers.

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

The browser tests need Google Chrome. They also build the app, for the offline tests. The PDF checks need `pdftotext` and `pdffonts` (each is skipped if missing). If they stop with `EMFILE`, the system has run out of file watchers. Use `CHOKIDAR_USEPOLLING=1 pnpm test:e2e`. On a busy computer, tests can time out; `CI=1 pnpm test:e2e` runs fewer of them at once.

GitHub runs these checks on every pull request (`.github/workflows/ci.yml`).

## Technical Stack

-   **Frontend**: React + Vite
-   **Editor**: CodeMirror 6
-   **Markdown Engine**: Unified (remark/rehype)
-   **Styling**: Tailwind CSS
-   **PDF Layout**: Paged.js
-   **Math**: KaTeX
-   **Diagrams**: Mermaid.js
-   **Offline**: vite-plugin-pwa (Workbox)
-   **Fonts**: Inter and Fira Code, under the [SIL Open Font License](public/licenses/)
-   **Concurrency**: Web Workers for background processing

## License

MIT - See [LICENSE](LICENSE) for details.
