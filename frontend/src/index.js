import React from 'react';
import ReactDOM from 'react-dom/client';
import './theme.css';
import App from './App';
import './konsole.css'; // Last: shared controls win over the page styles.
import { followSystemTheme } from './theme';

followSystemTheme();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<React.StrictMode><App /></React.StrictMode>);
