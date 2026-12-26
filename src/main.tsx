import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';
import './classic.css';
import './editions.css';

createRoot(document.getElementById('root')!).render(<App />);
