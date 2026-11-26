import { useCasa } from './useCasa';
import PainelCasa from './PainelCasa';
import { IconeCasa } from '../../core/icones';

// Casa: só local. Não usa Supabase e não sincroniza nada.
export default {
  id: 'casa',
  nome: 'Casa',
  Icone: IconeCasa,
  usarEstado: useCasa,
  Indicador: null,
  Painel: PainelCasa,
};
