// Cena de demonstração para as capturas do README (npm run capturas).
// Usa os componentes reais do Nexo com dados fictícios: nenhuma conta,
// aparelho ou servidor de verdade é acessado. Não entra no build do app.
import { createRoot } from 'react-dom/client';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '../styles/base.css';
import '../styles/notch.css';
import '../styles/painel.css';
import '../styles/casa.css';
import '../styles/sistema.css';
import '../styles/musica.css';
import '../styles/inicio.css';
import '../styles/ilha.css';
import './demo.css';
import Demo from './Demo';

createRoot(document.getElementById('root')).render(<Demo />);
