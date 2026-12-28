import { createRoot } from 'react-dom/client';
import { Boot } from './Boot';
import './style.css';
import './classic.css';
import './editions.css';
import './launch.css';

createRoot(document.getElementById('root')!).render(<Boot />);
