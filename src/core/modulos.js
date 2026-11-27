// Módulos do Nexo. Para adicionar um novo: crie src/modules/<id>/index.js
// exportando o mesmo formato e acrescente aqui (e o id em MODULOS do electron/main.js).
//
// Formato de um módulo:
//   id          string usada no IPC ('foco', 'casa')
//   nome        rótulo para acessibilidade/tooltip
//   Icone       componente SVG do seletor de módulos ({ tamanho })
//   usarEstado  hook React chamado SEMPRE (mesmo fechado), na mesma ordem:
//               ({ painelAberto }) => estado do módulo
//   Indicador   opcional, mostrado na pílula fechada ao lado da marca ({ estado })
//   Progresso   opcional, barrinha no pé do notch ({ estado })
//   Painel      conteúdo do painel aberto ({ estado })
import foco from '../modules/foco';
import casa from '../modules/casa';
import musica from '../modules/musica';
import sistema from '../modules/sistema';

export const MODULOS = [foco, casa, musica, sistema];
