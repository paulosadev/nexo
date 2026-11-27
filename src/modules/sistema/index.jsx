import { useSistema } from './useSistema';
import PainelSistema from './PainelSistema';
import { IconeSistema } from '../../core/icones';

// Sistema: sites e programas da lista liberada (%APPDATA%\Nexo\sistema.json),
// volume, bloquear a tela, print e hora.
export default {
  id: 'sistema',
  nome: 'Sistema',
  Icone: IconeSistema,
  usarEstado: useSistema,
  Indicador: null,
  Painel: PainelSistema,
};
