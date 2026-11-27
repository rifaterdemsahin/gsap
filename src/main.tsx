import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';
import { App } from './App';
import { AudienceAnswerPage } from './components/AudienceAnswerPage';
import { readAudienceMode } from './engine/audienceQuestion';

const isAudienceMode = readAudienceMode(window.location.search) !== null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAudienceMode ? <AudienceAnswerPage /> : <App />}
  </StrictMode>,
);
