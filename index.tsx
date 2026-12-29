import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { migrateStorage } from './lib/storage/migrate';
import { draftWorkspace, loadWorkspace } from './lib/documents/workspace';
import { EXAMPLE_DOCUMENT } from './lib/documents/example';
import { addFontFaces } from './lib/fontFaces';
import { choosePaperDefault } from './lib/paper';
import { listDocuments } from './lib/storage/documents';
import { watchForUpdates } from './lib/updates';
// Code colors first: the document styles may change them.
import 'highlight.js/styles/github.min.css';
import './styles/document.css';
// After the document styles: the live preview adds screen-only extras to them.
import './index.css';

addFontFaces();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);

// A database that does not answer must not block the start.
const within = <T,>(work: Promise<T>) => Promise.race([
  work,
  new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The database does not answer')), 4000)),
]);

async function start() {
  // Before anything is stored, which would make a new user look like a returning one.
  await within(choosePaperDefault(async () => (await listDocuments()).length)).catch((error) => console.warn(error));
  // Old data is moved before the app reads it.
  await within(migrateStorage()).catch((error) => console.warn(error));
  const workspace = await within(loadWorkspace(EXAMPLE_DOCUMENT)).catch((error) => {
    console.warn('Could not load the documents:', error);
    return draftWorkspace(EXAMPLE_DOCUMENT);
  });
  watchForUpdates(workspace.flush);
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App workspace={workspace} />
      </ErrorBoundary>
    </React.StrictMode>
  );
}

void start();
