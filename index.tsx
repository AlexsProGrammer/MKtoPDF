import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { migrateStorage } from './lib/storage/migrate';
import './styles/document.css';
// After the document styles: the live preview adds screen-only extras to them.
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);

// Old data is moved before the app reads it. A database that does not answer must not block the start.
const timeout = new Promise<void>((resolve) => setTimeout(resolve, 4000));

Promise.race([migrateStorage(), timeout]).then(() => {
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
});
