import './model/zodConfig';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/roboto/400.css';
import '@fontsource/roboto/500.css';
import '@fontsource/roboto/700.css';
// Text annotation fonts (master prompt §6.6, plan 3 choice 7): regular, bold and both italics.
// Arimo is the metric-compatible stand-in for Arial. Latin and Latin Extended cover Dutch and English.
import '@fontsource/roboto/400-italic.css';
import '@fontsource/roboto/700-italic.css';
import '@fontsource/arimo/latin-400.css';
import '@fontsource/arimo/latin-ext-400.css';
import '@fontsource/arimo/latin-700.css';
import '@fontsource/arimo/latin-ext-700.css';
import '@fontsource/arimo/latin-400-italic.css';
import '@fontsource/arimo/latin-ext-400-italic.css';
import '@fontsource/arimo/latin-700-italic.css';
import '@fontsource/arimo/latin-ext-700-italic.css';
import '@fontsource/open-sans/latin-400.css';
import '@fontsource/open-sans/latin-ext-400.css';
import '@fontsource/open-sans/latin-700.css';
import '@fontsource/open-sans/latin-ext-700.css';
import '@fontsource/open-sans/latin-400-italic.css';
import '@fontsource/open-sans/latin-ext-400-italic.css';
import '@fontsource/open-sans/latin-700-italic.css';
import '@fontsource/open-sans/latin-ext-700-italic.css';
import '../brand/css/brand.css';
import './shell/tokens.css';
import './shell/shell.css';
import './workspace/workspace.css';
import { App } from './shell/App';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
