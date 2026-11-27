// Janela de Configurações (outra página do mesmo app, aberta pelo processo principal)
import { createRoot } from 'react-dom/client';
import '@fontsource/space-grotesk/600.css';
import '@fontsource/space-grotesk/700.css';
import '../styles/base.css';
import '../styles/configuracoes.css';
import Configuracoes from './Configuracoes';

createRoot(document.getElementById('root')).render(<Configuracoes />);
