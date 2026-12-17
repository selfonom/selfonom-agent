import { createRoot } from 'react-dom/client';

import App from './App';
import { ErrorBoundary } from '@/components/error-boundary';

import './index.css';

const routeFromPagesFallback = new URLSearchParams(window.location.search).get('selfonom_route');
if (routeFromPagesFallback) {
  const validRoutes = new Set(['/', '/portfolio', '/uniswap', '/solana', '/bridge', '/hyperliquid', '/strategies', '/automation', '/activity', '/mcp', '/settings']);
  if (validRoutes.has(routeFromPagesFallback)) {
    window.history.replaceState(null, '', `${import.meta.env.BASE_URL}${routeFromPagesFallback.replace(/^\//, '')}${window.location.hash}`);
  }
}

createRoot(document.getElementById('root')!, {
  // Keeps caught errors off reportError(), which would raise the dev overlay.
  onCaughtError: (error, errorInfo) => {
    console.error(error, errorInfo.componentStack);
  },
}).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
