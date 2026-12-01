import { useMusica } from './useMusica';
import PainelMusica from './PainelMusica';
import { Capa, Espiar, LetraOuHora, Ondas, Titulo, chaveDestaque, corDaIlha, indicadorAtivo } from './Indicador';
import { IconeMusica } from '../../core/icones';

// Música: Spotify (Web API + OAuth PKCE). Login e tokens ficam no processo principal.
export default {
  id: 'musica',
  nome: 'Música',
  Icone: IconeMusica,
  usarEstado: useMusica,
  // na ilha: ondas à esquerda, capa à direita e o nome no centro (hover/troca de faixa)
  ilha: { esquerda: Ondas, centro: LetraOuHora, direita: Capa, destaque: Titulo, espiar: Espiar, chaveDestaque, cor: corDaIlha },
  indicadorAtivo,
  Painel: PainelMusica,
};
