// Módulos do Nexo. Para adicionar um novo: crie src/modules/<id>/index.js
// exportando o mesmo formato e acrescente aqui (e o id em MODULOS do electron/main.js).
//
// Formato de um módulo:
//   id          string usada no IPC ('foco', 'casa')
//   nome        rótulo para acessibilidade/tooltip
//   Icone       componente SVG do seletor de módulos ({ tamanho })
//   usarEstado  hook React chamado SEMPRE (mesmo fechado), na mesma ordem:
//               ({ painelAberto }) => estado do módulo
//   ilha        opcional, o que o módulo mostra na pílula fechada ("ilha"), por zona:
//               { esquerda, centro, direita, destaque, chaveDestaque }. Cada zona é um
//               componente ({ estado }); a primeira zona oferecida por um módulo ativo
//               vence, e o resto fica com o padrão (logo, hora, microfone). `destaque`
//               ocupa o centro no hover e por alguns segundos quando chaveDestaque(estado)
//               muda (ex.: o nome da música nova)
//   indicadorAtivo  opcional, (estado) => bool: se o módulo aparece na ilha agora
//   Progresso   opcional, barrinha no pé do notch ({ estado })
//   Painel      conteúdo do painel aberto ({ estado })
import inicio from '../modules/inicio';
import foco from '../modules/foco';
import casa from '../modules/casa';
import musica from '../modules/musica';
import sistema from '../modules/sistema';

export const MODULOS = [inicio, foco, casa, musica, sistema];
