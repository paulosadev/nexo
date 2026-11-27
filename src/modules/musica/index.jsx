import { useMusica } from './useMusica';
import PainelMusica from './PainelMusica';
import { IconeMusica } from '../../core/icones';

// Música: Spotify (Web API + OAuth PKCE). Login e tokens ficam no processo principal.
export default {
  id: 'musica',
  nome: 'Música',
  Icone: IconeMusica,
  usarEstado: useMusica,
  Indicador: null,
  Painel: PainelMusica,
};
