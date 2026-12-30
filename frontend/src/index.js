import React from 'react';
import ReactDOM from 'react-dom/client';
import './theme.css';
import App from './App';
import './konsole.css'; // Shared controls win over individual page styles.
import './plenum/Plenum.css';
import './plenum/Surfaces.css';
import { followSystemTheme } from './theme';
import { installDevOverlayFilter } from './devOverlay';

if (process.env.NODE_ENV === 'development') {
  const dispose = installDevOverlayFilter();
  if (module.hot) module.hot.dispose(dispose);
}

followSystemTheme();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<React.StrictMode><App /></React.StrictMode>);
