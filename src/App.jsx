import { MODULOS } from './core/modulos';
import { useJanela } from './core/useJanela';
import Notch from './core/Notch';

export default function App() {
  const janela = useJanela();

  // MODULOS é uma lista fixa, então os hooks são chamados sempre na mesma ordem
  const estados = {};
  for (const m of MODULOS) {
    estados[m.id] = m.usarEstado({ painelAberto: janela.expandida && janela.modulo === m.id });
  }

  return <Notch modulos={MODULOS} estados={estados} janela={janela} />;
}
